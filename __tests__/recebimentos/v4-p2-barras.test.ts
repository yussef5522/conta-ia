/**
 * ⭐⭐ R233 + R234 ②③ (v4 · parte 2, fechamento) — AS BARRAS TÊM PREENCHIMENTO, NA PROPORÇÃO E NA COR DA LEI.
 *
 * O caso (24/12): nas fotos fila-claro--1440 / fila-escuro--1440 as 9 barras de ESPERA NA FILA e OS BOLETOS DA FILA
 * saíram só com o trilho. Medido: a tela real enche (a 900 ms já ~96%; reduced-motion cheia desde o início); a FOTO foi
 * tirada com a animação de entrada ainda correndo (0,45 s de espera + 0,8 s) e o print de página inteira do Chromium
 * passa por uma largura estreita (a regra do celular recolhe ESPERA e BOLETOS, a animação recomeça na espera, em scaleX(0)).
 * Conserto: a foto é `fotoInteira` (janela da altura da página, sem `fullPage`, depois de a tela parar) — e este teste mede,
 * depois do mesmo print, cada preenchimento:
 *   ① ESPERA e BOLETOS: largura > 0 quando há valor, largura/trilho = valor/maior da zona; cor rose · âmbar · índigo.
 *   ② CARTÕES: as 4 barras na MESMA régua (o maior = 100%); HERÓI: os 3 segmentos na proporção.
 *   ③ GRÁFICO POR DIA: altura/coluna = valor/teto (mínimo 1,2% quando há valor), as 2 séries na mesma régua.
 * Com e sem reduced-motion, claro e escuro. A tela real roda num Chromium com o CSS real e o RETRATO da lei.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium, type Browser, type Page } from 'playwright'
import { empacotarPagina, compilarCssDoApp, htmlDaPagina, animacoesTerminadas, fotoInteira } from '../_harness/pagina-no-chromium'
import { filaReal } from './_fila-real'
import type { DadosDaFila, NotaDaFila } from '@/components/recebimentos/tipos'

const EMP = 'emp-barra', ROTA = `/empresas/${EMP}/estoque/recebimentos`
let dir = '', css = '', js = ''
let browser: Browser

/** a fila do retrato da lei → o payload da tela (as mesmas colunas: grupo · nome · CNPJ · emissão · itens · valor · espera · mapa · selo · boletos) */
function filaDoRetrato(): DadosDaFila {
  const html = readFileSync(join(process.cwd(), 'docs/recebimentos-referencia-v4.html'), 'utf8')
  const i = html.indexOf('const RETRATO=') + 'const RETRATO='.length
  const R = JSON.parse(html.slice(i, html.indexOf(';\n', i))) as { fila: Array<[string, string, string, string, number, number, number, [number, number] | null, string, Array<[string, number]>, number]> }
  const base = filaReal('2026-12-22')
  const fila: NotaDaFila[] = R.fila.map(([g, nome, cnpj, emis, itens, v, esp, mapa, selo, bols], k) => {
    const [d, m] = emis.split('/')
    const remessa = /^remessa (\d+)/.exec(selo)
    return {
      ...base.fila[0], id: `L${k}`, chave: `4326${String(k).padStart(40, '0')}`, emitNome: nome, emitCnpj: cnpj.replace(/\D/g, ''), vNF: v,
      dataEmissao: `2026-${m}-${d}T15:00:00.000Z`, nItens: itens, esperandoDias: esp, mapeados: g === 'pr' ? itens : (mapa?.[0] ?? 0), adiada: false,
      aCaminho: g === 'cam', chegouEm: `2026-${m}-${d}T16:00:00.000Z`, prazo: { estado: 'DESCONHECIDO' },
      parcelas: bols.map(([dm, val]) => { const [bd, bm] = dm.split('/'); return { dVenc: `${Number(bm) >= 11 ? 2026 : 2027}-${bm}-${bd}`, valor: val } }),
      natureza: { trilho: g === 'ncp' ? 'NAO_E_COMPRA' : 'COMPRA', selos: g === 'ncp' ? [{ tipo: 'TPNF_ENTRADA' }] : remessa ? [{ tipo: 'REMESSA', cfop: remessa[1] }] : [], par: null, parNegado: null, gesto: null, compraConferenciaId: null } as NotaDaFila['natureza'],
    }
  })
  return { ...base, fila }
}

async function abrir(dark: boolean, reduce: boolean): Promise<Page> {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: reduce ? 'reduce' : 'no-preference' })
  const erros: string[] = []
  page.on('pageerror', (e) => erros.push(String(e)))
  const dados = filaDoRetrato()
  await page.route('**/*', async (route) => {
    const u = new URL(route.request().url())
    const json = (b: unknown) => route.fulfill({ contentType: 'application/json', body: JSON.stringify(b) })
    if (u.pathname === ROTA) return route.fulfill({ contentType: 'text/html', body: htmlDaPagina('pagina.js').replace('<script>window.__nav=[]</script>', `<script>window.__nav=[];window.__params={id:'${EMP}'};${dark ? "document.documentElement.classList.add('dark');" : ''}</script>`) })
    if (u.pathname === '/pagina.js') return route.fulfill({ contentType: 'application/javascript', body: js })
    if (u.pathname === '/app.css') return route.fulfill({ contentType: 'text/css', body: css })
    if (u.pathname === `/api/empresas/${EMP}/estoque/recebimentos`) return json({ recebimentos: dados })
    if (u.pathname.endsWith('/vencimento')) return json({ semData: [] })
    if (u.pathname.endsWith('/notas-sem-vencimento')) return json({ notas: [] })
    return route.fulfill({ status: 503, contentType: 'application/json', body: '{}' })
  })
  await page.goto(`http://tela.test${ROTA}`)
  await page.waitForSelector('[data-testid="painel"] .tr')
  await animacoesTerminadas(page)
  // a foto é tirada pelo MESMO caminho das fotos do dono; depois dela a barra tem de continuar cheia
  await fotoInteira(page)
  expect(erros).toEqual([])
  return page
}

/** a cor que a tela pinta para um token (resolvida pelo próprio navegador, no tema aberto) */
const corDoToken = (p: Page, token: string) => p.evaluate((t) => {
  const el = document.createElement('i'); el.style.background = `var(${t})`
  document.querySelector('[data-testid="painel"]')!.appendChild(el)
  const c = getComputedStyle(el).backgroundColor; el.remove(); return c
}, token)

const valor = (s: string) => Number(s.replace(/\./g, '').replace(',', '.'))

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'rcb4-barra-'))
  js = await empacotarPagina(dir, 'empresas/[id]/estoque/recebimentos')
  css = await compilarCssDoApp()
  browser = await chromium.launch()
}, 120_000)
afterAll(async () => { await browser?.close(); rmSync(dir, { recursive: true, force: true }) })

for (const reduce of [false, true]) for (const dark of [false, true]) {
  const nome = `${reduce ? 'reduced-motion' : 'com animação'} · ${dark ? 'escuro' : 'claro'}`
  describe(`as barras da fila — ${nome}`, () => {
    let p: Page
    beforeAll(async () => { p = await abrir(dark, reduce) }, 120_000)
    afterAll(async () => { await p?.close() })

    for (const zona of ['espera', 'boleto'] as const) {
      it(`① ${zona === 'espera' ? 'ESPERA NA FILA' : 'OS BOLETOS DA FILA'}: preenchimento > 0 com valor, na proporção da zona, na cor da lei`, async () => {
        const linhas = await p.$$eval(`[data-zona="${zona}"] .tr`, (els) => els.map((tr) => {
          const m = tr.querySelector('.mbar') as HTMLElement, i = m.firstElementChild as HTMLElement
          return { cls: tr.className, v: tr.querySelector('.m')!.textContent!, trilho: m.getBoundingClientRect().width, cheio: i.getBoundingClientRect().width, cor: getComputedStyle(i).backgroundColor }
        }))
        expect(linhas.length).toBeGreaterThanOrEqual(4)
        const vs = linhas.map((l) => valor(l.v)), maior = Math.max(...vs)
        expect(maior).toBeGreaterThan(0)
        const [ind, amb, ros] = await Promise.all(['--rcb-indfill', '--rcb-ambfill', '--rcb-rosfill'].map((t) => corDoToken(p, t)))
        linhas.forEach((l, k) => {
          const rot = `${zona} #${k} ${l.v}`
          if (vs[k] > 0) expect(l.cheio, `${rot}: sem preenchimento`).toBeGreaterThan(0)
          expect(Math.abs(l.cheio / l.trilho - vs[k] / maior), `${rot}: ${l.cheio.toFixed(1)}/${l.trilho.toFixed(1)} fora da proporção`).toBeLessThan(0.01)
          const esperada = / w-r( |$)/.test(l.cls) ? ros : / w-a( |$)/.test(l.cls) ? amb : ind
          expect(l.cor, `${rot}: cor`).toBe(esperada)
        })
        // a lei: na ESPERA, 8 a 30 é âmbar e mais de 30 é rose; nos BOLETOS, vencido é rose e até domingo âmbar
        const cores = linhas.map((l) => l.cor)
        expect(zona === 'espera' ? cores.slice(2, 4) : cores.slice(0, 2)).toEqual(zona === 'espera' ? [amb, ros] : [ros, amb])
      })
    }

    it('② CARTÕES na mesma régua (o maior = 100%) e o HERÓI em 3 segmentos na proporção', async () => {
      const kpis = await p.$$eval('[data-testid="kpis"] .kpi', (els) => els.map((k) => {
        const b = k.querySelector('.bar') as HTMLElement, i = b.firstElementChild as HTMLElement
        return { v: Number(k.getAttribute('data-v')), trilho: b.getBoundingClientRect().width, cheio: i.getBoundingClientRect().width }
      }))
      expect(kpis.length).toBe(4)
      const maior = Math.max(...kpis.map((k) => k.v))
      for (const k of kpis) {
        if (k.v > 0) expect(k.cheio, `cartão ${k.v}: sem preenchimento`).toBeGreaterThan(0)
        expect(Math.abs(k.cheio / k.trilho - k.v / maior), `cartão ${k.v}`).toBeLessThan(0.01)
      }
      const heroi = await p.$eval('[data-testid="kpis"] .hero .seg', (s) => ({ vs: s.getAttribute('data-seg')!.split('|').map(Number), trilho: s.getBoundingClientRect().width, cheios: [...s.children].map((i) => i.getBoundingClientRect().width) }))
      const t = heroi.vs.reduce((a, b) => a + b, 0)
      expect(t).toBeGreaterThan(0)
      heroi.vs.forEach((v, k) => {
        if (v > 0) expect(heroi.cheios[k], `herói s${k + 1}: sem preenchimento`).toBeGreaterThan(0)
        expect(Math.abs(heroi.cheios[k] / heroi.trilho - v / t), `herói s${k + 1}`).toBeLessThan(0.015)
      })
    })

    it('③ GRÁFICO POR DIA: altura na régua do teto (as 2 séries juntas), > 0 quando há valor', async () => {
      const dias = await p.$$eval('[data-testid="painel"] [data-zona="dia"] button.dia', (els) => els.map((d) => {
        const col = d.querySelector('.col') as HTMLElement, c = col.querySelector('.b.c') as HTMLElement, r = col.querySelector('.b.r') as HTMLElement
        return { dia: d.getAttribute('data-dia'), vc: Number(d.getAttribute('data-c')), vr: Number(d.getAttribute('data-r')), col: col.getBoundingClientRect().height, hc: c.getBoundingClientRect().height, hr: r.getBoundingClientRect().height }
      }))
      expect(dias.length).toBeGreaterThan(0)
      const teto = Math.max(...dias.flatMap((d) => [d.vc, d.vr]))
      expect(teto).toBeGreaterThan(0)
      const alvo = (v: number) => (v <= 0 ? 0 : Math.max(0.012, v / teto))
      for (const d of dias) for (const [v, h] of [[d.vc, d.hc], [d.vr, d.hr]] as const) {
        if (v > 0) expect(h, `${d.dia} ${v}: sem altura`).toBeGreaterThan(0)
        expect(Math.abs(h - alvo(v) * d.col), `${d.dia} ${v}: ${h.toFixed(1)} de ${d.col.toFixed(1)}`).toBeLessThan(1.5)
      }
    })
  })
}
