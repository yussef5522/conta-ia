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
