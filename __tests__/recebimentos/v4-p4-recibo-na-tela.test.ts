/**
 * ⭐⭐⭐ R243 + R246 + REGRA 12 (v4 · parte 4, 25/12/2026) — O RECIBO E AS DUAS ABAS NA TELA (Chromium + CSS real).
 *
 * O checklist 0-D (`~/Downloads/recebimentos-v4-parte4/checklist.md`) vira esta prova: cada peça do recibo (NF-e e entrada
 * manual) e das abas recebidas e arquivadas VISÍVEL (caixa > 0, dentro da tela) a 1440, 1280, 1024, 390 e 360, claro e
 * escuro, e nada se cruza (`nadaSeCruza`). E mais:
 *  · "fechou até o banco" só aparece com todas as parcelas conciliadas; a estação que falta diz o quê (R243 ②③);
 *  · o "excluir" NÃO existe ainda (A5 — botão que não funciona não entra);
 *  · RECEBIDAS por dia: a soma dos dias = o total da barra = o cartão RECEBIDAS, ao centavo (R246 ①);
 *  · ARQUIVADAS por motivo, o prazo que vence primeiro antes, vencido em cinza; cancelada sem desarquivar; o ⋯ sem excluir.
 * Fotos (F4) e o desenho ao lado (F3) quando RECEBIMENTOS_PNG_DIR existe. Pessoa física só por iniciais.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { mkdtempSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium, type Browser, type Page } from 'playwright'
import { empacotarPagina, compilarCssDoApp, htmlDaPagina, fotoInteira, animacoesTerminadas } from '../_harness/pagina-no-chromium'
import { filaReal } from './_fila-real'
import { nadaSeCruza } from './_nada-se-cruza'

const EMP = 'emp-recibo'
const PNG = process.env.RECEBIMENTOS_PNG_DIR
let dir = '', css = '', jsRecibo = '', jsManual = '', jsFila = ''
let browser: Browser

const hist = (o: { estoque?: object; conta?: object; banco?: object; fechou: boolean }) => ({
  estoque: { estado: 'ENTROU', valor: 0, itens: 1, unico: null, ...o.estoque },
  conta: { estado: 'CRIADA', parcelas: 0, apagadas: 0, valor: 0, vencimentos: [], valores: [], abertas: [], ...o.conta },
  banco: { estado: 'A_PAGAR', conciliadas: 0, de: 0, semLinha: 0, valorConciliado: 0, valor: 0, juros: 0, contas: [], dias: [], ...o.banco },
  fechouAteBanco: o.fechou,
})
const atos = (quem: string) => [
  { em: '2026-12-09T21:34:00.000Z', tipo: 'CONFERENCIA', texto: 'nota conferida e recebida', quem },
  { em: '2026-12-09T21:34:01.000Z', tipo: 'MOVIMENTO', texto: 'entrada · Patinho +45,61 · R$ 2.266,82', quem: null },
  { em: '2026-12-09T21:34:02.000Z', tipo: 'CONTA', texto: 'conta a pagar (parcela 001) · R$ 1.157,21 · vence 15/12/2026', quem: null },
  { em: '2026-12-09T21:40:00.000Z', tipo: 'SEFAZ', texto: 'SEFAZ · Confirmação · registrada', quem: null },
]

/** a NF 2485865 da lei: fechou até o banco (2 de 2 conciliadas, 3,47 de juros na primeira) */
const RECIBO_FECHOU = {
  conferenceId: 'c-fechou', nfeId: 'n-fechou', chave: '43261288728027000146550010024858651000000001', nNF: '2485865', status: 'CONFIRMADA', divergente: false,
  confirmadoEm: '2026-12-09T21:34:00.000Z', fornecedor: { nome: 'FRIGORIFICO SILVA INDUSTRIA E COMERCIO LTDA', cnpj: '88728027000146' }, valorEntrada: 2266.82, vNF: 2314.42,
  itens: [{ xProd: 'PATINHO BOVINO RESFRIADO', itemNome: 'Patinho', itemId: 'patinho', qtdNota: 45.61, qtdRecebida: 45.61, unidadeNota: 'KG', divergencia: false, motivo: null, temFoto: false, quantidade: 45.61, custoUnitario: 49.7001, custoTotal: 2266.82, unidadeControle: 'KG', preco: { tipo: 'COSTUME', custo: 49.7001, costume: 49.7001, variacao: 0 } }],
  parcelas: [
    { numero: '001', valor: 1157.21, vencimento: '2026-12-15', origem: 'XML', estado: 'PAGA', transactionId: 't1', pagaEm: null, frase: 'paga em 16/12 pela linha de R$ 1.160,68 na stone · R$ 3,47 de juros/tarifa', linha: { transactionId: 'l1', data: '2026-12-16', valor: 1160.68, conta: 'stone', descricao: 'PAGAMENTO', diferenca: 3.47 } },
    { numero: '002', valor: 1157.21, vencimento: '2026-12-22', origem: 'XML', estado: 'PAGA', transactionId: 't2', pagaEm: null, frase: 'paga em 22/12 pela linha de R$ 1.157,21 na stone', linha: { transactionId: 'l2', data: '2026-12-22', valor: 1157.21, conta: 'stone', descricao: 'PAGAMENTO', diferenca: 0 } },
  ],
  conferidoPor: 'Fulano de Tal Souza', linhaDoTempo: atos('Fulano de Tal Souza'), naoSeRecebe: null,
  corrigiveis: [{ movimentoId: 'm1', xProd: 'PATINHO BOVINO RESFRIADO', itemNome: 'Patinho', unidadeControle: 'KG', quantidade: 45.61, custoUnitario: 49.7001, fatorEfetivo: 1, unidadeNota: 'KG' }],
  historia: hist({
    estoque: { valor: 2266.82, itens: 1, unico: { itemId: 'patinho', quantidade: 45.61, custoUnitario: 49.7001 } },
    conta: { parcelas: 2, valor: 2314.42, vencimentos: ['2026-12-15', '2026-12-22'], valores: [1157.21, 1157.21] },
    banco: { estado: 'FECHOU', conciliadas: 2, de: 2, valorConciliado: 2314.42, valor: 2317.89, juros: 3.47, contas: ['stone'], dias: ['2026-12-16', '2026-12-22'] },
    fechou: true,
  }),
  uf: 'RS', boletosNoXml: 2, temXml: true, xmlCompleto: true,
}

/** com conta a pagar: 1 de 3 conciliada, 1 item com divergência (foto), preço acima do costume, desconto na nota */
const RECIBO_ABERTO = {
  ...RECIBO_FECHOU, conferenceId: 'c-aberto', nfeId: 'n-aberto', nNF: '88123', chave: '43261211222333000144550010000881231000000001', divergente: true,
  fornecedor: { nome: 'LATICINIOS SANTO CRISTO LTDA', cnpj: '11222333000144' }, valorEntrada: 21600, vNF: 21551.55, confirmadoEm: '2026-12-22T19:05:00.000Z',
  itens: [
    { xProd: 'QUEIJO MUSSARELA PECA 4KG', itemNome: 'Mussarela', itemId: 'mussa', qtdNota: 400, qtdRecebida: 396, unidadeNota: 'KG', divergencia: true, motivo: 'FALTOU', temFoto: true, quantidade: 396, custoUnitario: 39, custoTotal: 15444, unidadeControle: 'KG', preco: { tipo: 'COSTUME', custo: 39, costume: 34.7, variacao: 12.4 } },
    { xProd: 'REQUEIJAO CREMOSO BISNAGA 1,5KG', itemNome: 'Requeijão cremoso', itemId: 'req', qtdNota: 120, qtdRecebida: 120, unidadeNota: 'UN', divergencia: false, motivo: null, temFoto: false, quantidade: 180, custoUnitario: 28.4, custoTotal: 5112, unidadeControle: 'KG', preco: { tipo: 'FORA', custo: 28.4, costume: 9.1, razao: 3.1 } },
    { xProd: 'CREME DE LEITE 1L', itemNome: 'Creme de leite', itemId: 'creme', qtdNota: 60, qtdRecebida: 60, unidadeNota: 'UN', divergencia: false, motivo: null, temFoto: false, quantidade: 60, custoUnitario: 17.4, custoTotal: 1044, unidadeControle: 'UN', preco: { tipo: 'SO_PRECO', custo: 17.4 } },
  ],
  parcelas: [
    { numero: '001', valor: 7183.85, vencimento: '2026-12-29', origem: 'XML', estado: 'PAGA', transactionId: 'ta', pagaEm: null, frase: 'paga em 23/12', linha: { transactionId: 'la', data: '2026-12-23', valor: 7183.85, conta: 'banrisul', descricao: 'PAGAMENTO', diferenca: 0 } },
    { numero: '002', valor: 7183.85, vencimento: '2027-01-05', origem: 'XML', estado: 'ABERTA', transactionId: 'tb', pagaEm: null, frase: 'em aberto · vence 05/01', linha: null },
    { numero: '003', valor: 7183.85, vencimento: '2027-01-12', origem: 'RENEGOCIADO', estado: 'ABERTA', transactionId: 'tc', pagaEm: null, frase: 'em aberto · vence 12/01', linha: null },
  ],
  historia: hist({
    estoque: { valor: 21600, itens: 3 },
    conta: { parcelas: 3, valor: 21551.55, vencimentos: ['2026-12-29', '2027-01-05', '2027-01-12'], valores: [7183.85, 7183.85, 7183.85], abertas: ['tb', 'tc'] },
    banco: { estado: 'PARCIAL', conciliadas: 1, de: 3, valorConciliado: 7183.85, valor: 7183.85, contas: ['banrisul'], dias: ['2026-12-23'] },
    fechou: false,
  }),
}

const MANUAL = {
  id: 'e-manual', fornecedorNome: 'comercial valoni ltda', data: '2026-12-22T15:00:00.000Z', valorTotal: 331.54, observacao: 'compra no balcão, nota fica pra depois',
  criadoPorNome: 'Beltrana Gomes', geraPayable: true, payableVenc: '2026-12-23T15:00:00.000Z', payableValor: 331.54, criadoEm: '2026-12-22T19:21:00.000Z',
  itens: [
    { nome: 'Gelo em cubos 2kg', quantidade: 20, custoUnitario: 6, custoTotal: 120, itemId: 'gelo', unidadeControle: 'UN' },
    { nome: 'Carvão 5kg', quantidade: 10, custoUnitario: 21.154, custoTotal: 211.54, itemId: 'carvao', unidadeControle: 'UN' },
  ],
  historia: hist({
    estoque: { valor: 331.54, itens: 2 },
    conta: { estado: 'CRIADA', parcelas: 1, valor: 331.54, vencimentos: ['2026-12-23'], valores: [331.54] },
    banco: { estado: 'FECHOU', conciliadas: 1, de: 1, valorConciliado: 331.54, valor: 331.54, contas: ['stone'], dias: ['2026-12-23'] },
    fechou: true,
  }),
}

/** a lista da aba: 3 dias, a NF-e de cada estado, a entrada manual, o "não se recebe" e a divergência */
function dadosDasAbas() {
  const d = filaReal('2026-12-22')
  const rec = (id: string, o: Record<string, unknown>) => ({ tipo: 'NFE', nfeId: id, conferenceId: `c-${id}`, chave: `4326${id.padEnd(40, '0')}`, nNF: id.replace(/\D/g, '') || '1', emitNome: 'O.C.D.S.', vNF: 0, dataEmissao: '2026-12-11T12:00:00.000Z', nItens: 2, confirmadoEm: '2026-12-22T19:21:00.000Z', divergente: false, naoSeRecebe: null, dia: '2026-12-22', historia: hist({ fechou: false }), ...o })
  const fechou = hist({ conta: { parcelas: 1 }, banco: { estado: 'FECHOU', conciliadas: 1, de: 1 }, fechou: true })
  const aberta = hist({ conta: { parcelas: 2 }, banco: { estado: 'A_PAGAR', de: 2 }, fechou: false })
  d.recebidas = [
    rec('880', { vNF: 37.71, historia: aberta }),
    rec('882', { vNF: 583.15, nItens: 3, historia: fechou }),
    rec('1765087', { emitNome: 'BAMBERG COMERCIO E REPRESENTACOES LTDA', vNF: 1528.6, nItens: 1, historia: hist({ estoque: { estado: 'SEM_ENTRADA' }, conta: { estado: 'APAGADA', parcelas: 1, apagadas: 1 }, fechou: false }) }),
    rec('2485865', { emitNome: 'FRIGORIFICO SILVA INDUSTRIA E COMERCIO LTDA', vNF: 2314.42, nItens: 1, confirmadoEm: '2026-12-18T21:34:00.000Z', dia: '2026-12-18', historia: fechou, divergente: true }),
    rec('5501', { emitNome: 'CIA DA FRUTA COMERCIO DE FRUTAS', vNF: 207, confirmadoEm: '2026-12-17T01:30:00.000Z', dia: '2026-12-16', historia: hist({ conta: { estado: 'CORTESIA' }, banco: { estado: 'SEM_PARCELA' }, fechou: false }) }),
    rec('7702', { emitNome: 'SPAL INDUSTRIA BRASILEIRA DE BEBIDAS', vNF: 23.79, confirmadoEm: '2026-12-16T15:00:00.000Z', dia: '2026-12-16', naoSeRecebe: { motivo: 'CANCELADA_OU_NEGADA', em: '2026-12-16T12:00:00.000Z' }, historia: fechou }),
    { tipo: 'MANUAL', nfeId: 'e-manual', conferenceId: null, chave: '', nNF: null, emitNome: 'comercial valoni ltda', vNF: 331.54, dataEmissao: '2026-12-22T15:00:00.000Z', nItens: 2, confirmadoEm: '2026-12-22T19:21:00.000Z', divergente: false, naoSeRecebe: null, dia: '2026-12-22', historia: MANUAL.historia },
  ] as typeof d.recebidas
  const prazo = (estado: string, dias: number) => estado === 'NO_PRAZO'
    ? { estado, autorizadaEm: '2026-10-01', prazoFinal: `2026-12-${String(22 + dias).padStart(2, '0')}`.replace(/-12-(3[2-9]|[4-9]\d)$/, '-12-31'), diasRestantes: dias, chip: dias <= 30 }
    : estado === 'VENCIDA' ? { estado, autorizadaEm: '2026-09-01', prazoFinal: '2026-12-15', diasVencida: dias } : { estado: 'MANIFESTADA', autorizadaEm: '2026-10-01', prazoFinal: '2026-12-30' }
  const arq = (id: string, motivo: string, p: object, o: Record<string, unknown> = {}) => ({ nfeId: id, chave: `4326${id.padEnd(40, '9')}`, emitNome: 'OESA COMERCIO E REPRESENTACOES SA', vNF: 103.45, dataEmissao: '2026-10-06T12:00:00.000Z', nItens: 2, motivo, origem: 'MANUAL', arquivadaEm: '2026-12-14T15:00:00.000Z', parNfeId: null, parProva: null, canceladaEm: null, podeDesarquivar: true, prazo: p, manifestacao: null, ...o })
  d.arquivadas = [
    arq('A-venc', 'NAO_E_MINHA', prazo('VENCIDA', 7), { emitNome: 'I.A.L.F.', vNF: 843 }),
    arq('A-13', 'NAO_E_MINHA', prazo('NO_PRAZO', 13)),
    arq('A-0', 'NAO_E_MINHA', prazo('NO_PRAZO', 0), { vNF: 248.32, manifestacao: { estado: 'AGENDADA', tpEvento: '210240', saiEm: '2026-12-23T03:15:00.000Z' } }),
    arq('A-man', 'NAO_E_MINHA', prazo('MANIFESTADA', 0), { manifestacao: { estado: 'ENVIADA', tpEvento: '210220', em: '2026-12-18T17:00:00.000Z' } }),
    arq('A-rej', 'RECUSADA_NA_ENTREGA', prazo('NO_PRAZO', 8), { vNF: 6321.22, manifestacao: { estado: 'REJEITADA', tpEvento: '210220', cStat: '573', motivo: 'Rejeição: Duplicidade de evento' } }),
    arq('A-canc', 'CANCELADA_PELO_FORNECEDOR', prazo('MANIFESTADA', 0), { vNF: 2296.67, canceladaEm: '2026-12-20T12:00:00.000Z', podeDesarquivar: false, emitNome: 'SUPERGASBRAS ENERGIA LTDA' }),
  ] as typeof d.arquivadas
  return d
}

async function abrirPagina(rota: string, js: string, params: string, apis: Record<string, unknown>, largura: number, dark: boolean, esperar: string): Promise<Page> {
  const toque = largura < 640
  const page = await browser.newPage({ viewport: { width: largura, height: 900 }, ...(toque ? { hasTouch: true, isMobile: true } : {}) })
  const erros: string[] = []
  page.on('pageerror', (e) => erros.push(String(e)))
  await page.route('**/*', async (route) => {
    const u = new URL(route.request().url())
    const json = (b: unknown) => route.fulfill({ contentType: 'application/json', body: JSON.stringify(b) })
    if (u.pathname === rota) return route.fulfill({ contentType: 'text/html', body: htmlDaPagina('p.js').replace('<script>window.__nav=[]</script>', `<script>window.__nav=[];window.__params=${params};${dark ? "document.documentElement.classList.add('dark');" : ''}</script>`) })
    if (u.pathname === '/p.js') return route.fulfill({ contentType: 'application/javascript', body: js })
    if (u.pathname === '/app.css') return route.fulfill({ contentType: 'text/css', body: css })
    if (u.pathname in apis) return json(apis[u.pathname])
    if (u.pathname.endsWith('/vencimento')) return json({ semData: [] })
    if (u.pathname.endsWith('/notas-sem-vencimento')) return json({ notas: [] })
    return route.fulfill({ status: 503, contentType: 'application/json', body: '{}' })
  })
  await page.goto(`http://tela.test${rota}${rota.includes('recebimentos') ? '?aba=recebidas' : ''}`)
  await page.waitForSelector(esperar, { timeout: 8000 }).catch((e) => { throw new Error(`${String(e).slice(0, 80)} · erros da página: ${erros.join(' | ').slice(0, 400)}`) })
  await page.waitForTimeout(400)
  expect(erros).toEqual([])
  return page
}
type Recibo = { conferenceId: string; nNF: string; historia: { fechouAteBanco: boolean } }
const abrirRecibo = (r: Recibo, largura: number, dark = false) =>
  abrirPagina(`/empresas/${EMP}/estoque/recibos/${r.conferenceId}`, jsRecibo, `{id:'${EMP}',conferenceId:'${r.conferenceId}'}`, { [`/api/empresas/${EMP}/estoque/recibos/${r.conferenceId}`]: { recibo: r } }, largura, dark, '[data-testid="historia-da-nota"]')
const abrirManual = (largura: number, dark = false) =>
  abrirPagina(`/empresas/${EMP}/estoque/entradas/${MANUAL.id}`, jsManual, `{id:'${EMP}',entradaId:'${MANUAL.id}'}`, { [`/api/empresas/${EMP}/estoque/entrada-manual/${MANUAL.id}`]: { recibo: MANUAL } }, largura, dark, '[data-testid="historia-da-nota"]')
const abrirFila = (largura: number, dark = false) =>
  abrirPagina(`/empresas/${EMP}/estoque/recebimentos`, jsFila, `{id:'${EMP}'}`, { [`/api/empresas/${EMP}/estoque/recebimentos`]: { recebimentos: dadosDasAbas() } }, largura, dark, '[data-testid="lista-da-fila"] [data-recebida]')

/** a peça existe E é visível (caixa > 0) E cabe na tela */
async function faltando(p: Page, sels: string[]): Promise<string[]> {
  const out: string[] = []
  for (const s of sels) {
    const ok = await p.evaluate((x) => [...document.querySelectorAll(x)].some((e) => {
      const r = e.getBoundingClientRect(); const c = getComputedStyle(e)
      return r.width > 0 && r.height > 0 && c.visibility !== 'hidden' && r.left >= -0.5 && r.right <= window.innerWidth + 0.5
    }), s)
    if (!ok) out.push(s)
  }
  return out
}

/** ⭐ o checklist 0-D: as peças do recibo da NF-e (as de antes + as da lei) */
export const PECAS_DO_RECIBO = [
  '.nh-name', '[data-selo-recibo]', '.nh-meta', '.nh-val', '[data-testid="voltar-pras-recebidas"]',
  '[data-etapa="nota"]', '[data-etapa="recebimento"]', '[data-etapa="estoque"]', '[data-etapa="conta"]', '[data-etapa="banco"]',
  '[data-testid="prova-dos-itens"]', '[data-item-recibo] .lk', '[data-preco-recibo]', '[data-l="nota"]', '[data-l="recebido"]', '[data-l="custo"]',
  '[data-parcela="001"]', '[data-estado-parcela] .pill', '[data-inv="R147a"]', '[data-inv="R139"]', '[data-copiar-chave]', '[data-baixar-xml]',
]
async function pecasDoRecibo(p: Page, r: Recibo): Promise<string[]> {
  const out = await faltando(p, PECAS_DO_RECIBO)
  if (r.historia.fechouAteBanco) out.push(...await faltando(p, ['[data-testid="fechou-ate-o-banco"]', '[data-etapa="estoque"] [data-porta]', '[data-etapa="banco"] [data-porta]', '[data-parcela] a[href^="/transacoes"]', '[data-etapa="banco"] .es.j']))
  else out.push(...await faltando(p, ['[data-etapa="banco"][data-falta]', '[data-o-que-falta="banco"]', '[data-etapa="conta"] [data-porta]', '[data-parcela="002"] a[href*="conta="]', '[data-divergencia-recibo]', '[data-selo-recibo="divergente"]']))
  // a linha do tempo mora nas estações: o clique mostra os eventos
  await p.locator('[data-etapa="recebimento"]').click()
  out.push(...(await faltando(p, ['[data-eventos="recebimento"] > span'])).map((s) => `eventos: ${s}`))
  await p.locator('[data-etapa="recebimento"]').click()
  return out
}

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'rcb4-p4-'))
  jsRecibo = await empacotarPagina(dir, 'empresas/[id]/estoque/recibos/[conferenceId]')
  jsManual = await empacotarPagina(dir, 'empresas/[id]/estoque/entradas/[entradaId]')
  jsFila = await empacotarPagina(dir, 'empresas/[id]/estoque/recebimentos')
  css = await compilarCssDoApp()
  browser = await chromium.launch()
}, 180_000)
afterAll(async () => { await browser?.close(); rmSync(dir, { recursive: true, force: true }) })

const LARGURAS = [1440, 1280, 1024, 390, 360]

describe('⭐⭐⭐ R243 — o recibo conta a história, em 5 larguras × 2 temas', () => {
  for (const largura of LARGURAS) for (const dark of [false, true]) {
    it(`${largura}px · ${dark ? 'escuro' : 'claro'} — fechou · com conta a pagar · entrada manual: todas as peças, nada se cruza`, async () => {
      for (const r of [RECIBO_FECHOU, RECIBO_ABERTO] as Recibo[]) {
        const p = await abrirRecibo(r, largura, dark)
        expect(await pecasDoRecibo(p, r), `${r.nNF}`).toEqual([])
        expect(await nadaSeCruza(p), `${r.nNF} · ${largura}`).toEqual([])
        await p.close()
      }
      const m = await abrirManual(largura, dark)
      expect(await faltando(m, ['.nh-name', '[data-selo="manual"]', '[data-etapa="nota"]', '[data-etapa="recebimento"]', '[data-etapa="estoque"]', '[data-etapa="conta"]', '[data-etapa="banco"]',
        '[data-testid="fechou-ate-o-banco"]', '[data-item-recibo]', '[data-observacao]', '[data-testid="gestos-do-recibo"] a'])).toEqual([])
      expect(await nadaSeCruza(m), `manual · ${largura}`).toEqual([])
      await m.close()
    }, 120_000)
  }

  it('⛔ R243 ③ — o selo "fechou até o banco" só com todas as parcelas conciliadas; a estação que falta diz o quê', async () => {
    const a = await abrirRecibo(RECIBO_ABERTO, 1440)
    expect(await a.$('[data-testid="fechou-ate-o-banco"]')).toBeNull()
    expect(await a.$eval('[data-o-que-falta="banco"]', (e) => e.textContent)).toBe('a pagar')
    expect(await a.$eval('[data-etapa="banco"] .en', (e) => e.textContent)).toBe('1de 3 conciliadas')
    await a.close()
    const f = await abrirRecibo(RECIBO_FECHOU, 1440)
    expect(await f.$eval('[data-testid="fechou-ate-o-banco"]', (e) => e.textContent)).toBe('fechou até o banco')
    expect(await f.$eval('[data-etapa="banco"] .en', (e) => e.textContent)).toBe('−2.317,89')
    expect(await f.$eval('[data-etapa="banco"] .es.j', (e) => e.textContent)).toBe('+ juros de atraso 3,47')
    // LGPD — quem conferiu aparece por iniciais
    expect(await f.$eval('[data-etapa="recebimento"]', (e) => e.textContent)).toContain('por F. D. T. S.')
    expect(await f.evaluate(() => document.body.innerText.includes('Fulano'))).toBe(false)
    await f.close()
  })

  it('⛔ A5 — "excluir o recebimento" NÃO aparece ainda (botão que não funciona não entra)', async () => {
    for (const r of [RECIBO_FECHOU, RECIBO_ABERTO] as Recibo[]) {
      const p = await abrirRecibo(r, 1440)
      expect(await p.evaluate(() => /excluir/i.test(document.body.innerText))).toBe(false)
      await p.close()
    }
    const m = await abrirManual(1440)
    expect(await m.evaluate(() => /excluir/i.test(document.body.innerText))).toBe(false)
    await m.close()
   }, 60_000)
})

describe('⭐⭐ R246 — as duas abas', () => {
  it('① RECEBIDAS por dia: a soma dos dias = o total da barra = o cartão RECEBIDAS, ao centavo; a história em 3 pontos', async () => {
    const p = await abrirFila(1440)
    const dias = await p.$$eval('[data-dia] > .gh', (els) => els.map((e) => [e.getAttribute('data-grupo'), Number(e.getAttribute('data-n')), Number(e.getAttribute('data-v'))] as const))
    expect(dias.map((d) => d[0])).toEqual(['2026-12-22', '2026-12-18', '2026-12-16'])
    const linhas = await p.$$eval('[data-recebida]', (els) => els.map((e) => Number(e.getAttribute('data-v'))))
    const cent = (n: number) => Math.round(n * 100)
    const somaDias = dias.reduce((t, d) => t + cent(d[2]), 0)
    expect(somaDias).toBe(linhas.reduce((t, v) => t + cent(v), 0))
    expect(dias.reduce((t, d) => t + d[1], 0)).toBe(linhas.length)
    const barra = await p.$eval('.tools2 .tot, [data-total-da-aba], .tot', (e) => (e as HTMLElement).innerText)
    expect(barra.replace(/\s+/g, ' ')).toContain('5.026,21')
    const cartao = await p.$$eval('.kpi', (els) => (els.find((e) => e.textContent?.includes('RECEBIDAS')) as HTMLElement | undefined)?.getAttribute('data-v') ?? (els.find((e) => e.textContent?.includes('RECEBIDAS')) as HTMLElement | undefined)?.innerText ?? '')
    expect(cartao.replace(/\s+/g, ' ')).toMatch(/5\.026,21|5026\.21/)
    expect(somaDias).toBe(502621)
    // a história: 3 pontos (estoque · conta · banco); o que falta em palavras; manual diz "entrada manual"
    expect(await p.$$eval('[data-recebida="882"] [data-ponto]', (els) => els.map((e) => `${e.getAttribute('data-ponto')}:${e.hasAttribute('data-ok')}`))).toEqual(['estoque:true', 'conta:true', 'banco:true'])
    expect(await p.$eval('[data-recebida="1765087"] .p3', (e) => (e as HTMLElement).innerText.replace(/\s+/g, ' ').trim())).toBe('sem estoque conta apagada banco')
    expect(await p.$eval('[data-recebida="5501"] .p3', (e) => (e as HTMLElement).innerText.replace(/\s+/g, ' ').trim())).toBe('estoque cortesia')
    expect(await p.$eval('[data-recebida="e-manual"] [data-selo="manual"]', (e) => e.textContent)).toBe('entrada manual')
    expect(await p.$('[data-recebida="2485865"] [data-selo="divergente"]')).not.toBeNull()
    expect(await p.$('[data-recebida="7702"] [data-selo-nao-se-recebe]')).not.toBeNull()
    expect(await p.$eval('[data-recebida="882"] [data-recibo]', (e) => e.getAttribute('href'))).toBe(`/empresas/${EMP}/estoque/recibos/c-882`)
    expect(await p.$eval('[data-recebida="e-manual"] [data-recibo]', (e) => e.getAttribute('href'))).toBe(`/empresas/${EMP}/estoque/entradas/e-manual`)
    await p.close()
  })

  it('② ARQUIVADAS por motivo; o prazo que vence primeiro antes, vencido por último e em cinza; cancelada sem desarquivar; o ⋯ sem excluir', async () => {
    const p = await abrirFila(1440)
    await p.click('[data-aba="arquivadas"]')
    expect(await p.$$eval('[data-grupo-bloco] > .gh .gl', (els) => els.map((e) => e.textContent))).toEqual(['NÃO É MINHA', 'CANCELADA', 'RECUSADA NA ENTREGA'])
    expect(await p.$$eval('[data-grupo-bloco="NAO_E_MINHA"] [data-arquivada]', (els) => els.map((e) => e.getAttribute('data-arquivada')))).toEqual(['A-0', 'A-13', 'A-man', 'A-venc'])
    expect(await p.$eval('[data-grupo="NAO_E_MINHA"] .gk', (e) => e.textContent)).toBe('1 com prazo até 7 dias')
    expect(await p.$eval('[data-arquivada="A-0"] .pz5 span', (e) => e.className)).toBe('w-ros')
    expect(await p.$eval('[data-arquivada="A-venc"] .pz5 span', (e) => [e.className, e.textContent])).toEqual(['muted', 'venceu há 7d'])
    expect(await p.$eval('[data-arquivada="A-rej"] [data-selo-manifestacao]', (e) => [e.textContent, e.getAttribute('title')])).toEqual(['desconhecimento rejeitada pela SEFAZ', 'desconhecimento · rejeitada: Duplicidade de evento'])
    expect(await p.$eval('[data-arquivada="A-man"] [data-selo-manifestacao]', (e) => e.textContent)).toBe('desconhecimento enviada 18/12 14:00')
    expect(await p.$('[data-arquivada="A-0"] [data-selo-manifestacao="AGENDADA"] button')).not.toBeNull()
    expect(await p.$('[data-arquivada="A-canc"] [data-desarquivar]')).toBeNull()
    expect(await p.$eval('[data-arquivada="A-canc"] [data-selo-motivo]', (e) => e.textContent)).toBe('cancelada pelo fornecedor · 20/12')
    await p.click('[data-arquivada="A-13"] .ib')
    expect(await p.$$eval('[data-testid="menu-da-arquivada"] [role="menuitem"]', (els) => els.map((e) => (e as HTMLElement).innerText.trim()))).toEqual(['ver a nota', 'copiar a chave', 'desarquivar'])
    await p.close()
  })

  for (const largura of LARGURAS) for (const dark of [false, true]) {
    it(`${largura}px · ${dark ? 'escuro' : 'claro'} — recebidas e arquivadas: as peças visíveis, nada se cruza`, async () => {
      const p = await abrirFila(largura, dark)
      expect(await faltando(p, ['[data-dia] > .gh', '[data-recebida] .who b', '[data-recebida="882"] .p3', '[data-recebida] [data-recibo]', '[data-recebida="e-manual"] [data-selo="manual"]', '[data-recebida] .val'])).toEqual([])
      expect(await nadaSeCruza(p), `recebidas · ${largura}`).toEqual([])
      await p.click('[data-aba="arquivadas"]')
      await p.waitForSelector('[data-arquivada]')
      expect(await faltando(p, ['[data-grupo-bloco] > .gh', '[data-arquivada] .who b', largura < 640 ? '[data-arquivada="A-13"] .mb' : '[data-arquivada="A-13"] .pz5', '[data-arquivada="A-13"] [data-desarquivar]', '[data-arquivada="A-0"] [data-selo-manifestacao]', '[data-arquivada] .ib'])).toEqual([])
      expect(await nadaSeCruza(p), `arquivadas · ${largura}`).toEqual([])
      await p.close()
    }, 90_000)
  }
})

describe.skipIf(!PNG)('📸 F4 — as fotos (e o desenho ao lado, F3)', () => {
  it('recibo que fechou · com conta a pagar · entrada manual · recebidas · arquivadas, 1440 e 390, claro e escuro', async () => {
    for (const largura of [1440, 390]) for (const dark of [false, true]) {
      const suf = `${dark ? 'escuro' : 'claro'}--${largura}`
      for (const [nome, r] of [['recibo-fechou-ate-o-banco', RECIBO_FECHOU], ['recibo-com-conta-a-pagar', RECIBO_ABERTO]] as const) {
        const p = await abrirRecibo(r, largura, dark); await fotoInteira(p, join(PNG!, `${nome}-${suf}.png`)); await p.close()
      }
      const m = await abrirManual(largura, dark); await fotoInteira(m, join(PNG!, `recibo-entrada-manual-${suf}.png`)); await m.close()
      const f = await abrirFila(largura, dark)
      await f.evaluate(() => document.getElementById('mesa')?.scrollIntoView())
      await animacoesTerminadas(f)
      await (await f.$('#mesa'))!.screenshot({ path: join(PNG!, `recebidas-${suf}.png`) })
      await f.click('[data-aba="arquivadas"]'); await f.waitForSelector('[data-arquivada]'); await animacoesTerminadas(f)
      await (await f.$('#mesa'))!.screenshot({ path: join(PNG!, `arquivadas-${suf}.png`) })
      await f.close()
      // F3 — o desenho, no mesmo tamanho
      for (const estado of ['recibo', 'recebidas', 'arquivadas']) {
        const lei = await browser.newPage({ viewport: { width: largura, height: 900 }, ...(largura < 640 ? { hasTouch: true, isMobile: true } : {}) })
        await lei.setContent(readFileSync(join(process.cwd(), 'docs/recebimentos-referencia-v4.html'), 'utf8').replace('<script>(function(){var h=', `<script>${dark ? "document.documentElement.setAttribute('data-theme','dark');" : ''}document.documentElement.setAttribute("data-estado","${estado}");(function(){var h=`))
        await lei.waitForTimeout(1200)
        await fotoInteira(lei, join(PNG!, `lei-${estado}-${suf}.png`))
        await lei.close()
      }
    }
  }, 600_000)
})
