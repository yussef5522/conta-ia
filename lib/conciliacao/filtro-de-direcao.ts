/**
 * ⭐⭐ R130 (v12, 07/12/2026) — O FILTRO DE DIREÇÃO da mesa: [todas · entradas · saídas] com contagens
 * vivas — foco de sessão ("hoje só as vendas", "agora só as saídas"). Lei: `docs/conciliacao-referencia-v12.html`.
 * ⭐ As contagens são das linhas que os OUTROS filtros deixaram (busca etc.) — o filtro combina, não
 * substitui; e `todas = entradas + saídas`, SEMPRE (o pino P46). Nada sai da régua (R95).
 */
export type Direcao = 'TODAS' | 'ENTRADAS' | 'SAIDAS'

export const CHIPS_DE_DIRECAO: readonly { d: Direcao; rotulo: string }[] = [
  { d: 'TODAS', rotulo: 'todas' },
  { d: 'ENTRADAS', rotulo: 'entradas' },
  { d: 'SAIDAS', rotulo: 'saídas' },
]

type ComSentido = { sentido: 'ENTRADA' | 'SAIDA' }

export function contarDirecoes(linhas: readonly ComSentido[]): Record<Direcao, number> {
  let entradas = 0
  for (const l of linhas) if (l.sentido === 'ENTRADA') entradas++
  const saidas = linhas.length - entradas
  return { TODAS: entradas + saidas, ENTRADAS: entradas, SAIDAS: saidas }
}

export function naDirecao<T extends ComSentido>(linhas: readonly T[], d: Direcao): T[] {
  if (d === 'TODAS') return [...linhas]
  const s = d === 'ENTRADAS' ? 'ENTRADA' : 'SAIDA'
  return linhas.filter((l) => l.sentido === s)
}
