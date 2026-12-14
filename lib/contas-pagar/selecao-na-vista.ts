/**
 * ⭐⭐ R189 ③ (13/12/2026) — A SELEÇÃO NÃO SE ESCONDE.
 *
 * O defeito (print do dono, 13/12 17:04): 144 selecionadas com 11 linhas na tela — a seleção atravessava a
 * busca e o filtro, e "Excluir" / "marcar pagas" agiriam sobre linhas que o dono NÃO estava vendo.
 *
 * A lei: ação em massa nunca atinge linha invisível. Mudou a busca ou o filtro → saem da seleção as linhas que
 * saíram da vista; o contador da barra conta só o que está na vista. "Na vista" = os ids do recorte que a lista
 * mostra, lidos pela MESMA porta dos grupos (`/api/contas-a-pagar/ids` + `paramsDoGrupo`) — a que o
 * "marcar grupo" e o "marcar todas do filtro" já usam.
 */
export type Selecao = Record<string, boolean>

/** a seleção ∩ a vista. Nada saiu → devolve o MESMO objeto (o React não redesenha à toa). */
export function podarSelecao(sel: Selecao, naVista: ReadonlySet<string>): Selecao {
  const fica: Selecao = {}
  let saiu = false
  for (const [id, marcada] of Object.entries(sel)) {
    if (!marcada) continue
    if (naVista.has(id)) fica[id] = true
    else saiu = true
  }
  return saiu ? fica : sel
}

/** há algo marcado? (a poda só roda quando há o que podar — sem seleção, a busca não custa requisição extra) */
export const temSelecao = (sel: Selecao): boolean => Object.values(sel).some(Boolean)

/**
 * R189 estendida (/transacoes) — a mesma poda para a seleção guardada em `Set`. "Na vista" = as linhas da PÁGINA
 * que a lista mostra (lá não há "marcar todas do filtro"): mudou busca, filtro OU página → sai o que não se vê.
 * Nada saiu → devolve o MESMO Set.
 */
export function podarConjunto(sel: ReadonlySet<string>, naVista: ReadonlySet<string>): Set<string> {
  let saiu = false
  const fica = new Set<string>()
  for (const id of sel) {
    if (naVista.has(id)) fica.add(id)
    else saiu = true
  }
  return saiu ? fica : (sel as Set<string>)
}
