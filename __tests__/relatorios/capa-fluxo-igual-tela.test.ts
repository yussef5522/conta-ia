/**
 * ⛔⛔⛔ A CAPA DOS RELATÓRIOS DIZ O MESMO QUE A TELA FLUXO DE CAIXA (18/12/2026 — conserto do Financeiro, B2).
 *
 * **Medido em 17/12:** a capa mostrava *"SALDO DEZEMBRO −47.630,21"* (conta própria: EFFECTED sem
 * `whereFluxoCaixa`, mês em UTC) e a tela Fluxo de caixa *"faltou −59.135,64"*. Dois números, uma pergunta.
 *
 * ⭐ Pergunta pras duas PONTAS — a página da capa (server component executado) e a rota da tela — nunca pra
 * lib. O cenário morde as duas réguas velhas: relógio às 23h30 de Brasília do ÚLTIMO dia do mês (em UTC já é
 * o mês seguinte) e uma transferência interna que a tela deixa FORA (R67) e a conta própria contava.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { prisma } from '@/lib/db'
import { signToken, COOKIE_NAME } from '@/lib/auth'
import { CURRENT_EMPRESA_COOKIE } from '@/lib/auth/current-empresa-cookie'
import { fmtR } from '@/lib/fluxo-caixa/regua-da-tela'

const P = `capa-fluxo-${Date.now()}-${process.pid}`
/** 30/11/2026 23:30 em Brasília = 01/12 02:30 UTC — o mês do Brasil ainda é NOVEMBRO */
const AGORA = new Date('2026-12-01T02:30:00.000Z')
const cookiesDoTeste = new Map<string, string>()
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: (n: string) => (cookiesDoTeste.has(n) ? { name: n, value: cookiesDoTeste.get(n) } : undefined), set: () => {}, delete: () => {}, getAll: () => [] }),
  headers: async () => new Headers(),
}))
vi.mock('next/navigation', () => ({
  notFound: () => { throw new Error('NOT_FOUND') },
  redirect: (d: string) => { throw new Error(`REDIRECT ${d}`) },
}))
vi.mock('next/cache', () => ({ unstable_cache: (fn: (...a: unknown[]) => unknown) => fn, revalidateTag: () => {}, revalidatePath: () => {}, unstable_noStore: () => {} }))

const ids = { empresa: '', dono: '', papel: '', conta: '', txs: [] as string[] }
let tk = ''

/** acha, na árvore que a página devolveu, o elemento com aquele `testId` */
function acharCartao(no: unknown, testId: string): Record<string, unknown> | null {
  if (!no || typeof no !== 'object') return null
  if (Array.isArray(no)) { for (const x of no) { const r = acharCartao(x, testId); if (r) return r } return null }
  const props = (no as { props?: Record<string, unknown> }).props
  if (!props) return null
  if (props.testId === testId) return props
  for (const v of Object.values(props)) { const r = acharCartao(v, testId); if (r) return r }
  return null
}

beforeAll(async () => {
  const cnpj = `${Date.now()}`.slice(-14).padStart(14, '5')
  ids.empresa = (await prisma.company.create({ data: { name: P, cnpj }, select: { id: true } })).id
  ids.dono = (await prisma.user.create({ data: { name: 'dono', email: `${P}@dev.local`, password: 'x' }, select: { id: true } })).id
  ids.papel = (await prisma.role.create({ data: { companyId: ids.empresa, name: `${P}-dono` }, select: { id: true } })).id
  const tudo = (await prisma.permission.findUnique({ where: { key: '*' }, select: { id: true } }))
    ?? (await prisma.permission.create({ data: { key: '*', name: '*', group: 'teste' }, select: { id: true } }))
  await prisma.rolePermission.create({ data: { roleId: ids.papel, permissionId: tudo.id } })
  await prisma.userCompanyRole.create({ data: { companyId: ids.empresa, userId: ids.dono, roleId: ids.papel } })
  await prisma.userCompany.create({ data: { companyId: ids.empresa, userId: ids.dono, role: 'OWNER' } })
  tk = await signToken({ sub: ids.dono, email: `${P}@dev.local`, name: 'dono', role: 'USER' } as never)
  ids.conta = (await prisma.bankAccount.create({ data: { companyId: ids.empresa, name: `${P} banco`, bankCode: '001', balance: 0 }, select: { id: true } })).id
  const tx = async (type: 'CREDIT' | 'DEBIT', v: number, dia: string, extra: Record<string, unknown> = {}) => {
    const t = await prisma.transaction.create({
      data: { type, lifecycle: 'EFFECTED', status: 'RECONCILED', origin: 'OFX', amount: v, description: `${P} ${type} ${dia}`, date: new Date(`${dia}T12:00:00.000Z`), bankAccountId: ids.conta, ...extra },
      select: { id: true },
    })
    ids.txs.push(t.id)
  }
  await tx('CREDIT', 1000, '2026-11-10')
  await tx('DEBIT', 1500, '2026-11-20')
  // ⛔ transferência interna: dinheiro que só mudou de bolso — a tela deixa FORA (R67)
  await tx('DEBIT', 300, '2026-11-15', { isInternalTransfer: true })
  cookiesDoTeste.set(COOKIE_NAME, tk)
  cookiesDoTeste.set(CURRENT_EMPRESA_COOKIE, ids.empresa)
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(AGORA)
})

afterAll(async () => {
  vi.useRealTimers()
  await prisma.transaction.deleteMany({ where: { id: { in: ids.txs } } }).catch(() => {})
  await prisma.bankAccount.deleteMany({ where: { id: ids.conta } }).catch(() => {})
  await prisma.userCompanyRole.deleteMany({ where: { companyId: ids.empresa } }).catch(() => {})
  await prisma.userCompany.deleteMany({ where: { companyId: ids.empresa } }).catch(() => {})
  await prisma.role.deleteMany({ where: { id: ids.papel } }).catch(() => {})
  await prisma.user.deleteMany({ where: { id: ids.dono } }).catch(() => {})
  await prisma.company.deleteMany({ where: { id: ids.empresa } }).catch(() => {})
})

describe('⛔⛔ capa dos Relatórios × tela Fluxo de caixa — o mesmo número, o mesmo rótulo', () => {
  it('⛔⛔ o cartão "Fluxo de Caixa" da capa == o FALTOU/SOBROU da tela, e nunca se chama "saldo"', async () => {
    const { GET } = await import('@/app/api/empresas/[id]/fluxo-caixa/route')
    const res = await GET(new NextRequest(`http://localhost/api/empresas/${ids.empresa}/fluxo-caixa`, { headers: { cookie: `${COOKIE_NAME}=${tk}` } }), { params: Promise.resolve({ id: ids.empresa }) })
    const tela = (await res.json()) as { mes: string; entrou: number; saiu: number; resultado: number }
    expect(tela.mes, 'o mês do Brasil às 23h30 de 30/11').toBe('2026-11')
    expect(tela.resultado, 'entrou 1000 − saiu 1500 (a transferência interna fica fora)').toBe(-500)

    const { default: Capa } = await import('@/app/(dashboard)/empresas/[id]/relatorios/page')
    const arvore = await Capa({ params: Promise.resolve({ id: ids.empresa }) } as never)
    const cartao = acharCartao(arvore, 'preview-card-fluxo-caixa')
    expect(cartao, 'o cartão Fluxo de Caixa sumiu da capa').not.toBeNull()
    const stat = cartao!.primaryStat as { label: string; value: string }
    expect(stat.label).toBe(tela.resultado < 0 ? 'Faltou no mês' : 'Sobrou no mês')
    expect(stat.value).toBe(fmtR(tela.resultado))
    expect(stat.label.toLowerCase(), 'a palavra "saldo" é proibida pra este número').not.toContain('saldo')
  }, 60_000)
})
