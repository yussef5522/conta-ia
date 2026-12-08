/**
 * ⭐⭐⭐ R146 — O RELATÓRIO NÃO MENTE (P-8 da Vendas 1, 08/12/2026) — e a REGRA 14: a MESMA
 * "mentira" medida em prod roda nos TRÊS irmãos (Categorias · Comparativo · Análise de variação).
 *
 * O fixture reproduz a Caçula de nov em miniatura: venda real (1.000) + aporte (500, grupo fora
 * da DRE) + transferência (300, fora) + a renovação do capital de giro SEM categoria (608.600,
 * PENDING) + uma venda IGNORADA (50). Antes: "Receitas" = 610.450. Agora: 1.000 e a linha
 * "dar nome ⚠" com 1 lançamento de 608.600 (não somado).
 */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { PrismaClient } from '@prisma/client'
import type { AuthContext } from '@/lib/auth/rbac'

const db = new PrismaClient()
let companyId = ''

vi.mock('@/lib/auth/rbac', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/auth/rbac')>()
  return {
    ...actual,
    getAuthContext: async (_req: NextRequest, cid?: string): Promise<AuthContext> => ({
      user: { id: 'u', name: 'u', email: 'u@t' }, company: { id: cid ?? '' }, role: null, permissions: ['*'],
      hasPermission: () => true, requirePermission: () => {},
    }),
  }
})

const { GET: getCategorias } = await import('@/app/api/empresas/[id]/relatorios/categorias/route')
const { GET: getComparativo } = await import('@/app/api/empresas/[id]/relatorios/comparativo/route')
const { GET: getVariacao } = await import('@/app/api/empresas/[id]/relatorios/analise-variacao/route')

const chamar = async (fn: typeof getCategorias, rota: string, q: string) => {
  const res = await fn(new NextRequest(`http://localhost/api/empresas/${companyId}/relatorios/${rota}?${q}`), { params: Promise.resolve({ id: companyId }) })
  expect(res.status).toBe(200)
  return res.json()
}

beforeAll(async () => {
  companyId = (await db.company.create({ data: { name: 'regua-da-receita', cnpj: `${Date.now()}`.slice(-14).padStart(14, '3') } })).id
  const acc = await db.bankAccount.create({ data: { companyId, name: 'banrisul t', bankCode: '041', accountNumber: '1', balance: 0 } })
  const cat = (name: string, dreGroup: string) => db.category.create({ data: { companyId, name, type: 'INCOME', dreGroup } })
  const venda = await cat('Receita de Vendas', 'RECEITA_BRUTA')
  const aporte = await cat('Aporte de Capital', 'APORTES_CAPITAL')
  const transf = await cat('Transferência', 'TRANSFERENCIA')
  const tx = (categoryId: string | null, amount: number, status = 'RECONCILED') =>
    db.transaction.create({ data: { bankAccountId: acc.id, categoryId, date: new Date('2026-11-10T00:00:00Z'), description: 'x', amount, type: 'CREDIT', status, lifecycle: 'EFFECTED' } })
  await tx(venda.id, 1000)
  await tx(aporte.id, 500)
  await tx(transf.id, 300)
  await tx(null, 608600, 'PENDING') // a renovação do capital de giro, sem nome
  await tx(venda.id, 50, 'IGNORED')
})
afterAll(async () => { await db.company.delete({ where: { id: companyId } }).catch(() => {}); await db.$disconnect() })

const DAR_NOME = { quantidade: 1, valor: 608600, href: '/conciliacao' }

describe('R146 — os três irmãos, a mesma régua', () => {
  it('⭐ Categorias · Receitas = 1.000 (sem aporte, sem transferência, sem a renovação, sem o IGNORED) + "dar nome ⚠"', async () => {
    const r = await chamar(getCategorias, 'categorias', 'from=2026-11-01&to=2026-11-30&tipo=RECEITA&topN=10')
    expect(r.totalAmount).toBe(1000)
    expect(r.rows.map((x: { categoryName: string }) => x.categoryName)).toEqual(['Receita de Vendas'])
    expect(r.darNome).toEqual(DAR_NOME)
  })
  it('⭐ Comparativo · Receitas: o mês corrente = 1.000 e o mesmo "dar nome ⚠"', async () => {
    const r = await chamar(getComparativo, 'comparativo', 'refMonth=2026-11&tipo=RECEITA&meses=3')
    expect(r.totals.porPeriodo[r.totals.porPeriodo.length - 1]).toBe(1000)
    expect(r.darNome).toEqual(DAR_NOME)
  })
  it('⭐ Análise de variação · Receitas: novo = 1.000 e o mesmo "dar nome ⚠"', async () => {
    const r = await chamar(getVariacao, 'analise-variacao', 'mesInvestigado=2026-11&mode=mes-vs-mes&ymComparacao=2026-10&tipo=RECEITA')
    expect(r.totalNovo).toBe(1000)
    expect(r.darNome).toEqual(DAR_NOME)
  })
  it('DESPESA não muda de régua (fora do escopo do R146): darNome = null', async () => {
    const r = await chamar(getCategorias, 'categorias', 'from=2026-11-01&to=2026-11-30&tipo=DESPESA')
    expect(r.darNome).toBeNull()
  })
})
