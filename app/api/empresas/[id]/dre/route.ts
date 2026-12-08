// GET /api/empresas/[id]/dre — DRE Gerencial (Sub-etapa 5.4.A).
//
// Query params (validados em lib/dre/validation.ts):
//   startDate (ISO 8601 obrigatório)
//   endDate (ISO 8601 obrigatório)
//   regime ('competence' | 'cash', default 'cash' — Yussef 11/06/2026)
//   comparison ('none' | 'previous_period' | 'same_period_last_year' |
//               'previous_year' | 'ytd_vs_ytd' | 'custom', default 'none')
//   comparisonStartDate / comparisonEndDate (obrigatórios se comparison=custom)
//
// Retorna: DREResult conforme lib/dre/types.ts.

import { whereDaDre } from '@/lib/dre/where-da-dre'
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { getAuthContext } from '@/lib/auth/rbac'
import { handleApiError } from '@/lib/api/handle-error'
import { calculateDRE } from '@/lib/dre/calculator'
import { dreQuerySchema } from '@/lib/dre/validation'
import {
  buildLoanN1InterestTx,
  type LoanN1Row,
} from '@/lib/loans/dre-interest'
import type {
  TransactionForDRE,
  CategoryForDRE,
  ComparisonType,
  CalculateDREOptions,
  RegimeContabil,
} from '@/lib/dre/types'

interface Params {
  params: Promise<{ id: string }>
}

export async function GET(request: NextRequest, { params }: Params) {
  try {
    const { id: companyId } = await params
    const ctx = await getAuthContext(request, companyId)
    ctx.requirePermission('dre.view')

    // Valida query params
    const url = new URL(request.url)
    const rawQuery = Object.fromEntries(url.searchParams)
    // Sprint Filtro de Data Parte B (15/06/2026): aceita ?inicio=&fim= como
    // ALIAS de startDate/endDate (padronização da Parte A). Não quebra o
    // contrato original — se startDate/endDate vierem, prevalecem.
    if (!rawQuery.startDate && rawQuery.inicio) rawQuery.startDate = new Date(rawQuery.inicio as string).toISOString()
    if (!rawQuery.endDate && rawQuery.fim) rawQuery.endDate = new Date((rawQuery.fim as string) + 'T23:59:59.999Z').toISOString()
    const query = dreQuerySchema.parse(rawQuery)

    const startDate = new Date(query.startDate)
    const endDate = new Date(query.endDate)
    const regime = query.regime as RegimeContabil

    // Sprint 4.0.1.b — view determina quais lifecycles entram no DRE.
    //   'realizado' (default): só EFFECTED (caixa real / fato gerador efetivado)
    //   'previsto': só PAYABLE/RECEIVABLE (compromissos pendentes)
    const view = url.searchParams.get('view') === 'previsto' ? 'previsto' : 'realizado'

    // Range de busca: cobre período atual + comparação (engine pura filtra fino)
    const searchRange = computeSearchRange(query, startDate, endDate)

    // Sprint Fechar-Ponte (08/08/2026): a computação virou função exportada
    // (computeDreResult) pra ser reusada pelo cálculo de "lucro disponível" da
    // tela da ponte SEM duplicar a lógica (loan reinjection etc). O número tem
    // que bater com o relatório — mesma fonte da verdade.
    const result = await computeDreResult(companyId, {
      startDate,
      endDate,
      regime,
      view,
      searchRange,
      comparison: buildComparisonOptions(query, regime),
    })

    return NextResponse.json(result)
  } catch (error) {
    return handleApiError(error)
  }
}

// ============================================================
// Núcleo reutilizável: carrega tx + categorias e roda calculateDRE.
// Exportado pra que o cálculo de lucro disponível (tela da ponte) use a
// MESMA lógica do relatório DRE. Caller é responsável pela autorização.
// ============================================================
export interface ComputeDreParams {
  startDate: Date
  endDate: Date
  regime: RegimeContabil
  view: 'realizado' | 'previsto'
  searchRange: { start: Date; end: Date }
  comparison: CalculateDREOptions['comparison']
}

export async function computeDreResult(
  companyId: string,
  p: ComputeDreParams,
) {
  const { startDate, endDate, regime, view, searchRange } = p

  {
    // Categorias: TODAS da empresa (engine não pode pré-filtrar por isActive
    // porque transações antigas podem apontar pra categoria desativada).
    const categoriesRaw = await prisma.category.findMany({
      where: { companyId },
      select: {
        id: true,
        name: true,
        code: true,
        dreGroup: true,
        parentId: true,
        isActive: true,
        type: true,
      },
    })

    const categories: CategoryForDRE[] = categoriesRaw.map((c) => ({
      id: c.id,
      name: c.name,
      code: c.code,
      dreGroup: c.dreGroup ?? '',
      parentId: c.parentId,
      isActive: c.isActive,
      type: c.type,
    }))

    // Transações: multi-tenant via bankAccount.companyId (não há FK direta).
    // Range de query inclui transações cujo competenceDate (regime=competência)
    // OU paymentDate (regime=caixa) caia no range. Pra cobrir transações sem
    // competenceDate ou paymentDate (legacy), também busca por `date` como fallback.
    //
    // Fix DRE Caixa (Yussef 11/06/2026): regime cash agora tem fallback pra `date`
    // quando paymentDate IS NULL. Necessário porque OFX importadas (469 em Stone)
    // NÃO recebem paymentDate, mas seu `date` é exatamente a data da operação
    // bancária — que é o significado de regime caixa. Sem o fallback o DRE caixa
    // ficava praticamente vazio (só ADJ e Excel/Manual pareadas entravam).
    const transactionsRaw = await prisma.transaction.findMany({
      // ⭐ R146 (08/12): a régua mora em `lib/dre/where-da-dre.ts` — os relatórios leem a mesma
      where: whereDaDre({ companyId, regime, view, searchRange }),
      select: {
        id: true,
        type: true,
        amount: true,
        date: true,
        competenceDate: true,
        paymentDate: true,
        categoryId: true,
        // Sprint DRE Cleanup (28/06/2026, ACHADO #1): popular defesa em
        // profundidade no engine. Se um dia o filtro SQL falhar, o engine puro
        // ainda tem skips dedicados pra esses 3 campos.
        isCardPayment: true,
        pendingTransfer: true,
        // Sprint Fatura-Estorno (14/08): pra marcar estorno de cartão (CREDIT).
        businessCreditCardId: true,
      },
    })

    const transactions: TransactionForDRE[] = transactionsRaw.map((t) => ({
      id: t.id,
      type: t.type as 'CREDIT' | 'DEBIT' | 'TRANSFER',
      amount: t.amount,
      date: t.date,
      competenceDate: t.competenceDate,
      paymentDate: t.paymentDate,
      categoryId: t.categoryId,
      // Sprint DRE Cleanup ACHADO #1: defesa em profundidade
      isCardPayment: t.isCardPayment,
      pendingTransfer: t.pendingTransfer,
      // Sprint Fatura-Estorno: crédito no cartão (não-pagamento) = estorno → reduz despesa.
      isCardRefund: !!t.businessCreditCardId && t.type === 'CREDIT' && !t.isCardPayment,
    }))

    // Sprint DRE Cleanup (28/06/2026, ACHADO #2): query auxiliar pra reinjetar
    // parcelas de empréstimo casadas como JUROS (Despesas Financeiras), não
    // como amount full. Engine puro usa `loanInterestSplit` em vez de
    // `amount` quando setado.
    //
    // Resolve: tx de parcela casada (R$ 28.725,25 na Cacula hoje) que entrava
    // como "Sem categoria" em uncategorized passa a entrar SÓ os juros em
    // DESPESAS_FINANCEIRAS via categoria "Juros sobre Empréstimos". Principal
    // sai do DRE (é baixa de passivo, vai pro balanço — sprint futuro).
    const jurosCategory = await prisma.category.findFirst({
      where: {
        companyId,
        name: 'Juros sobre Empréstimos',
        isActive: true,
      },
      select: { id: true },
    })

    // Sprint Casar Pagamento (04/08/2026): parcelas pagas via ponte N:1 (débito
    // parcial Sicredi). Reinjeta os ENCARGOS REAIS (juros+correção+mora) como
    // Despesa Financeira. Amortização fica FORA (baixa de passivo). Só entra
    // quando o split foi gravado (agenda válida) — se ficou "a definir" (agenda
    // inválida), paidInterest é null e o pagamento NÃO afeta o resultado (FASE 5.3).
    if (jurosCategory) {
      const n1Paid = await prisma.loanInstallment.findMany({
        where: {
          loan: { companyId },
          status: 'PAID',
          /**
           * ⛔⛔ R54 (25/11/2026) — UMA FONTE SÓ: os encargos APURADOS (`paid*`). O ramo 1:1, que
           * lia `interest + correcao` da AGENDA pela data da transação, morreu — era a segunda
           * régua do mesmo fato. O vínculo 1:1 legado só é lido aqui pra achar a parcela até o
           * backfill (scripts/backfill-emprestimos-v1.ts) movê-lo pra pedaço N:1.
           */
          OR: [{ payments: { some: {} } }, { reconciledTransactionId: { not: null } }],
          paidInterest: { not: null },
          paidDate: { gte: searchRange.start, lte: searchRange.end },
        },
        select: { id: true, paidDate: true, paidInterest: true, paidCorrection: true, paidPenalty: true, dreHeld: true },
      })
      // Sprint DRE-Represado (14/08/2026): lib única (respeita dreHeld).
      transactions.push(...buildLoanN1InterestTx(n1Paid as LoanN1Row[], jurosCategory.id))
    }

    const calcOptions: CalculateDREOptions = {
      period: { startDate, endDate, regime },
      comparison: p.comparison,
    }

    const result = calculateDRE(transactions, categories, calcOptions)

    return result
  }
}

// ============================================================
// Helpers privados
// ============================================================

// Calcula o range de busca no banco. O engine filtra fino depois — aqui só
// queremos garantir que pegamos transações do período atual + comparison.
function computeSearchRange(
  query: ReturnType<typeof dreQuerySchema.parse>,
  startDate: Date,
  endDate: Date,
): { start: Date; end: Date } {
  let rangeStart = startDate
  let rangeEnd = endDate

  if (query.comparison === 'custom') {
    if (query.comparisonStartDate && query.comparisonEndDate) {
      const compStart = new Date(query.comparisonStartDate)
      const compEnd = new Date(query.comparisonEndDate)
      if (compStart.getTime() < rangeStart.getTime()) rangeStart = compStart
      if (compEnd.getTime() > rangeEnd.getTime()) rangeEnd = compEnd
    }
  } else if (query.comparison !== 'none') {
    // Aproximação segura: expande 2 anos pra trás (cobre previous_year,
    // previous_period anual, same_period_last_year, ytd_vs_ytd).
    const compStart = new Date(startDate)
    compStart.setFullYear(compStart.getFullYear() - 2)
    if (compStart.getTime() < rangeStart.getTime()) rangeStart = compStart
  }

  return { start: rangeStart, end: rangeEnd }
}

function buildComparisonOptions(
  query: ReturnType<typeof dreQuerySchema.parse>,
  regime: RegimeContabil,
): CalculateDREOptions['comparison'] {
  if (query.comparison === 'none') return undefined

  if (query.comparison === 'custom') {
    // Validation Zod já garante que ambas as datas existem quando custom
    if (!query.comparisonStartDate || !query.comparisonEndDate) {
      return { type: 'none' }
    }
    return {
      type: 'custom',
      period: {
        startDate: new Date(query.comparisonStartDate),
        endDate: new Date(query.comparisonEndDate),
        regime,
      },
    }
  }

  return { type: query.comparison as ComparisonType }
}
