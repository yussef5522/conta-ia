/**
 * ⭐⭐⭐ R173 — A CATEGORIA MORA NA MESA (11/12/2026, lei `docs/mesa-emenda-referencia-v4.html`).
 * Provas 7 e 8 do sprint, contra o banco de TESTE e pela ROTA da caixa de verdade:
 *  7 · ⛔ REVOGADA pelo R177 ⑤ (lei v4, pente do dono 01:34): o chip TEM/SUGERE/SEM no cartão esquerdo virou o
 *      SELO-REFLEXO (só com par conhecido; sem par = vazio). Fica a prova de que a rota NÃO manda mais o chip e de
 *      que a categoria chega pela RESPOSTA (o gesto CATEGORIA pela porta única → grava NA LINHA com rastro)
 *  8 · o sentinela conta SÓ linha real do banco; transferência · fatura · ignorada · com filhas ficam fora;
 *      o número da rota é o MESMO da régua (query bate com a tela)
 */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { prisma } from '@/lib/db'
import { resolverLinha } from '../resolver-linha'
import { corpoDoGesto, entradaDoResolver } from '../prontos'
import { seloReflexo, contarSentinela } from '../categoria-da-linha'

let CTX: unknown = null
vi.mock('@/lib/auth/rbac', async (orig) => ({ ...(await orig<object>()), getAuthContext: vi.fn(async () => CTX) }))

const CNPJ = '52038144000107' // ⚠️ exclusivo deste arquivo
const EMAIL = 'mesa-r173@teste.local'

async function limpar() {
  const co = await prisma.company.findFirst({ where: { cnpj: CNPJ }, select: { id: true } })
  if (!co) return
  const contas = (await prisma.bankAccount.findMany({ where: { companyId: co.id }, select: { id: true } })).map((c) => c.id)
  await prisma.auditLog.deleteMany({ where: { companyId: co.id } })
  await prisma.regraDoFornecedor.deleteMany({ where: { companyId: co.id } })
  const w = { OR: [{ bankAccountId: { in: contas } }, { supplier: { companyId: co.id } }] }
  await prisma.transaction.updateMany({ where: w, data: { reconciledWithId: null } })
  await prisma.transaction.deleteMany({ where: w })
  await prisma.category.deleteMany({ where: { companyId: co.id } })
  await prisma.company.delete({ where: { id: co.id } }).catch(() => {})
  await prisma.user.deleteMany({ where: { email: EMAIL } })
}

const D = (d: string) => new Date(`${d}T12:00:00Z`)
let companyId = '', banco = '', seg = '', comSupplier = '', categorizada = '', s1 = ''
let ctx: never

beforeAll(async () => {
  await limpar()
  companyId = (await prisma.company.create({ data: { name: 'mesa r173', cnpj: CNPJ }, select: { id: true } })).id
  const user = await prisma.user.create({ data: { email: EMAIL, name: 'dono', password: 'x' }, select: { id: true } })
  ctx = { user: { id: user.id, name: 'dono', email: EMAIL }, company: { id: companyId }, role: { id: 'r', name: 'OWNER', isSystemDefault: true }, permissions: ['*'], requirePermission: () => {} } as never
  CTX = ctx
  banco = (await prisma.bankAccount.create({ data: { companyId, name: 'stone', bankCode: '197', balance: 0 }, select: { id: true } })).id
  seg = (await prisma.category.create({ data: { companyId, name: 'Monitoramento e Segurança', type: 'EXPENSE', dreGroup: 'DESPESAS_ADMINISTRATIVAS' }, select: { id: true } })).id
  const sup = (await prisma.supplier.create({ data: { companyId, razaoSocial: 'NC ELETROSUL MONITORAMENTO' }, select: { id: true } })).id
  await prisma.regraDoFornecedor.create({ data: { companyId, supplierId: sup, categoryId: seg, ativa: sup } })
  const linha = async (data: Record<string, unknown>) => (await prisma.transaction.create({ data: { bankAccountId: banco, type: 'DEBIT', amount: 10, description: 'linha', date: D('2026-12-10'), lifecycle: 'EFFECTED', status: 'PENDING', origin: 'OFX', ...data } as never, select: { id: true } })).id
  // ── prova 7: na caixa ──
  comSupplier = await linha({ description: 'NC ELETROSUL MONITORAMENTO LTDA - Pagamento', amount: 40.02, supplierId: sup })
  categorizada = await linha({ description: 'PAGAMENTO PIX FINANCIAMENTO', amount: 3318.06, categoryId: seg })
  // ── prova 8: o sentinela ──
  s1 = await linha({ status: 'RECONCILED', amount: 77.7, description: 'resolvida sem categoria' })
  await linha({ status: 'RECONCILED', transferGroupId: 'tg-r173', description: 'transferência' })
  await linha({ status: 'RECONCILED', ignoredAt: new Date(), description: 'ignorada' })
  await linha({ status: 'RECONCILED', isCardPayment: true, description: 'fatura' })
  await linha({ status: 'RECONCILED', categoryId: seg, description: 'categorizada' })
  const pai = await linha({ status: 'RECONCILED', description: 'com filha' })
  await prisma.transaction.create({ data: { type: 'DEBIT', amount: 10, description: 'filha', date: D('2026-12-10'), lifecycle: 'EFFECTED', status: 'RECONCILED', origin: 'MANUAL', supplierId: sup, categoryId: seg, reconciledWithId: pai } })
})
afterAll(limpar)

async function caixa() {
  const { GET } = await import('@/app/api/conciliacao/caixa/route')
  const r = await GET(new NextRequest(`http://t.local/api/conciliacao/caixa?empresaId=${companyId}`))
  expect(r.status).toBe(200)
  return r.json() as Promise<{ linhas: Array<{ id: string; categoriaDaLinha?: Record<string, unknown> }>; sentinela: { n: number; soma: number; fora: string[] } }>
}

describe('⭐ R177 ⑤ — o SELO-REFLEXO, puro (revoga o chip do R173 ①)', () => {
  it('só com o par conhecido E a categoria da conta; sem par = nada (nem "sem categoria")', () => {
    expect(seloReflexo({ casar: true, categoria: 'Monitoramento e Segurança', categoryId: 'c1', dreGroup: 'DESPESAS_ADMINISTRATIVAS' }))
      .toEqual({ nome: 'Monitoramento e Segurança', categoryId: 'c1', dreGroup: 'DESPESAS_ADMINISTRATIVAS' })
    expect(seloReflexo({ casar: false, categoria: 'Monitoramento e Segurança', categoryId: 'c1', dreGroup: null })).toBeNull()
    expect(seloReflexo({ casar: true, categoria: null, categoryId: null, dreGroup: null })).toBeNull()
  })
})

describe('⭐⭐ prova 7 (R177) — a rota da caixa não manda mais o chip; a categoria chega PELA RESPOSTA', () => {
  it('nenhuma linha traz `categoriaDaLinha` (o editor do cartão esquerdo morreu)', async () => {
    const r = await caixa()
    expect(r.linhas.length).toBeGreaterThan(0)
    for (const l of r.linhas) expect(l.categoriaDaLinha, l.id).toBeUndefined()
  })

  it('a resposta (gesto CATEGORIA pela porta única) grava NA LINHA, com rastro do gesto', async () => {
    await resolverLinha(entradaDoResolver(corpoDoGesto(companyId, comSupplier, 'CATEGORIA', {}, { categoryId: seg }), ctx), prisma)
    expect((await prisma.transaction.findUnique({ where: { id: comSupplier }, select: { categoryId: true } }))?.categoryId).toBe(seg)
    const rastro = await prisma.auditLog.findFirst({ where: { companyId, entityId: comSupplier }, orderBy: { timestamp: 'desc' }, select: { metadata: true } })
    expect(JSON.parse(rastro?.metadata ?? '{}')).toMatchObject({ gesto: 'CATEGORIA', categoryId: seg })
  })
})

describe('⭐⭐ prova 8 — o SENTINELA conta só linha real do banco', () => {
  it('1 linha (77,70): transferência · fatura · ignorada · categorizada · com filha ficam fora', async () => {
    const s = await contarSentinela(prisma, companyId)
    expect(s).toMatchObject({ n: 1, soma: 77.7 })
    expect(s.fora).toEqual(['transferência', 'parcela de empréstimo', 'fatura de cartão', 'aporte', 'ignorada'])
  })

  it('a rota entrega o MESMO número (a tela lê o que a régua conta)', async () => {
    expect((await caixa()).sentinela).toMatchObject({ n: 1, soma: 77.7 })
  })

  it('categorizar a linha zera o sentinela', async () => {
    await prisma.transaction.update({ where: { id: s1 }, data: { categoryId: seg } })
    expect((await contarSentinela(prisma, companyId)).n).toBe(0)
  })
})
