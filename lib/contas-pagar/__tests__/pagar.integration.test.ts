/**
 * ⭐⭐⭐ R90 — PAGAR TEM UM EFEITO SÓ (30/11/2026). Banco de TESTE, nada mockado.
 * individual × lote = mesmo efeito e mesmo DRE realizado · efetivar sem linha = casável + desfazer ·
 * paguei por fora (cofre) = saída de verdade · sem conta de saída = recusa · a torta (PAYABLE com
 * data, o bug velho) se acerta pela mesma porta.
 */
import { describe, it, expect, beforeEach, afterAll } from 'vitest'
import { prisma } from '@/lib/db'
import { pagarContas, desfazerPagamento, estadoDoPagamento, PagarError, resgatarPagasTrancadas } from '../pagar'
import { computeDreResult } from '@/app/api/empresas/[id]/dre/route'
import { lerExtrasDaMesa } from '@/lib/conciliacao/mesa-extras'
import { resolverLinha } from '@/lib/conciliacao/resolver-linha'
import { corpoDoGesto, entradaDoResolver } from '@/lib/conciliacao/prontos'

const CNPJ = '30112921000177' // ⚠️ exclusivo deste arquivo
const EMAIL = 'pagar-r90@teste.local'

async function limpar() {
  const co = await prisma.company.findFirst({ where: { cnpj: CNPJ }, select: { id: true } })
  if (!co) return
  const contas = (await prisma.bankAccount.findMany({ where: { companyId: co.id }, select: { id: true } })).map((c) => c.id)
  await prisma.auditLog.deleteMany({ where: { companyId: co.id } })
  const w = { OR: [{ bankAccountId: { in: contas } }, { supplier: { companyId: co.id } }, { category: { companyId: co.id } }] }
  await prisma.transaction.updateMany({ where: w, data: { reconciledWithId: null } })
  await prisma.transaction.deleteMany({ where: w })
  await prisma.company.delete({ where: { id: co.id } }).catch(() => {})
  await prisma.user.deleteMany({ where: { email: EMAIL } })
}

async function mundo() {
  await limpar()
  const companyId = (await prisma.company.create({ data: { name: 'pagar r90', cnpj: CNPJ }, select: { id: true } })).id
  const user = await prisma.user.create({ data: { email: EMAIL, name: 'dono', password: 'x' }, select: { id: true } })
  const ctx = { user: { id: user.id, name: 'dono', email: EMAIL }, company: { id: companyId }, role: { id: 'r', name: 'OWNER', isSystemDefault: true }, permissions: ['*'], requirePermission: () => {} } as never
  const banco = (await prisma.bankAccount.create({ data: { companyId, name: 'banrisul', bankCode: '041', balance: 0, accountType: 'CHECKING' }, select: { id: true } })).id
  const cofre = (await prisma.bankAccount.create({ data: { companyId, name: 'caixa loja/cofre', balance: 1000, accountType: 'CASH' } as never, select: { id: true } })).id
  const cat = (await prisma.category.create({ data: { companyId, name: 'Energia Elétrica', type: 'EXPENSE', dreGroup: 'DESPESAS_ADMINISTRATIVAS' }, select: { id: true } })).id
  const sup = (await prisma.supplier.create({ data: { companyId, razaoSocial: 'CEEE EQUATORIAL' }, select: { id: true } })).id
  const conta = async (amount: number, extra: Record<string, unknown> = {}) => (await prisma.transaction.create({
    data: { type: 'DEBIT', amount, description: `CEEE ${amount}`, date: new Date('2026-11-10T00:00:00Z'), dueDate: new Date('2026-11-10T00:00:00Z'), lifecycle: 'PAYABLE', status: 'PENDING', origin: 'MANUAL', supplierId: sup, categoryId: cat, ...extra },
    select: { id: true },
  })).id
  return { companyId, ctx, banco, cofre, cat, conta }
}
let m: Awaited<ReturnType<typeof mundo>>
beforeEach(async () => { m = await mundo() })
afterAll(limpar)

const dia = new Date('2026-11-20T12:00:00Z')
async function dreDespesa() {
  const r = await computeDreResult(m.companyId, {
    startDate: new Date('2026-11-01T00:00:00Z'), endDate: new Date('2026-11-30T23:59:59Z'), regime: 'cash', view: 'realizado',
    searchRange: { start: new Date('2026-11-01T00:00:00Z'), end: new Date('2026-11-30T23:59:59Z') }, comparison: undefined,
  })
  return Math.round(Math.abs(r.totals.lucroLiquido ?? 0) * 100) / 100
}
const ler = (id: string) => prisma.transaction.findUniqueOrThrow({ where: { id }, select: { lifecycle: true, status: true, paymentDate: true, bankAccountId: true, reconciledWithId: true } })

describe('⭐⭐⭐ R90 — pagar tem UM efeito só', () => {
  it('individual × lote: o MESMO registro e os dois no DRE realizado', async () => {
    const a = await m.conta(100), b = await m.conta(50), c = await m.conta(25)
    await pagarContas(prisma, m.ctx, { companyId: m.companyId, ids: [a], paymentDate: dia, bankAccountId: m.banco, via: 'individual' })
    await pagarContas(prisma, m.ctx, { companyId: m.companyId, ids: [b, c], paymentDate: dia, bankAccountId: m.banco, via: 'lote' })
    const [ra, rb] = [await ler(a), await ler(b)]
    expect(ra).toEqual(rb)
    expect(ra).toMatchObject({ lifecycle: 'EFFECTED', status: 'PENDING', bankAccountId: m.banco })
    expect(await dreDespesa()).toBe(175)
  })

  it('efetivar sem linha do banco: paga MAS casável — a mesa oferece, casa (ORPHAN) e o desfazer existe', async () => {
    const a = await m.conta(135)
    await pagarContas(prisma, m.ctx, { companyId: m.companyId, ids: [a], paymentDate: dia, bankAccountId: m.banco, via: 'efetivar' })
    expect(estadoDoPagamento({ ...(await ler(a)), accountType: 'CHECKING' })).toBe('AGUARDANDO_EXTRATO')
    const ex = await lerExtrasDaMesa(prisma, m.companyId)
    expect(ex.abertas.find((x) => x.id === a)?.aguardandoExtrato).toBe(true)

    // o extrato chega → casa pela porta da mesa
    const linha = (await prisma.transaction.create({ data: { bankAccountId: m.banco, type: 'DEBIT', amount: 135, description: 'PAGAMENTO CEEE', date: dia, lifecycle: 'EFFECTED', status: 'PENDING', origin: 'OFX' }, select: { id: true } })).id
    await resolverLinha(entradaDoResolver(corpoDoGesto(m.companyId, linha, 'CASAR_PAGAR', { contaId: a }), m.ctx), prisma)
    expect((await ler(a)).reconciledWithId).toBe(linha)
    // ⛔ casada não se despaga por aqui (desfaz na conciliação)
    await expect(desfazerPagamento(prisma, m.ctx, { companyId: m.companyId, id: a })).rejects.toThrow(/conciliação/)
  })

  it('desfazer o pagamento devolve a conta EXATAMENTE como estava (aberta, sem conta, saldo de volta)', async () => {
    const a = await m.conta(80)
    const antes = await ler(a)
    await pagarContas(prisma, m.ctx, { companyId: m.companyId, ids: [a], paymentDate: dia, bankAccountId: m.banco, via: 'individual' })
    const saldoPago = (await prisma.bankAccount.findUniqueOrThrow({ where: { id: m.banco }, select: { balance: true } })).balance
    await desfazerPagamento(prisma, m.ctx, { companyId: m.companyId, id: a })
    expect(await ler(a)).toEqual(antes)
    const saldoDepois = (await prisma.bankAccount.findUniqueOrThrow({ where: { id: m.banco }, select: { balance: true } })).balance
    expect(Math.round((saldoDepois - saldoPago) * 100) / 100).toBe(80)
    expect(await dreDespesa()).toBe(0)
  })

  it('paguei por fora (cofre): saída de verdade no caixa, RECONCILED (não espera extrato), no DRE', async () => {
    const a = await m.conta(40)
    await pagarContas(prisma, m.ctx, { companyId: m.companyId, ids: [a], paymentDate: dia, bankAccountId: m.cofre, via: 'por-fora' })
    expect(await ler(a)).toMatchObject({ lifecycle: 'EFFECTED', status: 'RECONCILED', bankAccountId: m.cofre })
    expect(await dreDespesa()).toBe(40)
    const ex = await lerExtrasDaMesa(prisma, m.companyId)
    expect(ex.abertas.some((x) => x.id === a)).toBe(false)
  })

  it('⛔ sem conta de saída: recusa ENSINANDO, nada grava', async () => {
    const a = await m.conta(10)
    await expect(pagarContas(prisma, m.ctx, { companyId: m.companyId, ids: [a], paymentDate: dia, bankAccountId: null, via: 'individual' })).rejects.toMatchObject({ code: 'PEDE_CONTA_DE_SAIDA' })
    expect((await ler(a)).lifecycle).toBe('PAYABLE')
    expect(PagarError).toBeDefined()
  })

  it('a torta (PAYABLE com data, o bug da "marcar como paga" velha) se acerta pela mesma porta e entra no DRE', async () => {
    const a = await m.conta(651, { paymentDate: dia, status: 'RECONCILED' })
    expect(await dreDespesa()).toBe(0)
    await pagarContas(prisma, m.ctx, { companyId: m.companyId, ids: [a], paymentDate: dia, bankAccountId: m.cofre, via: 'individual' })
    expect(await dreDespesa()).toBe(651)
  })

  it('o RESGATE das trancadas: simula → grava → regrava = 0; as do cofre NÃO mexem; nada se recria', async () => {
    const trancada = async (amount: number, banco: string) => (await prisma.transaction.create({ data: { type: 'DEBIT', amount, description: 'efetivada velha', date: dia, dueDate: new Date('2026-11-10T00:00:00Z'), paymentDate: dia, lifecycle: 'EFFECTED', status: 'RECONCILED', origin: 'MANUAL', bankAccountId: banco, categoryId: m.cat }, select: { id: true } })).id
    const noBanco = await trancada(300, m.banco)
    const noCofre = await trancada(70, m.cofre)
    // ⛔ ESTABILIZAR (10/12) — "nada se recria" é sobre ESTA empresa (o resgate recebe o companyId): o `count()` sem filtro
    // contava as transações que os OUTROS arquivos criam/apagam em paralelo (vermelho medido só na suíte cheia)
    const daEmpresa = { OR: [{ bankAccount: { companyId: m.companyId } }, { category: { companyId: m.companyId } }] }
    const antes = await prisma.transaction.count({ where: daEmpresa })
    expect(await resgatarPagasTrancadas(prisma, m.companyId, { gravar: false })).toEqual({ candidatas: 1, valor: 300, gravadas: 0 })
    expect((await ler(noBanco)).status).toBe('RECONCILED')
    expect(await resgatarPagasTrancadas(prisma, m.companyId, { gravar: true })).toEqual({ candidatas: 1, valor: 300, gravadas: 1 })
    expect(await resgatarPagasTrancadas(prisma, m.companyId, { gravar: true })).toEqual({ candidatas: 0, valor: 0, gravadas: 0 })
    expect(await ler(noBanco)).toMatchObject({ status: 'PENDING', lifecycle: 'EFFECTED' })
    expect((await ler(noCofre)).status).toBe('RECONCILED')
    expect(await prisma.transaction.count({ where: daEmpresa })).toBe(antes)
    expect((await lerExtrasDaMesa(prisma, m.companyId)).abertas.find((x) => x.id === noBanco)?.aguardandoExtrato).toBe(true)
  })
})
