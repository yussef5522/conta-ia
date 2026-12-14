// ⭐ SNAPSHOT DA ESTRUTURA (trava do sprint Recebimentos v3, lei docs/recebimentos-referencia-v3.html):
// a conferência KG/UN e as 3 portas do pagamento seguem 1:1 — a v3 ACRESCENTA (catálogo, sentinela,
// prova da nota, sugestão do pagamento), nunca tira campo nem fluxo de hoje.
// + R184: a sugestão do pagamento vem da REGRA do fornecedor, senão da HISTÓRIA; fornecedor novo = neutro.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { prisma } from '@/lib/db'
import { buildConferenceView } from '../../conference'
import { confirmarConferencia } from '../../confirmar-conferencia'
import { classificacaoDeTeste } from '../../__tests__/_classificacao-de-teste'

// as chaves de 12/12 (antes da v3) — copiadas da interface daquele dia; nenhuma pode sumir
const CHAVES_DO_ITEM_12_12 = ['nfeItemId', 'xProd', 'cProd', 'ncm', 'uCom', 'qCom', 'vUnCom', 'vProd', 'cfop', 'mapeado', 'destino', 'sugestao', 'uTrib', 'correcaoAnterior', 'sugestaoDeUnidade', 'fatorNota']
const CHAVES_DA_VISAO_12_12 = ['modoTeste', 'nfeId', 'fornecedor', 'chave', 'dataEmissao', 'valorNota', 'temItens', 'itens', 'duplicatas', 'renegociada', 'motivoRenegociacao', 'duplicatasXml', 'fornecedorNoFinanceiro']

const CNPJ = '88123456000676'
const FORN = '33444555000166'
let companyId = ''
let nfeId = ''

beforeEach(async () => {
  await prisma.company.deleteMany({ where: { cnpj: CNPJ } })
  companyId = (await prisma.company.create({ data: { cnpj: CNPJ, name: 'SNAPSHOT' } })).id
  const ch = `4326${Date.now()}`.padEnd(44, '1')
  nfeId = (await prisma.stockNfe.create({ data: { companyId, chave: ch, nsu: '000000000000456', emitCnpj: FORN, emitNome: 'FORN', vNF: 100, tpNF: '1', status: 'AGUARDANDO_MERCADORIA', temXmlCompleto: true } })).id
  await prisma.stockNfeItem.create({ data: { companyId, nfeId, chave: ch, nItem: 1, cProd: 'A', xProd: 'ARROZ 5KG', uCom: 'UN', qCom: 4, vUnCom: 25, vProd: 100, uTrib: 'KG', qTrib: 20 } })
})

afterEach(async () => {
  for (const t of ['stockNfeClassificacao', 'stockEmbalagem', 'stockMovement', 'stockSaldoCache', 'stockItemCustoVigente', 'stockConferenceItem', 'stockReceiptConference', 'stockPayableSuggestion', 'stockNfeCortesia', 'stockSupplierProdutoNome', 'stockSupplierProduct', 'stockSupplier', 'stockSefazEvent', 'stockNfeItem', 'stockNfe', 'stockItem'] as const) {
    // @ts-expect-error dinâmico
    await prisma[t].deleteMany({ where: { companyId } })
  }
  await prisma.regraDoFornecedor.deleteMany({ where: { companyId } })
  await prisma.transaction.deleteMany({ where: { supplier: { companyId } } })
  await prisma.supplier.deleteMany({ where: { companyId } })
  await prisma.category.deleteMany({ where: { companyId } })
  await prisma.company.deleteMany({ where: { id: companyId } })
})

describe('a estrutura de hoje segue (a v3 só acrescenta)', () => {
  it('nenhuma chave do item nem da visão de 12/12 sumiu', async () => {
    const v = (await buildConferenceView(companyId, nfeId, prisma))!
    for (const k of CHAVES_DA_VISAO_12_12) expect(v, `a visão perdeu "${k}"`).toHaveProperty(k)
    for (const k of CHAVES_DO_ITEM_12_12) expect(v.itens[0], `o item perdeu "${k}"`).toHaveProperty(k)
    expect(v.itens[0]).toMatchObject({ fatorNota: 5, provaDaNota: null, catalogo: [], historicoDeCusto: [] })
  })

  it('as 3 portas do pagamento seguem funcionando como hoje: vencimento · sem data · cortesia (EXECUTADAS)', async () => {
    const item = await prisma.stockItem.create({ data: { companyId, nome: 'Arroz', unidadeControle: 'KG', categoria: 'MATERIA_PRIMA', criadoVia: 'TESTE' } })
    const cl = await classificacaoDeTeste(prisma, companyId)
    const nova = async () => {
      const ch = `4326${Date.now()}${Math.floor(Math.random() * 1e6)}`.padEnd(44, '2').slice(0, 44)
      const n = await prisma.stockNfe.create({ data: { companyId, chave: ch, nsu: ch.slice(-15), emitCnpj: FORN, emitNome: 'FORN', vNF: 100, tpNF: '1', status: 'AGUARDANDO_MERCADORIA', temXmlCompleto: true } })
      const it = await prisma.stockNfeItem.create({ data: { companyId, nfeId: n.id, chave: ch, nItem: 1, cProd: 'A', xProd: 'ARROZ 5KG', uCom: 'UN', qCom: 4, vUnCom: 25, vProd: 100 } })
      return { nfeId: n.id, nfeItemId: it.id }
    }
    const base = (n: { nfeId: string; nfeItemId: string }) => ({ companyId, nfeId: n.nfeId, userId: 'u', fornecedor: { cnpj: FORN, nome: 'FORN' },
      itens: [{ nfeItemId: n.nfeItemId, cProd: 'A', xProd: 'ARROZ 5KG', uCom: 'UN', qtdNota: 4, vUnCom: 25, qtdRecebida: 20, embalagemRespondida: true,
        mapeado: { itemId: item.id, nome: 'Arroz', unidadeControle: 'KG', fatorConversao: 5, novo: false } }] })
    const a = await nova(); await confirmarConferencia({ ...base(a), classificacao: cl, pagamento: { parcelas: [{ dVenc: new Date('2026-12-30T00:00:00Z'), valor: 100 }] } } as never)
    const b = await nova(); await confirmarConferencia({ ...base(b), classificacao: cl, pagamento: { semDataDefinirDepois: true } } as never)
    const c = await nova(); await confirmarConferencia({ ...base(c), cortesia: true } as never)
    const st = await prisma.stockNfe.findMany({ where: { id: { in: [a.nfeId, b.nfeId, c.nfeId] } }, select: { status: true } })
    expect(st.map((x) => x.status)).toEqual(['CONFIRMADA', 'CONFIRMADA', 'CONFIRMADA'])
    expect(await prisma.stockPayableSuggestion.count({ where: { companyId, nfeId: a.nfeId, dVenc: { not: null } } })).toBe(1)
    expect(await prisma.stockPayableSuggestion.count({ where: { companyId, nfeId: b.nfeId, dVenc: null } })).toBe(1)
    expect(await prisma.stockPayableSuggestion.count({ where: { companyId, nfeId: c.nfeId } })).toBe(0)
  })
})

describe('R184 — a sugestão do pagamento (nunca vale sem clique: é só a marcada)', () => {
  it('fornecedor NOVO (sem cadastro no financeiro) = campo neutro', async () => {
    const v = (await buildConferenceView(companyId, nfeId, prisma))!
    expect(v.pagamentoSugerido).toEqual({ supplierId: null, categoria: null, meio: null, jaEscolhida: null })
  })

  it('sem regra, a HISTÓRIA do fornecedor sugere (categoria e meio mais usados)', async () => {
    const sup = await prisma.supplier.create({ data: { companyId, cnpj: FORN, razaoSocial: 'FORN' } })
    const cat = await prisma.category.create({ data: { companyId, name: 'Matéria-Prima - Alimentos', type: 'EXPENSE' } })
    for (let i = 0; i < 2; i++) await prisma.transaction.create({ data: { description: 'h', amount: 10, date: new Date('2026-11-01'), supplierId: sup.id, categoryId: cat.id, lifecycle: 'PAYABLE', type: 'EXPENSE', meioPlanejado: 'boleto' } as never })
    const v = (await buildConferenceView(companyId, nfeId, prisma))!
    expect(v.pagamentoSugerido).toMatchObject({ supplierId: sup.id, categoria: { categoryId: cat.id, nome: 'Matéria-Prima - Alimentos', fonte: 'HISTORIA' }, meio: { meio: 'boleto', fonte: 'HISTORIA' }, jaEscolhida: null })
  })

  it('a REGRA do fornecedor vence a história', async () => {
    const sup = await prisma.supplier.create({ data: { companyId, cnpj: FORN, razaoSocial: 'FORN' } })
    const hist = await prisma.category.create({ data: { companyId, name: 'Histórica', type: 'EXPENSE' } })
    const regra = await prisma.category.create({ data: { companyId, name: 'Da regra', type: 'EXPENSE' } })
    await prisma.transaction.create({ data: { description: 'h', amount: 10, date: new Date('2026-11-01'), supplierId: sup.id, categoryId: hist.id, lifecycle: 'PAYABLE', type: 'EXPENSE' } as never })
    await prisma.regraDoFornecedor.create({ data: { companyId, supplierId: sup.id, categoryId: regra.id, meio: 'pix', ativa: sup.id } })
    const v = (await buildConferenceView(companyId, nfeId, prisma))!
    expect(v.pagamentoSugerido).toMatchObject({ categoria: { categoryId: regra.id, fonte: 'REGRA' }, meio: { meio: 'pix', fonte: 'REGRA' } })
  })
})
