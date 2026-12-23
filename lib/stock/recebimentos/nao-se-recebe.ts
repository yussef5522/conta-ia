// ⭐⭐ B2 (sprint "consertos do raio-x", 23/12/2026) — UMA RÉGUA SÓ PRA "NÃO SE RECEBE".
// Completa o A4 de 22/12 (que só via o evento 110111). O dossiê de 22/12 achou: a CIA DA FRUTA nº 1087 foi recebida e paga
// com a Ciência voltando 650 ("NF-e cancelada ou denegada"), e a SUPERGASBRAS nº 12766 estava na fila do mesmo jeito.
// A nota NÃO SE RECEBE quando há qualquer uma destas provas:
//   · o evento de cancelamento 110111 guardado                         → CANCELADA_PELO_FORNECEDOR (dia do evento)
//   · cSitNFe 3 (cancelada, pela NT DistDFe)                           → CANCELADA_PELO_FORNECEDOR (sem evento, sem data)
//   · cSitNFe 2 (denegada)                                             → CANCELADA_OU_NEGADA (dia da 1ª rejeição, se houver)
//   · Ciência 210210 ou Desconhecimento 210220 que voltou 650 ou 651   → CANCELADA_OU_NEGADA (dia da 1ª rejeição)
// ⭐ PORTA ÚNICA: a guarda dos gestos (`exigirNotaNaFila`), a fila (o selo), o arquivo automático e o robô (não reenvia)
// leem ESTA função. ⛔ Nenhuma manifestação nasce aqui. ⛔ Nota já recebida não é tocada (decisão do dono).
import type { PrismaClient, Prisma } from '@prisma/client'
import { EVENTO_CANCELAMENTO } from './cancelada'

type Db = PrismaClient | Prisma.TransactionClient

/** cSitNFe pela NT DistDFe: 1 autorizada · 2 denegada · 3 cancelada */
export const CSIT_DENEGADA = '2'
export const CSIT_CANCELADA = '3'
/** a resposta DEFINITIVA da SEFAZ a uma manifestação: 650 (Ciência) · 651 (Desconhecimento) — NF-e cancelada ou denegada */
export const CSTAT_CANCELADA_OU_DENEGADA = ['650', '651'] as const
export const EVENTOS_QUE_PROVAM = ['210210', '210220'] as const

export type MotivoDoNaoSeRecebe = 'CANCELADA_PELO_FORNECEDOR' | 'CANCELADA_OU_NEGADA'
export type ProvaDoNaoSeRecebe = 'EVENTO_110111' | 'CSIT_3' | 'CSIT_2' | 'REJEICAO_650_651'
export interface NaoSeRecebe { motivo: MotivoDoNaoSeRecebe; em: Date | null; prova: ProvaDoNaoSeRecebe }

export interface FatosDaNota { cSitNFe: string | null; cancelamentoEm: Date | null; rejeicaoEm: Date | null }

/** PURO — a régua. null = a nota se recebe. */
export function reguaDoNaoSeRecebe(f: FatosDaNota): NaoSeRecebe | null {
  if (f.cancelamentoEm) return { motivo: 'CANCELADA_PELO_FORNECEDOR', em: f.cancelamentoEm, prova: 'EVENTO_110111' }
  if (f.cSitNFe === CSIT_CANCELADA) return { motivo: 'CANCELADA_PELO_FORNECEDOR', em: null, prova: 'CSIT_3' }
  if (f.cSitNFe === CSIT_DENEGADA) return { motivo: 'CANCELADA_OU_NEGADA', em: f.rejeicaoEm, prova: 'CSIT_2' }
  if (f.rejeicaoEm) return { motivo: 'CANCELADA_OU_NEGADA', em: f.rejeicaoEm, prova: 'REJEICAO_650_651' }
  return null
}

/** o filtro das rejeições definitivas (Ciência/Desconhecimento com 650/651) — o E15 e o robô usam o MESMO */
export const ondeARejeicaoDefinitiva: Prisma.StockSefazEventWhereInput = {
  tpEvento: { in: [...EVENTOS_QUE_PROVAM] }, cStat: { in: [...CSTAT_CANCELADA_OU_DENEGADA] },
}
export const ehRejeicaoDefinitiva = (e: { tpEvento: string; cStat: string | null }) =>
  (EVENTOS_QUE_PROVAM as readonly string[]).includes(e.tpEvento) && (CSTAT_CANCELADA_OU_DENEGADA as readonly string[]).includes(e.cStat ?? '')

/** a régua pra várias notas de uma vez (a fila, as arquivadas) — por chave */
export async function naoSeRecebePorChave(db: Db, companyId: string, notas: { chave: string; cSitNFe: string | null }[]): Promise<Map<string, NaoSeRecebe>> {
  const out = new Map<string, NaoSeRecebe>()
  if (!notas.length) return out
  const chaves = notas.map((n) => n.chave)
  const [cancs, rejs] = await Promise.all([
    db.stockSefazEventoRecebido.findMany({ where: { companyId, tpEvento: EVENTO_CANCELAMENTO, chave: { in: chaves } }, select: { chave: true, dhEvento: true, criadoEm: true } }),
    db.stockSefazEvent.findMany({ where: { companyId, chave: { in: chaves }, ...ondeARejeicaoDefinitiva }, select: { chave: true, criadoEm: true } }),
  ])
  const canc = new Map<string, Date>()
  for (const c of cancs) { const d = c.dhEvento ?? c.criadoEm; const v = canc.get(c.chave); if (!v || d < v) canc.set(c.chave, d) }
  const rej = new Map<string, Date>()
  for (const r of rejs) { const v = rej.get(r.chave); if (!v || r.criadoEm < v) rej.set(r.chave, r.criadoEm) }
  for (const n of notas) {
    const r = reguaDoNaoSeRecebe({ cSitNFe: n.cSitNFe, cancelamentoEm: canc.get(n.chave) ?? null, rejeicaoEm: rej.get(n.chave) ?? null })
    if (r) out.set(n.chave, r)
  }
  return out
}

/** a régua pra uma nota */
export async function naoSeRecebe(db: Db, companyId: string, nota: { chave: string; cSitNFe: string | null }): Promise<NaoSeRecebe | null> {
  return (await naoSeRecebePorChave(db, companyId, [nota])).get(nota.chave) ?? null
}
