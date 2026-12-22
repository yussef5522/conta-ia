/**
 * ⭐⭐ R112 + R113 — ESCOLHEU, ESCOLHIDO (lei `docs/conciliacao-referencia.html` v5, 01/12/2026).
 *
 * O clique num quase-palpite abre o CASAMENTO daquela conta (nunca a lista geral): cartão único,
 * soma, o quadro da diferença (R88) já aberto com o motivo SUGERIDO, e a categoria que falta (R113)
 * na mesma coluna, antes do OK. Aqui moram as decisões puras desse estado:
 *   · `motivoPalpitado` — a SUGESTÃO do motivo (o dono vê marcada e troca; nunca grava sozinha);
 *   · `faltaNoCasamento` — o que falta pra coluna ficar completa (o OK acende quando vazio);
 *   · `categoriasDoCasamento` — as frequentes DO CREDOR primeiro, depois as do tipo;
 *   · `corpoDoCasamento` — o corpo do gesto: ⛔ é `corpoDoGesto` com as escolhas do quadro, a MESMA
 *     régua da busca manual (a prova R87 compara os dois no banco, campo a campo).
 */
import { corpoDoGesto } from './prontos'
import type { Quadro } from './quadro-da-diferenca'
import { sinalConfere } from './diferenca-financeira'
import { FECHA_AO_CENTAVO, avaliarDiferenca, type MotivoDaDiferenca } from './regua-da-diferenca'

/**
 * A SUGESTÃO do motivo. Pagou a mais com a conta VENCIDA antes do pagamento → juros de atraso;
 * pagou a menos → desconto. Fora disso, nenhuma (o dono escolhe). Só sugere motivo cujo sinal confere.
 */
export function motivoPalpitado(diferenca: number, dataDaLinha: string, vencimento: string | null, valorDaLinha?: number): MotivoDaDiferenca | null {
  if (Math.abs(diferenca) <= FECHA_AO_CENTAVO) return null
  // ⭐ B2 (22/12) — acima do teto NADA vem marcado: o OK só acende com a opção que o dono escolher
  if (valorDaLinha !== undefined && ['ACIMA_DO_TETO', 'RECUSA'].includes(avaliarDiferenca(valorDaLinha, diferenca).degrau)) return null
  if (diferenca < 0) return sinalConfere('DESCONTO', diferenca) ? 'DESCONTO' : null
  const venceuAntes = !!vencimento && vencimento.slice(0, 10) < dataDaLinha.slice(0, 10)
  return venceuAntes && sinalConfere('JUROS', diferenca) ? 'JUROS' : null
}

export type FaltaDoCasamento = 'diferenca' | 'categoria'

/** o que falta na coluna (vazio = completa = o OK acende sozinho) */
export function faltaNoCasamento(e: { quadro: Quadro | null; contaTemCategoria: boolean; categoria: string | null }): FaltaDoCasamento[] {
  const falta: FaltaDoCasamento[] = []
  // ⛔ a MESMA régua da busca manual com uma conta (`qm.respondido`): RECUSA não acende o OK
  if (e.quadro && !e.quadro.respondido) falta.push('diferenca')
  if (!e.contaTemCategoria && !e.categoria) falta.push('categoria')
  return falta
}

/** as frequentes DO CREDOR primeiro, depois as do tipo (sem repetir), até `max` */
export function categoriasDoCasamento<T extends { id: string }>(validas: readonly T[], doCredor: readonly string[], doTipo: readonly string[], max = 3): { cat: T; doCredor: boolean }[] {
  const porId = new Map(validas.map((c) => [c.id, c]))
  const vistos = new Set<string>()
  const out: { cat: T; doCredor: boolean }[] = []
  for (const [lista, credor] of [[doCredor, true], [doTipo, false]] as const) {
    for (const id of lista) {
      const c = porId.get(id)
      if (!c || vistos.has(id) || out.length >= max) continue
      vistos.add(id); out.push({ cat: c, doCredor: credor })
    }
  }
  return out
}

/** ⛔ o corpo do casamento = `corpoDoGesto` com as escolhas do quadro (a régua da busca manual) */
export function corpoDoCasamento(e: {
  empresaId: string; txId: string; sentido: 'SAIDA' | 'ENTRADA'; contaId: string
  quadro: Quadro | null; livre: string; categoryId: string | null
}): Record<string, unknown> {
  const acao = e.sentido === 'SAIDA' ? 'CASAR_PAGAR' : 'CASAR_RECEBER'
  return corpoDoGesto(e.empresaId, e.txId, acao, { contaIds: [e.contaId] }, {
    categoryId: e.categoryId,
    diferenca: e.quadro?.escolhas.diferenca ? { ...e.quadro.escolhas.diferenca, livre: e.livre } : null,
    distanciaAceita: e.quadro?.escolhas.distanciaAceita ?? null,
  })
}
