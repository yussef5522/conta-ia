/**
 * ⭐⭐⭐ R145 — o perfil na tela (P-7 da Vendas 1, 08/12/2026) + R143 ⑫ (excluir com rastro).
 *
 *  - a PRÉVIA declara "re-calcula N dias de DD/MM a DD/MM" pela MESMA função que grava;
 *  - SALVAR sem a declaração (ou com uma velha) é RECUSADO — nunca silencioso;
 *  - criar e editar deixam rastro (quem · quando · de→para) e o recompute aplica o declarado;
 *  - vigência é explícita (sem `vigenteDe` o schema recusa);
 *  - a venda à mão soma, sai com rastro, e a linha de extrato/PDV NÃO se exclui por aqui.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { PrismaClient } from '@prisma/client'
import { previaDaRegra, salvarRegra, regraSchema, PreviaMudouError } from '../perfil-na-tela'
import { lancarVendaManual, excluirVendaManual, VendaNaoManualError } from '../venda-manual'
import type { AuthContext } from '@/lib/auth/rbac'

const db = new PrismaClient()
let companyId = ''
let contaId = ''
let ctx: AuthContext

beforeAll(async () => {
  companyId = (await db.company.create({ data: { name: 'perfil-na-tela', cnpj: `${Date.now()}`.slice(-14).padStart(14, '5') } })).id
  const u = await db.user.create({ data: { email: `perfil-${Date.now()}@teste.local`, name: 'Dono Teste', password: 'x' } })
  ctx = {
    user: { id: u.id, name: u.name, email: u.email }, company: { id: companyId }, role: null, permissions: ['*'],
    hasPermission: () => true, requirePermission: () => {},
  }
  contaId = (await db.bankAccount.create({ data: { companyId, name: 'banco t', bankCode: '041', accountNumber: '1', balance: 0 } })).id
  const cat = await db.category.create({ data: { companyId, name: 'Receita de Vendas', type: 'INCOME', dreGroup: 'RECEITA_BRUTA' } })
  // segunda 09/11 e terça 10/11
  for (const [d, v] of [['2026-11-09', 100], ['2026-11-10', 200]] as const) {
    await db.transaction.create({ data: { bankAccountId: contaId, categoryId: cat.id, date: new Date(`${d}T00:00:00Z`), description: 'x', amount: v, type: 'CREDIT', status: 'RECONCILED', lifecycle: 'EFFECTED' } })
  }
})
afterAll(async () => {
  await db.auditLog.deleteMany({ where: { companyId } })
  await db.company.delete({ where: { id: companyId } }).catch(() => {})
  await db.user.deleteMany({ where: { id: ctx.user.id } })
  await db.$disconnect()
})

const regraNova = { bankAccountId: '', meio: 'CARTAO', diasUteisAtraso: 0, recebeSabDom: true, vigenteDe: '2026-11-01' }

describe('R145 — criar pela tela', () => {
  it('⛔ vigência é EXPLÍCITA: sem vigenteDe o schema recusa', () => {
    expect(regraSchema.safeParse({ ...regraNova, bankAccountId: contaId, vigenteDe: undefined }).success).toBe(false)
  })

  it('⭐ a prévia DECLARA o recompute: D+0 → 2 dias (09/11 e 10/11)', async () => {
    const p = await previaDaRegra(db, companyId, { ...regraNova, bankAccountId: contaId })
    expect(p).toEqual({ dias: 2, de: '2026-11-09', ate: '2026-11-10', frase: 're-calcula 2 dias de 09/11 a 10/11' })
  })

  it('⛔ salvar com declaração diferente da prévia é RECUSADO (nunca silencioso) — e nada é gravado', async () => {
    await expect(salvarRegra(db, ctx, companyId, { ...regraNova, bankAccountId: contaId }, 'nenhum dia de venda muda')).rejects.toBeInstanceOf(PreviaMudouError)
    expect(await db.regraRecebimento.count({ where: { companyId } })).toBe(0)
  })

  it('⭐ salvar com a declaração aceita: regra + rastro CREATE + o recompute aplica o declarado', async () => {
    const r = await salvarRegra(db, ctx, companyId, { ...regraNova, bankAccountId: contaId }, 're-calcula 2 dias de 09/11 a 10/11')
    const vd = await db.vendaDiaria.findMany({ where: { companyId }, orderBy: { dataCompetencia: 'asc' } })
    expect(vd.map((v) => [v.dataCompetencia.toISOString().slice(0, 10), v.valorLiquido])).toEqual([['2026-11-09', 100], ['2026-11-10', 200]])
    const log = await db.auditLog.findFirstOrThrow({ where: { companyId, entityType: 'RegraRecebimento', entityId: r.regraId } })
    expect(log).toMatchObject({ action: 'CREATE', userName: 'Dono Teste' })
    expect(JSON.parse(log.metadata!)).toEqual({ recompute: 're-calcula 2 dias de 09/11 a 10/11' })
    expect(JSON.parse(log.fieldsChanged!).diasUteisAtraso).toEqual({ before: null, after: 0 })
  })
})

describe('R145 — editar pela tela', () => {
  it('⭐ D+0 → D+1 útil: a prévia declara, o rastro guarda de→para, a competência muda', async () => {
    const regra = await db.regraRecebimento.findFirstOrThrow({ where: { companyId } })
    const m = { ...regraNova, regraId: regra.id, bankAccountId: contaId, diasUteisAtraso: 1, recebeSabDom: false }
    const p = await previaDaRegra(db, companyId, m)
    // 09/11 (seg) D+1 útil → sexta 06/11 (bloco 06–08); 10/11 (ter) → 09/11
    expect(p.frase).toBe('re-calcula 5 dias de 06/11 a 10/11')
    await salvarRegra(db, ctx, companyId, m, p.frase)
    const log = await db.auditLog.findFirstOrThrow({ where: { companyId, action: 'UPDATE', entityId: regra.id } })
    expect(JSON.parse(log.fieldsChanged!)).toMatchObject({ diasUteisAtraso: { before: 0, after: 1 }, recebeSabDom: { before: true, after: false } })
    const vd = await db.vendaDiaria.findMany({ where: { companyId }, orderBy: { dataCompetencia: 'asc' } })
    expect(vd.map((v) => [v.dataCompetencia.toISOString().slice(0, 10), v.dataCompetenciaFim.toISOString().slice(0, 10), v.valorLiquido]))
      .toEqual([['2026-11-06', '2026-11-08', 100], ['2026-11-09', '2026-11-09', 200]])
  })
})

describe('R143 ⑫ — venda à mão: lança, soma, exclui com rastro', () => {
  it('⭐ lançar → linha MANUAL; excluir → some e o rastro guarda o que era', async () => {
    const v = await lancarVendaManual(db, ctx, companyId, { dia: '2026-11-12', meio: 'DINHEIRO', valor: 75.5, motivo: 'evento no salão' })
    expect(v).toMatchObject({ origem: 'MANUAL', valorLiquido: 75.5, criadoPor: 'Dono Teste' })
    await excluirVendaManual(db, ctx, companyId, v.id)
    expect(await db.vendaDiaria.count({ where: { id: v.id } })).toBe(0)
    const log = await db.auditLog.findFirstOrThrow({ where: { companyId, action: 'DELETE', entityId: v.id } })
    expect(JSON.parse(log.metadata!)).toMatchObject({ origem: 'MANUAL', dia: '2026-11-12', meio: 'DINHEIRO', valor: 75.5, motivo: 'evento no salão' })
  })
  it('⛔ linha de EXTRATO não se exclui por aqui (corrige pela origem) — e continua lá', async () => {
    const ext = await db.vendaDiaria.findFirstOrThrow({ where: { companyId, origem: 'EXTRATO_INFERIDO' } })
    await expect(excluirVendaManual(db, ctx, companyId, ext.id)).rejects.toBeInstanceOf(VendaNaoManualError)
    expect(await db.vendaDiaria.count({ where: { id: ext.id } })).toBe(1)
  })
  it('⛔ multi-tenant: id de outra empresa → 404, nada some', async () => {
    const outra = (await db.company.create({ data: { name: 'outra', cnpj: `${Date.now() + 7}`.slice(-14).padStart(14, '4') } })).id
    const d = new Date('2026-11-12T00:00:00Z')
    const v = await db.vendaDiaria.create({ data: { companyId: outra, dataCompetencia: d, dataCompetenciaFim: d, meio: 'PIX', valorLiquido: 9, origem: 'MANUAL' } })
    await expect(excluirVendaManual(db, ctx, companyId, v.id)).rejects.toMatchObject({ status: 404 })
    expect(await db.vendaDiaria.count({ where: { id: v.id } })).toBe(1)
    await db.company.delete({ where: { id: outra } })
  })
})
