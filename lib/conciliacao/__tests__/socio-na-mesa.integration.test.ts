/**
 * ⭐⭐⭐ R101 — O PAINEL DO SÓCIO NA LINHA GRAVA IDÊNTICO AO PAINEL ANTIGO (30/11/2026, lei v4).
 *
 * Dois mundos idênticos, banco de TESTE, rotas REAIS (`withdrawal-context` e `/api/pontes`; só a
 * sessão é simulada):
 *   · mundo A — o corpo que o `WithdrawalPanel` monta (`buildPontePayload` com o estado dele);
 *   · mundo B — o corpo que a MESA monta (`corpoDaRetirada`), com o estado inicial lido da rota;
 * e o banco dos dois é comparado CAMPO A CAMPO (ponte, linha PJ, lançamentos PF), ids pelo PAPEL.
 * Fluxo A (só a entrada no PF) e fluxo B ("já gastei": entrada + despesa).
 */
import { describe, it, expect, beforeEach, afterAll, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { prisma } from '@/lib/db'
import { createProfile, createAccount } from '@/lib/personal-profile/queries'
import { buildPontePayload } from '@/lib/bridges/build-ponte-payload'
import { corpoDaRetirada, estadoInicial, podeConfirmarRetirada, type ContextoDaRetirada } from '../socio-na-mesa'

let quem: { userId: string; companyId: string } | null = null
vi.mock('@/lib/auth', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/auth')>()
  return { ...actual, getAuthUser: async () => (quem ? { sub: quem.userId, email: 'x', role: 'CLIENT', name: 'dono' } : null) }
})
vi.mock('@/lib/auth/rbac', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/auth/rbac')>()
  return {
    ...actual,
    getAuthContext: async () => ({
      user: { id: quem!.userId, name: 'dono', email: 'x' }, company: { id: quem!.companyId }, role: { id: 'r', name: 'OWNER', isSystemDefault: true },
      permissions: ['*'], hasPermission: () => true, requirePermission: () => {},
    }),
  }
})
const rotaPontes = await import('@/app/api/pontes/route')
const rotaContexto = await import('@/app/api/empresas/[id]/withdrawal-context/route')

const MARCA = 'socio-mesa-r101'
const CPFS = { A: '52998224725', B: '11144477735' }
type Mundo = Awaited<ReturnType<typeof criar>>
const mundos: Partial<Record<'A' | 'B', Mundo>> = {}

async function limpar(lado: 'A' | 'B') {
  const email = `${MARCA}-${lado}@teste.local`
  const user = await prisma.user.findUnique({ where: { email }, select: { id: true } })
  const cos = await prisma.company.findMany({ where: { name: `${MARCA} ${lado}` }, select: { id: true } })
  for (const co of cos) {
    await prisma.pJtoPFBridge.deleteMany({ where: { companyId: co.id } })
    await prisma.auditLog.deleteMany({ where: { companyId: co.id } })
    await prisma.transaction.deleteMany({ where: { bankAccount: { companyId: co.id } } })
    await prisma.company.delete({ where: { id: co.id } }).catch(() => {})
  }
  if (user) {
    const perfis = (await prisma.userPersonalProfile.findMany({ where: { userId: user.id }, select: { profileId: true } })).map((p) => p.profileId)
    await prisma.personalTransaction.deleteMany({ where: { profileId: { in: perfis } } })
    await prisma.personalCategory.deleteMany({ where: { profileId: { in: perfis } } })
    await prisma.personalBankAccount.deleteMany({ where: { profileId: { in: perfis } } })
    await prisma.userPersonalProfile.deleteMany({ where: { userId: user.id } })
    await prisma.personalProfile.deleteMany({ where: { id: { in: perfis } } })
    await prisma.user.delete({ where: { id: user.id } })
  }
}

async function criar(lado: 'A' | 'B') {
  await limpar(lado)
  const user = await prisma.user.create({ data: { email: `${MARCA}-${lado}@teste.local`, name: 'dono', password: 'x' }, select: { id: true } })
  const companyId = (await prisma.company.create({ data: { name: `${MARCA} ${lado}`, cnpj: lado === 'A' ? '30112921000410' : '30112921000501', users: { create: [{ userId: user.id, role: 'OWNER' }] } } as never, select: { id: true } })).id
  const banco = (await prisma.bankAccount.create({ data: { companyId, name: 'banrisul', accountType: 'CHECKING', balance: 0 }, select: { id: true } })).id
  const pj = (await prisma.transaction.create({ data: { bankAccountId: banco, type: 'DEBIT', amount: 168.39, description: 'RGE SUL DISTRIBUIDORA DE ENERGIA S.A - Transferência | Pix', date: new Date('2026-11-30T12:00:00Z'), lifecycle: 'EFFECTED', status: 'PENDING', origin: 'OFX' }, select: { id: true } })).id
  const socio = (await prisma.socioPF.create({ data: { companyId, nome: 'yussef', papel: 'SOCIO' }, select: { id: true } })).id
  const perfil = await createProfile({ userId: user.id, name: 'yussef', cpf: CPFS[lado] })
  const contaPF = await createAccount({ userId: user.id, profileId: perfil.id, name: 'nubank', accountType: 'CHECKING' })
  const gasto = (await prisma.personalCategory.create({ data: { profileId: perfil.id, name: 'Escola', type: 'EXPENSE' } as never, select: { id: true } })).id
  const papeis = new Map<string, string>([[user.id, 'DONO'], [companyId, 'EMPRESA'], [banco, 'BANCO'], [pj, 'PJ'], [socio, 'SOCIO'], [perfil.id, 'PERFIL'], [contaPF.id, 'CONTA_PF'], [gasto, 'GASTO'], [`${MARCA} ${lado}`, 'NOME_DA_EMPRESA']])
  return { userId: user.id, companyId, banco, pj, socio, perfil: perfil.id, contaPF: contaPF.id, gasto, papeis }
}

/** o retrato do mundo com os ids trocados pelo PAPEL (o relógio vira "gravado") */
async function retrato(m: Mundo) {
  const ids = [...m.papeis.keys()].sort((a, b) => b.length - a.length)
  const troca = (v: unknown): unknown => {
    if (v instanceof Date) return 'data'
    if (typeof v === 'string') { let s = v; for (const id of ids) s = s.split(id).join(m.papeis.get(id)!); return s.replace(/\bc[a-z0-9]{20,}\b/g, '<novo>') }
    if (Array.isArray(v)) return v.map(troca).map((x) => JSON.stringify(x)).sort().map((x) => JSON.parse(x))
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).filter(([k]) => !['id', 'createdAt', 'updatedAt'].includes(k)).map(([k, x]) => [k, troca(x)]))
    return v
  }
  const [pontes, pj, pf] = await Promise.all([
    prisma.pJtoPFBridge.findMany({ where: { companyId: m.companyId } }),
    prisma.transaction.findMany({ where: { bankAccountId: m.banco } }),
    prisma.personalTransaction.findMany({ where: { profileId: m.perfil } }),
  ])
  return troca({ pontes, pj, pf })
}

const req = (url: string, corpo?: unknown) => new NextRequest(`http://local${url}`, corpo ? { method: 'POST', body: JSON.stringify(corpo), headers: { 'content-type': 'application/json' } } : undefined)
async function postar(m: Mundo, corpo: unknown) {
  quem = { userId: m.userId, companyId: m.companyId }
  const r = await rotaPontes.POST(req('/api/pontes', corpo))
  expect(r.status, JSON.stringify(await r.clone().json())).toBeLessThan(300)
}
async function contexto(m: Mundo): Promise<ContextoDaRetirada> {
  quem = { userId: m.userId, companyId: m.companyId }
  const r = await rotaContexto.GET(req(`/api/empresas/${m.companyId}/withdrawal-context`), { params: Promise.resolve({ id: m.companyId }) })
  expect(r.status).toBe(200)
  return r.json()
}

beforeEach(async () => { mundos.A = await criar('A'); mundos.B = await criar('B') })
afterAll(async () => { await limpar('A'); await limpar('B') })

describe('⭐⭐⭐ R101 — o painel do sócio da MESA grava IDÊNTICO ao painel antigo', () => {
  for (const fluxo of ['A — só a entrada no PF', 'B — "já gastei": entrada + despesa'] as const) {
    it(`fluxo ${fluxo}: o mesmo registro, campo a campo`, async () => {
      const A = mundos.A!, B = mundos.B!
      const jaGastei = fluxo.startsWith('B')
      // mundo A — o corpo do WithdrawalPanel (o estado que o dono preenche lá)
      await postar(A, buildPontePayload({ companyId: A.companyId, pjTransactionId: A.pj, profileId: A.perfil, pfBankAccountId: A.contaPF, kind: 'DISTRIBUICAO', socioPFId: A.socio, spendChecked: jaGastei, spendCategoryId: jaGastei ? A.gasto : '' }))
      // mundo B — a MESA: contexto pela rota de sempre → estado inicial (perfil e conta únicos, auto) → o dono escolhe sócio (e o gasto)
      const ctx = await contexto(B)
      const e = { ...estadoInicial(ctx, 'DISTRIBUICAO'), socioId: B.socio, ...(jaGastei ? { spendChecked: true, spendCategoryId: B.gasto } : {}) }
      expect(e).toMatchObject({ profileId: B.perfil, accountId: B.contaPF })
      expect(podeConfirmarRetirada(e)).toBe(true)
      await postar(B, corpoDaRetirada(B.companyId, B.pj, e))

      const rA = await retrato(A) as { pontes: unknown[]; pf: unknown[] }, rB = await retrato(B)
      expect(rA.pontes).toHaveLength(1)
      expect(rA.pf).toHaveLength(jaGastei ? 2 : 1)
      expect(rB).toEqual(rA)
    })
  }
})
