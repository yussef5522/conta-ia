/**
 * ⭐⭐⭐ R119 — A CATEGORIA MORA NA COLUNA DA RESPOSTA (lei `docs/conciliacao-referencia.html` v8, 02/12/2026).
 *
 * O caso vivo: Cristian 300,00 — o dono marcou as 2 contas da duda no SOMA FECHA e não tinha como
 * ver, dar nem trocar a categoria; o servidor recusava com `PEDE_CATEGORIA` e a busca não tinha porta
 * (o beco fichado desde a v5). Agora toda conta de toda lista da coluna mostra a sua categoria:
 *   · TEM → a pílula aparece sozinha;
 *   · FALTA → "dar nome ⌄" com as frequentes DO CREDOR primeiro + buscar (a porta R85 de sempre);
 *   · ERRADA → clicar na pílula troca ali (a mesma porta, com rastro; o vínculo não é tocado).
 * E o OK do lote só acende com a soma fechada E todas as marcadas com nome.
 *
 * Aqui moram as decisões PURAS (a tela desenha, a prova roda): o estado da pílula, os chips na
 * ordem da lei e a régua do OK.
 */
import { categoriasDoCasamento } from './casamento'
import { somaFecha } from './regua-da-mesa'

export type EstadoDaPilula = 'TEM' | 'FALTA'

export function estadoDaPilula(conta: { categoria: string | null }): EstadoDaPilula {
  return conta.categoria ? 'TEM' : 'FALTA'
}

/** o texto da pílula: o nome, ou o convite a dar nome */
export const TEXTO_DAR_NOME = 'dar nome ⌄'
export const TEXTO_BUSCAR_CATEGORIA = 'buscar categoria…'

/**
 * ⭐ os chips que a pílula abre: as frequentes DO CREDOR primeiro, depois as do tipo (a mesma régua
 * do casamento R113), e o primeiro diz de onde veio. A categoria atual (na troca) não se repete.
 */
export function chipsDaPilula<T extends { id: string; name: string }>(
  validas: readonly T[], doCredor: readonly string[], doTipo: readonly string[], atual: string | null = null, max = 3,
): { cat: T; rotulo: string; doCredor: boolean }[] {
  const semAtual = atual ? validas.filter((c) => c.id !== atual) : validas
  return categoriasDoCasamento(semAtual, doCredor, doTipo, max).map(({ cat, doCredor: credor }, i) => ({
    cat, doCredor: credor,
    rotulo: i === 0 ? `${cat.name} · ${credor ? 'frequente do credor' : 'frequente'}` : cat.name,
  }))
}

export interface ReguaDoLote {
  /** o OK pode acender (a soma fecha — ou o quadro respondeu — E todas as marcadas têm nome) */
  acende: boolean
  /** as marcadas SEM nome, na ordem em que foram marcadas (a pílula âmbar aponta a 1ª) */
  semNome: string[]
}

/**
 * ⭐⭐ R119 · 2.1 — o OK do lote: soma fechada E todas as MARCADAS com nome. Marcada sem nome = OK
 * apagado, e `semNome[0]` é a pílula que abre sozinha. (Vale também pra uma conta só na busca manual:
 * o quadro R88 decide a diferença, a pílula decide o nome.)
 */
export function reguaDoLote(e: { fecha: boolean; marcadas: readonly string[]; nomeDe: (contaId: string) => string | null }): ReguaDoLote {
  const semNome = e.marcadas.filter((id) => !e.nomeDe(id))
  return { acende: e.marcadas.length > 0 && e.fecha && semNome.length === 0, semNome }
}

/**
 * ⭐⭐ A ÚNICA TRAVA DO OK DA BUSCA MANUAL / SOMA FECHA (o que a mesa pergunta antes de montar o corpo):
 *   · UMA conta marcada → o quadro R88 decide a diferença (`quadro.respondido`);
 *   · N contas → a soma fecha o valor ao centavo;
 *   · e, nos dois, TODAS as marcadas têm nome (R119 · 2.1).
 */
export function buscaPodeGravar(e: {
  marcadas: readonly string[]; valorDe: (contaId: string) => number; valorDaLinha: number
  quadro: { respondido: boolean } | null; nomeDe: (contaId: string) => string | null
}): boolean {
  const fecha = e.quadro ? e.quadro.respondido : somaFecha(e.marcadas.map(e.valorDe), e.valorDaLinha).fecha
  return reguaDoLote({ fecha, marcadas: e.marcadas, nomeDe: e.nomeDe }).acende
}
