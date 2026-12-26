/**
 * ⭐⭐ SPRINT "CONSERTOS DO RAIO-X" (23/12/2026) — C: a tela de hoje com LINHA DE VERDADE (Chromium + CSS real).
 * O dossiê de 22/12 mediu, com o payload real de prod: a aba ARQUIVADAS a 390 ficava 193 px mais larga que a tela (um selo
 * comprido — "desconhecimento · rejeitada: Evento de Desconhecimento…" — que não quebra), o "ver" da SEFAZ estourava 45 px,
 * "Mapeie os 1 item" e a data do instante saía em UTC ("arquivada 23/12/2026" pra 22/12 21:12). O "nada se cruza" passava
 * porque rodava só com a fila de mentira — aqui ele roda com o selo de 80+ letras e o nome comprido.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { mkdtempSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium, type Browser, type Page } from 'playwright'
import { empacotarPagina, compilarCssDoApp, htmlDaPagina } from '../_harness/pagina-no-chromium'
import { filaReal } from './_fila-real'
import { censoDaProsa } from './_censo-da-prosa'
import { faltasDaNota, rotuloDoBotaoTravado } from '@/components/recebimentos/barra-de-fechamento'
import { ddmm, ddmmaaaa, ddmmBR, ddmmaaaaBR } from '@/components/recebimentos/tipos'
import type { DadosDaFila } from '@/components/recebimentos/tipos'
import { nadaSeCruza } from './_nada-se-cruza'

const BASE = 'http://tela.test'
const EMP = 'emp-rxc'
const ROTA = `/empresas/${EMP}/estoque/recebimentos`
let dir = ''
let css = ''
let js = ''
let browser: Browser

/** os POSTs que a tela mandou (o gesto se prova pelo CORPO que sai, não pelo botão) */
let posts: Array<{ path: string; body: Record<string, unknown> }> = []
async function abrir(opts: { dark?: boolean; largura?: number; naoEPar?: ReadonlySet<string>; toque?: boolean } = {}): Promise<Page> {
  posts = []
  const page = await browser.newPage({ viewport: { width: opts.largura ?? 1280, height: 900 }, ...(opts.toque ? { hasTouch: true, isMobile: true } : {}) })
  const erros: string[] = []
  page.on('pageerror', (e) => erros.push(String(e)))
  await page.route('**/*', async (route) => {
    const u = new URL(route.request().url())
    const json = (b: unknown) => route.fulfill({ contentType: 'application/json', body: JSON.stringify(b) })
    if (u.pathname === ROTA) return route.fulfill({ contentType: 'text/html', body: htmlDaPagina('pagina.js').replace('<script>window.__nav=[]</script>', `<script>window.__nav=[];window.__params={id:'${EMP}'};${opts.dark ? "document.documentElement.classList.add('dark')" : ''}</script>`) })
    if (u.pathname === '/pagina.js') return route.fulfill({ contentType: 'application/javascript', body: js })
    if (u.pathname === '/app.css') return route.fulfill({ contentType: 'text/css', body: css })
    if (route.request().method() === 'POST' && u.pathname.endsWith('/arquivo')) { posts.push({ path: u.pathname, body: JSON.parse(route.request().postData() ?? '{}') }); return json({ ok: true }) }
    if (u.pathname === `/api/empresas/${EMP}/estoque/recebimentos`) return json({ recebimentos: filaLonga() })
    if (u.pathname === `/api/empresas/${EMP}/estoque/entrada-manual`) return json({ entradas: [] })
    if (u.pathname === `/api/empresas/${EMP}/estoque/vencimento`) return json({ pendentes: [], porNota: [] })
    if (u.pathname === `/api/empresas/${EMP}/estoque/notas-sem-vencimento`) return json({ notas: [] })
    return route.fulfill({ status: 503, contentType: 'application/json', body: '{"erro":"fora do teste"}' })
  })
  await page.goto(`${BASE}${ROTA}`)
  await page.waitForSelector('[data-testid="lista-da-fila"] [data-linha]')
  await page.waitForTimeout(900) // o count-up R158 termina
  expect(erros).toEqual([])
  return page
}

/** a fila real + as linhas que o dossiê achou em prod (selo de 80+ letras, nome comprido, arquivada às 21:12 de 22/12) */
const SELO_LONGO = 'Rejeicao: Evento de Desconhecimento da Operacao para NF-e cancelada ou denegada pela SEFAZ autorizadora'
function filaLonga(): DadosDaFila {
  const f = filaReal('2026-12-13')
  const base = f.arquivadas[0]!
  f.arquivadas.push(
    { ...base, nfeId: 'LONGA', chave: base.chave.slice(0, -4) + '9991', emitNome: 'COMERCIAL DISTRIBUIDORA DE PRODUTOS ALIMENTICIOS E BEBIDAS DO EXTREMO SUL LTDA', motivo: 'NAO_E_MINHA', origem: 'GESTO',
      arquivadaEm: '2026-12-23T00:12:00.000Z', manifestacao: { estado: 'REJEITADA', tpEvento: '210220', motivo: SELO_LONGO, em: '2026-12-22T23:50:00.000Z' } as never },
    { ...base, nfeId: 'CANCNEG', chave: base.chave.slice(0, -4) + '9992', emitNome: 'SUPERGASBRAS ENERGIA LTDA', motivo: 'CANCELADA_OU_NEGADA', origem: 'CANCELAMENTO_SEFAZ', vNF: 2296.67,
      arquivadaEm: '2026-12-23T00:12:00.000Z', canceladaEm: '2026-12-16T13:10:00.000Z', manifestacao: null },
  )
  return f
}

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'rcb-rxc-'))
  js = await empacotarPagina(dir, 'empresas/[id]/estoque/recebimentos')
  css = await compilarCssDoApp()
  browser = await chromium.launch()
}, 120_000)
afterAll(async () => { await browser?.close(); rmSync(dir, { recursive: true, force: true }) })

/** quem passa da tela — inclusive o enfeite (o "nada se cruza" ignora `.veil` de propósito; o celular não) */
const passaDaTela = (p: Page) => p.evaluate(() => {
  const vw = document.documentElement.clientWidth
  const out: string[] = []
  if (document.documentElement.scrollWidth > vw) out.push(`página ${document.documentElement.scrollWidth} > ${vw}`)
  for (const e of document.querySelectorAll('[data-tela="recebimentos"] *')) {
    const r = e.getBoundingClientRect()
    if (r.width === 0) continue
    // visível de fato: nenhum ancestral corta (overflow hidden/clip) a parte que passa da tela
    let corta = false
    // v4 · R235 ① (lei, ≤ 1023 px): as 8 abas moram num TRILHO que rola de lado (`overflow-x:auto`) — o trilho recorta como o `hidden`
    for (let a = e.parentElement; a; a = a.parentElement) { const cs = getComputedStyle(a); if (['hidden', 'clip', 'auto', 'scroll'].includes(cs.overflowX)) { const ra = a.getBoundingClientRect(); if (ra.right <= vw + 0.5) { corta = true; break } } }
    if (!corta && r.right > vw + 0.5) out.push(`${e.tagName.toLowerCase()}.${String((e as HTMLElement).className).split(' ').slice(0, 2).join('.')} +${Math.round(r.right - vw)}px`)
  }
  return out
})

// ⭐ v4 · parte 4 (R246 ②) — a lei v4 troca o selo comprido com "…" pela manifestação INTEIRA e curta ("rejeitada pela
// SEFAZ"), com o motivo da recusa no title. O que este teste protege segue: o motivo inteiro no title, o dia no fuso, nada se cruza.
describe('C1 — ARQUIVADAS: a rejeição longa vira "rejeitada pela SEFAZ" inteira, o motivo no title', () => {
  for (const largura of [360, 390, 414, 1024, 1440]) {
    it(`${largura}px — nada passa da tela, nada se cruza, a manifestação inteira e o motivo no title`, async () => {
      const p = await abrir({ largura, toque: largura < 640 })
      await p.click('[data-aba="arquivadas"]')
      await p.waitForSelector('[data-arquivada="LONGA"]')
      expect(await passaDaTela(p)).toEqual([])
      const r = await nadaSeCruza(p)
      expect(r, JSON.stringify(r.slice(0, 6))).toEqual([])
      const selo = await p.$eval('[data-arquivada="LONGA"] [data-selo-manifestacao]', (e) => ({ title: e.getAttribute('title'), texto: (e as HTMLElement).innerText.trim(), cortou: e.scrollWidth > e.clientWidth + 1 }))
      expect(selo.title).toBe(`desconhecimento · rejeitada: ${SELO_LONGO.replace(/^Rejeicao:\s*/, '')}`)
      expect(selo.texto).toBe('desconhecimento rejeitada pela SEFAZ')
      expect(selo.cortou).toBe(false)
      // a nota cancelada ou negada: o motivo novo com o dia da 1ª rejeição
      expect(await p.$eval('[data-arquivada="CANCNEG"] [data-selo-motivo]', (e) => (e as HTMLElement).innerText.trim())).toBe('cancelada ou negada · 16/12')
      // C4 — o instante 23/12 00:12 UTC é 22/12 21:12 no Brasil
      expect(await p.$eval('[data-arquivada="LONGA"] .wn small', (e) => (e as HTMLElement).innerText)).toContain('arquivada 22/12') // v4 (R246): dd/mm, como a lei; o fuso segue provado (23/12 00:12 UTC = 22/12)
      await p.close()
    }, 60_000)
  }
})

// ⭐ v4 · parte 2 — R232 ①: o "ver" mora na PÍLULA do topo (o cartão SEFAZ saiu); segue valendo: aberto, nada passa da tela
describe('C2 + R232 — o "ver" da SEFAZ a 390 (a pílula do topo): aberto, nada passa da tela', () => {
  for (const largura of [360, 390, 414]) {
    it(`${largura}px — aberto, nada passa da tela`, async () => {
      const p = await abrir({ largura, toque: true })
      await p.click('[data-testid="pilula-sefaz"]')
      await p.waitForSelector('[data-testid="sefaz-ver"]')
      expect(await passaDaTela(p)).toEqual([])
      await p.close()
    }, 60_000)
  }
})

describe('C3 — o plural do botão travado', () => {
  const f = (semItem: number) => faltasDaNota({ semItem, perguntasDeEmbalagem: 0, geraConta: false, categoriaOk: true, semDuplicataNoXml: false, porta: null, parcelasComData: true, parcelasFecham: true })
  it('1 → "Mapeie o item pra confirmar" · 2 ou mais → "Mapeie os N itens pra confirmar"', () => {
    expect(rotuloDoBotaoTravado(f(1), true)).toBe('Mapeie o item pra confirmar')
    expect(rotuloDoBotaoTravado(f(2), true)).toBe('Mapeie os 2 itens pra confirmar')
    expect(rotuloDoBotaoTravado(f(7), true)).toBe('Mapeie os 7 itens pra confirmar')
    expect(rotuloDoBotaoTravado(f(1), false)).toBe('Sem permissão pra confirmar')
    const lei = readFileSync(join(process.cwd(), 'docs/recebimentos-referencia-v3.html'), 'utf8')
    expect(lei.match(/mapeie-1: "([^"]+)"/)?.[1]).toBe(rotuloDoBotaoTravado(f(1), true))
    expect(lei.match(/mapeie-n: "([^"]+)"/)?.[1]!.replace('N', '2')).toBe(rotuloDoBotaoTravado(f(2), true))
  })
})

describe('C4 — instante no fuso da empresa; data sem hora não converte (2 lados)', () => {
  it('instante 23/12 00:12 UTC → 22/12 · vencimento 23/12 → 23/12', () => {
    expect(ddmmBR('2026-12-23T00:12:00.000Z')).toBe('22/12')
    expect(ddmmaaaaBR('2026-12-23T00:12:00.000Z')).toBe('22/12/2026')
    expect(ddmm('2026-12-23')).toBe('23/12')
    expect(ddmmaaaa('2026-12-23T00:00:00.000Z')).toBe('23/12/2026') // dVenc gravado à meia-noite UTC: continua 23
  })
})
