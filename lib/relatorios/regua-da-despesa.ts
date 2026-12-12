/**
 * ⭐⭐⭐ R169 — RELATÓRIOS QUE NÃO MENTEM (lei `docs/vendas-referencia-v2.html`) — o espelho do R146.
 *
 * "Despesas" nos relatórios somava DÉBITO CRU (OR de 5 relações + RECONCILED/PENDING + `date`). Medido
 * em prod (Caçula, nov/26): 1.568.724,55 — com o OFX-pai já conciliado (387.759,58, conta 2×), a
 * renovação do capital de giro R67 (604.208,90), o principal de parcela (83.989,78), distribuição de
 * lucros/investimentos (44.839,59), pagamento de fatura (12.329,62) e linha sem conta da empresa
 * (11.071,96). A DRE dizia ~382.285,70.
 *
 * Agora a Despesa É o número da DRE, POR CONSTRUÇÃO: o relatório roda `computeDreResult` (a MESMA
 * função da rota da DRE — `whereDaDre`, a reinjeção dos juros da parcela, o estorno de cartão) e lê
 * os grupos que a DRE SUBTRAI (`DRE_GROUP_SIGN === 'negative'`). Nenhum `where` copiado.
 *
 * O que de fato não tem nome (débito sem categoria / A_CLASSIFICAR / grupo desconhecido, dentro da
 * régua da DRE) NÃO soma em silêncio: vira a fila "a classificar ⚠", fora do total, apontando pra
 * mesa. O par de renovação R67 sai dessa fila (`renovacoesDoPeriodo` — não é despesa nem pendência).
 */
import type { Prisma } from '@prisma/client'
import { whereDaDre } from '@/lib/dre/where-da-dre'
import {
  DRE_GROUP_ORDER,
  DRE_GROUP_SET,
  DRE_GROUP_SIGN,
  NON_DRE_GROUP_SET,
  type DREGroup,
  type DREGroupResult,
  type DRETotals,
} from '@/lib/dre/types'
import { HREF_DAR_NOME, type DarNome } from '@/lib/relatorios/regua-da-receita'
import type { BaldeTop } from '@/lib/relatorios/categorias'

/** os grupos que a DRE SUBTRAI — derivados do sinal da DRE, nunca uma lista à mão */
export const GRUPOS_DE_DESPESA_DA_DRE: ReadonlySet<DREGroup> = new Set(
  DRE_GROUP_ORDER.filter((g) => DRE_GROUP_SIGN[g] === 'negative'),
)

/** a Despesa que a DRE produz: tudo que ela subtrai da receita (deduções · custos · operacionais · financeiras · IR/CSLL) */
export function totalDeDespesasDaDre(t: DRETotals): number {
  return t.totalDeducoes + t.totalCustos + t.totalDespesasOperacionais + t.despesasFinanceiras + t.impostosSobreLucro
}

/** PURA — as categorias dos grupos de despesa da DRE, com o total e a contagem que a DRE apurou */
export function despesasDaDre(groups: readonly DREGroupResult[]): BaldeTop[] {
  const out: BaldeTop[] = []
  for (const g of groups) {
    if (!GRUPOS_DE_DESPESA_DA_DRE.has(g.group)) continue
    for (const c of g.categories) {
      out.push({ categoryId: c.category.id, categoryName: c.category.name, dreGroup: g.group, amount: c.total, count: c.transactionCount })
    }
  }
  return out
}

/** o `where` dos DÉBITOS dentro da régua do realizado da DRE — de onde sai a fila "a classificar" */
export function whereDasDespesas(
  companyId: string,
  range: { start: Date; end: Date },
  regime: 'competencia' | 'caixa',
): Prisma.TransactionWhereInput {
  return {
    AND: [
      whereDaDre({ companyId, regime: regime === 'caixa' ? 'cash' : 'competence', view: 'realizado', searchRange: range }),
      { type: 'DEBIT' },
    ],
  }
}

/** o mesmo critério do `uncategorized` da DRE (sem categoria · sem grupo · grupo fora do enum) + a fila A_CLASSIFICAR */
export function ehDespesaSemNome(t: { categoryId: string | null; dreGroup: string | null }): boolean {
  if (!t.categoryId || !t.dreGroup) return true
  if (t.dreGroup === 'A_CLASSIFICAR') return true
  return !DRE_GROUP_SET.has(t.dreGroup) && !NON_DRE_GROUP_SET.has(t.dreGroup)
}

/** PURA — a fila "a classificar ⚠": débitos sem nome, fora os pares de renovação R67 */
export function despesasAClassificar<T extends { id: string; amount: number; categoryId: string | null; dreGroup: string | null }>(
  txs: readonly T[],
  idsDaRenovacao: ReadonlySet<string>,
): DarNome {
  let quantidade = 0
  let valor = 0
  for (const t of txs) {
    if (idsDaRenovacao.has(t.id)) continue
    if (!ehDespesaSemNome(t)) continue
    quantidade++
    valor += Math.abs(t.amount)
  }
  return { quantidade, valor: Math.round(valor * 100) / 100, href: HREF_DAR_NOME }
}
