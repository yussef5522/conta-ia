/**
 * ⭐⭐⭐ R189 ESTENDIDA (13/12/2026) — A BUSCA NÃO PULA em /transacoes e /clientes (a mesma lei de /contas-a-pagar).
 *
 * A causa (medida, não achada):
 *   /transacoes — `page.tsx` trocava a LISTA pelas 4 barras de esqueleto em toda releitura (`loading ? … : …`): a
 *     página encolhia e a rolagem pulava a cada busca, filtro e página; o efeito da URL fazia `router.replace` (uma
 *     navegação + uma ida ao servidor por pausa); o Esc global DESFOCAVA o campo em vez de limpar; e a seleção em
 *     massa atravessava busca/filtro/página — "Confirmar"/"Ignorar" agiam em linhas fora da tela.
 *   /clientes — a lista virava "Carregando…" a cada busca (mesmo encolhimento); `router.replace` no mount; a busca
 *     não entrava na URL; sem Esc/✕.
 *
 * ⛔ REGRA 3: não é grep. A PÁGINA REAL roda num Chromium (harness `__tests__/_harness/pagina-no-chromium.ts`, CSS
 * real do app); o roteador é um dublê que CONTA navegações e a rede um servidor falso que CONTA leituras.
 * Os seletores são os que existem no código ANTIGO e no novo (placeholder, aria-label) — o vermelho contra o defeito
 * (REGRA 11) é pelo motivo certo, nunca por "testid não achado".
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium, type Browser, type Page } from 'playwright'
import { empacotarPagina, compilarCssDoApp, htmlDaPagina } from '../_harness/pagina-no-chromium'
import { podarConjunto } from '@/lib/contas-pagar/selecao-na-vista'

const BASE = 'http://tela.test'
const EMP = 'emp-r189x'

const CONTA = {
  id: 'ba1', name: 'Banco R189', bankName: 'Teste', balance: 0, accountType: 'CHECKING', companyId: EMP,
  company: { name: 'Empresa R189', tradeName: null },
}
/** 120 transações (3 páginas de 50), 11 "PIZZA" — todas na 1ª página */
const TX = Array.from({ length: 120 }, (_, i) => ({
  id: `t${String(i).padStart(3, '0')}`,
  description: i < 11 ? `PIZZA FORNECEDOR ${i}` : `LANCAMENTO COMUM ${i}`,
  amount: 100 + i, type: 'DEBIT', date: '2026-12-01T12:00:00.000Z', status: 'PENDING', origin: 'OFX', notes: null,
  categoryId: null, bankAccountId: 'ba1', category: null, bankAccount: CONTA,
  classificationSource: null, aiConfidence: null, classifiedByRule: null,
  lifecycle: 'OPEN', isInternalTransfer: false, transferGroupId: null, bridge: null, selo: null,
}))
/** 60 clientes, 7 "PADARIA" */
const CLI = Array.from({ length: 60 }, (_, i) => ({
  id: `k${i}`, razaoSocial: i < 7 ? `PADARIA ${i} LTDA` : `CLIENTE COMUM ${i} LTDA`, nomeFantasia: null,
  cnpj: '11222333000181', cpf: null, email: null, phone: null, isActive: true, _count: { transactions: i },
}))
const casa = (q: string | null) => (d: string) => !q || d.toLowerCase().includes(q.toLowerCase())

const BUSCA = {
  transacoes: 'input[placeholder^="Ex: NETFLIX"]',
  clientes: 'input[placeholder="Buscar por razão social"]',
} as const
type Tela = keyof typeof BUSCA

let dir = ''
let css = ''
const js: Record<Tela, string> = { transacoes: '', clientes: '' }
let browser: Browser

interface Sessao { page: Page; leituras: URL[]; lote: unknown[]; erros: string[] }

async function abrir(tela: Tela): Promise<Sessao> {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  const leituras: URL[] = []
  const lote: unknown[] = []
  const erros: string[] = []
  page.on('pageerror', (e) => erros.push(String(e)))
  await page.route('**/*', async (route) => {
    const req = route.request()
    const u = new URL(req.url())
    if (u.pathname === `/${tela}`) return route.fulfill({ contentType: 'text/html', body: htmlDaPagina('pagina.js') })
    if (u.pathname === '/pagina.js') return route.fulfill({ contentType: 'application/javascript', body: js[tela] })
    if (u.pathname === '/app.css') return route.fulfill({ contentType: 'text/css', body: css })
    if (!u.pathname.startsWith('/api/')) return route.fulfill({ status: 404, body: '' })
    const json = (b: unknown) => route.fulfill({ contentType: 'application/json', body: JSON.stringify(b) })
    const q = u.searchParams.get('q')
    if (u.pathname === '/api/transacoes') {
      leituras.push(u)
      const page_ = Number(u.searchParams.get('page') ?? 1)
      const min = u.searchParams.get('valorMin')
      const todas = TX.filter((t) => casa(q)(t.description) && (min === null || t.amount >= Number(min)))
      return json({
        transacoes: todas.slice((page_ - 1) * 50, page_ * 50),
        paginacao: { total: todas.length, page: page_, limit: 50, totalPages: Math.max(1, Math.ceil(todas.length / 50)) },
        transferPartners: {},
      })
    }
    if (u.pathname === '/api/transacoes/lote/status') { lote.push(req.postDataJSON()); return json({ atualizadas: 0, naoEncontradas: 0 }) }
    if (u.pathname === '/api/contas-bancarias') return json({ contas: [CONTA] })
    if (u.pathname === `/api/empresas/${EMP}/categorias`) return json({ categorias: [] })
    if (u.pathname === '/api/empresas') return json({ empresas: [{ id: EMP, name: 'Empresa R189', tradeName: null }] })
    if (u.pathname === `/api/empresas/${EMP}/clientes`) {
      leituras.push(u)
      return json({ customers: CLI.filter((c) => casa(q)(c.razaoSocial)) })
    }
    return route.fulfill({ status: 503, contentType: 'application/json', body: '{"erro":"fora do teste"}' })
  })
  await page.goto(`${BASE}/${tela}?empresaId=${EMP}`)
  await page.waitForSelector(BUSCA[tela])
  await expect.poll(() => linhas(page, tela)).toBeGreaterThan(10)
  await page.waitForTimeout(400)
  return { page, leituras, lote, erros }
}

/** linhas desenhadas: /transacoes = os checkboxes de linha; /clientes = os botões Desativar */
const linhas = (p: Page, tela: Tela) => p.evaluate((t) => t === 'transacoes'
  ? document.querySelectorAll('[role="checkbox"][aria-label^="Selecionar "]:not([aria-label="Selecionar todas da página"])').length
  : [...document.querySelectorAll('button')].filter((b) => b.textContent?.trim() === 'Desativar').length, tela)
const scrollY = (p: Page) => p.evaluate(() => Math.round(window.scrollY))
const focoNaBusca = (p: Page, tela: Tela) => p.evaluate((sel) => document.activeElement === document.querySelector(sel), BUSCA[tela])
const navegacoes = (p: Page) => p.evaluate(() => (window as unknown as { __nav: unknown[] }).__nav.length)
const valorDaBusca = (p: Page, tela: Tela) => p.locator(BUSCA[tela]).inputValue()

async function descerAteABusca(p: Page, tela: Tela) {
  await p.evaluate((sel) => document.querySelector<HTMLElement>(sel)!.scrollIntoView({ block: 'start' }), BUSCA[tela])
  await p.waitForTimeout(100)
  expect(await scrollY(p)).toBeGreaterThan(50)
}

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'r189x-'))
  ;[js.transacoes, js.clientes, css] = await Promise.all([
    empacotarPagina(dir, 'transacoes'), empacotarPagina(dir, 'clientes'), compilarCssDoApp(),
  ])
  browser = await chromium.launch()
}, 180_000)
afterAll(async () => {
  await browser?.close()
  if (dir) rmSync(dir, { recursive: true, force: true })
})

describe('⭐ R189 ⑤ — a poda por conjunto (a regra pura)', () => {
  it('seleção ∩ vista; nada saiu → o MESMO Set', () => {
    expect([...podarConjunto(new Set(['a', 'b', 'c']), new Set(['a', 'c', 'x']))]).toEqual(['a', 'c'])
    const igual = new Set(['a'])
    expect(podarConjunto(igual, new Set(['a', 'b']))).toBe(igual)
  })
})

for (const [tela, termo, esperadas] of [['transacoes', 'pizza', 11], ['clientes', 'padaria', 7]] as const) {
  describe(`⭐ R189 ①②③ — /${tela}: digitar não pula`, () => {
    it('rolagem igual, foco no campo, ZERO navegação, UMA leitura depois da pausa, URL com ?q=', async () => {
      const { page, leituras, erros } = await abrir(tela)
      await descerAteABusca(page, tela)
      const antes = await scrollY(page)
      const lidas = leituras.length
      await page.locator(BUSCA[tela]).focus()
      await page.keyboard.type(termo, { delay: 60 })
      expect(await scrollY(page)).toBe(antes)
      expect(await focoNaBusca(page, tela)).toBe(true)
      await page.waitForTimeout(900)

      expect(await scrollY(page)).toBe(antes)
      expect(await focoNaBusca(page, tela)).toBe(true)
      expect(await navegacoes(page)).toBe(0)
      const depois = leituras.slice(lidas)
      expect(depois.map((u) => u.searchParams.get('q'))).toEqual([termo])
      expect(new URL(page.url()).searchParams.get('q')).toBe(termo)
      expect(new URL(page.url()).searchParams.get('empresaId')).toBe(EMP)
      expect(await linhas(page, tela)).toBe(esperadas)
      expect(erros).toEqual([])
      await page.close()
    }, 60_000)

    it('Esc e ✕ limpam a busca sem rolar, sem tirar o foco e sem navegar', async () => {
      const { page } = await abrir(tela)
      await descerAteABusca(page, tela)
      const antes = await scrollY(page)
      await page.locator(BUSCA[tela]).focus()
      await page.keyboard.type(termo)
      await page.waitForTimeout(600)
      await page.keyboard.press('Escape')
      expect(await valorDaBusca(page, tela)).toBe('')
      expect(await focoNaBusca(page, tela)).toBe(true)
      await page.waitForTimeout(600)
      expect(await scrollY(page)).toBe(antes)
      expect(new URL(page.url()).searchParams.get('q')).toBeNull()

      await page.keyboard.type(termo)
      await page.waitForTimeout(600)
      // o ✕ pelo DOM (o click do Playwright rola até o alvo e mascararia o salto)
      await page.evaluate(() => {
        const b = document.querySelector<HTMLElement>('button[aria-label="Limpar busca"]')!
        b.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))
        b.click()
      })
      expect(await valorDaBusca(page, tela)).toBe('')
      expect(await focoNaBusca(page, tela)).toBe(true)
      await page.waitForTimeout(600)
      expect(await scrollY(page)).toBe(antes)
      expect(await linhas(page, tela)).toBeGreaterThan(esperadas)
      expect(await navegacoes(page)).toBe(0)
      await page.close()
    }, 60_000)
  })
}

describe('⭐ R189 ④ — /transacoes: trocar filtro ou página não joga pro topo', () => {
  it('filtro de valor (R$ De) e a página 2: rolagem igual, zero navegação, URL acompanha', async () => {
    const { page } = await abrir('transacoes')
    await descerAteABusca(page, 'transacoes')
    const antes = await scrollY(page)
    await page.locator('input[placeholder="0,00"]').focus()
    await page.keyboard.type('150')
    await page.waitForTimeout(900)
    expect(await scrollY(page)).toBe(antes)
    expect(new URL(page.url()).searchParams.get('valorMin')).toBe('150')
    expect(await navegacoes(page)).toBe(0)

    // a página seguinte: o botão ">" ao pé da lista, clicado onde ele está (rolagem medida a partir dali)
    await page.evaluate(() => { document.querySelector('[class*="justify-between"] .lucide-chevron-right')!.closest('button')!.scrollIntoView({ block: 'center' }) })
    await page.waitForTimeout(100)
    const noPe = await scrollY(page)
    await page.evaluate(() => { document.querySelector('[class*="justify-between"] .lucide-chevron-right')!.closest('button')!.click() })
    await page.waitForTimeout(700)
    expect(new URL(page.url()).searchParams.get('page')).toBe('2')
    expect(await scrollY(page)).toBeGreaterThan(noPe - 60) // o pé da lista não volta pro topo
    expect(await navegacoes(page)).toBe(0)
    await page.close()
  }, 60_000)
})

describe('⭐ R189 ⑤ — /transacoes: a ação em massa nunca atinge linha invisível', () => {
  async function marcarPagina(page: Page) {
    await page.evaluate(() => document.querySelector<HTMLElement>('[aria-label="Selecionar todas da página"]')!.click())
    await expect.poll(() => page.locator('.sticky').first().innerText()).toContain('50 selecionadas')
  }

  it('marcar a página (50) → buscar "pizza" → a barra conta 11 e o "Ignorar" manda SÓ as 11 visíveis', async () => {
    const { page, lote } = await abrir('transacoes')
    await marcarPagina(page)
    await page.locator(BUSCA.transacoes).focus()
    await page.keyboard.type('pizza')
    await expect.poll(() => linhas(page, 'transacoes')).toBe(11)
    await expect.poll(() => page.locator('.sticky').first().innerText()).toContain('11 selecionadas')
    await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.sticky button')].find((b) => b.textContent?.trim() === 'Ignorar')!.click())
    await expect.poll(() => page.evaluate(() => document.querySelector('[role="alertdialog"]')?.textContent ?? 'SEM DIALOGO')).toContain('(11 transa')
    await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('[role="alertdialog"] button')].find((b) => b.textContent?.trim() === 'Confirmar')!.click())
    await expect.poll(() => lote.length).toBe(1)
    const ids = (lote[0] as { transactionIds: string[] }).transactionIds
    expect(ids.sort()).toEqual(TX.slice(0, 11).map((t) => t.id).sort())
    await page.close()
  }, 60_000)

  it('marcar a página 1 → ir pra página 2: a seleção da página que saiu da tela cai a zero (a barra some)', async () => {
    const { page } = await abrir('transacoes')
    await marcarPagina(page)
    await page.evaluate(() => { document.querySelector('[class*="justify-between"] .lucide-chevron-right')!.closest('button')!.click() })
    await expect.poll(() => page.evaluate(() => document.querySelector('[role="checkbox"][aria-label^="Selecionar LANCAMENTO COMUM 50"]') !== null)).toBe(true)
    await page.waitForTimeout(300)
    expect(await page.evaluate(() => document.querySelector('[aria-label="Limpar seleção"]'))).toBeNull()
    await page.close()
  }, 60_000)
})
