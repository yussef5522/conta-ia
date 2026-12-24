// ⭐⭐ R183 — O PRAZO DA SEFAZ (lei docs/recebimentos-referencia-v3.html)
//
// Fonte OFICIAL (conferida no PASSO 0-B, 13/12/2026): Ajuste SINIEF 14/26, cl. 15ª-C —
//   "Os eventos Confirmação da Operação, Desconhecimento da Operação ou Operação não Realizada
//    poderão ser registrados em até 90 (noventa) dias, contados a partir da data de autorização
//    da NF-e." · § 6º: depois disso, sem registro, "considerar-se-á ocorrida a operação…, tendo os
//    mesmos efeitos que o registro Confirmação da Operação". Efeitos desde 01/06/2026 (NT 2020.001 v1.60).
//
// ⭐ O prazo é DERIVADO, nunca gravado: a data de autorização mora no XML que a nota já guarda
//    (`<dhRecbto>` do protocolo/resumo). Recomputável, sem backfill, sem coluna que envelhece.
// ⭐ Datas de negócio são DIA DO BRASIL; o relógio só entra como "hoje" (injetado).
// ⛔ Sem `dhRecbto` no XML = prazo DESCONHECIDO (null) — nunca chutar pela emissão.

export const DIAS_DO_PRAZO = 90
/** o chip só aparece quando faltam ≤ 30 dias (R183) */
export const JANELA_DO_CHIP = 30

const DIA = 86_400_000

/** A data de autorização (dhRecbto) como DIA do Brasil `YYYY-MM-DD`, ou null. */
export function autorizacaoDoXml(docXml: string | null | undefined): string | null {
  if (!docXml) return null
  const m = docXml.match(/<dhRecbto>\s*(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}:\d{2})([+-]\d{2}:\d{2}|Z)?\s*<\/dhRecbto>/)
  if (!m) return null
  // o dhRecbto já vem com o fuso de quem autorizou (-03:00 no RS); o DIA é o que está escrito.
  // Sem fuso (ou Z), converte o instante pro dia de São Paulo.
  if (m[3] && m[3] !== 'Z') return m[1]
  return diaBr(new Date(`${m[1]}T${m[2]}Z`))
}

// ⚡ v4 · parte 2 (A7, 24/12) — UM formatador só: construir `Intl.DateTimeFormat` custa ~45 µs; o gráfico do painel chama
// `diaBr` pra cada registro do log do mês (milhares) — em prod isso somava ~70 ms à página. Formatar com o pronto: ~1 µs.
const DIA_BR = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' })
export function diaBr(d: Date): string {
  return DIA_BR.format(d)
}

const somaDias = (dia: string, n: number) => new Date(Date.parse(`${dia}T12:00:00Z`) + n * DIA).toISOString().slice(0, 10)
const diffDias = (a: string, b: string) => Math.round((Date.parse(`${a}T12:00:00Z`) - Date.parse(`${b}T12:00:00Z`)) / DIA)

export type SituacaoDoPrazo =
  | { estado: 'DESCONHECIDO' }
  | { estado: 'MANIFESTADA'; autorizadaEm: string; prazoFinal: string }
  | { estado: 'NO_PRAZO'; autorizadaEm: string; prazoFinal: string; diasRestantes: number; chip: boolean }
  | { estado: 'VENCIDA'; autorizadaEm: string; prazoFinal: string; diasVencida: number }

/**
 * A situação do prazo de UMA nota.
 * @param conclusivaRegistrada já existe evento CONCLUSIVO (210200/210220/210240) ENVIADO pra ela
 */
export function situacaoDoPrazo(autorizadaEm: string | null, hojeBr: string, conclusivaRegistrada: boolean): SituacaoDoPrazo {
  if (!autorizadaEm) return { estado: 'DESCONHECIDO' }
  const prazoFinal = somaDias(autorizadaEm, DIAS_DO_PRAZO)
  if (conclusivaRegistrada) return { estado: 'MANIFESTADA', autorizadaEm, prazoFinal }
  const diasRestantes = diffDias(prazoFinal, hojeBr)
  if (diasRestantes < 0) return { estado: 'VENCIDA', autorizadaEm, prazoFinal, diasVencida: -diasRestantes }
  return { estado: 'NO_PRAZO', autorizadaEm, prazoFinal, diasRestantes, chip: diasRestantes <= JANELA_DO_CHIP }
}

export const EVENTOS_CONCLUSIVOS = ['210200', '210220', '210240'] as const
