/**
 * ⭐⭐ R103 — O CONTRATO MANDA (01/12/2026). A rota REAL `POST /emprestimos` no banco de teste.
 * O caso: Banrisul 002100071128048 (PRICE pós · TR) — o PDF trouxe 24 parcelas e a tela gravava um
 * PRICE recalculado (30.383,81) que não existe no contrato.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { prisma } from '@/lib/db'
import { CONTRATO_BANRISUL_71128048 as C } from './fixtures/banrisul-002100071128048'

vi.mock('@/lib/auth/rbac', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/auth/rbac')>()
  return { ...actual, getAuthContext: async () => ({ requirePermission: () => {}, user: { id: 'u' } }) }
})
const rota = await import('@/app/api/empresas/[id]/emprestimos/route')
const liberacao = await import('@/app/api/empresas/[id]/emprestimos/[loanId]/linkar-liberacao/route')
const preSalvar = await import('@/app/api/empresas/[id]/emprestimos/liberacao-candidata/route')

const CNPJ = '50607080003104'
let companyId: string
let contaId: string

const req = (method: string, body?: unknown) =>
  new NextRequest(new URL('http://localhost:3000/x'), { method, ...(body ? { body: JSON.stringify(body), headers: { 'content-type': 'application/json' } } : {}) })
const p = () => ({ params: Promise.resolve({ id: companyId }) })
const pl = (loanId: string) => ({ params: Promise.resolve({ id: companyId, loanId }) })

const corpo = (o: Record<string, unknown> = {}) => ({
  modo: 'CONTRATO', bankAccountId: contaId, lender: 'Banrisul', contractNumber: C.contractNumber,
  principal: C.principal, iof: C.iof, tarifas: 0, financedAmount: C.valorFinanciado,
  interestRateMonthly: C.taxaPreMensal, amortizationSystem: 'PRICE', rateType: 'POS', indexer: 'TR', indexerPercent: null,
  disbursementDate: C.dataLiberacao, parcelas: C.parcelas, cetMensal: C.cetMensal,
  liquidacaoReferencia: C.valorLiquidacao, liquidacaoReferenciaEm: '2026-11-30', ...o,
})

beforeEach(async () => {
  await prisma.company.deleteMany({ where: { cnpj: CNPJ } })
  companyId = (await prisma.company.create({ data: { cnpj: CNPJ, name: 'R103 CONTRATO PDF' } })).id
  contaId = (await prisma.bankAccount.create({ data: { companyId, name: 'banrisul', accountType: 'CHECKING', balance: 0 } })).id
})
afterEach(async () => {
  await prisma.company.deleteMany({ where: { cnpj: CNPJ } })
})

describe('R103 — POST /emprestimos modo CONTRATO grava o cronograma do contrato', () => {
  it('24/24 parcelas idênticas às dadas (diff zero, soma 776.456,13), TR gravado, estimativa, informativos', async () => {
    const r = await rota.POST(req('POST', corpo()), p())
    expect(r.status).toBe(201)
    const { loan } = await r.json()
    const db = await prisma.loan.findUniqueOrThrow({ where: { id: loan.id }, include: { installments: { orderBy: { number: 'asc' } } } })
    const diff = db.installments.filter((x, i) =>
      x.number !== C.parcelas[i].number || x.dueDate.toISOString().slice(0, 10) !== C.parcelas[i].dueDate || x.payment !== C.parcelas[i].payment)
    expect(db.installments).toHaveLength(24)
    expect(diff).toEqual([])
    expect(Math.round(db.installments.reduce((s, x) => s + x.payment, 0) * 100) / 100).toBe(776456.13)
    expect(db.installments.every((x) => x.isEstimate && x.status === 'OPEN')).toBe(true)
    expect([db.indexer, db.rateType, db.scheduleSource, db.termMonths]).toEqual(['TR', 'POS', 'IMPORTED', 24])
    expect([db.principal, db.iof, db.financedAmount, db.cetMensal, db.liquidacaoReferencia]).toEqual([608600, 17974.79, 626574.79, 0.0173, 630311.96])
    expect(db.installments[0].openingBalance).toBe(608600)
    expect(db.installments[23].closingBalance).toBe(0)
  })

  it('o mesmo contrato não nasce duas vezes (409)', async () => {
    expect((await rota.POST(req('POST', corpo()), p())).status).toBe(201)
    const r2 = await rota.POST(req('POST', corpo()), p())
    expect(r2.status).toBe(409)
    expect(await prisma.loan.count({ where: { companyId } })).toBe(1)
  })

  it('pós-fixado sem indexador é recusado (o dono escolhe — nunca grava null calado)', async () => {
    const r = await rota.POST(req('POST', corpo({ indexer: null })), p())
    expect(r.status).toBeGreaterThanOrEqual(400)
    expect(await prisma.loan.count({ where: { companyId } })).toBe(0)
  })

  it('cronograma torto (parcela pulada) é recusado com 422, nada gravado', async () => {
    const r = await rota.POST(req('POST', corpo({ parcelas: C.parcelas.filter((x) => x.number !== 5) })), p())
    expect(r.status).toBe(422)
    expect(await prisma.loan.count({ where: { companyId } })).toBe(0)
  })

  it('R95: cadastro MANUAL sem PDF (modo NOVO) segue calculando PRICE como hoje', async () => {
    const r = await rota.POST(req('POST', {
      modo: 'NOVO', bankAccountId: contaId, lender: 'Banrisul', principal: 12000, interestRateMonthly: 0.02,
      termMonths: 12, amortizationSystem: 'PRICE', firstDueDate: '2027-01-10', disbursementDate: '2026-12-10',
      rateType: 'PRE', indexer: null,
    }), p())
    expect(r.status).toBe(201)
    const { loan } = await r.json()
    const pmt = Math.round(((12000 * 0.02) / (1 - Math.pow(1.02, -12))) * 100) / 100
    expect(loan.installments).toHaveLength(12)
    expect(Math.abs(loan.installments[0].payment - pmt)).toBeLessThan(0.02)
    expect(loan.scheduleSource ?? null).toBeNull()
  })
})

describe('R103 (1.6) — a liberação VINCULA na entrada já conciliada; nunca cria lançamento', () => {
  it('a entrada RECONCILED de 608.600 aparece como candidata e o vínculo não cria transação', async () => {
    const tx = await prisma.transaction.create({ data: {
      bankAccountId: contaId, date: new Date('2026-11-26T12:00:00Z'), description: 'OPERACAO DE CREDITO', amount: 608600,
      type: 'CREDIT', status: 'RECONCILED', lifecycle: 'EFFECTED', origin: 'OFX',
    } })
    // a CONFERÊNCIA (antes de salvar) mostra a MESMA entrada que o passo de vincular oferece
    const pre = await (await preSalvar.GET(new NextRequest(new URL(`http://localhost:3000/x?contaId=${contaId}&valor=608600&data=2026-11-19`)), p())).json()
    expect(pre.candidates[0]).toMatchObject({ id: tx.id, amount: 608600, conciliada: true })
    const { loan } = await (await rota.POST(req('POST', corpo()), p())).json()
    const txAntes = await prisma.transaction.count({ where: { bankAccountId: contaId } })

    const g = await (await liberacao.GET(req('GET'), pl(loan.id))).json()
    expect(g.candidates.map((c: { id: string }) => c.id)).toContain(tx.id)
    const r = await liberacao.POST(req('POST', { transactionId: tx.id }), pl(loan.id))
    expect(r.status).toBe(200)

    expect(await prisma.transaction.count({ where: { bankAccountId: contaId } })).toBe(txAntes)
    expect((await prisma.loan.findUniqueOrThrow({ where: { id: loan.id } })).disbursementTransactionId).toBe(tx.id)
    expect((await prisma.transaction.findUniqueOrThrow({ where: { id: tx.id } })).status).toBe('RECONCILED')
  })
})
