// ⭐⭐ R240 ① ② (v4 · parte 3, 24/12/2026) — O PREÇO NA LINHA DO ITEM: "R$ x/UN · costuma R$ y · ↑ 12,4%".
//
// ⛔ O COSTUME NÃO É UM CÁLCULO NOVO: é a mediana que a SENTINELA já usa (`sentinelaDeCusto` — as últimas até 6 entradas
// do item, sem as estornadas). E a faixa é a dela: dentro (CONFERE) o preço é FATO (rose se subiu, verde se caiu);
// fora (FORA) segue a sentinela de hoje (âmbar + "costuma · N×"); sem régua (menos de 2 entradas) só o preço.
// ⚠️ C2 — as duas pontas na MESMA régua: o custo da linha é vUnCom ÷ fator, e o histórico é o `custoUnitario` do
// movimento ENTRADA_NF, que também é vUnCom ÷ fator — nenhum dos dois desconta o desconto do item (R240 ③ é da parte E).
//
// PURO: sem banco.
import type { Sentinela } from './sentinela'

export type PrecoDaLinha =
  | { tipo: 'SO_PRECO'; custo: number }
  | { tipo: 'COSTUME'; custo: number; costume: number; /** % com 1 casa, sinal = direção (12,4 · −33,3 · 0) */ variacao: number }
  | { tipo: 'FORA'; custo: number; costume: number; razao: number }

export function precoDaLinha(s: Sentinela): PrecoDaLinha {
  if (s.estado === 'SEM_REGUA') return { tipo: 'SO_PRECO', custo: s.custo }
  if (s.estado === 'FORA') return { tipo: 'FORA', custo: s.custo, costume: s.mediana, razao: s.razao }
  const variacao = Math.round((s.custo / s.mediana - 1) * 1000) / 10
  return { tipo: 'COSTUME', custo: s.custo, costume: s.mediana, variacao: Object.is(variacao, -0) ? 0 : variacao }
}

/** "12,4%" — o número sem sinal (a seta diz a direção) */
export const pctDaVariacao = (v: number) => `${Math.abs(v).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`
