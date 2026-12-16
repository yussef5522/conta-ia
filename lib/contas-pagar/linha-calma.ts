/**
 * ⭐⭐ R198 — A LINHA CALMA (Contas a Pagar v2, lei `docs/cap-referencia-v2.html`, 16/12/2026).
 *
 * Só APRESENTAÇÃO sobre o modelo que já existe (`linhaDaLei`): nenhum número novo, nenhum where. O que era selo
 * vira tinta (R196 ②): o estado é o filete; o meio é ícone + palavra; a nota é "NF nnn" UMA vez; "aberta" morre;
 * zero aviso na linha (R196 ③); o valor é tinta neutra SEM sinal de menos, rose só na vencida (R198 ③).
 */
import type { Grupo, ComoFoiPaga } from './lista-da-lei'

const DOW = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
const brl = (n: number) => n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`
const dia = (iso: string) => `${DOW[new Date(`${iso.slice(0, 10)}T12:00:00Z`).getUTCDay()]} ${ddmm(iso)}`
const SUFIXOS = new Set(['LTDA', 'ME', 'EPP', 'SA', 'S', 'A', 'EIRELI', 'DE', 'DA', 'DO', 'DAS', 'DOS', 'E', 'EM', 'COM', 'IND'])

/** as 2 letras do avatar: as iniciais das 2 primeiras palavras que contam ("A.S.D.S." → "AS") */
export function iniciais(nome: string): string {
  const limpo = nome.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase()
  const palavras = limpo.split(/[\s./\-–—·,()]+/).filter((w) => /[A-Z0-9]/.test(w))
  const fortes = palavras.filter((w) => !SUFIXOS.has(w))
  const base = (fortes.length >= 2 ? fortes : palavras).slice(0, 2)
  const s = base.map((w) => w.replace(/[^A-Z0-9]/g, '')[0] ?? '').join('')
  return s || '—'
}

/** a cor do avatar é ESTÁVEL por favorecido (o mesmo nome, a mesma cor em toda tela) */
export const TONS_DO_AVATAR = ['ver', 'ros', 'amb', 'ind', 'slt', 'red'] as const
export function tomDoAvatar(nome: string): (typeof TONS_DO_AVATAR)[number] {
  let h = 0
  for (const c of nome.toUpperCase()) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return TONS_DO_AVATAR[h % TONS_DO_AVATAR.length]
}

/** a classe do filete/lavagem da linha (`.crow.venc/.hoje/.av/.paga`) */
export const CLASSE_DO_GRUPO: Record<Grupo, 'venc' | 'hoje' | 'av' | 'paga'> = { VENCIDA: 'venc', VENCE_HOJE: 'hoje', A_PAGAR: 'av', PAGA: 'paga' }

/**
 * VENCE (R198 ④ — o cabeçalho diz VENCE, nunca "VENCEU"): a data com o dia da semana em cima, o relativo
 * embaixo — "1 dia" / "N dias" de atraso (rose) · "hoje" (âmbar) · "amanhã" / "N dias" · "pago dd/mm" na paga.
 */
export function quandoDaLinha(
  r: { dueDate: string | null; paymentDate: string | null },
  estado: Grupo,
  hojeIso: string,
): { dia: string | null; rel: string | null; tom: 'venc' | 'hoje' | null } {
  const d = r.dueDate ? r.dueDate.slice(0, 10) : null
  if (estado === 'PAGA') return { dia: d ? dia(d) : null, rel: r.paymentDate ? `pago ${ddmm(r.paymentDate.slice(0, 10))}` : null, tom: null }
  if (!d) return { dia: null, rel: null, tom: null }
  const n = Math.round((Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) - Date.UTC(+hojeIso.slice(0, 4), +hojeIso.slice(5, 7) - 1, +hojeIso.slice(8, 10))) / 864e5)
  if (estado === 'VENCIDA') { const a = Math.max(1, -n); return { dia: dia(d), rel: `${a} ${a === 1 ? 'dia' : 'dias'}`, tom: 'venc' } }
  if (estado === 'VENCE_HOJE') return { dia: dia(d), rel: 'hoje', tom: 'hoje' }
  return { dia: dia(d), rel: n === 1 ? 'amanhã' : `${n} dias`, tom: null }
}

/**
 * a ORIGEM embaixo do favorecido: "NF nnn · parcela 001" (a nota UMA vez — B3) · "avulsa" · "folha" · "repete".
 * A parcela é a que a conta já declara (número/total da parcela, ou o "(parcela NNN)" que o Recebimentos escreve).
 */
export function origemCurta(r: {
  origem: 'NF' | 'FOLHA' | 'REPETE' | 'MANUAL'
  nNF?: string | null
  numeroNota?: string | null
  description?: string | null
  installmentNumber?: number | null
  installmentTotal?: number | null
}): { nf: string | null; resto: string | null } {
  const numero = r.nNF ?? r.numeroNota ?? null
  const nf = numero ? `NF ${numero}` : null
  const daDescricao = r.description?.match(/parcela\s+([A-Za-z]?\d+)/i)?.[1] ?? null
  const parcela = daDescricao ? `parcela ${daDescricao}` : r.installmentNumber && r.installmentTotal ? `parcela ${r.installmentNumber}/${r.installmentTotal}` : null
  if (nf) return { nf, resto: parcela }
  if (r.origem === 'FOLHA') return { nf: null, resto: 'folha' }
  if (r.origem === 'REPETE') return { nf: null, resto: parcela ? `repete · ${parcela}` : 'repete' }
  return { nf: null, resto: parcela ? `avulsa · ${parcela}` : 'avulsa' }
}

/** R198 ③ — tinta neutra, SEM sinal de menos */
export const valorCalmo = (n: number) => brl(n)

/** R198 ① — a ÚNICA pílula da linha, e só na paga (R156: os 3 estados do pagamento) */
export const PILULA_DA_PAGA: Record<ComoFoiPaga, { texto: string; cls: 'p-ver' | 'p-amb' }> = {
  CONCILIADA: { texto: 'conciliada', cls: 'p-ver' },
  NO_CAIXA: { texto: 'no caixa', cls: 'p-ver' },
  AGUARDANDO: { texto: 'aguard. extrato', cls: 'p-amb' },
}
