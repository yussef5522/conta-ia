// ⭐ PARTE C (sprint "o robô que não para calado", 22/12/2026) — EVENTO RECEBIDO NÃO VAI MAIS PRO LIXO.
// Antes, o download contava o evento (cancelamento 110111, carta de correção 110110, manifestação de terceiro…) e
// jogava fora. Agora GUARDA em stock_sefaz_evento_recebido — e SÓ guarda: nenhuma nota muda de estado por causa
// disto, nenhuma tela muda. O que fazer com nota cancelada vem com o desenho novo da tela.
//
// Um evento = (chave, tpEvento, nSeqEvento). O RESUMO (resEvento) e o COMPLETO (procEventoNFe) do mesmo evento são
// UMA linha: o completo substitui o resumo, nunca o contrário (B3 — gravar 2× não duplica).
import type { PrismaClient, Prisma } from '@prisma/client'
import { XMLParser } from 'fast-xml-parser'
import type { SefazDoc } from './parse-response'

type Db = PrismaClient | Prisma.TransactionClient

const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_', removeNSPrefix: true, parseTagValue: false, trimValues: true })

export interface CamposDoEvento { chave: string; tpEvento: string; nSeqEvento: number; dhEvento: Date | null; completo: boolean }

/** Lê os campos do evento (resEvento OU procEventoNFe > evento > infEvento). Sem chave/tpEvento válidos → null. */
export function camposDoEvento(xml: string): CamposDoEvento | null {
  let obj: Record<string, any>
  try { obj = parser.parse(xml) } catch { return null }
  const res = obj.resEvento
  const inf = obj.procEventoNFe?.evento?.infEvento ?? obj.evento?.infEvento
  const src = res ?? inf
  if (!src) return null
  const chave = String(src.chNFe ?? '').replace(/\D/g, '')
  const tpEvento = String(src.tpEvento ?? '').replace(/\D/g, '')
  if (!/^\d{44}$/.test(chave) || !/^\d{6}$/.test(tpEvento)) return null
  const seq = Number(String(src.nSeqEvento ?? '1').replace(/\D/g, '') || '1')
  const dh = src.dhEvento ? new Date(String(src.dhEvento)) : null
  return { chave, tpEvento, nSeqEvento: Number.isFinite(seq) && seq > 0 ? seq : 1, dhEvento: dh && !Number.isNaN(dh.getTime()) ? dh : null, completo: !res }
}

/** Guarda o evento. true = guardado (ou já estava); false = ilegível (o NSU vira pulado pra consulta pontual). */
export async function guardarEventoRecebido(db: Db, companyId: string, doc: SefazDoc): Promise<boolean> {
  const c = camposDoEvento(doc.xml)
  if (!c) return false
  const onde = { companyId_chave_tpEvento_nSeqEvento: { companyId, chave: c.chave, tpEvento: c.tpEvento, nSeqEvento: c.nSeqEvento } }
  const ja = await db.stockSefazEventoRecebido.findUnique({ where: onde, select: { id: true, completo: true } })
  if (!ja) {
    await db.stockSefazEventoRecebido.create({ data: { companyId, chave: c.chave, tpEvento: c.tpEvento, nSeqEvento: c.nSeqEvento, dhEvento: c.dhEvento, nsu: doc.nsu, schema: doc.schema || null, completo: c.completo, xml: doc.xml } })
  } else if (!ja.completo && c.completo) {
    await db.stockSefazEventoRecebido.update({ where: { id: ja.id }, data: { dhEvento: c.dhEvento, nsu: doc.nsu, schema: doc.schema || null, completo: true, xml: doc.xml } })
  }
  return true
}
