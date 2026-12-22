// Recebimentos v3 (lei docs/recebimentos-referencia-v3.html) — os tipos que a TELA lê da API e os formatadores.
// Os tipos espelham `lib/stock/sefaz/recebimentos.ts` (o dono do dado); aqui só o que a tela desenha.
import type { Natureza, Selo } from '@/lib/stock/recebimentos/natureza'
import type { GestoDoPar } from '@/lib/stock/recebimentos/natureza'
import type { SituacaoDoPrazo } from '@/lib/stock/recebimentos/prazo-sefaz'
import type { EstadoDaManifestacao, SaudeDaSefaz } from '@/lib/stock/sefaz/saude'

export type { Selo, SituacaoDoPrazo, EstadoDaManifestacao, SaudeDaSefaz }

export interface NotaDaFila {
  id: string
  chave: string
  emitNome: string | null
  emitCnpj: string | null
  vNF: number | null
  dataEmissao: string | null
  nItens: number
  cancelada: boolean
  esperandoDias: number | null
  adiada: boolean
  motivoAdiada: string | null
  natureza: Natureza & { gesto: GestoDoPar | null; compraConferenciaId: string | null }
  prazo: SituacaoDoPrazo
  mapeados: number
}

export interface NotaArquivada {
  nfeId: string
  chave: string
  emitNome: string | null
  vNF: number | null
  dataEmissao: string | null
  nItens: number
  motivo: string
  origem: string
  arquivadaEm: string
  parNfeId: string | null
  parProva: string | null
  canceladaEm?: string | null
  prazo: SituacaoDoPrazo
  manifestacao: EstadoDaManifestacao | null
}

export interface NotaRecebida {
  /** R194 ① — NF-e conferida ou entrada manual: a aba lista as duas (o cartão conta o que a aba lista) */
  tipo: 'NFE' | 'MANUAL'
  nfeId: string
  conferenceId: string | null
  chave: string
  nNF: string | null
  emitNome: string | null
  vNF: number | null
  dataEmissao: string | null
  nItens: number
  confirmadoEm: string | null
  divergente: boolean
}

export interface DadosDaFila {
  dataCorte: string | null
  ultimoDownload: string | null
  fila: NotaDaFila[]
  arquivadas: NotaArquivada[]
  recebidas: NotaRecebida[]
  historicasCount: number
  saudeSefaz: SaudeDaSefaz
  ritmo: { medianaDias: number | null; p95Dias: number | null; amostra: number }
}

export interface EntradaManual { id: string; fornecedorNome: string; data: string; valorTotal: number; geraPayable: boolean; criadoPorNome: string | null }

// ── formatadores (pt-BR, vírgula decimal, números tabulares no CSS) ──────────────────────────────────────
export const brl = (n: number | null | undefined) => (n == null ? '—' : n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }))
export const brlR = (n: number | null | undefined) => (n == null ? '—' : `R$ ${brl(n)}`)
export const ddmm = (iso: string | null | undefined) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '—')
/** dd/MM no dia do BRASIL (um instante às 22h de 16/12 BRT é 01h de 17/12 em UTC — o slice do ISO erraria o dia) */
export const ddmmBR = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' }) : '—')
export const ddmmaaaa = (iso: string | null | undefined) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '—')
export const hhmm = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' }) : '—')
export const cnpjFmt = (c: string | null | undefined) => (c ? c.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5') : '')
export const iniciais = (nome: string | null | undefined) => {
  const n = (nome ?? '').trim()
  // já vem por iniciais (pessoa física, LGPD): "J.P.D.O." → "JP"
  if (/^([A-Za-zÀ-ú]\.)+$/.test(n.replace(/\s/g, ''))) return n.replace(/[^A-Za-zÀ-ú]/g, '').slice(0, 2).toUpperCase()
  const p = n.replace(/[^A-Za-zÀ-ú ]/g, ' ').split(/\s+/).filter((w) => w.length > 1)
  return ((p[0]?.[0] ?? '?') + (p[1]?.[0] ?? '')).toUpperCase()
}
/** a cor do avatar: estável por nome (as 6 da lei) */
const AVAS = ['a-ver', 'a-ros', 'a-amb', 'a-ind', 'a-slt', 'a-red'] as const
export function avatar(nome: string | null | undefined): string {
  let h = 0
  for (const ch of nome ?? '') h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return AVAS[h % AVAS.length]
}

export const ROTULO_ARQUIVO: Record<string, string> = {
  NAO_E_MINHA: 'não é minha',
  RECUSADA_NA_ENTREGA: 'recusada na entrega',
  NAO_CHEGOU: 'não chegou',
  PAR_DEVOLUCAO: 'par · devolução',
  CANCELADA_PELO_FORNECEDOR: 'cancelada pelo fornecedor',
}

export const ROTULO_EVENTO: Record<string, string> = {
  '210200': 'confirmação',
  '210210': 'ciência',
  '210220': 'desconhecimento',
  '210240': 'operação não realizada',
}
