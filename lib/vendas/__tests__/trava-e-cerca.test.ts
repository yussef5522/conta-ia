/**
 * ⭐⭐⭐ R166 ⑤ + R170 ③ (lei `docs/vendas-referencia-v2.html`, 12/12/2026).
 *
 * ⑤ A TRAVA: a chave natural COMPLETA (companyId, origem, dataCompetencia, dataCompetenciaFim, meio, tipo),
 *    MANUAL fora. O índice vem da MIGRATION (instalado no banco de teste pelo global-setup) — o teste
 *    grava a duplicata de verdade e o BANCO recusa. E o par "dia Stone × bloco Sicredi" (as 6 suspeitas
 *    do dossiê, que NÃO eram duplicata) continua passando: o `dataCompetenciaFim` os distingue.
 * ③ A CERCA do recompute: só dinheiro de venda real vira venda — prevista, ignorada, transferência,
 *    empréstimo, o par R67 e o pedaço C61 ficam fora. Cada um é uma linha com categoria de VENDA.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { PrismaClient } from '@prisma/client'
import { recomputeVendas } from '../recompute-vendas'
import { indicesUnicosParciaisDasMigrations } from '@/lib/testing/checks-do-postgres'

const db = new PrismaClient()
const CORTE = new Date(Date.UTC(2026, 10, 2)) // seg 02/11/2026
const D = (s: string) => new Date(`${s}T00:00:00.000Z`)
let companyId = ''

beforeAll(async () => {
  const c = await db.company.create({ data: { name: 'vendas2-trava-e-cerca', cnpj: `${Date.now()}`.slice(-14).padStart(14, '7') } })
  companyId = c.id
})
afterAll(async () => {
  await db.vendaDiaria.deleteMany({ where: { companyId } })
  await db.company.delete({ where: { id: companyId } }).catch(() => {})
  await db.$disconnect()
})

const linha = (over: Partial<{ origem: string; ini: string; fim: string; meio: string; tipo: string; valor: number }> = {}) => ({
  companyId, origem: over.origem ?? 'PDV', dataCompetencia: D(over.ini ?? '2026-11-13'), dataCompetenciaFim: D(over.fim ?? over.ini ?? '2026-11-13'),
  meio: over.meio ?? 'PIX', tipo: over.tipo ?? 'VENDA', valorLiquido: over.valor ?? 10, status: 'CONFIRMADO', isBloco: (over.fim ?? over.ini) !== (over.ini ?? '2026-11-13'),
})

describe('R166 ⑤ — a trava de unicidade (a chave COMPLETA, MANUAL fora)', () => {
  it('a migration declara o índice parcial com os 6 campos e MANUAL fora', () => {
    const i = indicesUnicosParciaisDasMigrations().find((x) => x.nome === 'venda_diaria_chave_natural_key')
    expect(i, 'o índice existe na migration').toBeTruthy()
    expect(i!.sql).toContain('("companyId", "origem", "dataCompetencia", "dataCompetenciaFim", "meio", "tipo")')
    expect(i!.sql).toContain(`"origem" <> 'MANUAL'`)
  })
  it('⛔ duplicata REAL (mesma chave inteira) → o BANCO recusa', async () => {
    await db.vendaDiaria.create({ data: linha({ valor: 4877.07 }) })
    await expect(db.vendaDiaria.create({ data: linha({ valor: 4877.07 }) })).rejects.toThrow()
    expect(await db.vendaDiaria.count({ where: { companyId, origem: 'PDV' } })).toBe(1)
  })
  it('⭐ as 6 "suspeitas" do dossiê passam: dia Stone (13/11) × bloco Sicredi (13→15/11), mesmo início, fim diferente', async () => {
    await db.vendaDiaria.create({ data: linha({ origem: 'EXTRATO_INFERIDO', ini: '2026-11-13', fim: '2026-11-13', valor: 90.02 }) })
    await db.vendaDiaria.create({ data: linha({ origem: 'EXTRATO_INFERIDO', ini: '2026-11-13', fim: '2026-11-15', valor: 31957.44 }) })
    expect(await db.vendaDiaria.count({ where: { companyId, origem: 'EXTRATO_INFERIDO', dataCompetencia: D('2026-11-13') } })).toBe(2)
  })
  it('⭐ PDV × extrato no mesmo dia/meio convivem (origem faz parte da chave)', async () => {
    await expect(db.vendaDiaria.create({ data: linha({ origem: 'EXTRATO_INFERIDO', ini: '2026-11-13', fim: '2026-11-13', meio: 'CARTAO' }) })).resolves.toBeTruthy()
    await expect(db.vendaDiaria.create({ data: linha({ origem: 'PDV', ini: '2026-11-13', fim: '2026-11-13', meio: 'CARTAO' }) })).resolves.toBeTruthy()
  })
  it('⭐ MANUAL fica FORA da trava: 2 vendas à mão no mesmo dia/meio são legítimas', async () => {
    await db.vendaDiaria.create({ data: linha({ origem: 'MANUAL', ini: '2026-11-20' }) })
    await expect(db.vendaDiaria.create({ data: linha({ origem: 'MANUAL', ini: '2026-11-20' }) })).resolves.toBeTruthy()
  })
})

describe('R170 ③ — a cerca do recompute: só dinheiro de venda real vira venda', () => {
  let acc = ''
  let cat = ''
  beforeAll(async () => {
    await db.vendaDiaria.deleteMany({ where: { companyId } })
    acc = (await db.bankAccount.create({ data: { companyId, name: 'banrisul cerca', bankCode: '041', accountNumber: '9', balance: 0 } })).id
    cat = (await db.category.create({ data: { companyId, name: 'Receita de Vendas', type: 'INCOME', dreGroup: 'RECEITA_BRUTA' } })).id
    const perfil = await db.perfilRecebimento.create({ data: { companyId } })
    await db.regraRecebimento.create({ data: { perfilId: perfil.id, companyId, bankAccountId: acc, meio: 'CARTAO', diasUteisAtraso: 0, recebeSabDom: true, vigenteDe: CORTE, confirmadoPeloDono: true } })
    const tx = (dia: string, desc: string, amount: number, extra: Record<string, unknown> = {}) =>
      db.transaction.create({ data: { bankAccountId: acc, categoryId: cat, date: D(dia), description: desc, amount, type: 'CREDIT', status: 'RECONCILED', lifecycle: 'EFFECTED', ...extra } })
    await tx('2026-11-03', 'OP.CREDITO C/GARANTIA', 1000) // ⭐ a venda REAL (D18) — fica
    await tx('2026-11-04', 'VENDA PREVISTA', 111, { lifecycle: 'FORECAST' })
    await tx('2026-11-05', 'LINHA IGNORADA', 222, { status: 'IGNORED' })
    await tx('2026-11-06', 'TRANSF ENTRE CONTAS', 333, { isInternalTransfer: true })
    await tx('2026-11-09', 'TRANSF PENDENTE', 444, { pendingTransfer: true })
    await tx('2026-11-10', 'LIQUIDACAO CONTRATO- C61234567', 555, { type: 'DEBIT' }) // C61 (pedaço da conta garantida)
    // R67 — o par da renovação (mesma conta, mesmo dia, as 2 pontas "OPERACAO DE CRED")
    await tx('2026-11-26', 'OPERACAO DE CREDITO', 608600)
    await tx('2026-11-26', 'OPERACAO DE CRED COM GARANTIA', 604208.9, { type: 'DEBIT', categoryId: null })
    // ⭐ crédito "OPERACAO DE CRED" SEM par NÃO é renovação (13/11 5.304,09 em prod) — fica
    await tx('2026-11-13', 'OPERACAO DE CRED COM GARANTIA', 5304.09)
  })

  it('só a venda D18 e o crédito sem par viram venda; prevista/ignorada/transferências/C61/R67 ficam fora', async () => {
    await recomputeVendas(db, companyId, CORTE)
    const v = await db.vendaDiaria.findMany({ where: { companyId, origem: 'EXTRATO_INFERIDO' }, orderBy: { dataCompetencia: 'asc' } })
    expect(v.map((x) => [x.dataCompetencia.toISOString().slice(0, 10), x.tipo, x.valorLiquido])).toEqual([
      ['2026-11-03', 'VENDA', 1000],
      ['2026-11-13', 'VENDA', 5304.09],
    ])
  })
  it('re-rodar é idempotente e respeita a trava (nenhuma linha dobra)', async () => {
    await recomputeVendas(db, companyId, CORTE)
    await recomputeVendas(db, companyId, CORTE)
    expect(await db.vendaDiaria.count({ where: { companyId, origem: 'EXTRATO_INFERIDO' } })).toBe(2)
  })
})
