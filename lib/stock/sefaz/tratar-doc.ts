// ⭐ A PORTA ÚNICA de "um documento que a SEFAZ entregou" (22/12/2026) — o download (distNSU) e o buscador de
// pulados (consNSU) tratam o documento AQUI, nunca cada um do seu jeito (REGRA 4):
//   resumo/completo → persistSefazDoc (a porta da nota, idempotente por chave)
//   evento          → guardarEventoRecebido (Parte C, idempotente por chave+tpEvento+nSeq)
//   desconhecido    → NÃO tratado: o NSU vira pulado e volta pela consulta pontual (que, se insistir, marca FALHOU)
import type { PrismaClient, Prisma } from '@prisma/client'
import type { SefazDoc } from './parse-response'
import type { NfeStatus } from './corte'
import { persistSefazDoc } from './persist-doc'
import { guardarEventoRecebido, camposDoEvento } from './eventos-recebidos'
import { arquivarSeCancelada, EVENTO_CANCELAMENTO } from '../recebimentos/cancelada'

type Db = PrismaClient | Prisma.TransactionClient

export interface DocTratado { tratado: boolean; tipo: SefazDoc['tipo']; status: NfeStatus | null }

export async function tratarDocSefaz(db: Db, companyId: string, doc: SefazDoc, corte: Date): Promise<DocTratado> {
  if (doc.tipo === 'evento') {
    const tratado = await guardarEventoRecebido(db, companyId, doc)
    // ⭐ A4 — chegou o CANCELAMENTO de uma nota que está na fila: ela sai pra "arquivadas" (porta única do arquivo)
    const ev = tratado ? camposDoEvento(doc.xml) : null
    if (ev?.tpEvento === EVENTO_CANCELAMENTO) await arquivarSeCancelada(db, companyId, ev.chave)
    return { tratado, tipo: 'evento', status: null }
  }
  if (doc.tipo === 'desconhecido') return { tratado: false, tipo: 'desconhecido', status: null }
  const res = await persistSefazDoc(db, companyId, doc, corte)
  // ⭐ A4 — a nota chegou DEPOIS do cancelamento dela: não fica na fila
  if (res.nfeId && res.status === 'AGUARDANDO_MERCADORIA' && doc.chave) await arquivarSeCancelada(db, companyId, doc.chave)
  return { tratado: !!res.nfeId, tipo: doc.tipo, status: res.status }
}
