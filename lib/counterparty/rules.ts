// Sprint FASE 4 (01/08/2026) — regra "contraparte X → categoria Y".
// Reusa AiLearningRule com tipoMatch='CONTRAPARTE' (padrão = nome normalizado).
// Regra vale POR EMPRESA (o caller filtra por companyId). NUNCA global.
// Aditivo: só entra em ação quando a tx TEM counterpartyName.

import { normalizeCounterparty, counterpartyMatches } from './normalize'
import { nomeSemOperacao } from '@/lib/bank-profiles/historico-canonico'

/**
 * ⭐ R131 ③ (v12) — o pagador da REGRA é o nome sem o prefixo da operação: nenhuma regra nova nasce
 * suja, e a regra velha suja (ou a linha velha suja) ainda casa com a grafia limpa — as duas grafias
 * do mesmo pagador viram UMA.
 */
const pagadorDaRegra = (nome: string | null | undefined): string => normalizeCounterparty(nomeSemOperacao(nome))

export const CONTRAPARTE_TIPO_MATCH = 'CONTRAPARTE'

export interface CpRule {
  id: string
  padrao: string // nome normalizado da contraparte
  categoryId: string | null
}

/**
 * Retorna a regra que casa com a contraparte (caller já filtrou por empresa+ativas).
 * Matching conservador:
 *   1) igualdade normalizada (mais seguro)
 *   2) truncamento do banco (prefixo, guard de 8 chars em counterpartyMatches —
 *      nomes distintos curtos NÃO colidem).
 * Na dúvida, não casa (retorna null) — melhor pedir confirmação que errar.
 */
export function matchCounterpartyRule(
  counterpartyName: string | null | undefined,
  rules: CpRule[],
): CpRule | null {
  if (!counterpartyName) return null
  const norm = pagadorDaRegra(counterpartyName)
  if (!norm) return null
  const exact = rules.find((r) => r.categoryId && pagadorDaRegra(r.padrao) === norm)
  if (exact) return exact
  const trunc = rules.find((r) => r.categoryId && counterpartyMatches(norm, pagadorDaRegra(r.padrao)))
  return trunc ?? null
}

/** Padrão normalizado pra criar/upsert a regra CONTRAPARTE (chave natural por empresa). */
export function counterpartyRulePattern(counterpartyName: string): string {
  return pagadorDaRegra(counterpartyName)
}
