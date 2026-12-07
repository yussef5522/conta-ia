/**
 * ⭐⭐⭐ R131 ①② (v12, 07/12/2026) — VENDA NO NOME DA CASA. Caso real (dossiê 07/12, profit · Banrisul):
 * "PIX RECEBIDO" com pagador "PRO FIT ITAQUI LTDA" (o nome da casa compactado), 0 pernas espelho em 226
 * → era PIX-cobrança: VENDA. E as 37 marcadas "aguardando o par" pelo lote ficaram fora da DRE mesmo
 * depois de respondidas como venda (R$ 2.692,20).
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { prisma } from '@/lib/db'
import { palpitesDaCaixa } from '../palpites-da-caixa'
import { lerCaixa } from '../leitura-da-caixa'
import { aprenderDoGesto } from '../regras-na-caixa'
import { resolverLinha } from '../resolver-linha'
import { NOTA_AGUARDANDO_PAR, dadosDeAguardandoPar } from '@/lib/transfers/aguardando-par'

const CNPJ = '50607080013003' // ⚠️ exclusivo deste arquivo
let companyId = '', banrisul = '', sicredi = '', catPix = '', catTransf = ''
let seq = 0
const linha = async (bankAccountId: string, type: 'DEBIT' | 'CREDIT', amount: number, description: string, counterpartyName: string | null, dia: number) =>
  (await prisma.transaction.create({ data: { bankAccountId, type, amount, description, counterpartyName, date: new Date(Date.UTC(2026, 10, dia, 12)), lifecycle: 'EFFECTED', status: 'PENDING', origin: 'OFX', externalId: `r131-${seq++}` }, select: { id: true } })).id

beforeAll(async () => {
  await prisma.company.deleteMany({ where: { cnpj: CNPJ } })
  companyId = (await prisma.company.create({ data: { name: 'PROFIT ITAQUI LTDA', cnpj: CNPJ }, select: { id: true } })).id
  banrisul = (await prisma.bankAccount.create({ data: { companyId, name: 'banrisul', bankCode: '041', balance: 0 }, select: { id: true } })).id
  sicredi = (await prisma.bankAccount.create({ data: { companyId, name: 'sicredi', bankCode: '748', balance: 0 }, select: { id: true } })).id
  catPix = (await prisma.category.create({ data: { companyId, name: 'Receita Pix', type: 'INCOME', dreGroup: 'RECEITA_BRUTA' }, select: { id: true } })).id
  catTransf = (await prisma.category.create({ data: { companyId, name: 'Transferência entre contas', type: 'INCOME', dreGroup: 'TRANSFERENCIA' }, select: { id: true } })).id
})
afterAll(async () => {
  const contas = [banrisul, sicredi]
  await prisma.auditLog.deleteMany({ where: { companyId } })
  await prisma.aiLearningRule.deleteMany({ where: { companyId } })
  await prisma.transaction.deleteMany({ where: { bankAccountId: { in: contas } } })
  await prisma.category.deleteMany({ where: { companyId } })
  await prisma.bankAccount.deleteMany({ where: { companyId } })
  await prisma.company.deleteMany({ where: { id: companyId } })
})

const palpiteDe = async (id: string) => {
  const { rows } = await lerCaixa(companyId, prisma)
  return (await palpitesDaCaixa(companyId, rows, prisma)).get(id) ?? null
}

describe('⭐⭐⭐ R131 ① — o nome sugere, o DINHEIRO decide', () => {
  it('⛔ sem perna espelho: NÃO é transferência — o gesto ENSINA e a irmã ganha palpite de venda', async () => {
    const a = await linha(banrisul, 'CREDIT', 61.9, 'PIX RECEBIDO', 'PRO FIT ITAQUI LTDA', 3)
    const b = await linha(banrisul, 'CREDIT', 74.5, 'PIX RECEBIDO', 'PRO FIT ITAQUI LTDA', 4)
    expect((await palpiteDe(a))?.alvo.propriaEmpresa).not.toBe(true)
    const regra = await aprenderDoGesto(prisma, companyId, a, catPix)
    expect(regra, 'a trava de ouro recusou ensinar uma venda sem espelho').not.toBeNull()
    const p = await palpiteDe(b)
    expect(p).toMatchObject({ acao: 'RECEBIMENTO_VENDA', alvo: { categoryId: catPix } })
  })

  it('⭐ COM perna espelho (saída na outra conta, mesmo valor, D+1): segue transferência e não ensina', async () => {
    const c = await linha(banrisul, 'CREDIT', 3000, 'PIX RECEBIDO', 'PRO FIT ITAQUI LTDA', 10)
    await linha(sicredi, 'DEBIT', 3000, 'PIX ENVIADO', 'PRO FIT ITAQUI LTDA', 11)
    expect((await palpiteDe(c))?.alvo.propriaEmpresa).toBe(true)
    expect(await aprenderDoGesto(prisma, companyId, c, catPix)).toBeNull()
  })

  it('⛔ espelho na MESMA conta, ou fora da janela D±3, ou de outro valor não conta', async () => {
    const d = await linha(banrisul, 'CREDIT', 500, 'PIX RECEBIDO', 'PRO FIT ITAQUI LTDA', 15)
    await linha(banrisul, 'DEBIT', 500, 'PIX ENVIADO', null, 15)
    await linha(sicredi, 'DEBIT', 500, 'PIX ENVIADO', null, 20)
    await linha(sicredi, 'DEBIT', 500.5, 'PIX ENVIADO', null, 15)
    expect((await palpiteDe(d))?.alvo.propriaEmpresa).not.toBe(true)
  })
})

describe('⭐⭐⭐ R131 ② — o gesto de venda LIMPA o "aguardando o par"', () => {
  it('a linha marcada pelo lote, respondida como venda, volta pra DRE (pendingTransfer=false, a nota nossa sai)', async () => {
    const e = await linha(banrisul, 'CREDIT', 72.76, 'PIX RECEBIDO', 'FULANO TESTE', 22)
    await prisma.transaction.update({ where: { id: e }, data: dadosDeAguardandoPar('CREDIT') })
    await resolverLinha({ companyId, txId: e, acao: 'RECEBIMENTO_VENDA', categoryId: catPix }, prisma)
    const t = await prisma.transaction.findUnique({ where: { id: e }, select: { pendingTransfer: true, pendingTransferDirection: true, pendingTransferSince: true, notes: true, categoryId: true, status: true } })
    expect(t).toEqual({ pendingTransfer: false, pendingTransferDirection: null, pendingTransferSince: null, notes: null, categoryId: catPix, status: 'RECONCILED' })
  })
  it('⛔ a nota do DONO nunca é apagada', async () => {
    const e = await linha(banrisul, 'CREDIT', 10, 'PIX RECEBIDO', 'FULANO TESTE', 23)
    await prisma.transaction.update({ where: { id: e }, data: { ...dadosDeAguardandoPar('CREDIT'), notes: 'nota minha' } })
    await resolverLinha({ companyId, txId: e, acao: 'RECEBIMENTO_VENDA', categoryId: catPix }, prisma)
    expect((await prisma.transaction.findUnique({ where: { id: e }, select: { notes: true, pendingTransfer: true } }))).toEqual({ notes: 'nota minha', pendingTransfer: false })
  })
  it('⛔ categoria de TRANSFERÊNCIA mantém a marca (aí ela é a verdade)', async () => {
    const e = await linha(banrisul, 'CREDIT', 20, 'PIX RECEBIDO', 'FULANO TESTE', 24)
    await prisma.transaction.update({ where: { id: e }, data: dadosDeAguardandoPar('CREDIT') })
    await resolverLinha({ companyId, txId: e, acao: 'CATEGORIA', categoryId: catTransf }, prisma)
    expect((await prisma.transaction.findUnique({ where: { id: e }, select: { pendingTransfer: true, notes: true } }))).toEqual({ pendingTransfer: true, notes: NOTA_AGUARDANDO_PAR })
  })
})
