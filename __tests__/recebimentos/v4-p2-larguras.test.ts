/**
 * ⭐⭐ REGRA 12 + R236 ⑤ (v4 · parte 2) — A FILA NAS LARGURAS, COM O RETRATO REAL DA LEI.
 *
 * A fila é a do RETRATO de 22/12 que mora DENTRO de `docs/recebimentos-referencia-v4.html` (as 32 notas, com os nomes
 * reais — PF em iniciais), lida do arquivo (ARQUIVO = LEI). A tela real roda num Chromium com o CSS real.
 *   C2 — 1440 · 1280 · 1024 · 390 · 360, claro e escuro: nada passa da tela, nada se cruza.
 *   R236 ⑤ — nome de fornecedor cortado com "…" NUNCA mais que hoje: 5 a 1440 · 10 a 1366 · 19 a 1280 · 24 a 1024, medido
 *   como o dossiê mediu (a largura menos o trilho de 64 px; o shell dá 24 px de respiro de cada lado).
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium, type Browser, type Page } from 'playwright'
import { empacotarPagina, compilarCssDoApp, htmlDaPagina } from '../_harness/pagina-no-chromium'
import { filaReal } from './_fila-real'
import { nadaSeCruza } from './_nada-se-cruza'
import type { DadosDaFila, NotaDaFila } from '@/components/recebimentos/tipos'

const EMP = 'emp-larg', ROTA = `/empresas/${EMP}/estoque/recebimentos`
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

async function abrir(largura: number, dark = false, respiro = 0): Promise<Page> {
  const toque = largura < 640
  const page = await browser.newPage({ viewport: { width: largura, height: 900 }, ...(toque ? { hasTouch: true, isMobile: true } : {}) })
  const erros: string[] = []
  page.on('pageerror', (e) => erros.push(String(e)))
  const dados = filaDoRetrato()
  await page.route('**/*', async (route) => {
    const u = new URL(route.request().url())
    const json = (b: unknown) => route.fulfill({ contentType: 'application/json', body: JSON.stringify(b) })
    if (u.pathname === ROTA) return route.fulfill({ contentType: 'text/html', body: htmlDaPagina('pagina.js').replace('<script>window.__nav=[]</script>', `<script>window.__nav=[];window.__params={id:'${EMP}'};${dark ? "document.documentElement.classList.add('dark');" : ''}</script>${respiro ? `<style>#r{padding:0 ${respiro}px}</style>` : ''}`) })
    if (u.pathname === '/pagina.js') return route.fulfill({ contentType: 'application/javascript', body: js })
    if (u.pathname === '/app.css') return route.fulfill({ contentType: 'text/css', body: css })
    if (u.pathname === `/api/empresas/${EMP}/estoque/recebimentos`) return json({ recebimentos: dados })
    if (u.pathname.endsWith('/vencimento')) return json({ semData: [] })
    if (u.pathname.endsWith('/notas-sem-vencimento')) return json({ notas: [] })
    return route.fulfill({ status: 503, contentType: 'application/json', body: '{}' })
  })
  await page.goto(`http://tela.test${ROTA}`)
  await page.waitForSelector('[data-testid="lista-da-fila"] [data-linha]')
  await page.waitForTimeout(900)
  expect(erros).toEqual([])
  return page
}

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'rcb4-larg-'))
  js = await empacotarPagina(dir, 'empresas/[id]/estoque/recebimentos')
  css = await compilarCssDoApp()
  browser = await chromium.launch()
}, 120_000)
afterAll(async () => { await browser?.close(); rmSync(dir, { recursive: true, force: true }) })

describe('C2 — a fila do retrato em 5 larguras, claro e escuro: nada passa da tela, nada se cruza', () => {
  for (const largura of [1440, 1280, 1024, 390, 360]) for (const dark of [false, true]) {
    it(`${largura}px · ${dark ? 'escuro' : 'claro'}`, async () => {
      const p = await abrir(largura, dark)
      expect(await p.$$eval('[data-linha]', (els) => els.length)).toBe(32)
      const r = await nadaSeCruza(p)
      expect(r, JSON.stringify(r.slice(0, 6))).toEqual([])
      await p.close()
    }, 90_000)
  }
})

describe('R236 ⑤ — o nome do fornecedor nunca corta mais que hoje', () => {
  const HOJE: Array<[number, number]> = [[1440, 5], [1366, 10], [1280, 19], [1024, 24]]
  for (const [largura, teto] of HOJE) {
    it(`${largura} (− trilho 64): no máximo ${teto} nomes cortados`, async () => {
      const p = await abrir(largura - 64, false, 24)
      const cortados = await p.$$eval('.crow .wn b', (els) => els.filter((e) => e.scrollWidth > e.clientWidth + 1).length)
      if (process.env.MEDIR_CORTES) console.log(`CORTES ${largura}: ${cortados} (hoje ${teto})`)
      expect(cortados, `${largura}: ${cortados} cortados`).toBeLessThanOrEqual(teto)
      await p.close()
    }, 90_000)
  }
})
