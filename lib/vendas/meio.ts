/**
 * ⭐⭐ R144 — O MEIO É DA VENDA, NÃO DA CONTA (lei `docs/vendas-referencia-v1.html`).
 *
 * PORTA ÚNICA de duas decisões que antes moravam em 3 lugares:
 *   1. o RÓTULO do meio (morreram o `m.meio.toLowerCase()` sem til da faixa e o 3º mapa
 *      `FORMA_META` do widget morto) — toda tela que escreve um meio passa por `rotuloDoMeio`;
 *   2. o MEIO de uma transação de venda — a ordem do dono:
 *        transação (categoria DECLARADA: "Receita Pix" → PIX) → SuitAPI (pagamento real,
 *        só na linha do PDV — `meioDoPagamentoSuit`) → regra da conta (último recurso).
 *
 * ⚠️ Só o NOME DA CATEGORIA decide (é o dono que declara). A descrição do extrato é texto
 * livre e NÃO classifica nada (princípio "heurística sugere, nunca decide").
 */
export type Meio = 'PIX' | 'CARTAO' | 'DINHEIRO' | 'OUTRO'

export const MEIOS: readonly Meio[] = ['PIX', 'CARTAO', 'DINHEIRO', 'OUTRO']

export const MEIO_ROTULO: Record<Meio, string> = {
  PIX: 'PIX',
  CARTAO: 'cartão',
  DINHEIRO: 'dinheiro',
  OUTRO: 'outros',
}

export function rotuloDoMeio(meio: string): string {
  return (MEIO_ROTULO as Record<string, string>)[meio] ?? MEIO_ROTULO.OUTRO
}

export function ehMeio(x: unknown): x is Meio {
  return typeof x === 'string' && (MEIOS as readonly string[]).includes(x)
}

/** Meio declarado pela categoria, ou `null` quando ela não diz (ex.: "Receita de Vendas"). */
export function meioDaCategoria(nome: string | null | undefined): Meio | null {
  if (!nome) return null
  const n = nome.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  if (/\bpix\b/.test(n)) return 'PIX'
  if (/\bcartao\b|\bcredito\b|\bdebito\b/.test(n)) return 'CARTAO'
  if (/\bdinheiro\b|\bespecie\b/.test(n)) return 'DINHEIRO'
  return null
}

/**
 * O meio de uma transação de venda: categoria → regra da conta. (A SuitAPI entra só na
 * linha de origem PDV, que vem do pedido — ver `meioDoPagamentoSuit`.)
 */
export function meioDaTransacao(categoria: string | null | undefined, meioDaConta: Meio | undefined): Meio {
  return meioDaCategoria(categoria) ?? meioDaConta ?? 'OUTRO'
}

/**
 * Tipo de pagamento da SuitAPI → meio. Os valores vêm de `suit_pedido_pagamento.tipo` /
 * `suit_pagamento.metodoTipo` (medidos em prod). O que não for reconhecido é OUTRO —
 * nunca chute.
 */
export function meioDoPagamentoSuit(tipo: string | null | undefined): Meio {
  if (!tipo) return 'OUTRO'
  const t = tipo.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  if (/pix/.test(t)) return 'PIX'
  if (/credit|debit|card|cartao|credito|debito|voucher|vale/.test(t)) return 'CARTAO'
  if (/cash|dinheiro|money/.test(t)) return 'DINHEIRO'
  return 'OUTRO'
}
