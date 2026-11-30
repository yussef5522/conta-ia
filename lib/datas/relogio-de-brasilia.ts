/**
 * ⭐⭐ R92 — O RELÓGIO DE BRASÍLIA (30/11/2026, lei `docs/contas-referencia.html` P23).
 *
 * ⛔ O defeito: os diálogos de pagar sugeriam `new Date().toISOString().slice(0, 10)` — o dia em UTC.
 * Depois das 21h em São Paulo isso já é AMANHÃ (e o dono trabalha depois da meia-noite: o print da lei
 * é de 00h25). Toda data que a tela de contas MOSTRA ou SUGERE sai daqui, no fuso do dono.
 * ⚠️ O relógio só EXIBE "hoje"; quem decide é a data de negócio.
 */
export const FUSO_DO_DONO = 'America/Sao_Paulo'

const fmtDia = new Intl.DateTimeFormat('en-CA', { timeZone: FUSO_DO_DONO, year: 'numeric', month: '2-digit', day: '2-digit' })

/** YYYY-MM-DD do calendário de Brasília */
export function diaEmBrasilia(agora: Date = new Date()): string {
  return fmtDia.format(agora)
}

/** dd/mm/aaaa de Brasília (o que a tela escreve) */
export function dataBR(agora: Date): string {
  return new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO_DO_DONO, day: '2-digit', month: '2-digit', year: 'numeric' }).format(agora)
}

/** a CHAVE do dia de Brasília como meia-noite UTC (como `dueDate` é gravado) */
export function chaveDoDiaEmBrasilia(agora: Date = new Date()): Date {
  return new Date(`${diaEmBrasilia(agora)}T00:00:00Z`)
}
