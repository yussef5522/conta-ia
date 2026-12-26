// Recebimentos v3 (lei docs/recebimentos-referencia-v3.html) — os tipos que a TELA lê da API e os formatadores.
// Os tipos espelham `lib/stock/sefaz/recebimentos.ts` (o dono do dado); aqui só o que a tela desenha.
import type { Natureza, Selo } from '@/lib/stock/recebimentos/natureza'
import type { GestoDoPar } from '@/lib/stock/recebimentos/natureza'
import type { SituacaoDoPrazo } from '@/lib/stock/recebimentos/prazo-sefaz'
import type { EstadoDaManifestacao, SaudeDaSefaz } from '@/lib/stock/sefaz/saude'
import type { Historia } from '@/lib/stock/recebimentos/historia-da-nota'

export type { Selo, SituacaoDoPrazo, EstadoDaManifestacao, SaudeDaSefaz }

export interface NotaDaFila {
  id: string
  chave: string
  emitNome: string | null
  emitCnpj: string | null
  vNF: number | null
  dataEmissao: string | null
  nItens: number
  /** ⭐ 23/12 (B1/B2) — a régua única do "não se recebe" (`nao-se-recebe.ts`): o selo da linha */
  naSefaz: NaSefaz
  esperandoDias: number | null
  adiada: boolean
  motivoAdiada: string | null
  natureza: Natureza & { gesto: GestoDoPar | null; compraConferenciaId: string | null }
  prazo: SituacaoDoPrazo
  mapeados: number
  /** v4 · parte 2 — só resumo + Ciência aceita + sem itens */
  aCaminho: boolean
  /** v4 · parte 2 — as parcelas que valem (XML ou ajustadas), `YYYY-MM-DD` */
  parcelas: Array<{ dVenc: string; valor: number }>
  /** v4 · parte 2 — quando o robô baixou a nota */
  chegouEm: string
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
  /** R238 ② (v4) — cancelada ou negada não oferece desarquivar */
  podeDesarquivar: boolean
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
  /** R238 ③ (v4) — já recebida e a régua diz que não se recebe: o selo (só o selo) */
  naoSeRecebe: { motivo: 'CANCELADA_PELO_FORNECEDOR' | 'CANCELADA_OU_NEGADA'; em: string | null } | null
  /** ⭐ R246 ① (v4 · parte 4) — o dia do recebimento no fuso da empresa (o grupo da aba) e a história (estoque · conta · banco) */
  dia?: string | null
  historia?: Historia | null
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
  /** v4 · parte 2 — CHEGOU × RECEBIDA por dia (dia do Brasil) */
  porDia: Array<{ dia: string; chegaram: number; chegou: number; recebidas: number; recebida: number; semDownload: boolean }>
  /** v4 · parte 2 — os graves do robô (S1 · S3 · S6), com o fato */
  alarmeDoRobo: Array<{ invariante: string; fato: string }>
  /** v4 · parte 2 — hoje no Brasil (`YYYY-MM-DD`) */
  hoje: string
}

export interface EntradaManual { id: string; fornecedorNome: string; data: string; valorTotal: number; geraPayable: boolean; criadoPorNome: string | null }

// ── formatadores (pt-BR, vírgula decimal, números tabulares no CSS) ──────────────────────────────────────
/** ⭐ v4 · parte 4 — "R$ 1.234,56" (o `brl` daqui NÃO põe o símbolo; escrever "R$ {brl(x)}" à mão é a forma que a catraca do cifrão proíbe) */
export const reais = (n: number | null | undefined) => (n == null ? '—' : `R$ ${brl(n)}`)
export const brl = (n: number | null | undefined) => (n == null ? '—' : n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }))
export const brlR = (n: number | null | undefined) => (n == null ? '—' : `R$ ${brl(n)}`)
/**
 * ⛔ 23/12 (C4) — DUAS RÉGUAS, NUNCA TROCADAS:
 *   · DATA SEM HORA (vencimento, prazo, data de corte, `YYYY-MM-DD`): `ddmm` / `ddmmaaaa` — leem o TEXTO, não convertem;
 *   · INSTANTE (emissão, arquivada, recebida, evento, consulta): `ddmmBR` / `ddmmaaaaBR` / `hhmm` — no fuso da empresa
 *     (America/Sao_Paulo). O caso: nota arquivada em 22/12 às 21:12 aparecia "arquivada 23/12/2026" (o slice do UTC).
 */
export const ddmm = (iso: string | null | undefined) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '—')
/** dd/MM no dia do BRASIL (um instante às 22h de 16/12 BRT é 01h de 17/12 em UTC — o slice do ISO erraria o dia) */
export const ddmmBR = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' }) : '—')
export const ddmmaaaa = (iso: string | null | undefined) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '—')
/** dd/MM/aaaa de um INSTANTE, no dia do BRASIL */
export const ddmmaaaaBR = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'America/Sao_Paulo' }) : '—')
export const hhmm = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' }) : '—')
export const cnpjFmt = (c: string | null | undefined) => (c ? c.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5') : '')
export const iniciais = (nome: string | null | undefined) => {
  const n = (nome ?? '').trim()
  // já vem por iniciais (pessoa física, LGPD): "J.P.D.O." → "JP"
  if (/^([A-Za-zÀ-ú]\.)+$/.test(n.replace(/\s/g, ''))) return n.replace(/[^A-Za-zÀ-ú]/g, '').slice(0, 2).toUpperCase()
  const p = n.replace(/[^A-Za-zÀ-ú ]/g, ' ').split(/\s+/).filter((w) => w.length > 1)
  return ((p[0]?.[0] ?? '?') + (p[1]?.[0] ?? '')).toUpperCase()
}
/** ⭐ v4 · parte 4 (LGPD) — pessoa por iniciais com ponto, como a lei escreve ("por Y. A. Z. M."): quem conferiu é pessoa física */
export const iniciaisDaPessoa = (nome: string | null | undefined) =>
  (nome ?? '').replace(/[^A-Za-zÀ-ú ]/g, ' ').split(/\s+/).filter((w) => w.length > 0).map((w) => `${w[0].toUpperCase()}.`).join(' ') || '—'
/** dia da semana curto no fuso da empresa ("qua"); data sem hora (YYYY-MM-DD) é lida como o próprio dia */
export const semanaBR = (iso: string | null | undefined) => {
  if (!iso) return ''
  const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso}T12:00:00Z` : iso)
  return d.toLocaleDateString('pt-BR', { weekday: 'short', timeZone: 'America/Sao_Paulo' }).replace('.', '').toLowerCase()
}
/** a cor do avatar: estável por nome (as 6 da lei) */
const AVAS = ['a-ver', 'a-ros', 'a-amb', 'a-ind', 'a-slt', 'a-red'] as const
export function avatar(nome: string | null | undefined): string {
  let h = 0
  for (const ch of nome ?? '') h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return AVAS[h % AVAS.length]
}

/** o que a SEFAZ diz da nota (a régua única `nao-se-recebe.ts`) — null = se recebe */
export type NaSefaz = 'CANCELADA' | 'NEGADA' | 'CANCELADA_OU_NEGADA' | null

/** ⭐ R238 ③ (v4) — o TEXTO do selo "não se recebe" (a recebida e o recibo leem este; um dono só) */
export const textoDoNaoSeRecebe = (s: { motivo: string; em: string | null }) => `${ROTULO_ARQUIVO[s.motivo] ?? s.motivo}${s.em ? ` · ${ddmmBR(s.em)}` : ''}`

export const ROTULO_ARQUIVO: Record<string, string> = {
  NAO_E_MINHA: 'não é minha',
  RECUSADA_NA_ENTREGA: 'recusada na entrega',
  NAO_CHEGOU: 'não chegou',
  PAR_DEVOLUCAO: 'par · devolução',
  CANCELADA_PELO_FORNECEDOR: 'cancelada pelo fornecedor',
  // ⭐ 23/12 (B3) — cSitNFe 2 · Ciência/Desconhecimento com 650/651 (pino `pill-cancelada-ou-negada` da emenda 23/12)
  CANCELADA_OU_NEGADA: 'cancelada ou negada',
}

export const ROTULO_EVENTO: Record<string, string> = {
  '210200': 'confirmação',
  '210210': 'ciência',
  '210220': 'desconhecimento',
  '210240': 'operação não realizada',
}
/** o número da NF (nNF) lido da chave de 44 dígitos (posições 26–34). ⚠️ débito: a mesma conta mora em ~10 arquivos do
 *  servidor (recibo, sefaz/recebimentos, ponte…) — consolidar numa porta é trabalho anotado em pendencias-debitos.md */
export const nNFdaChave = (chave: string | null | undefined): string | null => (chave && chave.length === 44 ? String(Number(chave.slice(25, 34))) : null)
