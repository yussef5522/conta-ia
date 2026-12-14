/**
 * ⭐⭐⭐ RECEBIMENTOS v3 — A FILA NA TELA REAL (lei docs/recebimentos-referencia-v3.html · R178 R183 R186 R187 R188 R189).
 *
 * ⛔ REGRA 3: não é grep. A PÁGINA REAL roda num Chromium (harness `__tests__/_harness/pagina-no-chromium.ts`, CSS real
 * do app), servida pela FILA REAL de 13/12 (23 notas — `_fila-real.ts`). O roteador é um dublê que CONTA navegações.
 * Com `RECEBIMENTOS_PNG_DIR` no ambiente, grava os screenshots (claro e escuro) pro relatório.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium, type Browser, type Page } from 'playwright'
import { empacotarPagina, compilarCssDoApp, htmlDaPagina } from '../_harness/pagina-no-chromium'
import { filaReal } from './_fila-real'

const BASE = 'http://tela.test'
const EMP = 'emp-rcb'
const ROTA = `/empresas/${EMP}/estoque/recebimentos`
let dir = ''
let css = ''
let js = ''
let browser: Browser

async function abrir(opts: { dark?: boolean; largura?: number } = {}): Promise<Page> {
  const page = await browser.newPage({ viewport: { width: opts.largura ?? 1280, height: 900 } })
  const erros: string[] = []
  page.on('pageerror', (e) => erros.push(String(e)))
  await page.route('**/*', async (route) => {
    const u = new URL(route.request().url())
    const json = (b: unknown) => route.fulfill({ contentType: 'application/json', body: JSON.stringify(b) })
    if (u.pathname === ROTA) return route.fulfill({ contentType: 'text/html', body: htmlDaPagina('pagina.js').replace('<script>window.__nav=[]</script>', `<script>window.__nav=[];window.__params={id:'${EMP}'};${opts.dark ? "document.documentElement.classList.add('dark')" : ''}</script>`) })
    if (u.pathname === '/pagina.js') return route.fulfill({ contentType: 'application/javascript', body: js })
    if (u.pathname === '/app.css') return route.fulfill({ contentType: 'text/css', body: css })
    if (u.pathname === `/api/empresas/${EMP}/estoque/recebimentos`) return json({ recebimentos: filaReal() })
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
const ids = (p: Page) => p.$$eval('[data-testid="lista-da-fila"] [data-linha]', (els) => els.map((e) => e.getAttribute('data-linha')))
const contador = (p: Page, aba: string) => p.$eval(`[data-aba="${aba}"] .n`, (e) => Number(e.textContent))

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'rcb-'))
  js = await empacotarPagina(dir, 'empresas/[id]/estoque/recebimentos')
  css = await compilarCssDoApp()
  browser = await chromium.launch()
}, 120_000)
afterAll(async () => { await browser?.close(); rmSync(dir, { recursive: true, force: true }) })

describe('a fila real de 13/12 na tela', () => {
  it('R186 ③ ordem declarada: PRONTAS primeiro (mais velhas antes), depois ITEM NOVO, depois NÃO É COMPRA com o par colado', async () => {
    const p = await abrir()
    const lista = await ids(p)
    expect(lista[0]).toBe('OESA1') // a pronta mais velha
    const estados = await p.$$eval('[data-linha]', (els) => els.map((e) => e.getAttribute('data-estado')))
    const primeiraNova = estados.indexOf('ITEM_NOVO'), primeiraNao = estados.indexOf('NAO_E_COMPRA')
    expect(estados.slice(0, primeiraNova).every((e) => e === 'PRONTA')).toBe(true)
    expect(primeiraNao).toBeGreaterThan(primeiraNova)
    expect(lista.indexOf('FRIGD')).toBe(lista.indexOf('FRIGV') + 1) // o par anda junto
    await p.close()
  })

  it('contadores vivos: fila 23 · não é compra 5 (3 devoluções + 2 vendas que elas anulam) · pra depois 0', async () => {
    const p = await abrir()
    expect(await contador(p, 'fila')).toBe(23)
    expect(await contador(p, 'nao')).toBe(5)
    expect(await contador(p, 'depois')).toBe(0)
    expect((await contador(p, 'prontas')) + (await contador(p, 'novo')) + (await contador(p, 'nao'))).toBe(23)
    await p.close()
  })

  it('R183 o chip de prazo SÓ com ≤ 30 dias: aparece na PLAST (18 dias, até 31/12) e em nenhuma outra', async () => {
    const p = await abrir()
    const chips = await p.$$eval('[data-testid="chip-prazo"]', (els) => els.map((e) => [e.closest('[data-linha]')?.getAttribute('data-linha'), e.textContent]))
    expect(chips).toEqual([['PLAST', 'SEFAZ até 31/12 · 18d']])
    await p.close()
  })

  it('R178/R187 selos da nota + a PERGUNTA NO TOPO com os 3 pares (Frigorífico provável · SPAL provado · Oderich já recebida)', async () => {
    const p = await abrir()
    const selosOderich = await p.$eval('[data-linha="ODERICH"] .pr', (e) => e.textContent)
    expect(selosOderich).toContain('devolução · CFOP 1202')
    expect(selosOderich).toContain('par provado · a compra já foi recebida')
    expect(await p.$eval('[data-linha="OESA1"] .pr', (e) => e.textContent)).toContain('remessa 5949')
    const topo = await p.$('[data-pergunta-do-sistema="pergunta-par-da-nota"]')
    expect(topo).not.toBeNull()
    expect(await p.$eval('[data-testid="contador-da-pergunta"]', (e) => e.textContent)).toBe('3 pares esperando tua decisão')
    // a pergunta vem ANTES da fila (lei da pergunta no topo)
    const ordem = await p.evaluate(() => { const a = document.querySelector('[data-pergunta-do-sistema]')!, b = document.querySelector('[data-testid="fila"]')!; return a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING })
    expect(ordem).toBeTruthy()
    // a Oderich não tem "arquivar": só ver a proposta (decisão do dono, 13/12)
    expect(await p.$('[data-arquivar-par="ODERICH"]')).toBeNull()
    expect(await p.$('[data-arquivar-par="FRIGD"]')).not.toBeNull()
    await p.close()
  })

  it('R189 a busca não pula: filtra 250 ms depois, foco fica no campo, URL sem navegar, a lista não encolhe', async () => {
    const p = await abrir()
    const campo = p.locator('input[aria-label="buscar na fila"]')
    await p.evaluate(() => window.scrollTo(0, 260))
    const y0 = await p.evaluate(() => Math.round(window.scrollY))
    const h0 = await p.$eval('[data-testid="lista-da-fila"]', (e) => e.getBoundingClientRect().height)
    await campo.focus()
    await campo.pressSequentially('oesa', { delay: 40 })
    expect(await ids(p)).toHaveLength(23) // ainda não filtrou (a pausa é depois da ÚLTIMA tecla)
    await p.waitForTimeout(400)
    expect(await ids(p)).toEqual(['OESA1', 'OESA2', 'OESA3', 'OESA4', 'OESA5'])
    expect(await p.evaluate(() => document.activeElement?.getAttribute('aria-label'))).toBe('buscar na fila')
    expect(await p.evaluate(() => Math.round(window.scrollY))).toBe(y0)
    expect(await p.$eval('[data-testid="lista-da-fila"]', (e) => e.getBoundingClientRect().height)).toBeGreaterThanOrEqual(h0 - 1)
    expect(await p.evaluate(() => new URL(window.location.href).searchParams.get('q'))).toBe('oesa')
    expect(await p.evaluate(() => (window as unknown as { __nav: unknown[] }).__nav.length)).toBe(0)
    await p.close()
  })

  it('R186 ② teclado: J desce o foco (visível), K sobe', async () => {
    const p = await abrir()
    await p.keyboard.press('j'); await p.keyboard.press('j')
    expect(await p.$eval('.row.foco', (e) => e.getAttribute('data-linha'))).toBe((await ids(p))[2])
    await p.keyboard.press('k')
    expect(await p.$eval('.row.foco', (e) => e.getAttribute('data-linha'))).toBe((await ids(p))[1])
    await p.close()
  })

  it('R188 a pele: sem rolagem horizontal a 1280px · nenhum peso acima de 700 · tokens nos DOIS temas', async () => {
    const claro = await abrir()
    expect(await claro.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1280)
    const pesos = await claro.evaluate(() => [...document.querySelectorAll('[data-tela="recebimentos"] *')].map((e) => Number(getComputedStyle(e).fontWeight)))
    expect(Math.max(...pesos)).toBeLessThanOrEqual(700)
    const fundoClaro = await claro.$eval('[data-testid="fila"]', (e) => getComputedStyle(e).backgroundColor)
    if (process.env.RECEBIMENTOS_PNG_DIR) await claro.screenshot({ path: join(process.env.RECEBIMENTOS_PNG_DIR, 'fila-claro.png'), fullPage: true })
    await claro.close()
    const escuro = await abrir({ dark: true })
    const fundoEscuro = await escuro.$eval('[data-testid="fila"]', (e) => getComputedStyle(e).backgroundColor)
    expect(fundoClaro).toBe('rgb(255, 255, 255)') // --sf claro da lei
    expect(fundoEscuro).toBe('rgb(20, 24, 39)') // --sf escuro da lei (#141827)
    if (process.env.RECEBIMENTOS_PNG_DIR) await escuro.screenshot({ path: join(process.env.RECEBIMENTOS_PNG_DIR, 'fila-escuro.png'), fullPage: true })
    await escuro.close()
  })

  it('Parte 7.1 — RECEBIDAS é a MESMA lista densa (busca por fornecedor, chave ou NF) e ARQUIVADAS mostra a hora real da manifestação', async () => {
    const p = await abrir()
    await p.click('[data-aba="recebidas"]')
    expect(await p.$$eval('[data-recebida]', (els) => els.length)).toBe(2)
    expect(await p.$eval('[data-recebida="R1"] a', (e) => e.getAttribute('href'))).toBe('/empresas/emp-rcb/estoque/recibos/c1')
    if (process.env.RECEBIMENTOS_PNG_DIR) await p.screenshot({ path: join(process.env.RECEBIMENTOS_PNG_DIR, 'recebidas-claro.png'), fullPage: false })
    await p.click('[data-aba="arquivadas"]')
    expect(await p.$eval('[data-arquivada="A3"]', (e) => e.textContent)).toContain('operação não realizada · sai às 00:15')
    expect(await p.$eval('[data-arquivada="A1"]', (e) => e.textContent)).toContain('prazo SEFAZ vencido há 14d')
    if (process.env.RECEBIMENTOS_PNG_DIR) await p.screenshot({ path: join(process.env.RECEBIMENTOS_PNG_DIR, 'arquivadas-claro.png'), fullPage: false })
    await p.close()
  })
})
