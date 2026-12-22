/**
 * ⭐⭐⭐ R88 — A DIFERENÇA DECLARADA TEM SINAL E TEM DESTINO (30/11/2026).
 * O caso do dono (lei `docs/contas-referencia.html`, PONTE): banco 135 × conta 110, 10 dias de atraso.
 * Roda de verdade contra o banco de TESTE: resolver → reconcile → DRE realizado → saldo → desfazer.
 */
import { describe, it, expect, beforeEach, afterAll } from 'vitest'
import { prisma } from '@/lib/db'
import { resolverLinha } from '../resolver-linha'
import { corpoDoGesto, entradaDoResolver } from '../prontos'
import { desfazerNaMesa } from '../desfazer-da-mesa'
import { computeDreResult } from '@/app/api/empresas/[id]/dre/route'
import { sinalConfere, destinoDaDiferenca } from '../diferenca-financeira'

const CNPJ = '30112911000188' // ⚠️ exclusivo deste arquivo
const EMAIL = 'dif-fin@teste.local'

async function limpar() {
  const co = await prisma.company.findFirst({ where: { cnpj: CNPJ }, select: { id: true } })
  if (!co) return
  const contas = (await prisma.bankAccount.findMany({ where: { companyId: co.id }, select: { id: true } })).map((c) => c.id)
  await prisma.auditLog.deleteMany({ where: { companyId: co.id } })
  const w = { OR: [{ bankAccountId: { in: contas } }, { supplier: { companyId: co.id } }] }
  await prisma.transaction.updateMany({ where: w, data: { reconciledWithId: null } })
  await prisma.transaction.deleteMany({ where: w })
  await prisma.transaction.deleteMany({ where: { businessCreditCard: { companyId: co.id } } })
  await prisma.faturaCartaoPJ.deleteMany({ where: { companyId: co.id } }).catch(() => {})
  await prisma.businessCreditCard.deleteMany({ where: { companyId: co.id } })
  await prisma.company.delete({ where: { id: co.id } }).catch(() => {})
  await prisma.user.deleteMany({ where: { email: EMAIL } })
}

async function mundo() {
  await limpar()
  const companyId = (await prisma.company.create({ data: { name: 'dif fin', cnpj: CNPJ }, select: { id: true } })).id
  const user = await prisma.user.create({ data: { email: EMAIL, name: 'dono', password: 'x' }, select: { id: true } })
  const ctx = { user: { id: user.id, name: 'dono', email: EMAIL }, company: { id: companyId }, role: { id: 'r', name: 'OWNER', isSystemDefault: true }, permissions: ['*'], requirePermission: () => {} } as never
  const banco = (await prisma.bankAccount.create({ data: { companyId, name: 'banrisul', bankCode: '041', balance: 0 }, select: { id: true } })).id
  const cat = (await prisma.category.create({ data: { companyId, name: 'Energia Elétrica', type: 'EXPENSE', dreGroup: 'DESPESAS_ADMINISTRATIVAS' }, select: { id: true } })).id
  const sup = (await prisma.supplier.create({ data: { companyId, razaoSocial: 'CEEE EQUATORIAL' }, select: { id: true } })).id
  const conta = async (amount: number) => (await prisma.transaction.create({ data: { type: 'DEBIT', amount, description: 'CEEE EQUATORIAL fatura out', date: new Date('2026-11-10T00:00:00Z'), dueDate: new Date('2026-11-10T00:00:00Z'), lifecycle: 'PAYABLE', status: 'PENDING', origin: 'MANUAL', supplierId: sup, categoryId: cat }, select: { id: true } })).id
  const linha = async (amount: number) => (await prisma.transaction.create({ data: { bankAccountId: banco, type: 'DEBIT', amount, description: 'PAGAMENTO CEEE EQUATORIAL', date: new Date('2026-11-20T12:00:00Z'), lifecycle: 'EFFECTED', status: 'PENDING', origin: 'OFX' }, select: { id: true } })).id
  return { companyId, ctx, banco, cat, conta, linha }
}
type M = Awaited<ReturnType<typeof mundo>>
let m: M
beforeEach(async () => { m = await mundo() })
afterAll(limpar)

const casar = (linha: string, conta: string, e: Record<string, unknown>) =>
  resolverLinha(entradaDoResolver(corpoDoGesto(m.companyId, linha, 'CASAR_PAGAR', { contaId: conta }, e as never), m.ctx), prisma)

async function dre() {
  const r = await computeDreResult(m.companyId, {
    startDate: new Date('2026-11-01T00:00:00Z'), endDate: new Date('2026-11-30T23:59:59Z'), regime: 'cash', view: 'realizado',
    searchRange: { start: new Date('2026-11-01T00:00:00Z'), end: new Date('2026-11-30T23:59:59Z') }, comparison: undefined,
  })
  return r
}
/** o saldo pela régua do saldo (`recalcular.ts`): só `reconciledWithId: null` na conta */
async function saidaNoSaldo() {
  const a = await prisma.transaction.aggregate({ where: { bankAccountId: m.banco, reconciledWithId: null, type: 'DEBIT', lifecycle: 'EFFECTED' }, _sum: { amount: true } })
  return Math.round((a._sum.amount ?? 0) * 100) / 100
}

describe('⭐ R88 — a régua pura', () => {
  it('sinal: juros/multa exigem A MAIS, desconto A MENOS; destino financeiro só juros/multa', () => {
    expect(sinalConfere('JUROS', 25)).toBe(true)
    expect(sinalConfere('JUROS', -25)).toBe(false)
    expect(sinalConfere('MULTA', -1)).toBe(false)
    expect(sinalConfere('DESCONTO', -25)).toBe(true)
    expect(sinalConfere('DESCONTO', 25)).toBe(false)
    expect(destinoDaDiferenca('JUROS', 25)).toMatchObject({ lancamento: 'DESPESA_FINANCEIRA', valor: 25, dre: true, tipo: 'DEBIT', casa: 'JUROS_MULTAS_BANCARIAS' })
    // ⭐ R171 ③ (lei `docs/mesa-emenda-referencia-v4.html`) — o desconto deixou de ser só rastro: vira receita financeira
    expect(destinoDaDiferenca('DESCONTO', -25)).toMatchObject({ lancamento: 'RECEITA_FINANCEIRA', dre: true, tipo: 'CREDIT', casa: 'DESCONTOS_OBTIDOS' })
  })
})

describe('⭐⭐ R88 — o 110 × 135 do dono, de ponta a ponta', () => {
  it('juros declarados + atraso: conta paga, 25 em DESPESA FINANCEIRA no DRE, saldo conta a linha UMA vez, e o desfazer tira tudo', async () => {
    const c = await m.conta(110), l = await m.linha(135)
    await casar(l, c, { diferenca: { valor: 25, motivo: 'JUROS' }, distanciaAceita: 10 })

    const conta = await prisma.transaction.findUnique({ where: { id: c }, select: { lifecycle: true, status: true, reconciledWithId: true, amount: true } })
    expect(conta).toMatchObject({ lifecycle: 'EFFECTED', status: 'RECONCILED', reconciledWithId: l, amount: 110 })
    const filhos = await prisma.transaction.findMany({ where: { reconciledWithId: l, origin: 'ADJUSTMENT' }, select: { amount: true, notes: true, category: { select: { dreGroup: true, name: true } } } })
    expect(filhos).toHaveLength(1)
    expect(filhos[0].amount).toBe(25)
    expect(filhos[0].category?.dreGroup).toBe('DESPESAS_FINANCEIRAS')
    expect(filhos[0].notes).toContain('CEEE EQUATORIAL')
    expect(filhos[0].notes).toContain('135.00')

    const r = await dre()
    const porCat = JSON.stringify(r)
    expect(porCat).toContain('Juros e Multas Bancárias')
    // o DRE realizado soma 110 (energia) + 25 (juros) = 135 — nem 110, nem 160
    expect(Math.round(Math.abs(r.totals.lucroLiquido ?? 0) * 100) / 100).toBe(135)
    expect(await saidaNoSaldo()).toBe(135)
    const audit = await prisma.auditLog.count({ where: { companyId: m.companyId, entityType: 'DiferencaFinanceira', action: 'CREATE' } })
    expect(audit).toBe(1)

    await desfazerNaMesa(prisma, m.ctx, { companyId: m.companyId, txId: l, categoriaAnterior: null })
    expect(await prisma.transaction.count({ where: { reconciledWithId: l } })).toBe(0)
    expect((await prisma.transaction.findUnique({ where: { id: c }, select: { lifecycle: true } }))?.lifecycle).toBe('PAYABLE')
    expect(await saidaNoSaldo()).toBe(135)
  })

  it('multa também vira despesa financeira', async () => {
    const c = await m.conta(110), l = await m.linha(135)
    await casar(l, c, { diferenca: { valor: 25, motivo: 'MULTA' }, distanciaAceita: 10 })
    expect(await prisma.transaction.count({ where: { reconciledWithId: l, origin: 'ADJUSTMENT' } })).toBe(1)
  })

  it('⛔ "juros" pagando A MENOS é recusado e diz porquê — nada grava', async () => {
    const c = await m.conta(135), l = await m.linha(110)
    await expect(casar(l, c, { diferenca: { valor: -25, motivo: 'JUROS' }, distanciaAceita: 10 })).rejects.toThrow(/A MAIS/)
    expect((await prisma.transaction.findUnique({ where: { id: c }, select: { lifecycle: true } }))?.lifecycle).toBe('PAYABLE')
    expect(await prisma.transaction.count({ where: { origin: 'ADJUSTMENT', bankAccountId: m.banco } })).toBe(0)
  })

  it('⛔ "desconto" com diferença POSITIVA é recusado', async () => {
    const c = await m.conta(110), l = await m.linha(135)
    await expect(casar(l, c, { diferenca: { valor: 25, motivo: 'DESCONTO' }, distanciaAceita: 10 })).rejects.toThrow(/A MENOS/)
  })

  it('⭐ R171 ③ — desconto pagando a menos vira RECEITA FINANCEIRA (filho CREDIT em Descontos Obtidos); o DRE fecha com o banco', async () => {
    // ⛔ antes (R88) o desconto era "ajuste declarado, só rastro" — o DRE via 135 de despesa e o banco 110.
    const c = await m.conta(135), l = await m.linha(110)
    await casar(l, c, { diferenca: { valor: -25, motivo: 'DESCONTO' }, distanciaAceita: 10 })
    const f = await prisma.transaction.findMany({ where: { reconciledWithId: l, origin: 'ADJUSTMENT' }, select: { amount: true, type: true, category: { select: { name: true, dreGroup: true } } } })
    expect(f).toEqual([{ amount: 25, type: 'CREDIT', category: { name: 'Descontos Obtidos', dreGroup: 'RECEITAS_FINANCEIRAS' } }])
    const n = (await prisma.transaction.findUnique({ where: { id: c }, select: { notes: true } }))?.notes ?? ''
    expect(n).toContain('desconto')
    expect(Math.round(Math.abs((await dre()).totals.lucroLiquido ?? 0) * 100) / 100).toBe(110)
    expect(await saidaNoSaldo()).toBe(110)
  })
})

describe('⭐⭐ R88 — a FATURA de cartão: juros declarados viram o MESMO destino', () => {
  it('pagou 10 a mais com "juros": despesa financeira de 10, fora do saldo; o desfazer apaga', async () => {
    const cardId = (await prisma.businessCreditCard.create({ data: { companyId: m.companyId, name: 'Carter', creditLimit: 9000, closingDay: 5, dueDay: 15 }, select: { id: true } })).id
    await prisma.transaction.create({ data: { businessCreditCardId: cardId, invoiceMonth: '2026-10', isCardPayment: false, type: 'DEBIT', amount: 100, date: new Date('2026-09-20T12:00:00Z'), description: 'COMPRA', lifecycle: 'EFFECTED', status: 'PENDING', origin: 'PDF_FATURA' } })
    const l = await m.linha(110)
    await resolverLinha(entradaDoResolver(corpoDoGesto(m.companyId, l, 'PGTO_CARTAO', { cardId, invoiceMonth: '2026-10', diferencaAceita: 10, motivoDaDiferenca: 'JUROS' }), m.ctx), prisma)
    const f = await prisma.transaction.findMany({ where: { reconciledWithId: l, origin: 'ADJUSTMENT' }, select: { amount: true, category: { select: { dreGroup: true } } } })
    expect(f).toEqual([{ amount: 10, category: { dreGroup: 'DESPESAS_FINANCEIRAS' } }])
    expect(await saidaNoSaldo()).toBe(110)
    await desfazerNaMesa(prisma, m.ctx, { companyId: m.companyId, txId: l, categoriaAnterior: null })
    expect(await prisma.transaction.count({ where: { reconciledWithId: l } })).toBe(0)
  })
})

describe('⭐⭐ B2 (22/12, conserto único) — a FAIXA NOVA: acima do teto e até 50% da conta, de ponta a ponta', () => {
  it('o caso I.: 475,38 × 417,00 (14,0% da conta) fecha em JUROS DE ATRASO; o filho nasce na mesma casa; a auditoria marca "acima do teto"; o desfazer apaga junto', async () => {
    const c = await m.conta(417), l = await m.linha(475.38)
    await casar(l, c, { diferenca: { valor: 58.38, motivo: 'JUROS' }, distanciaAceita: 10 })
    const filhos = await prisma.transaction.findMany({ where: { reconciledWithId: l, origin: 'ADJUSTMENT' }, select: { amount: true, category: { select: { dreGroup: true, name: true } } } })
    expect(filhos).toEqual([{ amount: 58.38, category: { dreGroup: 'DESPESAS_FINANCEIRAS', name: 'Juros e Multas Bancárias' } }])
    const a = await prisma.auditLog.findFirstOrThrow({ where: { companyId: m.companyId, entityType: 'DiferencaFinanceira', action: 'CREATE' } })
    expect(JSON.parse(String(a.metadata))).toMatchObject({ motivo: 'JUROS', valor: 58.38, faixa: 'ACIMA_DO_TETO' })
    await desfazerNaMesa(prisma, m.ctx, { companyId: m.companyId, txId: l, categoriaAnterior: null })
    expect(await prisma.transaction.count({ where: { reconciledWithId: l } })).toBe(0)
  })
  it('o lado são: dentro do teto (135 × 110) a auditoria NÃO marca faixa; acima de 50% (320 × 200) o servidor recusa mesmo nomeada', async () => {
    const c = await m.conta(110), l = await m.linha(135)
    await casar(l, c, { diferenca: { valor: 25, motivo: 'JUROS' }, distanciaAceita: 10 })
    const a = await prisma.auditLog.findFirstOrThrow({ where: { companyId: m.companyId, entityType: 'DiferencaFinanceira', action: 'CREATE' } })
    expect(JSON.parse(String(a.metadata)).faixa).toBeUndefined()
    const c2 = await m.conta(200), l2 = await m.linha(320)
    await expect(casar(l2, c2, { diferenca: { valor: 120, motivo: 'JUROS' }, distanciaAceita: 10 })).rejects.toThrow('diferença +120,00 · 60,0% da conta')
  })
})
