/**
 * ⭐ R89 — o adaptador de LEITURA: parcela e fatura aparecem como linha, com origem e porta,
 * e ⛔ NUNCA viram conta (contagem de transações antes = depois). Banco de TESTE.
 */
import { describe, it, expect, afterAll } from 'vitest'
import { prisma } from '@/lib/db'
import { lerDeOutrasTelas, ADAPTADOR_CRIA_CONTA } from '../de-outras-telas'

const CNPJ = '30112931000166'
async function limpar() {
  const co = await prisma.company.findFirst({ where: { cnpj: CNPJ }, select: { id: true } })
  if (!co) return
  await prisma.transaction.deleteMany({ where: { businessCreditCard: { companyId: co.id } } })
  await prisma.faturaCartaoPJ.deleteMany({ where: { companyId: co.id } }).catch(() => {})
  await prisma.businessCreditCard.deleteMany({ where: { companyId: co.id } })
  await prisma.loanInstallment.deleteMany({ where: { loan: { companyId: co.id } } })
  await prisma.loan.deleteMany({ where: { companyId: co.id } })
  await prisma.bankAccount.deleteMany({ where: { companyId: co.id } })
  await prisma.company.delete({ where: { id: co.id } }).catch(() => {})
}
afterAll(limpar)

describe('⭐ R89 — tudo que vence numa tela só', () => {
  it('parcelas (60 dias) e faturas em aberto viram LINHAS com origem e porta própria — e nenhuma conta nasce', async () => {
    await limpar()
    const companyId = (await prisma.company.create({ data: { name: 'r89', cnpj: CNPJ }, select: { id: true } })).id
    const banco = (await prisma.bankAccount.create({ data: { companyId, name: 'sicredi', bankCode: '748', balance: 0 }, select: { id: true } })).id
    const loanId = (await prisma.loan.create({ data: { companyId, bankAccountId: banco, lender: 'Sicredi', contractNumber: 'C41022227-1', principal: 10000, interestRateMonthly: 0, rateType: 'PRE', termMonths: 48, disbursementDate: new Date('2025-08-15T00:00:00Z'), firstDueDate: new Date('2025-09-15T00:00:00Z'), amortizationSystem: 'SAC', scheduleSource: 'IMPORTED', installmentsPaidBefore: 0, status: 'ACTIVE' } as never, select: { id: true } })).id
    const parc = (n: number, dia: string, status = 'OPEN') => prisma.loanInstallment.create({ data: { loanId, number: n, dueDate: new Date(`${dia}T00:00:00Z`), status, isEstimate: false, openingBalance: 0, interest: 0, amortization: 4147.07, correcao: 0, payment: 4147.07, closingBalance: 0 } as never })
    await parc(15, '2026-11-15', 'PAID')
    await parc(16, '2026-12-15')
    await parc(17, '2027-01-15')
    await parc(18, '2027-02-15') // fora dos 60 dias
    const cardId = (await prisma.businessCreditCard.create({ data: { companyId, name: 'Banrisul Mastercard', bankName: 'Banrisul', creditLimit: 30000, closingDay: 1, dueDay: 11 }, select: { id: true } })).id
    await prisma.transaction.create({ data: { businessCreditCardId: cardId, invoiceMonth: '2026-11', isCardPayment: false, type: 'DEBIT', amount: 11321.03, date: new Date('2026-10-20T12:00:00Z'), description: 'COMPRAS', lifecycle: 'EFFECTED', status: 'PENDING', origin: 'PDF_FATURA' } })

    const antes = await prisma.transaction.count()
    const r = await lerDeOutrasTelas(prisma, companyId, '2026-11-30')
    expect(await prisma.transaction.count()).toBe(antes)
    expect(ADAPTADOR_CRIA_CONTA).toBe(false)

    const p = r.linhas.filter((l) => l.tipo === 'parcela')
    expect(p.map((l) => l.quem)).toEqual(['Parcela 16/48 — Sicredi C41022227-1', 'Parcela 17/48 — Sicredi C41022227-1'])
    expect(r.totais.parcelas).toEqual({ n: 2, v: 8294.14 })
    expect(p.every((l) => l.origem === 'EMPRÉSTIMO' && l.acaoPorta.includes('porta única') && l.href.endsWith(loanId))).toBe(true)
    const f = r.linhas.filter((l) => l.tipo === 'fatura')
    expect(f.length).toBeGreaterThanOrEqual(1)
    expect(f.every((l) => l.origem === 'FATURA' && l.href.endsWith(cardId) && l.acaoPorta.includes('cartões'))).toBe(true)
    expect(f[0].valor).toBe(11321.03)
  })
})
