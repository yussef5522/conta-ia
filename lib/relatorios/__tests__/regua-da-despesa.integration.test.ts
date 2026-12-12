/**
 * ⭐⭐⭐ R169 — RELATÓRIOS QUE NÃO MENTEM (lei `docs/vendas-referencia-v2.html`).
 *
 * A Caçula de nov em miniatura — os 6 infladores medidos em prod + o que é despesa de verdade:
 *   - OFX-pai conciliado (1.000, sem categoria) + a filha conciliada (1.000, Fornecedores) → conta UMA vez
 *   - par de renovação R67 ("OPERACAO DE CREDITO" 608.600 × "OPERACAO DE CRED COM GARANTIA" 604.208,90)
 *   - pagamento de parcela (5.000, ponte N:1) → o principal some; os juros APURADOS (300) entram como a DRE faz
 *   - distribuição de lucros (2.000) · pagamento de fatura (1.500) · débito sem conta da empresa (700)
 *   - despesa real: Aluguel 800 · sem categoria de fato: tarifa 250 + A_CLASSIFICAR 120
 *   - receita real: venda 3.000
 *
 * Antes (débito cru): 616.578,90. Agora: Despesa = 2.100 (Fornecedores 1.000 + Aluguel 800 + Juros 300)
 * === o que a rota da DRE produz, e a fila "a classificar ⚠" = 2 lançamentos · 370 (fora da soma).
 * "Todos" = ENTRADAS (3.000) × SAÍDAS (2.100), sem total combinado.
 *
 * Teardown ESCOPADO: apaga só os ids que este arquivo criou. Datas fixas no passado (nov/26), sem relógio.
 */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { PrismaClient } from '@prisma/client'
import type { AuthContext } from '@/lib/auth/rbac'

const db = new PrismaClient()
let companyId = ''
const txIds: string[] = []
const catIds: string[] = []
let accId = ''
let loanId = ''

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
const { GET: getDre } = await import('@/app/api/empresas/[id]/dre/route')
const { GET: getExport } = await import('@/app/api/empresas/[id]/relatorios/categorias/export/route')
const { totalDeDespesasDaDre } = await import('@/lib/relatorios/regua-da-despesa')

const chamar = async (url: string, fn: (r: NextRequest, p: { params: Promise<{ id: string }> }) => Promise<Response>) => {
  const res = await fn(new NextRequest(`http://localhost/api/empresas/${companyId}/${url}`), { params: Promise.resolve({ id: companyId }) })
  expect(res.status).toBe(200)
  return res
}
const categorias = async (q: string) => (await chamar(`relatorios/categorias?${q}`, getCategorias)).json()
const cent = (n: number) => Math.round(n * 100)

const DIA = new Date('2026-11-10T12:00:00Z')

beforeAll(async () => {
  companyId = (await db.company.create({ data: { name: 'r169-regua-da-despesa', cnpj: `69${Date.now()}`.slice(-14).padStart(14, '6') } })).id
  accId = (await db.bankAccount.create({ data: { companyId, name: 'banrisul r169', bankCode: '041', accountNumber: '169', balance: 0 } })).id
  const cat = async (name: string, dreGroup: string, type = 'EXPENSE') => {
    const c = await db.category.create({ data: { companyId, name, type, dreGroup } })
    catIds.push(c.id)
    return c.id
  }
  const fornecedores = await cat('Fornecedores', 'CUSTO_PRODUTO_VENDIDO')
  const aluguel = await cat('Aluguel', 'DESPESAS_ADMINISTRATIVAS')
  const lucros = await cat('Distribuição de Lucros', 'DISTRIBUICAO_LUCROS')
  await cat('Juros sobre Empréstimos', 'DESPESAS_FINANCEIRAS')
  const aClassificar = await cat('A classificar', 'A_CLASSIFICAR')
  const venda = await cat('Receita de Vendas', 'RECEITA_BRUTA', 'INCOME')

  const tx = async (d: Record<string, unknown>) => {
    const t = await db.transaction.create({
      data: { bankAccountId: accId, date: DIA, description: 'x', type: 'DEBIT', status: 'RECONCILED', lifecycle: 'EFFECTED', ...d } as never,
    })
    txIds.push(t.id)
    return t
  }
  // ① OFX-pai conciliado + a filha com a categoria boa → conta UMA vez
  const pai = await tx({ amount: 1000, origin: 'OFX', description: 'PIX FORNECEDOR' })
  await tx({ amount: 1000, origin: 'MANUAL', categoryId: fornecedores, reconciledWithId: pai.id })
  // ② par de renovação R67, mesma conta, mesmo dia, sem categoria
  await tx({ amount: 608600, type: 'CREDIT', origin: 'OFX', description: 'OPERACAO DE CREDITO' })
  await tx({ amount: 604208.9, origin: 'OFX', description: 'OPERACAO DE CRED COM GARANTIA' })
  // ③ parcela paga pela ponte N:1 — principal fora, encargos apurados (300) entram como a DRE faz
  const parcela = await tx({ amount: 5000, origin: 'OFX', description: 'PARCELA EMPRESTIMO' })
  loanId = (await db.loan.create({
    data: {
      companyId, lender: 'Banrisul', principal: 50000, interestRateMonthly: 0.02, termMonths: 10, amortizationSystem: 'PRICE',
      firstDueDate: DIA, disbursementDate: new Date('2026-01-10T12:00:00Z'),
    } as never,
  })).id
  const inst = await db.loanInstallment.create({
    data: {
      loanId, number: 1, dueDate: DIA, openingBalance: 50000, interest: 300, amortization: 4700, payment: 5000, closingBalance: 45300,
      status: 'PAID', paidDate: DIA, paidInterest: 300, paidCorrection: 0, paidPenalty: 0, paidTotal: 5000,
    } as never,
  })
  await db.loanInstallmentPayment.create({ data: { installmentId: inst.id, transactionId: parcela.id, amount: 5000 } as never })
  // ④ distribuição de lucros · ⑤ pagamento de fatura · ⑥ sem conta da empresa
  await tx({ amount: 2000, categoryId: lucros })
  await tx({ amount: 1500, isCardPayment: true, description: 'PAGTO FATURA CARTAO' })
  await tx({ amount: 700, categoryId: aluguel, bankAccountId: null })
  // a despesa de verdade + o que de fato está sem nome
  await tx({ amount: 800, categoryId: aluguel })
  await tx({ amount: 250, description: 'TARIFA PACOTE' })
  await tx({ amount: 120, categoryId: aClassificar })
  // a receita de verdade
  await tx({ amount: 3000, type: 'CREDIT', categoryId: venda })
})

afterAll(async () => {
  await db.loanInstallmentPayment.deleteMany({ where: { transactionId: { in: txIds } } }).catch(() => {})
  await db.transaction.updateMany({ where: { id: { in: txIds } }, data: { reconciledWithId: null } }).catch(() => {})
  await db.transaction.deleteMany({ where: { id: { in: txIds } } }).catch(() => {})
  if (loanId) await db.loan.delete({ where: { id: loanId } }).catch(() => {})
  await db.category.deleteMany({ where: { id: { in: catIds } } }).catch(() => {})
  if (accId) await db.bankAccount.delete({ where: { id: accId } }).catch(() => {})
  if (companyId) await db.company.delete({ where: { id: companyId } }).catch(() => {})
  await db.$disconnect()
})

const Q = 'from=2026-11-01&to=2026-11-30'

describe('R169 — Despesa pela régua da DRE', () => {
  it('⭐ Despesa = 2.100 (Fornecedores 1.000 · Aluguel 800 · Juros 300) — os 6 infladores fora', async () => {
    const r = await categorias(`${Q}&tipo=DESPESA&topN=10`)
    expect(r.tipo).toBe('DESPESA')
    expect(cent(r.totalAmount)).toBe(210000)
    const linhas = Object.fromEntries(r.rows.map((x: { categoryName: string; amount: number }) => [x.categoryName, cent(x.amount)]))
    expect(linhas).toEqual({ Fornecedores: 100000, Aluguel: 80000, 'Juros sobre Empréstimos': 30000 })
    // a soma das linhas é o total (nenhuma linha escondida)
    expect(r.rows.reduce((s: number, x: { amount: number }) => s + cent(x.amount), 0)).toBe(cent(r.totalAmount))
  })

  it('⭐ o que é de fato sem nome vira "a classificar ⚠" (tarifa 250 + A_CLASSIFICAR 120), fora da soma — o par R67 NÃO', async () => {
    const r = await categorias(`${Q}&tipo=DESPESA`)
    expect(r.aClassificar).toEqual({ quantidade: 2, valor: 370, href: '/conciliacao' })
    expect(r.darNome).toBeNull()
  })

  it('⭐⭐ Despesa na tela === o número que a rota da DRE produz, ao centavo (juros como a DRE trata) — nos dois regimes', async () => {
    for (const [regimeRel, regimeDre] of [['competencia', 'competence'], ['caixa', 'cash']] as const) {
      const rel = await categorias(`${Q}&tipo=DESPESA&regime=${regimeRel}`)
      const dre = await (await chamar(
        `dre?startDate=2026-11-01T00:00:00.000Z&endDate=2026-11-30T23:59:59.999Z&regime=${regimeDre}&comparison=none`,
        getDre,
      )).json()
      const despesaDaDre = totalDeDespesasDaDre(dre.totals)
      expect(cent(rel.totalAmount)).toBe(cent(despesaDaDre))
      expect(cent(despesaDaDre)).toBe(210000)
    }
  })

  it('⭐ Todos = ENTRADAS × SAÍDAS, cada um com o seu total — nunca uma soma única', async () => {
    const r = await categorias(`${Q}&tipo=TODOS`)
    expect(r.tipo).toBe('TODOS')
    expect(r.totalAmount).toBeUndefined()
    expect(cent(r.entradas.totalAmount)).toBe(300000)
    expect(r.entradas.rows.map((x: { categoryName: string }) => x.categoryName)).toEqual(['Receita de Vendas'])
    expect(cent(r.saidas.totalAmount)).toBe(210000)
    expect(r.saidas.aClassificar.quantidade).toBe(2)
    // os blocos são os mesmos dos modos sozinhos (uma porta só)
    const desp = await categorias(`${Q}&tipo=DESPESA`)
    const rec = await categorias(`${Q}&tipo=RECEITA`)
    expect(cent(r.saidas.totalAmount)).toBe(cent(desp.totalAmount))
    expect(cent(r.entradas.totalAmount)).toBe(cent(rec.totalAmount))
  })

  it('o export lê a MESMA porta: CSV de Despesa fecha em 2.100 e o de Todos traz dois TOTAIS separados', async () => {
    const csvD = await (await chamar(`relatorios/categorias/export?${Q}&tipo=DESPESA&format=csv`, getExport)).text()
    const totalD = csvD.split('\n').find((l) => l.startsWith('TOTAL') || l.startsWith('"TOTAL'))
    expect(totalD).toMatch(/2\.?100,00/)
    const csvT = await (await chamar(`relatorios/categorias/export?${Q}&tipo=TODOS&format=csv`, getExport)).text()
    const totais = csvT.split('\n').filter((l) => /TOTAL/.test(l))
    expect(totais).toHaveLength(2)
    expect(totais[0]).toMatch(/TOTAL ENTRADAS.*3\.?000,00/)
    expect(totais[1]).toMatch(/TOTAL SAÍDAS.*2\.?100,00/)
  })
})
