// ⭐ A PORTA ÚNICA de "um documento que a SEFAZ entregou" (22/12/2026) — o download (distNSU) e o buscador de
// pulados (consNSU) tratam o documento AQUI, nunca cada um do seu jeito (REGRA 4):
//   resumo/completo → persistSefazDoc (a porta da nota, idempotente por chave)
//   evento          → guardarEventoRecebido (Parte C, idempotente por chave+tpEvento+nSeq)
//   desconhecido    → NÃO tratado: o NSU vira pulado e volta pela consulta pontual (que, se insistir, marca FALHOU)
import type { PrismaClient, Prisma } from '@prisma/client'
import type { SefazDoc } from './parse-response'
import type { NfeStatus } from './corte'
import { persistSefazDoc } from './persist-doc'
import { guardarEventoRecebido } from './eventos-recebidos'

type Db = PrismaClient | Prisma.TransactionClient

export interface DocTratado { tratado: boolean; tipo: SefazDoc['tipo']; status: NfeStatus | null }

export async function tratarDocSefaz(db: Db, companyId: string, doc: SefazDoc, corte: Date): Promise<DocTratado> {
  if (doc.tipo === 'evento') return { tratado: await guardarEventoRecebido(db, companyId, doc), tipo: 'evento', status: null }
  if (doc.tipo === 'desconhecido') return { tratado: false, tipo: 'desconhecido', status: null }
  const res = await persistSefazDoc(db, companyId, doc, corte)
  return { tratado: !!res.nfeId, tipo: doc.tipo, status: res.status }
}
