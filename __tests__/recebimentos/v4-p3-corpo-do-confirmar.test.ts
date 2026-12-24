/**
 * ⭐⭐⭐ RECEBIMENTOS v4 · PARTE 3 — 0-D: O CORPO DO CONFIRMAR É O MESMO DE ANTES, PRA OS MESMOS GESTOS (24/12/2026).
 *
 * Ordem do dono: "conferir e pagar seguem IGUAIS a hoje, passo por passo … muda a roupa". A prova é o que a tela MANDA:
 * a página real (Chromium + CSS real) faz os gestos de cada porta do pagamento e o POST do confirmar é capturado. O corpo
 * foi GRAVADO com a tela de ANTES (fcb0403d, a nota aberta v3) em `fixtures/v4-p3-corpo-do-confirmar.json` — esse arquivo
 * é a régua e nunca se regrava pra passar (regravar = `GRAVAR_CORPO=1`, só com a tela antiga).
 *
 * As portas: boletos da nota (todos · 1 desmarcado) · informar o vencimento (1 parcela · 30/60/90) · sem data · cortesia ·
 * o resíduo (409 → "confirmar com o ajuste" reenvia o MESMO gesto com `confirmouResiduo`). Os gestos de linha: mapear um
 * item que existe · criar um novo · "veio assim" · quantidade diferente + motivo · meio · lembrar.
 * Na tela nova o MESMO roteiro roda também a 390 (o celular ganhou as peças: o corpo tem de ser o mesmo) e a sugestão
 * aceita ("usar") tem de mandar o MESMO que escolher na mão (B5).
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { mkdtempSync, rmSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium, type Browser, type Page } from 'playwright'
import { empacotarPagina, compilarCssDoApp, htmlDaPagina } from '../_harness/pagina-no-chromium'

const BASE = 'http://tela.test'
const EMP = 'emp-corpo'
const NOTA = 'nota-corpo'
const GOLDEN = join(__dirname, 'fixtures', 'v4-p3-corpo-do-confirmar.json')
let dir = '', css = '', js = ''
let browser: Browser

const item = (p: Record<string, unknown>) => ({ ncm: '', cfop: '5102', destino: null, uTrib: null, correcaoAnterior: null, sugestaoDeUnidade: null, fatorNota: null, catalogo: [], historicoDeCusto: [], custoConfirmado: null, provaDaNota: null, vUnTrib: null, ...p })
const conf = (UN: Array<Record<string, unknown>>) => [{ unidadeNota: 'UN', fator: 1, estado: 'CONFIRMADA', ultimaConferencia: '2026-12-01', origem: 'CONFERENCIA' }, ...UN]
const ITENS = [
  item({ nfeItemId: 'i-oleo', xProd: 'OLEO SOJA 900ML', cProd: 'O1', uCom: 'UN', qCom: 10, vUnCom: 7.5, vProd: 75, sugestao: { nome: 'OLEO SOJA 900ML', unidade: 'UN', categoria: 'MATERIA_PRIMA' },
    mapeado: { itemId: 'it-oleo', nome: 'OLEO DE SOJA', unidadeControle: 'UN', fatorConversao: 1 }, catalogo: conf([]), historicoDeCusto: [7.4, 7.6, 7.5], custoConfirmado: 7.5 }),
  item({ nfeItemId: 'i-queijo', xProd: 'QUEIJO MUSSARELA KG', cProd: 'Q1', uCom: 'KG', qCom: 4, vUnCom: 30, vProd: 120, sugestao: { nome: 'QUEIJO MUSSARELA KG', unidade: 'KG', categoria: 'MATERIA_PRIMA' },
    mapeado: { itemId: 'it-queijo', nome: 'MUSSARELA', unidadeControle: 'KG', fatorConversao: 1 }, catalogo: [{ unidadeNota: 'KG', fator: 1, estado: 'CONFIRMADA', ultimaConferencia: '2026-12-01', origem: 'CONFERENCIA' }], historicoDeCusto: [30, 31, 29.5], custoConfirmado: 30 }),
  item({ nfeItemId: 'i-ajax', xProd: 'LIMP AJAX FESTA FLORES 1LT', cProd: 'L1', uCom: 'UN', qCom: 2, vUnCom: 10.99, vProd: 21.98, sugestao: { nome: 'LIMP AJAX FESTA FLORES 1LT', unidade: 'UN', categoria: 'LIMPEZA' },
    mapeado: { itemId: 'it-det', nome: 'DETERGENTE YPE', unidadeControle: 'UN', fatorConversao: 1 }, catalogo: conf([]), historicoDeCusto: [3, 3, 3], custoConfirmado: 3 }),
  item({ nfeItemId: 'i-sal', xProd: 'SAL REFINADO CISNE 1KG', cProd: 'S1', cEAN: '7891234567895', uCom: 'KG', qCom: 5, vUnCom: 2, vProd: 10, sugestao: { nome: 'SAL REFINADO CISNE 1KG', unidade: 'KG', categoria: 'MATERIA_PRIMA' }, mapeado: null }),
  item({ nfeItemId: 'i-esp', xProd: 'ESPONJA DUPLA FACE XYZ', cProd: 'E9', uCom: 'UN', qCom: 4, vUnCom: 0.9, vProd: 3.6, sugestao: { nome: 'ESPONJA DUPLA FACE XYZ', unidade: 'UN', categoria: 'LIMPEZA' }, mapeado: null }),
]
const VNF = 230.58
const DUPS = [
  { nDup: '001', valor: 115.29, dVenc: '2027-01-10T00:00:00.000Z', jaEnviada: false },
  { nDup: '002', valor: 115.29, dVenc: '2027-02-10T00:00:00.000Z', jaEnviada: false },
]
const nota = (comBoleto: boolean) => ({
  modoTeste: false, nfeId: NOTA, chave: '43261211222333000144550010000020851000000001', fornecedor: { nome: 'ATACADO TESTE LTDA', cnpj: '11222333000144', uf: 'RS', jaCadastrado: true },
  dataEmissao: '2026-12-19T12:00:00.000Z', valorNota: VNF, temItens: true, renegociada: false, motivoRenegociacao: null, fornecedorNoFinanceiro: true,
  duplicatas: comBoleto ? DUPS : [], duplicatasXml: comBoleto ? DUPS.map(({ jaEnviada: _j, ...d }) => d) : [],
  itens: ITENS,
  pagamentoSugerido: { supplierId: 's1', categoria: { categoryId: 'cat-mp', nome: 'Matéria-Prima - Alimentos', fonte: 'HISTORIA', regraId: null }, meio: { meio: 'pix', fonte: 'HISTORIA' }, jaEscolhida: { categoryId: 'cat-mp', meio: null } },
})
const EXISTENTES = [
  { id: 'it-oleo', nome: 'OLEO DE SOJA', unidadeControle: 'UN', categoria: 'MATERIA_PRIMA', saldo: 3 },
  { id: 'it-sal', nome: 'SAL REFINADO', unidadeControle: 'KG', categoria: 'MATERIA_PRIMA', saldo: 2 },
  { id: 'it-det', nome: 'DETERGENTE YPE', unidadeControle: 'UN', categoria: 'LIMPEZA', saldo: 1 },
  { id: 'it-queijo', nome: 'MUSSARELA', unidadeControle: 'KG', categoria: 'MATERIA_PRIMA', saldo: 9 },
]

async function abrir(comBoleto: boolean, opts: { largura?: number; residuo?: boolean } = {}): Promise<{ page: Page; posts: unknown[] }> {
  const largura = opts.largura ?? 1440
  const page = await browser.newPage({ viewport: { width: largura, height: 900 }, ...(largura < 640 ? { hasTouch: true, isMobile: true } : {}) })
  const posts: unknown[] = []
  const erros: string[] = []
  page.on('pageerror', (e) => erros.push(String(e)))
  const rota = `/empresas/${EMP}/estoque/recebimentos/${NOTA}`
  await page.route('**/*', async (route) => {
    const u = new URL(route.request().url())
    const json = (b: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(b) })
    if (u.pathname === rota) return route.fulfill({ contentType: 'text/html', body: htmlDaPagina('pagina.js').replace('<script>window.__nav=[]</script>', `<script>window.__nav=[];window.__params={id:'${EMP}',nfeId:'${NOTA}'};</script>`) })
    if (u.pathname === '/pagina.js') return route.fulfill({ contentType: 'application/javascript', body: js })
    if (u.pathname === '/app.css') return route.fulfill({ contentType: 'text/css', body: css })
    if (u.pathname === `/api/empresas/${EMP}/estoque/recebimentos/${NOTA}`) return json({ conference: nota(comBoleto), itensExistentes: EXISTENTES, podeEnviarBoletos: true })
    if (u.pathname === `/api/empresas/${EMP}/estoque/recebimentos`) return json({ recebimentos: { fila: [] } })
    if (u.pathname === `/api/empresas/${EMP}/categorias`) return json({ categorias: [{ id: 'cat-mp', name: 'Matéria-Prima - Alimentos', type: 'EXPENSE', color: '#10b981' }] })
    if (u.pathname.endsWith('/regua')) return json({ regua: { catalogo: [{ unidadeNota: 'KG', fator: 1, estado: 'CONFIRMADA', ultimaConferencia: '2026-12-01', origem: 'CONFERENCIA' }], historicoDeCusto: [2, 2.1], custoConfirmado: 2 } })
    // a sugestão do motor (B1): só a linha do sal tem uma, forte (código de barras + nome)
    if (u.pathname.endsWith('/que-produto')) return json({ sugestoes: u.searchParams.get('nfeItemId') === 'i-sal' && !u.searchParams.get('q') ? [{ itemId: 'it-sal', nome: 'SAL REFINADO', unidadeControle: 'KG', pontos: 132, motivos: ['EAN', 'NOME'] }] : [] })
    if (u.pathname.endsWith('/confirmar')) {
      posts.push(route.request().postDataJSON())
      if (opts.residuo && posts.length === 1) return json({ erro: 'resíduo', code: 'RESIDUO_AO_CRUZAR_O_ZERO', residuos: [{ itemId: 'it-oleo', item: 'OLEO DE SOJA', residuo: -43.44, explicacao: 'O saldo do item estava negativo.' }] }, 409)
      return json({ ok: true, resultado: { movimentos: 5, valorEntrada: VNF, itensCadastrados: 1, payableSugeridas: 2, sefaz: { ok: true, cStat: '135' } } })
    }
    return route.fulfill({ status: 503, contentType: 'application/json', body: '{"erro":"fora do teste"}' })
  })
  await page.goto(`${BASE}${rota}`)
  await page.waitForSelector('[data-testid="nota-aberta"]')
  await page.waitForTimeout(400)
  expect(erros).toEqual([])
  return { page, posts }
}

// ── os gestos (o MESMO roteiro nas duas telas; o seletor de cada peça é o que ela tem) ─────────────────────────
const vis = (p: Page, sel: string) => p.locator(`${sel} >> visible=true`).first()
async function abrirQueProduto(p: Page, id: string) {
  await vis(p, `[data-que-produto="${id}"]`).click()
}
async function mapearExistente(p: Page, id: string, nome: string) {
  await abrirQueProduto(p, id)
  const novo = p.locator(`[data-candidato="${nome}"] >> visible=true`)
  if (await novo.count()) await novo.first().click()
  else {
    await vis(p, '[data-aba-do-mapear="buscar"]').click()
    await p.locator('.fixed button', { hasText: nome }).first().click()
  }
}
async function criarNovo(p: Page, id: string) {
  await abrirQueProduto(p, id)
  const aba = p.locator('[data-aba-do-mapear="criar"] >> visible=true')
  if (await aba.count()) await aba.first().click()
  await vis(p, '[data-mapear-usar-novo]').click()
}
async function gestosDasLinhas(p: Page, comoMapearSal: 'mao' | 'sugestao' = 'mao') {
  if (comoMapearSal === 'sugestao') await vis(p, '[data-item="i-sal"] [data-usar-sugestao]').click()
  else await mapearExistente(p, 'i-sal', 'SAL REFINADO')
  await criarNovo(p, 'i-esp')
  await vis(p, '[data-item="i-ajax"] [data-testid="veio-assim"]').click()
  const q = vis(p, '[data-item="i-queijo"] input[aria-label^="quantidade recebida"]')
  await q.fill('3,5')
  await q.blur()
  await vis(p, '[data-divergencia="i-queijo"] button:has-text("faltou")').click()
  await vis(p, '[data-meio="pix"]').click()
  await vis(p, 'label:has-text("lembrar pra este fornecedor") input').check()
}
async function confirmar(p: Page) {
  const b = vis(p, '[data-testid="confirmar-recebimento"]')
  await expect.poll(async () => b.isEnabled(), { timeout: 5000 }).toBe(true)
  await b.click()
  await p.waitForTimeout(300)
}

type Cena = { nome: string; boleto: boolean; residuo?: boolean; roteiro: (p: Page) => Promise<void> }
const CENAS: Cena[] = [
  { nome: 'boletos da nota · todos marcados', boleto: true, roteiro: async (p) => { await gestosDasLinhas(p); await confirmar(p) } },
  { nome: 'boletos da nota · o 2º desmarcado', boleto: true, roteiro: async (p) => {
    await gestosDasLinhas(p)
    await p.locator('[data-testid="boletos-da-nota"] input[type=checkbox] >> visible=true').nth(1).uncheck()
    await confirmar(p)
  } },
  { nome: 'informar o vencimento · 1 parcela', boleto: false, roteiro: async (p) => {
    await gestosDasLinhas(p)
    await vis(p, '[data-porta="VENCIMENTO"]').click()
    await vis(p, 'input[aria-label="vencimento da parcela 1"]').fill('2027-01-15')
    await confirmar(p)
  } },
  { nome: 'informar o vencimento · 30/60/90', boleto: false, roteiro: async (p) => {
    await gestosDasLinhas(p)
    await vis(p, '[data-porta="VENCIMENTO"]').click()
    await vis(p, 'button:has-text("30/60/90")').click()
    await confirmar(p)
  } },
  { nome: 'sem data (defino depois)', boleto: false, roteiro: async (p) => { await gestosDasLinhas(p); await vis(p, '[data-porta="SEM_DATA"]').click(); await confirmar(p) } },
  { nome: 'cortesia/bonificação', boleto: false, roteiro: async (p) => { await gestosDasLinhas(p); await vis(p, '[data-porta="CORTESIA"]').click(); await confirmar(p) } },
  { nome: 'o resíduo · confirmar com o ajuste', boleto: true, residuo: true, roteiro: async (p) => {
    await gestosDasLinhas(p); await confirmar(p)
    await vis(p, '[data-testid="confirmar-com-o-ajuste"], [data-testid="pergunta-residuo"] button.btn.amb').click()
    await p.waitForTimeout(300)
  } },
]

const gravando = process.env.GRAVAR_CORPO === '1'
const golden: Record<string, unknown[]> = existsSync(GOLDEN) ? JSON.parse(readFileSync(GOLDEN, 'utf8')) : {}
const gravado: Record<string, unknown[]> = {}

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'rcb4-corpo-'))
  js = await empacotarPagina(dir, 'empresas/[id]/estoque/recebimentos/[nfeId]')
  css = await compilarCssDoApp()
  browser = await chromium.launch()
}, 120_000)
afterAll(async () => {
  await browser?.close(); rmSync(dir, { recursive: true, force: true })
  if (gravando) writeFileSync(GOLDEN, JSON.stringify(gravado, null, 2) + '\n')
})

describe('0-D — o corpo do confirmar, porta por porta, é o da tela de antes', () => {
  it('a régua existe (gravada com a tela de antes) e tem as 7 portas', () => {
    if (gravando) return
    expect(Object.keys(golden).sort()).toEqual(CENAS.map((c) => c.nome).sort())
  })
  for (const c of CENAS) {
    it(`${c.nome} — 1440`, async () => {
      const { page, posts } = await abrir(c.boleto, { residuo: c.residuo })
      await c.roteiro(page)
      await page.close()
      expect(posts.length).toBe(c.residuo ? 2 : 1)
      if (gravando) { gravado[c.nome] = posts; return }
      expect(posts).toEqual(golden[c.nome])
    }, 60_000)
  }
})

// a tela NOVA (um DOM só): o celular faz os MESMOS gestos e a sugestão aceita manda o mesmo que a mão
describe.skipIf(gravando)('a tela nova — o mesmo corpo no celular e pela sugestão', () => {
  for (const c of CENAS) {
    it(`${c.nome} — 390`, async () => {
      const { page, posts } = await abrir(c.boleto, { largura: 390, residuo: c.residuo })
      await c.roteiro(page)
      await page.close()
      expect(posts).toEqual(golden[c.nome])
    }, 60_000)
  }
  it('B5 — "usar ↵" na sugestão manda o MESMO que escolher na mão', async () => {
    const { page, posts } = await abrir(true)
    await gestosDasLinhas(page, 'sugestao')
    await confirmar(page)
    await page.close()
    expect(posts).toEqual(golden['boletos da nota · todos marcados'])
  }, 60_000)
})
