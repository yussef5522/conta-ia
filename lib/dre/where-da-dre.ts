/**
 * ⭐⭐ R146 (08/12) — A RÉGUA DO REALIZADO DA DRE, com dono. Era um `where` escrito à mão dentro da
 * rota da DRE; os relatórios (Categorias · Comparativo · Análise de variação) somavam "Receitas"
 * com crédito CRU — e na Caçula de nov entraram 608.600,00 de renovação do capital de giro e
 * 10.083,14 de aporte. Agora a DRE e os relatórios leem DAQUI: a mesma régua por construção.
 *
 * Movido verbatim de `app/api/empresas/[id]/dre/route.ts` (os comentários de cada cláusula
 * seguem lá onde nasceram — este arquivo é só o dono).
 */
import type { Prisma } from '@prisma/client'
import type { RegimeContabil } from './types'

export function whereDaDre(p: {
  companyId: string
  regime: RegimeContabil
  view: 'realizado' | 'previsto'
  searchRange: { start: Date; end: Date }
}): Prisma.TransactionWhereInput {
  const { companyId, regime, view, searchRange } = p
  const lifecycleFilter: { in: string[] } | string =
    view === 'previsto' ? { in: ['PAYABLE', 'RECEIVABLE'] } : 'EFFECTED'
  const dateClauses =
    regime === 'competence'
      ? [
          { competenceDate: { gte: searchRange.start, lte: searchRange.end } },
          {
            competenceDate: null,
            date: { gte: searchRange.start, lte: searchRange.end },
          },
        ]
      : [
          { paymentDate: { gte: searchRange.start, lte: searchRange.end } },
          {
            paymentDate: null,
            date: { gte: searchRange.start, lte: searchRange.end },
          },
        ]

  // Sprint 4.0.1.b — PAYABLE/RECEIVABLE não têm bankAccountId obrigatório
  // (criados sem conta definida). Pra view='previsto', resolvemos empresa via
  // OR de relações; pra 'realizado' mantemos bankAccount.companyId (mais rápido).
  const tenantFilter =
    view === 'previsto'
      ? {
          OR: [
            { bankAccount: { companyId } },
            { supplier: { companyId } },
            { customer: { companyId } },
            { category: { companyId } },
          ],
        }
      : { bankAccount: { companyId } }

  // Para view='previsto', filtramos por dueDate (que é a data esperada)
  // em vez de competenceDate/paymentDate.
  const lifecycleDateClauses =
    view === 'previsto'
      ? [{ dueDate: { gte: searchRange.start, lte: searchRange.end } }]
      : dateClauses

  return {
    ...tenantFilter,
    // Transferências entre contas da mesma empresa não compõem DRE (Sprint 0.5).
    // Filtragem no SQL evita trafegar dados que o engine descartaria.
    type: { not: 'TRANSFER' },
    // Sprint Cartao Credito PJ (24/06/2026): isCardPayment=true é pagamento
    // de fatura (saída do banco) — a despesa real foi a COMPRA no cartão.
    // Filtrar pra não contar 2x.
    isCardPayment: false,
    // Sprint Pending Transfer State (27/06/2026, modelo QuickBooks/Xero):
    // tx marcada como "transferência aguardando par" sai do DRE mesmo SEM
    // o par real. Limbo fora do P&L até o par chegar e virar type=TRANSFER.
    pendingTransfer: false,
    // Sprint DRE Cleanup (28/06/2026, ACHADO #2): tx que eh pagamento de
    // PARCELA de emprestimo (loanInstallmentPaid setado) NAO entra na query
    // principal — o `amount` cobre principal + juros, e o principal NAO eh
    // despesa (eh baixa de passivo). Os JUROS sao reinjetados separadamente
    // via query auxiliar abaixo, categorizados como "Juros sobre Empréstimos"
    // (DESPESAS_FINANCEIRAS). Antes essas tx caiam em "Sem categoria"
    // inflando uncat (R$ 28.725,25 em Cacula).
    loanInstallmentPaid: { is: null },
    // Sprint Casar Pagamento (04/08/2026): tx vinculada a parcela via ponte
    // N:1 (débito parcial) sai da query principal — o principal é baixa de
    // passivo; os encargos são reinjetados abaixo. Espelha loanInstallmentPaid.
    loanInstallmentPayments: { none: {} },
    // Sprint DRE Cleanup (28/06/2026, ACHADO #1 defesa em profundidade):
    // tx que eh liberacao de emprestimo (CREDIT entrada de passivo) NAO eh
    // receita. Antes filtrava so no engine puro mas mapper nao populava o
    // campo. Agora filtra direto no SQL pra ser consistente.
    loanDisbursement: { is: null },
    // Sprint 4.0.1.a/b — REALIZADO = EFFECTED; PREVISTO = PAYABLE/RECEIVABLE.
    lifecycle: lifecycleFilter,
    // Anti-dupla-contagem (só no Realizado). Yussef 11/06/2026 (fix DRE):
    // SUBSTITUI o filtro Sprint 4.0.2 (`reconciledWithId IS NULL`) que tinha
    // 2 bugs:
    //   1. Excel/Manual filhas pareadas (com `reconciledWithId` set) ficavam
    //      FORA do DRE — perdiam-se categoria boa (cat caía em uncategorized).
    //   2. ADJUSTMENT criado em grupo com OFX-pai duplicava o juros: ADJ entrava
    //      (rec link null por design) E OFX-pai entrava com valor inteiro já
    //      contendo juros embutido. Conta 2× (R$ 501,18 inflavam Stone).
    //
    // Regra nova: EXCLUI apenas a OFX-pai conciliada (origin=OFX, sem rec link,
    // mas com `reconciledFrom` apontando pra ela = é "irmã duplicada" das
    // Excel/Manual/ADJ filhas que carregam categoria boa).
    //
    // Casos cobertos: 1:1 simples, 1:1 com ADJ, N:1 (CIA DA FRUTA), Excel ORPHAN
    // (Sprint A-effected). OFX órfã (sem ninguém apontando) continua entrando.
    //
    // No Previsto, todas PAYABLE/RECEIVABLE têm reconciledWithId=NULL e
    // reconciledFrom vazio por definição, então o filtro é no-op mas seguro.
    ...(view === 'realizado'
      ? {
          NOT: {
            origin: 'OFX',
            reconciledWithId: null,
            reconciledFrom: { some: {} },
          },
        }
      : {}),
    // Sprint 5.0.2.i — Transferências internas grupo conciliadas NÃO compõem DRE
    // (não são receita nem despesa - só movimentação entre CNPJs do mesmo grupo).
    isInternalTransfer: false,
    // Fase 2.1 (14/06/2026) — tx marcadas como IGNORADAS pelo user (via UI
    // /transacoes ou /pendentes) não entram no DRE. Semântica do user:
    // "tirar da fila contábil". Coerente com lib/tax/calculate-rba.ts:47
    // que já filtra IGNORED do RBA tributário. Cacula Mix em 14/06/2026
    // tinha 0 tx IGNORED → mudança prospectiva, zero impacto retroativo.
    status: { not: 'IGNORED' },
    OR: lifecycleDateClauses,
  }
}
