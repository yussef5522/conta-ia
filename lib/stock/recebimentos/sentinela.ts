// ⭐⭐⭐ R179 ② — A SENTINELA DE CUSTO · lei docs/recebimentos-referencia-v3.html
//
// Todo fator proposto mostra a CONTA e o custo por unidade de estoque que ele produz, CONTRA a
// história do próprio item. Fora da banda → a dica vira âmbar ("confere a embalagem") com a conta
// aberta. ⛔ NÃO TRAVA: acusa na mesma língua e no mesmo lugar da dica "Da última vez…".
//
// ⭐ A BANDA É DO ITEM, não um número mágico da casa: mediana das últimas entradas (até 6) e
// tolerância = a maior oscilação que o próprio item já mostrou, com piso de 8%. Assim:
//   - o óleo (preço estável, f=1 no lugar de 0,9 → 10% fora) acende no DIA 1 (a prova da lei);
//   - a granola (4×) e a Coca LT12 (0,2467 contra 2,96 → 12×) acendem;
//   - o requeijão que oscila de verdade entre 24,00 e 41,93 NÃO vira alarme de rotina
//     (alarme falso repetido é como um alarme morre).
// ⛔ Oscilação acima de 50% na própria história NÃO alarga a banda (ela mesma já é suspeita).
// ⛔ Menos de 2 entradas = SEM_REGUA (ausência ≠ "confere": número sem régua é pior que ausência).
// ⛔⛔ R192 ⑤ (v3.1, 14/12) — A BANDA NÃO APRENDE COM O ERRO: nenhuma história alarga a tolerância além de 0,6× a
//    1,7× da mediana. Antes a banda ia até ±50% e a METADE exata (0,5×) passava como "confere" — fator errado
//    pela metade não acendia. Agora o dobro (2×) e a metade (0,5×) acendem SEMPRE.
//
// PURO: sem banco.

export const PISO_DA_BANDA = 0.08
export const TETO_DA_OSCILACAO = 0.5
export const JANELA = 6
/** R192 ⑤ — o teto da banda, em razão da mediana: nenhuma história passa disso */
export const BANDA_MIN = 0.6
export const BANDA_MAX = 1.7

export type Sentinela =
  | { estado: 'SEM_REGUA'; custo: number; entradas: number }
  | { estado: 'CONFERE' | 'FORA'; custo: number; mediana: number; tolerancia: number; razao: number; variacaoUltima: number | null; entradas: number }

const r4 = (n: number) => Math.round((n + 1e-12) * 10_000) / 10_000
function mediana(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

/**
 * @param custo custo por unidade de estoque que o fator proposto produz (vUnCom ÷ fator)
 * @param historico custos por unidade de estoque das entradas anteriores do item, MAIS RECENTE PRIMEIRO
 */
export function sentinelaDeCusto(custo: number, historico: readonly number[]): Sentinela {
  const h = historico.filter((x) => x > 0).slice(0, JANELA)
  if (!(custo > 0) || h.length < 2) return { estado: 'SEM_REGUA', custo: r4(custo), entradas: h.length }
  const m = mediana(h)
  const osc = Math.max(0, ...h.map((x) => Math.abs(x / m - 1)).filter((d) => d <= TETO_DA_OSCILACAO))
  const tolerancia = r4(Math.max(PISO_DA_BANDA, osc))
  const razao = r4(custo / m)
  const variacaoUltima = h[0] > 0 ? r4(custo / h[0] - 1) : null
  const fora = Math.abs(razao - 1) > tolerancia + 1e-9 || razao < BANDA_MIN - 1e-9 || razao > BANDA_MAX + 1e-9
  return { estado: fora ? 'FORA' : 'CONFERE', custo: r4(custo), mediana: r4(m), tolerancia, razao, variacaoUltima, entradas: h.length }
}

/**
 * ⭐ R192 ① — a diferença em língua de número: "7×" (o dobro ou mais) · "÷3" (a metade ou menos) · "+12%" / "−8%".
 * `razao` = custo ÷ mediana.
 */
export function diferencaDaSentinela(razao: number): string {
  if (razao >= 2) return `${Math.round(razao)}×`
  if (razao > 0 && razao <= 0.5) return `÷${Math.round(1 / razao)}`
  const pct = Math.round((razao - 1) * 100)
  return pct >= 0 ? `+${pct}%` : `−${Math.abs(pct)}%`
}

/**
 * ⭐ B (v3.1 fecho) — A SENTINELA PERGUNTA UMA VEZ SÓ. Fora da banda, ela PERGUNTA só se o custo também fugiu do
 * ÚLTIMO custo que alguém confirmou ("veio assim") para o item — dentro da tolerância do próprio item, não pergunta
 * de novo. O número âmbar segue aparecendo enquanto estiver fora da banda (quem decide isso é `sentinelaDeCusto`,
 * que continua sem aprender com entrada que ninguém confirmou).
 */
export function sentinelaPergunta(s: Sentinela, ultimoConfirmado: number | null | undefined): boolean {
  if (s.estado !== 'FORA') return false
  if (!(ultimoConfirmado && ultimoConfirmado > 0)) return true
  return Math.abs(s.custo / ultimoConfirmado - 1) > s.tolerancia + 1e-9
}

/** O custo por unidade de estoque de uma linha da nota com um fator. */
export function custoPorUnidadeDeEstoque(vUnCom: number, fator: number): number {
  return fator > 0 ? r4(vUnCom / fator) : 0
}
