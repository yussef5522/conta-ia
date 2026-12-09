/**
 * R150 — o ALVO de uma baixa e a sobra depois dela. Módulo PURO (a tela e o servidor leem o mesmo).
 * Só fatura de cartão (fechada ou resto parado) e parcela de empréstimo são baixáveis no radar —
 * conta a pagar tem a porta dela (o Contas a Pagar).
 */
export function alvoDoItem(id: string): string | null {
  const [tipo, a, b] = id.split(':')
  if ((tipo === 'fatura' || tipo === 'futura') && a && b) return `cartao:${a}:${b}`
  if (tipo === 'parcela' && a) return `parcela:${a}`
  return null
}

/** quanto do item SOBRA depois da baixa viva — o que cresceu depois da baixa volta a aparecer
 * (vencido verdadeiro nunca se esconde) */
export function sobraDepoisDaBaixa(valor: number, baixa: { valor: number } | undefined): number {
  if (!baixa) return valor
  const sobra = Math.round((valor - baixa.valor) * 100) / 100
  return sobra > 0.005 ? sobra : 0
}

// R151 (v1.2) — a DESTINO de uma rolagem (puro: a porta e a tela leem o mesmo)
export const mesMais = (ym: string, n: number) => {
  const [a, m] = ym.split('-').map(Number)
  const t = a * 12 + (m - 1) + n
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`
}
export const partesDoAlvoDaBaixa = (alvo: string) => {
  const [tipo, cardId, mes] = alvo.split(':')
  return tipo === 'cartao' && cardId && /^\d{4}-\d{2}$/.test(mes ?? '') ? { cardId, mes } : null
}

/** a destino default (R151②): a PRÓXIMA fatura do MESMO cartão */
export function destinoPadrao(alvo: string): string | null {
  const p = partesDoAlvoDaBaixa(alvo)
  return p ? `cartao:${p.cardId}:${mesMais(p.mes, 1)}` : null
}

/** as destinos que a porta oferece: as 3 faturas seguintes do mesmo cartão (a 1ª é o default) */
export function destinosPossiveis(alvo: string): string[] {
  const p = partesDoAlvoDaBaixa(alvo)
  return p ? [1, 2, 3].map((n) => `cartao:${p.cardId}:${mesMais(p.mes, n)}`) : []
}

