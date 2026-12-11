// Sprint 5.0.3.1 — Tests dos 4 bugs + UX #2.
//
// Bug #1: Multi-tenant guard preservado em aggregate "A pagar pendente"
//         (AND explícito em vez de spread + OR override)
// Bug #2: (REVOGADO em 10/12/2026 pela R160③ — os cards são soberanos; ver o describe)
// UX #2:  Density sempre 'comfortable' independente do localStorage

import { describe, it, expect } from 'vitest'
import {
  buildPayableListWhere,
  baseSoberanaDosCards,
  listPayableSchema,
} from '@/lib/contas-pagar/list-filters'

const COMPANY_A = 'cmpvalidcuid00000000000a'
const COMPANY_B = 'cmpvalidcuid00000000000b'
const NOW = new Date('2026-05-27T12:00:00.000Z')

describe('Bug #1 — Aggregate "A pagar pendente" preserva multi-tenant', () => {
  // Replica a construção do `where` que o route.ts faz APÓS o fix.
  // Antes do fix era spread + OR override. Depois: AND explícito.
  function buildAPagarPendenteWhere(
    whereBase: Record<string, unknown>,
    now: Date,
  ) {
    return {
      AND: [
        whereBase,
        { status: 'PENDING' },
        { OR: [{ dueDate: { gte: now } }, { dueDate: null }] },
      ],
    }
  }

  it('whereBase tem 5 OR multi-tenant (agora em AND[0])', () => {
    // Bug-fix 28/05/2026: multi-tenant migrou de where.OR top-level pra
    // where.AND[0].OR (pra coexistir com lifecycle scope OR).
    const whereBase = buildPayableListWhere(
      listPayableSchema.parse({ empresaId: COMPANY_A }),
      NOW,
    )
    const and = whereBase.AND as Array<Record<string, unknown>>
    expect(Array.isArray(and)).toBe(true)
    expect(and).toHaveLength(2) // [mt, lifecycleScope]
    expect((and[0].OR as unknown[]).length).toBe(5)
  })

  it('Aggregate where: AND[0] preserva whereBase intacto', () => {
    const whereBase = buildPayableListWhere(
      listPayableSchema.parse({ empresaId: COMPANY_A }),
      NOW,
    )
    const aggWhere = buildAPagarPendenteWhere(whereBase, NOW)
    const and = aggWhere.AND as Array<Record<string, unknown>>
    expect(and).toHaveLength(3)
    expect(and[0]).toBe(whereBase) // referência preservada
    // Bug-fix 28/05: whereBase.AND[0].OR tem multi-tenant, .AND[1].OR tem lifecycle
    const innerAnd = (and[0] as Record<string, unknown>).AND as Array<
      Record<string, unknown>
    >
    expect(innerAnd).toHaveLength(2)
    expect((innerAnd[0].OR as unknown[]).length).toBe(5)
  })

  it('Aggregate where: AND[1] = status PENDING, AND[2] = dueDate OR', () => {
    const whereBase = buildPayableListWhere(
      listPayableSchema.parse({ empresaId: COMPANY_A }),
      NOW,
    )
    const aggWhere = buildAPagarPendenteWhere(whereBase, NOW)
    const and = aggWhere.AND as Array<Record<string, unknown>>
    expect(and[1]).toEqual({ status: 'PENDING' })
    expect(and[2].OR).toBeDefined()
    const dueDateOR = and[2].OR as Array<Record<string, unknown>>
    expect(dueDateOR).toHaveLength(2)
  })

  it('REGRESSÃO BUG #1: shape ANTES do fix sobrescrevia OR multi-tenant', () => {
    // Demonstra o bug do código antigo: spread + override apaga OR
    const whereBase = buildPayableListWhere(
      listPayableSchema.parse({ empresaId: COMPANY_A }),
      NOW,
    )
    const oldBuggy = {
      ...whereBase,
      status: 'PENDING',
      OR: [{ dueDate: { gte: NOW } }, { dueDate: null }],
    } as Record<string, unknown>
    // No shape buggy, OR não é mais o multi-tenant — é o dueDate OR
    expect((oldBuggy.OR as unknown[]).length).toBe(2)
    // Multi-tenant foi PERDIDO (não tem mais 5 conditions)
    const orFirst = (oldBuggy.OR as Array<Record<string, unknown>>)[0]
    expect(orFirst.dueDate).toBeDefined() // confirma que é o OR de dueDate
    expect(orFirst.supplier).toBeUndefined() // não é mais o de multi-tenant
  })

  it('Empresa A e B retornam wheres DIFERENTES (isolamento)', () => {
    const wA = buildPayableListWhere(
      listPayableSchema.parse({ empresaId: COMPANY_A }),
      NOW,
    )
    const wB = buildPayableListWhere(
      listPayableSchema.parse({ empresaId: COMPANY_B }),
      NOW,
    )
    // Bug-fix 28/05/2026: multi-tenant em AND[0].OR
    const andA = wA.AND as Array<Record<string, unknown>>
    const andB = wB.AND as Array<Record<string, unknown>>
    const orA = andA[0].OR as Array<Record<string, Record<string, string>>>
    const orB = andB[0].OR as Array<Record<string, Record<string, string>>>
    expect(orA[0].bankAccount.companyId).toBe(COMPANY_A)
    expect(orB[0].bankAccount.companyId).toBe(COMPANY_B)
  })
})

/**
 * ⛔ Bug #2 de 5.0.3.1 ("KPIs respeitam dataDe/dataAte") foi REVOGADO pela lei v1.7 (R160③, 10/12/2026): os 4
 * cards são SOBERANOS — o quadro inteiro, sempre. Cards dentro do período escreviam "A VENCER · 11 A 14/12" e
 * acendiam o ⛔ da Σ das semanas. A base deles é `baseSoberanaDosCards` (lista BRANCA: empresa + mês das pagas).
 */
describe('R160③ — a base dos KPIs é SOBERANA (revoga o Bug #2 de 5.0.3.1)', () => {
  it('período, status, busca, vencidasOnly e sem-categoria NÃO chegam à base dos cards', () => {
    const input = listPayableSchema.parse({
      empresaId: COMPANY_A, dataDe: '2026-04-01', dataAte: '2026-05-31', status: 'PENDING',
      vencidasOnly: 'true', q: 'busca', semCategoria: 'true',
    })
    const kpiInput = baseSoberanaDosCards(input)
    expect(kpiInput.dataDe).toBeUndefined()
    expect(kpiInput.dataAte).toBeUndefined()
    expect(kpiInput.status).toBeUndefined()
    expect(kpiInput.vencidasOnly).toBe(false)
    expect(kpiInput.q).toBeUndefined()
    expect(kpiInput.semCategoria).toBe(false)
  })

  it('o where dos cards com filtro de período ≡ o where sem filtro (nenhum range em dueDate)', () => {
    const comPeriodo = baseSoberanaDosCards(listPayableSchema.parse({ empresaId: COMPANY_A, dataDe: '2026-04-01', dataAte: '2026-05-31' }))
    const semNada = baseSoberanaDosCards(listPayableSchema.parse({ empresaId: COMPANY_A }))
    const w = buildPayableListWhere(comPeriodo, NOW)
    expect(w.dueDate).toBeUndefined()
    expect(JSON.stringify(w)).toBe(JSON.stringify(buildPayableListWhere(semNada, NOW)))
  })

  it('o MÊS das pagas sobrevive (o card PAGAS é do mês)', () => {
    expect(baseSoberanaDosCards(listPayableSchema.parse({ empresaId: COMPANY_A, mes: '2026-04' })).mes).toBe('2026-04')
  })
})

describe('UX #2 — Density fixa em comfortable', () => {
  it('DENSITY_LEVELS continua expondo as 3 opções (compat)', async () => {
    const { DENSITY_LEVELS, DENSITY_HEIGHTS } = await import(
      '@/lib/contas-pagar/use-table-preferences'
    )
    // Mantém as 3 opções no enum por compat de tipos
    expect(DENSITY_LEVELS).toEqual(['compact', 'normal', 'comfortable'])
    expect(DENSITY_HEIGHTS.comfortable).toBe(60)
  })

  it('Comfortable é a altura MÁXIMA (60px)', async () => {
    const { DENSITY_HEIGHTS } = await import(
      '@/lib/contas-pagar/use-table-preferences'
    )
    expect(DENSITY_HEIGHTS.comfortable).toBe(60)
    expect(DENSITY_HEIGHTS.comfortable).toBeGreaterThan(DENSITY_HEIGHTS.normal)
    expect(DENSITY_HEIGHTS.comfortable).toBeGreaterThan(DENSITY_HEIGHTS.compact)
  })
})
