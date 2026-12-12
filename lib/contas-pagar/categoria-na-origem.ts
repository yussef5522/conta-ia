/**
 * ⭐⭐⭐ R177 (12/12/2026, lei `docs/mesa-emenda-referencia-v4.html`) — A CATEGORIA NASCE NA ORIGEM.
 *
 * "Se tem conta no contas a pagar, ela TEM que ter categoria na hora de criar. Aí na conciliação não precisa
 * escolher nada — só a despesa direta escolhe na hora." (pente do dono, 12/12 01:27)
 *
 * ⛔ Antes (R161 ④): a trava era "categoria OU fornecedor" — a conta nascia só com o fornecedor e a categoria
 * ficava pra depois (o chip âmbar da mesa, o VARRER). Agora: TODA conta a pagar nasce com categoria — a declarada,
 * ou a da REGRA DO FORNECEDOR (preenche sozinha, com rastro). Faltou as duas → recusa COM NOME, campo `categoryId`.
 * Rateio e parcelas herdam da mãe (cada filha passa pela MESMA porta com a categoria dela).
 *
 * ⚠️ As ÚNICAS exceções são TIPADAS (a disciplina vira impossibilidade): quem cria sem categoria tem de DIZER por quê.
 *  · `ESTOQUE_NF` — as duplicatas da NF-e de mercadoria: o destino delas no DRE (CMV × "sem categoria") é decisão do
 *    DONO pendente desde 11/12 (DRE SAGRADA — o sistema não decide classificação em silêncio). Medido em prod 12/12:
 *    são TODAS as 87 abertas sem categoria (R$ 163.935,59, Caçula).
 *  · `RESTAURAR_DA_LIXEIRA` — devolver o que o dono apagou é devolver como era (PASSADO NÃO SE REPROCESSA).
 * As contas ANTIGAS sem categoria ninguém preenche além do dono (VARRER · casar → PEDE_CATEGORIA, a rede do legado).
 */
export const RAZOES_SEM_CATEGORIA = ['ESTOQUE_NF', 'RESTAURAR_DA_LIXEIRA'] as const
export type RazaoSemCategoria = (typeof RAZOES_SEM_CATEGORIA)[number]

export const CODIGO_CATEGORIA_OBRIGATORIA = 'CATEGORIA_OBRIGATORIA'

/** a frase COM NOME (nunca "Dados inválidos" seco): diz qual conta e o caminho */
export function fraseDaCategoriaObrigatoria(descricao?: string | null): string {
  const d = (descricao ?? '').trim()
  return `Falta a categoria${d ? ` de «${d.slice(0, 60)}»` : ' da conta'} — escolha uma (o fornecedor não tem regra que a preencha).`
}

export class CategoriaObrigatoriaError extends Error {
  readonly code = CODIGO_CATEGORIA_OBRIGATORIA
  readonly campo = 'categoryId'
  readonly status = 400
  constructor(descricao?: string | null) {
    super(fraseDaCategoriaObrigatoria(descricao))
    this.name = 'CategoriaObrigatoriaError'
  }
}

/**
 * A régua, pura: a categoria JÁ RESOLVIDA (declarada ou pela regra — `categoriaPelaRegra` roda ANTES) existe, ou a
 * razão da exceção foi dita. Lança `CategoriaObrigatoriaError` (com nome) quando não.
 */
export function exigirCategoriaNaOrigem(e: { categoryId: string | null | undefined; descricao?: string | null; semCategoriaPorLei?: RazaoSemCategoria | null }): void {
  if (e.categoryId) return
  if (e.semCategoriaPorLei && (RAZOES_SEM_CATEGORIA as readonly string[]).includes(e.semCategoriaPorLei)) return
  throw new CategoriaObrigatoriaError(e.descricao)
}
