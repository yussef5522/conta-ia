/**
 * ⭐⭐⭐ R171 + R172 — A PORTA DA DIFERENÇA E O SOMA-FECHA HONESTO (11/12/2026).
 * Lei: `docs/mesa-emenda-referencia-v1.html` (emenda v1 APROVADA). Provas 2–5 do sprint, contra o banco de TESTE:
 *  2 · 1:1 ±0,02 concilia em 1 passo e o filho nasce sozinho (juros a mais · desconto a menos), DRE conta conta+filho
 *  3 · 0,03+: cada motivo lança na casa certa; sinal errado continua recusado; OUTRO exige categoria
 *  4 · desfazer apaga o filho, nos dois sinais, 1:1 e N:1
 *  5 · N:1: soma errada RECUSADA NO SERVIDOR (pela ROTA, sem a tela); soma certa + juros → concilia e o filho nasce
 * O caso do dono: a eletrosul, banco 40,02 × conta 40,00 — "Valor divergente… confirme a diferença" SEM porta.
 */
import { describe, it, expect, beforeEach, afterAll, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { prisma } from '@/lib/db'
import { resolverLinha } from '../resolver-linha'
import { corpoDoGesto, entradaDoResolver } from '../prontos'
import { desfazerNaMesa } from '../desfazer-da-mesa'
import { computeDreResult } from '@/app/api/empresas/[id]/dre/route'

let CTX: unknown = null
vi.mock('@/lib/auth/rbac', async (orig) => ({ ...(await orig<object>()), getAuthContext: vi.fn(async () => CTX) }))

const CNPJ = '41917311000155' // ⚠️ exclusivo deste arquivo
const EMAIL = 'mesa-emenda@teste.local'

async function limpar() {
  const co = await prisma.company.findFirst({ where: { cnpj: CNPJ }, select: { id: true } })
  if (!co) return
  const contas = (await prisma.bankAccount.findMany({ where: { companyId: co.id }, select: { id: true } })).map((c) => c.id)
  await prisma.auditLog.deleteMany({ where: { companyId: co.id } })
  const w = { OR: [{ bankAccountId: { in: contas } }, { supplier: { companyId: co.id } }] }
  await prisma.transaction.updateMany({ where: w, data: { reconciledWithId: null } })
  await prisma.transaction.deleteMany({ where: w })
  await prisma.category.deleteMany({ where: { companyId: co.id } })
  await prisma.company.delete({ where: { id: co.id } }).catch(() => {})
  await prisma.user.deleteMany({ where: { email: EMAIL } })
}

async function mundo() {
  await limpar()
  const companyId = (await prisma.company.create({ data: { name: 'mesa emenda', cnpj: CNPJ }, select: { id: true } })).id
  const user = await prisma.user.create({ data: { email: EMAIL, name: 'dono', password: 'x' }, select: { id: true } })
  const ctx = { user: { id: user.id, name: 'dono', email: EMAIL }, company: { id: companyId }, role: { id: 'r', name: 'OWNER', isSystemDefault: true }, permissions: ['*'], requirePermission: () => {} } as never
  CTX = ctx
  const banco = (await prisma.bankAccount.create({ data: { companyId, name: 'stone', bankCode: '197', balance: 0 }, select: { id: true } })).id
  const seg = (await prisma.category.create({ data: { companyId, name: 'Monitoramento e Segurança', type: 'EXPENSE', dreGroup: 'DESPESAS_ADMINISTRATIVAS' }, select: { id: true } })).id
  const mat = (await prisma.category.create({ data: { companyId, name: 'Material de Limpeza', type: 'EXPENSE', dreGroup: 'DESPESAS_ADMINISTRATIVAS' }, select: { id: true } })).id
  const sup = (await prisma.supplier.create({ data: { companyId, razaoSocial: 'NC ELETROSUL MONITORAMENTO' }, select: { id: true } })).id
  const conta = async (amount: number, categoryId = seg) => (await prisma.transaction.create({ data: { type: 'DEBIT', amount, description: `ELETROSUL nota ${amount}`, date: new Date('2026-12-09T00:00:00Z'), dueDate: new Date('2026-12-09T00:00:00Z'), lifecycle: 'PAYABLE', status: 'PENDING', origin: 'MANUAL', supplierId: sup, categoryId }, select: { id: true } })).id
  const linha = async (amount: number) => (await prisma.transaction.create({ data: { bankAccountId: banco, type: 'DEBIT', amount, description: 'NC ELETROSUL MONITORAMENTO LTDA - Pagamento', date: new Date('2026-12-11T12:00:00Z'), lifecycle: 'EFFECTED', status: 'PENDING', origin: 'OFX' }, select: { id: true } })).id
  return { companyId, ctx, banco, seg, mat, conta, linha }
}
type M = Awaited<ReturnType<typeof mundo>>
let m: M
beforeEach(async () => { m = await mundo() })
afterAll(limpar)

const casar = (linha: string, contaIds: string[], e: Record<string, unknown> = {}) =>
  resolverLinha(entradaDoResolver(corpoDoGesto(m.companyId, linha, 'CASAR_PAGAR', { contaIds }, e as never), m.ctx), prisma)

/** ⭐ prova 5 — pela ROTA de verdade (zod + handler), sem a tela */
async function pelaRota(corpo: Record<string, unknown>) {
  const { POST } = await import('@/app/api/conciliacao/resolver/route')
  const req = new NextRequest('http://t.local/api/conciliacao/resolver', { method: 'POST', body: JSON.stringify(corpo), headers: { 'content-type': 'application/json' } })
  const r = await POST(req)
  return { status: r.status, corpo: await r.json() as Record<string, unknown> }
}

async function filhos(l: string) {
  return prisma.transaction.findMany({
    where: { reconciledWithId: l, origin: 'ADJUSTMENT' },
    select: { amount: true, type: true, reconcileGroupId: true, category: { select: { name: true, dreGroup: true } } },
  })
}
async function liquidoDaDre() {
  const r = await computeDreResult(m.companyId, {
    startDate: new Date('2026-12-01T00:00:00Z'), endDate: new Date('2026-12-31T23:59:59Z'), regime: 'cash', view: 'realizado',
    searchRange: { start: new Date('2026-12-01T00:00:00Z'), end: new Date('2026-12-31T23:59:59Z') }, comparison: undefined,
  })
  return Math.round(Math.abs(r.totals.lucroLiquido ?? 0) * 100) / 100
}
const aberta = async (id: string) => (await prisma.transaction.findUnique({ where: { id }, select: { lifecycle: true } }))?.lifecycle

describe('⭐⭐⭐ R171 ② — AO CENTAVO: 1 clique, sem pergunta, o filho nasce sozinho', () => {
  it('a eletrosul: banco 40,02 × conta 40,00 → concilia SEM diferença declarada; +0,02 em Juros e Multas Bancárias; DRE 40,02', async () => {
    const c = await m.conta(40), l = await m.linha(40.02)
    await casar(l, [c]) // ⭐ o corpo que a tela manda no degrau FECHA: sem diferencaAceita, sem motivo
    expect(await aberta(c)).toBe('EFFECTED')
    expect(await filhos(l)).toEqual([{ amount: 0.02, type: 'DEBIT', reconcileGroupId: `dif-${c}`, category: { name: 'Juros e Multas Bancárias', dreGroup: 'DESPESAS_FINANCEIRAS' } }])
    expect(await liquidoDaDre()).toBe(40.02)
  })

  it('o sinal oposto: banco 39,98 × conta 40,00 → filho CREDIT em Descontos Obtidos; DRE 39,98', async () => {
    const c = await m.conta(40), l = await m.linha(39.98)
    await casar(l, [c])
    expect(await filhos(l)).toEqual([{ amount: 0.02, type: 'CREDIT', reconcileGroupId: `dif-${c}`, category: { name: 'Descontos Obtidos', dreGroup: 'RECEITAS_FINANCEIRAS' } }])
    expect(await liquidoDaDre()).toBe(39.98)
  })

  it('valor exato não cria filho nenhum', async () => {
    const c = await m.conta(40), l = await m.linha(40)
    await casar(l, [c])
    expect(await filhos(l)).toEqual([])
  })

  it('⭐ R171 ⑤ — a casa é FIXA: com "Juros e Encargos" ativa e sem a casa, nasce "Juros e Multas Bancárias" (o regex pegava a concorrente)', async () => {
    await prisma.category.create({ data: { companyId: m.companyId, name: 'Juros e Encargos', type: 'EXPENSE', dreGroup: 'DESPESAS_FINANCEIRAS' } })
    const c = await m.conta(40), l = await m.linha(40.02)
    await casar(l, [c])
    expect((await filhos(l))[0].category?.name).toBe('Juros e Multas Bancárias')
  })
})

describe('⭐⭐ R171 ③ — de 0,03 ao teto: TODO motivo vira lançamento, na casa dele', () => {
  it.each([
    ['JUROS', 100, 105, 'DEBIT', 'Juros e Multas Bancárias'],
    ['MULTA', 100, 102, 'DEBIT', 'Juros e Multas Bancárias'],
    ['TARIFA', 100, 103.5, 'DEBIT', 'Tarifas Bancárias'],
    ['DESCONTO', 1175.64, 1164, 'CREDIT', 'Descontos Obtidos'],
  ] as const)('%s: conta %s × banco %s → %s em %s', async (motivo, vc, vb, tipo, casa) => {
    const c = await m.conta(vc), l = await m.linha(vb)
    const dif = Math.round((vb - vc) * 100) / 100
    await casar(l, [c], { diferenca: { valor: dif, motivo } })
    const f = await filhos(l)
    expect(f).toHaveLength(1)
    expect(f[0]).toMatchObject({ amount: Math.abs(dif), type: tipo, category: { name: casa } })
    expect(await liquidoDaDre()).toBe(vb)
  })

  it('OUTRO com a categoria do dono → lança nela', async () => {
    const c = await m.conta(100), l = await m.linha(104)
    await casar(l, [c], { diferenca: { valor: 4, motivo: 'OUTRO', livre: 'frete', categoriaDoOutro: m.mat } })
    expect((await filhos(l))[0]).toMatchObject({ amount: 4, type: 'DEBIT', category: { name: 'Material de Limpeza' } })
  })

  it('⛔ OUTRO SEM categoria é recusado — nada grava', async () => {
    const c = await m.conta(100), l = await m.linha(104)
    await expect(casar(l, [c], { diferenca: { valor: 4, motivo: 'OUTRO', livre: 'frete' } })).rejects.toThrow(/categoria da diferença/)
    expect(await aberta(c)).toBe('PAYABLE')
    expect(await filhos(l)).toEqual([])
  })

  it.each([['JUROS', 105, 100], ['TARIFA', 105, 100], ['DESCONTO', 100, 105]] as const)('⛔ sinal errado: %s com conta %s × banco %s é recusado', async (motivo, vc, vb) => {
    const c = await m.conta(vc), l = await m.linha(vb)
    await expect(casar(l, [c], { diferenca: { valor: vb - vc, motivo } })).rejects.toThrow(/A MAIS|A MENOS/)
    expect(await aberta(c)).toBe('PAYABLE')
  })

  it('⛔ acima de 0,02 SEM nome continua recusado (a porta é o motivo)', async () => {
    const c = await m.conta(100), l = await m.linha(100.03)
    await expect(casar(l, [c])).rejects.toThrow(/confirme a diferença/)
  })
})

describe('⭐⭐ prova 4 — desfazer apaga o filho junto, nos dois sinais, 1:1 e N:1', () => {
  it.each([[40.02], [39.98]])('1:1 banco %s × conta 40 → desfazer: conta aberta, filho some', async (vb) => {
    const c = await m.conta(40), l = await m.linha(vb)
    await casar(l, [c])
    expect(await filhos(l)).toHaveLength(1)
    await desfazerNaMesa(prisma, m.ctx, { companyId: m.companyId, txId: l, categoriaAnterior: null })
    expect(await prisma.transaction.count({ where: { reconciledWithId: l } })).toBe(0)
    expect(await aberta(c)).toBe('PAYABLE')
  })

  it.each([[150.02], [149.98]])('N:1 banco %s × contas 100+50 → desfazer: as duas abertas, filho some', async (vb) => {
    const a = await m.conta(100), b = await m.conta(50), l = await m.linha(vb)
    await casar(l, [b, a])
    expect(await filhos(l)).toHaveLength(1)
    await desfazerNaMesa(prisma, m.ctx, { companyId: m.companyId, txId: l, categoriaAnterior: null })
    expect(await prisma.transaction.count({ where: { reconciledWithId: l } })).toBe(0)
    expect([await aberta(a), await aberta(b)]).toEqual(['PAYABLE', 'PAYABLE'])
  })
})

describe('⭐⭐⭐ R172 — o SOMA-FECHA honesto: o SERVIDOR confere a soma do N:1', () => {
  it('⛔ prova 5 — soma errada pela ROTA (sem a tela): 422/400 com o porquê, e NADA grava', async () => {
    const a = await m.conta(100), b = await m.conta(50), l = await m.linha(200)
    const r = await pelaRota({ empresaId: m.companyId, txId: l, acao: 'CASAR_PAGAR', contaIds: [a, b] })
    expect(r.status).toBeGreaterThanOrEqual(400)
    expect(String(r.corpo.erro)).toMatch(/soma não fecha/)
    expect([await aberta(a), await aberta(b)]).toEqual(['PAYABLE', 'PAYABLE'])
    expect(await prisma.transaction.count({ where: { reconciledWithId: l } })).toBe(0)
  })

  it('soma certa + juros nomeados (pela rota) → concilia, o filho nasce na MAIOR conta, e a linha herda a categoria DELA (R173 ③)', async () => {
    const pequena = await m.conta(50, m.mat), maior = await m.conta(100, m.seg), l = await m.linha(155)
    const r = await pelaRota({ empresaId: m.companyId, txId: l, acao: 'CASAR_PAGAR', contaIds: [pequena, maior], diferencaAceita: 5, motivoDaDiferenca: 'JUROS' })
    expect(r.status).toBe(200)
    expect([await aberta(pequena), await aberta(maior)]).toEqual(['EFFECTED', 'EFFECTED'])
    expect(await filhos(l)).toEqual([{ amount: 5, type: 'DEBIT', reconcileGroupId: `dif-${maior}`, category: { name: 'Juros e Multas Bancárias', dreGroup: 'DESPESAS_FINANCEIRAS' } }])
    expect((await prisma.transaction.findUnique({ where: { id: l }, select: { categoryId: true } }))?.categoryId).toBe(m.seg)
    expect(await liquidoDaDre()).toBe(155)
  })

  it('N:1 ao centavo (±0,02) fecha sem pergunta e lança sozinho', async () => {
    const a = await m.conta(100), b = await m.conta(50), l = await m.linha(150.01)
    await casar(l, [a, b])
    expect((await filhos(l))[0]).toMatchObject({ amount: 0.01, type: 'DEBIT' })
  })

  it('⛔ N:1 com juros declarados no sinal errado é recusado no servidor', async () => {
    const a = await m.conta(100), b = await m.conta(50), l = await m.linha(145)
    await expect(casar(l, [a, b], { diferenca: { valor: -5, motivo: 'JUROS' } })).rejects.toThrow(/A MAIS/)
    expect([await aberta(a), await aberta(b)]).toEqual(['PAYABLE', 'PAYABLE'])
  })
})

describe('⭐⭐ R173 ② — prova 6: o buraco do bulk-confirmar FECHA', () => {
  it('⛔ o lote legado (`pairs`, o wizard) com conta SEM categoria → PEDE_CATEGORIA, nada concilia', async () => {
    const c = (await prisma.transaction.create({ data: { type: 'DEBIT', amount: 40, description: 'conta sem nome', date: new Date('2026-12-09T00:00:00Z'), dueDate: new Date('2026-12-09T00:00:00Z'), lifecycle: 'PAYABLE', status: 'PENDING', origin: 'MANUAL', supplier: { create: { companyId: m.companyId, razaoSocial: 'SEM CATEGORIA LTDA' } } }, select: { id: true } })).id
    const l = await m.linha(40)
    const { POST } = await import('@/app/api/conciliacao/bulk-confirmar/route')
    const r = await POST(new NextRequest('http://t.local/api/conciliacao/bulk-confirmar', { method: 'POST', body: JSON.stringify({ pairs: [{ ofxTransactionId: l, candidateId: c }] }), headers: { 'content-type': 'application/json' } }))
    const corpo = await r.json() as { reconciled: number; failed: number; errors: Array<{ error: string }> }
    expect(corpo).toMatchObject({ reconciled: 0, failed: 1 })
    expect(corpo.errors[0].error).toMatch(/^PEDE_CATEGORIA/)
    expect(await aberta(c)).toBe('PAYABLE')
    expect(await prisma.transaction.count({ where: { reconciledWithId: l } })).toBe(0)
  })

  it('e com categoria o mesmo lote concilia (a trava não trava o caminho legítimo)', async () => {
    const c = await m.conta(40), l = await m.linha(40)
    const { POST } = await import('@/app/api/conciliacao/bulk-confirmar/route')
    const r = await POST(new NextRequest('http://t.local/api/conciliacao/bulk-confirmar', { method: 'POST', body: JSON.stringify({ pairs: [{ ofxTransactionId: l, candidateId: c }] }), headers: { 'content-type': 'application/json' } }))
    expect(await r.json()).toMatchObject({ reconciled: 1, failed: 0 })
  })
})
