// ⭐⭐⭐ R184 + R177 ⑥ (lei docs/recebimentos-referencia-v3.html) — a porta do pagamento da nota:
// a conta a pagar nasce COM a categoria escolhida (sem a exceção ESTOQUE_NF pra nota nova), o meio
// declarado vai junto (null = "sem meio", não trava), o legado não é reprocessado, e as parcelas
// fecham com o valor do XML ao centavo — nunca com o preço de exibição (PLAST 589,20 ≠ 589,00).
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { prisma } from '@/lib/db'
import { buildAuthContextForTest } from '@/lib/auth/rbac'
import { confirmarConferencia } from '../../confirmar-conferencia'
import { enviarParaContasPagar } from '../../ponte-contas-pagar'
import { classificacaoDeTeste } from '../../__tests__/_classificacao-de-teste'

const CNPJ = '88123456000414'
const PLAST = '07412658000190'
let companyId = ''
let userId = ''
let itemId = ''
let seq = 0
const ctx = () => buildAuthContextForTest({ user: { id: userId }, company: { id: companyId }, permissions: ['*'] })

async function notaPlast(vNF = 589) {
  const ch = `4326${String(Date.now()).slice(-9)}${String(++seq).padStart(6, '0')}`.padEnd(44, '9').slice(0, 44)
  const n = await prisma.stockNfe.create({ data: { companyId, chave: ch, nsu: `${Date.now()}${seq}`.slice(-15), emitCnpj: PLAST, emitNome: 'PLAST MAIS', vNF, tpNF: '1', status: 'AGUARDANDO_MERCADORIA', temXmlCompleto: true } })
  const a = await prisma.stockNfeItem.create({ data: { companyId, nfeId: n.id, chave: ch, nItem: 1, cProd: 'P1', xProd: 'POTE 500', uCom: 'UN', qCom: 30, vUnCom: 9, vProd: 270 } })
  const b = await prisma.stockNfeItem.create({ data: { companyId, nfeId: n.id, chave: ch, nItem: 2, cProd: 'P2', xProd: 'POTE 1000', uCom: 'UN', qCom: 30, vUnCom: 10.6333, vProd: 319 } })
  return { nfeId: n.id, itens: [a, b] }
}

const payload = (n: Awaited<ReturnType<typeof notaPlast>>, extra: Record<string, unknown> = {}) => ({
  companyId, nfeId: n.nfeId, userId, fornecedor: { cnpj: PLAST, nome: 'PLAST MAIS' },
  itens: n.itens.map((i) => ({ nfeItemId: i.id, cProd: i.cProd!, xProd: i.xProd, uCom: 'UN', qtdNota: 30, vUnCom: i.vUnCom!, qtdRecebida: 30,
    mapeado: { itemId, nome: 'Pote', unidadeControle: 'UN', fatorConversao: 1, novo: false } })),
  ...extra,
}) as never

const fotoNada = async () => [await prisma.stockMovement.count({ where: { companyId } }), await prisma.stockReceiptConference.count({ where: { companyId } }),
  await prisma.stockNfeClassificacao.count({ where: { companyId } }), await prisma.stockPayableSuggestion.count({ where: { companyId } })]

beforeEach(async () => {
  await prisma.company.deleteMany({ where: { cnpj: CNPJ } })
  companyId = (await prisma.company.create({ data: { cnpj: CNPJ, name: 'R184 PAGAMENTO' } })).id
  userId = (await prisma.user.create({ data: { email: `r184-${companyId}@t.com`, password: 'x', name: 'Dono' } })).id
  itemId = (await prisma.stockItem.create({ data: { companyId, nome: 'Pote', unidadeControle: 'UN', categoria: 'EMBALAGEM', criadoVia: 'TESTE' } })).id
})

afterEach(async () => {
  for (const t of ['stockPayableLink', 'stockNfeClassificacao', 'stockEmbalagem', 'stockMovement', 'stockSaldoCache', 'stockItemCustoVigente', 'stockConferenceItem', 'stockReceiptConference',
    'stockPayableSuggestion', 'stockVencimentoEvento', 'stockParcelaCombinada', 'stockSupplierProdutoNome', 'stockSupplierProduct', 'stockSupplier', 'stockSefazEvent', 'stockNfeDup', 'stockNfeItem', 'stockNfe', 'stockItem'] as const) {
    // @ts-expect-error dinâmico
    await prisma[t].deleteMany({ where: { companyId } })
  }
  await prisma.transaction.deleteMany({ where: { supplier: { companyId } } })
  await prisma.auditLog.deleteMany({ where: { userId } }).catch(() => {})
  await prisma.supplier.deleteMany({ where: { companyId } })
  await prisma.category.deleteMany({ where: { companyId } })
  await prisma.user.deleteMany({ where: { id: userId } })
  await prisma.company.deleteMany({ where: { id: companyId } })
})

describe('R177 ⑥ — sem categoria a nota NÃO confirma, inclusive ESTOQUE_NF', () => {
  it('nota de mercadoria sem categoria escolhida → recusa COM NOME (CATEGORIA_OBRIGATORIA) e nada é gravado', async () => {
    const n = await notaPlast()
    const antes = await fotoNada()
    await expect(confirmarConferencia(payload(n, { pagamento: { parcelas: [{ dVenc: new Date('2026-12-30T00:00:00Z'), valor: 589 }] } })))
      .rejects.toMatchObject({ code: 'CATEGORIA_OBRIGATORIA', campo: 'categoryId' })
    expect(await fotoNada()).toEqual(antes)
  })

  it('categoria de OUTRA empresa não vale (recusa igual)', async () => {
    const outra = await prisma.company.create({ data: { cnpj: '88123456000595', name: 'OUTRA' } })
    const catAlheia = await prisma.category.create({ data: { companyId: outra.id, name: 'Alheia', type: 'EXPENSE' } })
    const n = await notaPlast()
    await expect(confirmarConferencia(payload(n, { classificacao: { categoryId: catAlheia.id, fonteCategoria: 'ESCOLHA' }, pagamento: { semDataDefinirDepois: true } })))
      .rejects.toMatchObject({ code: 'CATEGORIA_OBRIGATORIA' })
    await prisma.category.deleteMany({ where: { companyId: outra.id } })
    await prisma.company.delete({ where: { id: outra.id } })
  })

  it('cortesia não gera conta: confirma sem categoria', async () => {
    const n = await notaPlast()
    await expect(confirmarConferencia(payload(n, { cortesia: true }))).resolves.toBeTruthy()
  })
})

describe('R184 — a conta a pagar nasce com a categoria E o meio da nota', () => {
  it('a classificação fica com a nota e a ponte cria a conta COM categoria e meio (sem a exceção ESTOQUE_NF)', async () => {
    const n = await notaPlast()
    const cl = await classificacaoDeTeste(prisma, companyId)
    await confirmarConferencia(payload(n, { classificacao: { ...cl, meio: 'boleto', fonteMeio: 'ESCOLHA' }, pagamento: { parcelas: [{ dVenc: new Date('2026-12-30T00:00:00Z'), valor: 589 }] } }))
    expect(await prisma.stockNfeClassificacao.findFirstOrThrow({ where: { companyId } })).toMatchObject({ categoryId: cl.categoryId, meio: 'boleto', fonteCategoria: 'ESCOLHA', definidaPorId: userId })
    const sug = await prisma.stockPayableSuggestion.findMany({ where: { companyId }, select: { id: true } })
    const r = await enviarParaContasPagar({ companyId, suggestionIds: sug.map((s) => s.id), cadastrarFornecedores: true, ctx: ctx(), userId }, prisma)
    expect(r.criadas).toBe(1)
    const t = await prisma.transaction.findFirstOrThrow({ where: { supplier: { companyId }, lifecycle: 'PAYABLE' } })
    expect(t).toMatchObject({ categoryId: cl.categoryId, meioPlanejado: 'boleto', amount: 589 })
  })

  it('meio sem resposta nasce "sem meio" (null) — não trava', async () => {
    const n = await notaPlast()
    await confirmarConferencia(payload(n, { classificacao: await classificacaoDeTeste(prisma, companyId), pagamento: { parcelas: [{ dVenc: new Date('2026-12-30T00:00:00Z'), valor: 589 }] } }))
    const sug = await prisma.stockPayableSuggestion.findMany({ where: { companyId }, select: { id: true } })
    await enviarParaContasPagar({ companyId, suggestionIds: sug.map((s) => s.id), cadastrarFornecedores: true, ctx: ctx(), userId }, prisma)
    expect((await prisma.transaction.findFirstOrThrow({ where: { supplier: { companyId }, lifecycle: 'PAYABLE' } })).meioPlanejado).toBeNull()
  })

  it('o LEGADO não é reprocessado: sugestão de nota recebida ANTES da porta (sem classificação) ainda nasce pela exceção ESTOQUE_NF', async () => {
    const n = await notaPlast()
    // a nota legada: confirmada sem a porta (o estado de antes de 13/12 — sem classificação gravada)
    await prisma.stockNfe.update({ where: { id: n.nfeId }, data: { status: 'CONFIRMADA' } })
    const s = await prisma.stockPayableSuggestion.create({ data: { companyId, nfeId: n.nfeId, chave: (await prisma.stockNfe.findUniqueOrThrow({ where: { id: n.nfeId } })).chave, supplierCnpj: PLAST, supplierNome: 'PLAST MAIS', dVenc: new Date('2026-12-30T00:00:00Z'), valor: 589 } })
    const r = await enviarParaContasPagar({ companyId, suggestionIds: [s.id], cadastrarFornecedores: true, ctx: ctx(), userId }, prisma)
    expect(r.criadas).toBe(1)
    expect((await prisma.transaction.findFirstOrThrow({ where: { supplier: { companyId }, lifecycle: 'PAYABLE' } })).categoryId).toBeNull()
  })
})

describe('R184 ④ — as parcelas fecham com o valor do XML ao centavo, nunca com o preço de exibição', () => {
  it('PLAST: 30 × 9,00 + 30 × 10,64 = 589,20 (exibição) é RECUSADO; 589,00 (o XML) fecha', async () => {
    const n = await notaPlast(589)
    const cl = await classificacaoDeTeste(prisma, companyId)
    await expect(confirmarConferencia(payload(n, { classificacao: cl, pagamento: { parcelas: [{ dVenc: new Date('2026-12-30T00:00:00Z'), valor: 270 }, { dVenc: new Date('2027-01-30T00:00:00Z'), valor: 319.2 }] } })))
      .rejects.toThrow(/somam R\$ 589.20 e a nota é R\$ 589.00/)
    await expect(confirmarConferencia(payload(n, { classificacao: cl, pagamento: { parcelas: [{ dVenc: new Date('2026-12-30T00:00:00Z'), valor: 270 }, { dVenc: new Date('2027-01-30T00:00:00Z'), valor: 319 }] } })))
      .resolves.toBeTruthy()
  })
})
