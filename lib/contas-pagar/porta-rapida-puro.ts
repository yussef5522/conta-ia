/** ⭐ R161 — as contas PURAS da porta rápida (tela e servidor usam as mesmas; sem Prisma, cabe no bundle do cliente). */
export const centavos = (v: number) => Math.round(v * 100)

/** ⭐ ⑬ a trava do rateio: Σ das linhas ≡ valor AO CENTAVO (em inteiros — nunca comparar float) */
export function rateioFecha(valor: number, linhas: ReadonlyArray<{ valor: number }>): boolean {
  return linhas.reduce((s, l) => s + centavos(l.valor), 0) === centavos(valor)
}

/** ⭐ ⑤ divide o valor em N parcelas ao centavo; o resto do centavo vai na 1ª. Σ ≡ valor por construção. */
export function dividirEmParcelas(valor: number, n: number): number[] {
  const total = centavos(valor)
  const base = Math.floor(total / n)
  const resto = total - base * n
  return Array.from({ length: n }, (_, i) => (base + (i === 0 ? resto : 0)) / 100)
}

/** mês a mês, dia preso ao fim do mês (31/01 + 1 → 28/02), sempre em meia-noite UTC (o dia de negócio) */
export function somarMeses(d: Date, meses: number): Date {
  const y = d.getUTCFullYear(), m = d.getUTCMonth() + meses, dia = d.getUTCDate()
  const ultimo = new Date(Date.UTC(y, m + 1, 0)).getUTCDate()
  return new Date(Date.UTC(y, m, Math.min(dia, ultimo)))
}


/**
 * ⭐ R182 (12/12) — CONTA JÁ PAGA NÃO PEDE VENCIMENTO. A decisão tem UM dono (tela e servidor chamam esta):
 *   · com "já paguei" → vencimento digitado é respeitado; vazio vira a data em que foi PAGA (grava preenchido, nunca nulo);
 *   · sem "já paguei" → o vencimento é o digitado e nada se supõe (vazio = falta, como sempre).
 * A régua geral: a validação só exige o campo que o modo atual USA.
 */
export function vencimentoDoModo<T>(vencimento: T | '' | null | undefined, pagaEm: T | '' | null | undefined, jaPaguei: boolean): T | null {
  if (vencimento) return vencimento
  if (jaPaguei && pagaEm) return pagaEm
  return null
}
