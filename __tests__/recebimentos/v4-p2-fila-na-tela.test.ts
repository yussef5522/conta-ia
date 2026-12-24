/**
 * ⭐⭐⭐ RECEBIMENTOS v4 · PARTE 2 — A FILA E O PAINEL NA TELA REAL (lei docs/recebimentos-referencia-v4.html · R231–R237).
 *
 * ⛔ REGRA 3: a PÁGINA REAL num Chromium (harness `pagina-no-chromium`, CSS real), servida pela fila real de 13/12
 * (`_fila-real.ts`). Os gestos se provam pelo CORPO que sai (o POST de cada nota), nunca pelo botão.
 *   R233 o herói = prontas + item novo + a caminho, barra NA PROPORÇÃO · R234 ① as barras na MESMA régua (o maior = 100%)
 *   R234 o clique no painel filtra a mesa e desliga no 2º clique · R235 ⑤ a URL guarda tudo e o F5 devolve a mesma mesa
 *   R237 o LOTE: ☐ na linha/grupo/cabeçalho · quantas · quanto · gestos pela rota de UMA nota, nota por nota · a que
 *   falha fica marcada e diz por quê · "recusar" confirma com quantas e quanto · ⛔ NENHUM gesto recebe nota
 *   R236 ④ ↵ SEMPRE abre a nota · R245 ② J K X /
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium, type Browser, type Page } from 'playwright'
import { empacotarPagina, compilarCssDoApp, htmlDaPagina } from '../_harness/pagina-no-chromium'
import { filaReal } from './_fila-real'

const BASE = 'http://tela.test'
const EMP = 'emp-rcb4'
const ROTA = `/empresas/${EMP}/estoque/recebimentos`
let dir = '', css = '', js = ''
let browser: Browser
let posts: Array<{ path: string; body: Record<string, unknown> }> = []

/** `falha`: o id que a rota recusa (a outra nota do lote passa) — o gesto do lote não pode parar nem esconder */
async function abrir(opts: { largura?: number; query?: string; falha?: string; calmo?: boolean } = {}): Promise<Page> {
  posts = []
  const page = await browser.newPage({ viewport: { width: opts.largura ?? 1280, height: 900 }, ...(opts.calmo ? { reducedMotion: 'reduce' as const } : {}) })
  const erros: string[] = []
  page.on('pageerror', (e) => erros.push(String(e)))
  await page.route('**/*', async (route) => {
    const u = new URL(route.request().url())
    const json = (b: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(b) })
    if (u.pathname === ROTA) return route.fulfill({ contentType: 'text/html', body: htmlDaPagina('pagina.js').replace('<script>window.__nav=[]</script>', `<script>window.__nav=[];window.__params={id:'${EMP}'};</script>`) })
    if (u.pathname === '/pagina.js') return route.fulfill({ contentType: 'application/javascript', body: js })
    if (u.pathname === '/app.css') return route.fulfill({ contentType: 'text/css', body: css })
    if (route.request().method() === 'POST') {
      posts.push({ path: u.pathname, body: JSON.parse(route.request().postData() ?? '{}') })
      if (opts.falha && u.pathname.includes(`/${opts.falha}/`)) return json({ erro: 'A nota não está mais na fila.' }, 409)
      return json({ ok: true })
    }
    if (u.pathname === `/api/empresas/${EMP}/estoque/recebimentos`) return json({ recebimentos: filaReal('2026-12-13') })
    if (u.pathname.endsWith('/vencimento')) return json({ semData: [] })
    if (u.pathname.endsWith('/notas-sem-vencimento')) return json({ notas: [] })
    return route.fulfill({ status: 503, contentType: 'application/json', body: '{"erro":"fora do teste"}' })
  })
  await page.goto(`${BASE}${ROTA}${opts.query ?? ''}`)
  await page.waitForSelector('[data-testid="lista-da-fila"] [data-linha]')
  await page.waitForTimeout(900)
  expect(erros).toEqual([])
  return page
}
const ids = (p: Page) => p.$$eval('[data-testid="lista-da-fila"] [data-linha]', (els) => els.map((e) => e.getAttribute('data-linha')))
const cent = (s: string) => Math.round(Number(s.replace(/[^\d,]/g, '').replace(',', '.')) * 100)

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'rcb4-'))
  js = await empacotarPagina(dir, 'empresas/[id]/estoque/recebimentos')
  css = await compilarCssDoApp()
  browser = await chromium.launch()
}, 120_000)
afterAll(async () => { await browser?.close(); rmSync(dir, { recursive: true, force: true }) })

describe('R233 · R234 — os números e as barras', () => {
  it('o herói = prontas + item novo + a caminho (pra depois não soma) e os 3 segmentos somam 100% NA PROPORÇÃO', async () => {
    const p = await abrir()
    const h = await p.$eval('[data-card="fila"]', (e) => ({ v: Number(e.getAttribute('data-v')), seg: e.querySelector('.seg')!.getAttribute('data-seg')!.split('|').map(Number), w: [...e.querySelectorAll('.seg i')].map((i) => parseFloat((i as HTMLElement).style.width)) }))
    const grupos = await p.$$eval('[data-grupo]', (els) => Object.fromEntries(els.map((e) => [e.getAttribute('data-grupo'), Number(e.getAttribute('data-v'))])))
    expect(Math.round(h.v * 100)).toBe(Math.round((grupos.prontas + grupos.novo + grupos.caminho) * 100))
    expect(h.seg.map((x) => Math.round(x * 100))).toEqual([grupos.prontas, grupos.novo, grupos.caminho].map((x) => Math.round(x * 100)))
    h.w.forEach((w, i) => expect(Math.abs(w - (h.seg[i] / h.v) * 100)).toBeLessThan(0.02))
    expect(Math.abs(h.w.reduce((t, x) => t + x, 0) - 100)).toBeLessThan(0.03)
    await p.close()
  })

  it('R234 ① as barras do gráfico: altura = valor do dia ÷ a MAIOR barra do mês, nas duas séries; zero = sem barra', async () => {
    const p = await abrir()
    const dias = await p.$$eval('[data-zona="dia"] button.dia', (els) => els.map((e) => ({ c: Number(e.getAttribute('data-c')), r: Number(e.getAttribute('data-r')), hc: parseFloat((e.querySelector('.b.c') as HTMLElement).style.height), hr: parseFloat((e.querySelector('.b.r') as HTMLElement).style.height) })))
    expect(dias).toHaveLength(13) // 01 a 13/12: dia futuro não se desenha
    const teto = Math.max(...dias.map((d) => Math.max(d.c, d.r)))
    for (const d of dias) {
      const alt = (v: number) => (v === 0 ? 0 : Math.max(1.2, (v / teto) * 100))
      expect(Math.abs(d.hc - alt(d.c)), JSON.stringify(d)).toBeLessThan(0.01)
      expect(Math.abs(d.hr - alt(d.r)), JSON.stringify(d)).toBeLessThan(0.01)
    }
    // os 3 dias sem download levam a textura e o rótulo
    expect(await p.$$eval('[data-zona="dia"] .dia.sd', (els) => els.map((e) => e.getAttribute('data-dia')))).toEqual(['2026-12-07', '2026-12-08', '2026-12-09'])
    expect(await p.$eval('[data-buraco]', (e) => e.getAttribute('data-buraco'))).toBe('07-09')
    await p.close()
  })
})

describe('R234 · R235 ⑤ — o painel filtra a mesa (liga/desliga) e a URL guarda tudo', () => {
  it('o balde "vencido" mostra só a nota do boleto vencido; o 2º clique desliga; o F5 devolve a mesma mesa', async () => {
    const p = await abrir()
    const todas = (await ids(p)).length
    await p.click('[data-boleto="vencido"]')
    expect(await ids(p)).toEqual(['SALVADOR'])
    expect(await p.evaluate(() => new URL(location.href).searchParams.get('b'))).toBe('vencido')
    await p.click('[data-boleto="vencido"]')
    expect((await ids(p)).length).toBe(todas)
    await p.click('[data-espera="mais de 30 dias"]')
    const mais30 = await ids(p)
    expect(mais30.length).toBeGreaterThan(0)
    const url = await p.evaluate(() => location.search)
    await p.close()
    const q = await abrir({ query: url })
    expect(await ids(q)).toEqual(mais30)
    expect(await q.$eval('[data-espera="mais de 30 dias"]', (e) => e.getAttribute('aria-pressed'))).toBe('true')
    await q.close()
  })
})

describe('R237 — o LOTE', () => {
  it('☐ do grupo marca as 10 prontas: a barra diz quantas e quanto; os gestos são pra depois · recusar · exportar · limpar; NENHUM recebe', async () => {
    const p = await abrir()
    await p.click('[data-grupo="prontas"] [data-inv="X6a"]')
    const marcadas = await p.$$eval('.crow.pick', (els) => els.map((e) => Number(e.getAttribute('data-v'))))
    expect(marcadas).toHaveLength(10)
    const lote = await p.$eval('[data-testid="lote"]', (e) => (e as HTMLElement).innerText.replace(/\s+/g, ' ').trim())
    const soma = marcadas.reduce((t, v) => t + Math.round(v * 100), 0)
    expect(lote.startsWith('10 notas · R$ ')).toBe(true)
    expect(cent(lote.split(' · ')[1])).toBe(soma)
    expect(await p.$$eval('[data-testid="lote"] button', (els) => els.map((e) => (e as HTMLElement).innerText.trim()))).toEqual(['pra depois', 'recusar', 'exportar', 'limpar'])
    expect(lote).not.toMatch(/receb/i)
    expect(await p.$eval('[data-tela="recebimentos"]', (e) => e.hasAttribute('data-selecao'))).toBe(true)
    await p.click('[data-inv="LT6"]')
    expect(await p.$$eval('.crow.pick', (els) => els.length)).toBe(0)
    expect(posts).toEqual([])
    await p.close()
  })

  it('"pra depois" chama a rota de UMA nota, nota por nota; a que falha fica marcada com o porquê, a outra passa', async () => {
    const p = await abrir({ falha: 'BBBAG' })
    await p.click('[data-linha="BBBAG"] [data-inv="X6"]')
    await p.click('[data-linha="FOCATTO"] [data-inv="X6"]')
    await p.click('[data-inv="LT3"]')
    await p.waitForSelector('[data-falhou="BBBAG"]')
    expect(posts.map((x) => [x.path.split('/').at(-2), x.path.split('/').at(-1), x.body])).toEqual([
      ['BBBAG', 'adiar', { adiar: true }], ['FOCATTO', 'adiar', { adiar: true }],
    ])
    expect(await p.$eval('[data-falhou="BBBAG"]', (e) => e.textContent)).toBe('A nota não está mais na fila.')
    expect(await p.$$eval('.crow.pick', (els) => els.map((e) => e.getAttribute('data-linha')))).toEqual(['BBBAG'])
    expect(await p.$eval('[data-testid="lote"] .lr', (e) => e.textContent)).toBe('1 pra depois · 1 não (o motivo está na linha)')
    expect(posts.some((x) => /confirmar|receber/.test(x.path))).toBe(false)
    await p.close()
  })

  it('"recusar" em lote pede confirmação com QUANTAS e QUANTO e manda o motivo pra cada nota pela rota de sempre', async () => {
    const p = await abrir()
    await p.click('[data-linha="BBBAG"] [data-inv="X6"]')
    await p.click('[data-linha="FOCATTO"] [data-inv="X6"]')
    await p.click('[data-inv="LT4"]')
    const titulo = await p.$eval('[data-testid="recusar-lote"] b', (e) => e.textContent)
    expect(titulo).toBe('Recusar 2 notas · R$ 2.242,44') // 1.029,00 + 1.213,44
    expect(await p.$eval('[data-confirmar-recusa-lote]', (e) => (e as HTMLButtonElement).disabled)).toBe(true) // sem motivo não recusa
    expect(posts).toEqual([])
    await p.click('[data-motivo="NAO_CHEGOU"]')
    await p.click('[data-confirmar-recusa-lote]')
    await p.waitForSelector('[data-testid="recusar-lote"]', { state: 'detached' })
    expect(posts.map((x) => [x.path.split('/').at(-2), x.path.split('/').at(-1), x.body])).toEqual([
      ['BBBAG', 'recusar', { acao: 'RECUSAR', motivo: 'NAO_CHEGOU' }], ['FOCATTO', 'recusar', { acao: 'RECUSAR', motivo: 'NAO_CHEGOU' }],
    ])
    await p.close()
  })
})

describe('R236 ④ · R245 ② — o teclado', () => {
  it('J anda, X marca a linha em foco, / foca a busca, ↵ ABRE a nota (nunca recebe)', async () => {
    const p = await abrir()
    await p.keyboard.press('j')
    const segunda = (await ids(p))[1]
    expect(await p.$eval('.crow.foco', (e) => e.getAttribute('data-linha'))).toBe(segunda)
    await p.keyboard.press('x')
    expect(await p.$$eval('.crow.pick', (els) => els.map((e) => e.getAttribute('data-linha')))).toEqual([segunda])
    await Promise.all([p.waitForURL(`**/estoque/recebimentos/${segunda}`), p.keyboard.press('Enter')])
    expect(posts).toEqual([])
    await p.close()
    const q = await abrir()
    await q.keyboard.press('/')
    expect(await q.evaluate(() => document.activeElement?.getAttribute('aria-label'))).toBe('buscar')
    await q.close()
  })
})

describe('R245 ③ — o movimento (R158) e o reduced-motion', () => {
  it('com movimento: as barras crescem e os blocos entram; com reduced-motion: nada anima e o número já nasce no destino', async () => {
    const p = await abrir()
    expect(await p.$eval('[data-zona="dia"] .dia .b', (e) => getComputedStyle(e).animationName)).toBe('rc4-capUp')
    expect(await p.$eval('.mesa', (e) => getComputedStyle(e).animationName)).toBe('rc4-capIn')
    await p.close()
    const q = await abrir({ calmo: true })
    expect(await q.$eval('[data-zona="dia"] .dia .b', (e) => getComputedStyle(e).animationName)).toBe('none')
    expect(await q.$eval('.mesa', (e) => getComputedStyle(e).animationName)).toBe('none')
    expect(await q.$eval('[data-card="fila"] .hero .kn, [data-card="fila"] .kn', (e) => (e as HTMLElement).innerText)).toBe('R$ 44.388,81')
    await q.close()
  })
})
