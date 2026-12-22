// ⭐ O RASTRO DO ROBÔ (22/12/2026) — o que vai pro stock_sefaz_log, num lugar só.
//
// Linha de CONSULTA (uma por pedido à SEFAZ):
//   distNSU   — xMotivo = o da SEFAZ (sem prefixo) · cStat = o da SEFAZ, ou TIMEOUT | REDE | ILEGIVEL (A2)
//   consNSU   — xMotivo começa com "consNSU <nsu>: "
//   consChNFe — xMotivo começa com "consChNFe <8 últimos da chave>: " (formato de 20/08, mantido)
// Linha de MARCA (NÃO é consulta — fica fora de "consultas 24h" e de "última consulta"):
//   LACUNA (NSUs não tratados numa página) · SALTO (cursor adotado do 656 de sequência) · ALARME / ALARME_FIM (D2)
//   LOTE_OK / LOTE_656 / LOTE_ERRO (a marca de cada lote de pulados — o plano do próximo lote se lê dela)
import type { PrismaClient, Prisma } from '@prisma/client'
import { SefazHttpError } from './client'
import { SefazParseError } from './parse-response'

type Db = PrismaClient | Prisma.TransactionClient

export const MARCAS_QUE_NAO_SAO_CONSULTA = ['LACUNA', 'SALTO', 'ALARME', 'ALARME_FIM', 'LOTE_OK', 'LOTE_656', 'LOTE_ERRO'] as const
export const PREFIXO_CONSNSU = 'consNSU '
export const PREFIXO_CONSCHNFE = 'consChNFe '

/** where de "linha que é consulta do distNSU" (o download de hora em hora) */
export const ondeConsultaDistNSU = (companyId: string): Prisma.StockSefazLogWhereInput => ({
  companyId,
  cStat: { notIn: [...MARCAS_QUE_NAO_SAO_CONSULTA] },
  NOT: [{ xMotivo: { startsWith: PREFIXO_CONSNSU } }, { xMotivo: { startsWith: PREFIXO_CONSCHNFE } }],
})

/** where de "consulta PONTUAL" (consNSU + consChNFe) — o orçamento de 20/h da SEFAZ é a SOMA das duas (NT §3.11.4.2) */
export const ondeConsultaPontual = (companyId: string): Prisma.StockSefazLogWhereInput => ({
  companyId,
  OR: [{ xMotivo: { startsWith: PREFIXO_CONSNSU } }, { xMotivo: { startsWith: PREFIXO_CONSCHNFE } }],
})

/** A2 — o tipo da falha vira o cStat da linha (nunca regex em mensagem). */
export function cStatDaFalha(e: unknown): 'TIMEOUT' | 'REDE' | 'ILEGIVEL' {
  if (e instanceof SefazHttpError) return e.tipo
  if (e instanceof SefazParseError) return 'ILEGIVEL'
  return 'REDE'
}

/** ⛔ só a mensagem das NOSSAS classes de erro (sem credencial); o resto vira texto fixo. */
function mensagemSegura(e: unknown): string {
  if (e instanceof SefazHttpError || e instanceof SefazParseError) return e.message
  return 'falha sem detalhe (mensagem suprimida)'
}

/** A2 — a consulta que não voltou deixa linha: NSU pedido, tipo, duração. Não mexe em cursor nenhum. */
export async function registrarFalhaDeConsulta(db: Db, input: { companyId: string; nsuPedido: string; erro: unknown; tempoMs: number; prefixo?: string; criadoEm?: Date }) {
  await db.stockSefazLog.create({
    data: { ...(input.criadoEm ? { criadoEm: input.criadoEm } : {}), companyId: input.companyId, nsuInicial: input.nsuPedido, nsuFinal: '', nDocs: 0, cStat: cStatDaFalha(input.erro), xMotivo: `${input.prefixo ?? ''}${mensagemSegura(input.erro)}`.slice(0, 250), tempoMs: Math.max(0, Math.round(input.tempoMs)) },
  })
}
