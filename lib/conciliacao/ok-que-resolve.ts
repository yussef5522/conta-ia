/**
 * ⭐⭐⭐ R128 (v12, 07/12/2026) — O OK NUNCA MENTE: o palpite de CATEGORIA que não resolve a
 * linha sozinha nunca vira OK=CATEGORIA. Lei: `docs/conciliacao-referencia-v12.html` (TELA 1H).
 *
 * ⛔ O caso real: "REGRA TUA 75%" em −94,00 Material de Limpeza (DESPESAS_ADMINISTRATIVAS). O OK
 * regravava a categoria que a linha JÁ tinha, a estação a devolvia pra caixa (o grupo pede a
 * nota ou a confirmação de avulsa) e o dono clicava de novo — um laço sem saída na cara.
 *
 * ⭐ A lei: o OK vira o gesto que RESOLVE, com a decisão na cara — rádio
 * "despesa avulsa — não tem nota · arquiva ✓" (marcado quando é o cheiro: nenhuma conta aberta
 * candidata) + "casar com a nota… →". Pura: a tela e o teste leem a MESMA régua.
 */
import { categoriaResolveSozinha } from './categoria-nao-quita'

export type RespostaQueResolve = 'AVULSA' | 'CASAR'

export interface OkQueResolve {
  /** as respostas que FECHAM a linha, na ordem da lei */
  opcoes: RespostaQueResolve[]
  /** a marcada de saída (o cheiro) — null = o dono escolhe antes do OK acender */
  marcada: RespostaQueResolve | null
}

export const ROTULO_AVULSA_QUE_ARQUIVA = 'despesa avulsa — não tem nota'
export const SELO_ARQUIVA = 'arquiva ✓'
export const ROTULO_CASAR_COM_A_NOTA = 'casar com a nota…'

export function okQueResolve(i: {
  acao: string
  /** o grupo DRE da categoria do palpite (undefined = a tela não achou a categoria) */
  dreGroupDaCategoria: string | null | undefined
  sentido: 'SAIDA' | 'ENTRADA'
  /** existe conta aberta do mesmo sentido que cheira a esta linha (quase-palpite)? */
  temContaCandidata: boolean
}): OkQueResolve | null {
  if (i.acao !== 'CATEGORIA') return null
  // ⚠️ sem a categoria na mão não dá pra afirmar nada — o OK de sempre segue (o servidor relê, R128 ②)
  if (i.dreGroupDaCategoria === undefined) return null
  if (categoriaResolveSozinha(i.dreGroupDaCategoria)) return null
  // a avulsa é DESPESA sem nota: só existe na saída; a entrada fecha casando com a conta a receber
  if (i.sentido === 'ENTRADA') return { opcoes: ['CASAR'], marcada: null }
  return { opcoes: ['AVULSA', 'CASAR'], marcada: i.temContaCandidata ? null : 'AVULSA' }
}
