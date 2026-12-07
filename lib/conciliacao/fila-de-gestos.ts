/**
 * ⭐⭐⭐ R128 ③④ (v12, 07/12/2026) — A FILA DOS GESTOS DA MESA e as SAÍDAS OTIMISTAS. Pura: a mesa usa,
 * o teste executa. Lei: `docs/conciliacao-referencia-v12.html`.
 *
 * ⛔ O defeito medido (dossiê 07/12): o "ocupado" era UM espaço pra mesa inteira — clicar na B devolvia
 * o botão da A ainda em voo, e o `finally` da 1ª apagava o "…" das outras. E cada OK esperava a recarga
 * inteira (/caixa p50 1,02 s + /mesa 0,41 s) na frente do dedo.
 */

export interface FilaSerial {
  /** os ids em voo OU esperando a vez (o botão deles fica "…") */
  readonly emVoo: ReadonlySet<string>
  /**
   * Põe o gesto na fila. Devolve `false` (e não enfileira) se a MESMA linha já está na fila — o
   * clique duplo nunca grava duas vezes. Os gestos rodam UM POR VEZ, na ordem dos cliques; a falha
   * de um nunca impede o próximo.
   */
  enfileirar(id: string, gesto: () => Promise<unknown>): boolean
  /** a promessa do fim da fila atual (pra quem precisa esperar tudo assentar) */
  ate(): Promise<unknown>
}

export function criarFilaSerial(aoMudar?: (emVoo: ReadonlySet<string>) => void): FilaSerial {
  let cauda: Promise<unknown> = Promise.resolve()
  const emVoo = new Set<string>()
  const avisar = () => aoMudar?.(new Set(emVoo))
  return {
    emVoo,
    enfileirar(id, gesto) {
      if (emVoo.has(id)) return false
      emVoo.add(id)
      avisar()
      cauda = cauda
        .then(() => gesto())
        .catch(() => { /* o gesto mostra o próprio erro na linha; a fila segue */ })
        .finally(() => { emVoo.delete(id); avisar() })
      return true
    },
    ate: () => cauda,
  }
}

/**
 * ⭐ R128 ④ — a recarga que chegou é a verdade, MAS só pro que aconteceu ANTES dela partir: a saída
 * registrada durante a viagem (o gesto terminou depois que a recarga começou) continua fora da tela,
 * senão a linha reapareceria por um instante com o dado velho.
 */
export function podarSaidas(saidas: ReadonlyMap<string, number>, inicioDaRecarga: number): ReadonlyMap<string, number> {
  if (saidas.size === 0) return saidas
  return new Map([...saidas].filter(([, t]) => t >= inicioDaRecarga))
}
