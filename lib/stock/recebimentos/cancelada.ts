// ⭐⭐ A4 (sprint "conserto único", 22/12/2026) — NOTA CANCELADA NÃO SE RECEBE.
// Caso: a …519309 (CNPJ 36.603.841/0001-30, R$ 512,20) foi cancelada pelo fornecedor em 20/12 08:22; o robô guardou o
// evento 110111 em 22/12 e a nota seguiu na fila, pronta pra ser recebida (estoque + conta a pagar de nota que não existe).
// ⭐ O evento de cancelamento guardado (`stock_sefaz_evento_recebido`, tpEvento 110111) é a prova. Com ele:
//   · o confirmar recusa (guarda da porta: `exigirNotaNaFila`);
//   · a nota NA FILA sai pra "arquivadas" pela PORTA ÚNICA do arquivo (`arquivarNaTransacao`), motivo
//     CANCELADA_PELO_FORNECEDOR, origem CANCELAMENTO_SEFAZ — na hora em que o evento OU a nota chega (`tratarDocSefaz`).
// ⛔ Nenhuma manifestação nasce aqui. ⛔ Nota cancelada que já foi RECEBIDA não é tocada (decisão do dono).
import type { PrismaClient, Prisma } from '@prisma/client'
import { arquivarNaTransacao, NA_FILA } from './arquivar'

type Db = PrismaClient | Prisma.TransactionClient
export const EVENTO_CANCELAMENTO = '110111'

/** a data do cancelamento guardado pra esta chave (dhEvento; sem ele, quando o robô o guardou) — null = não há */
export async function cancelamentoGuardado(db: Db, companyId: string, chave: string): Promise<Date | null> {
  const ev = await db.stockSefazEventoRecebido.findFirst({ where: { companyId, chave, tpEvento: EVENTO_CANCELAMENTO }, orderBy: { criadoEm: 'asc' }, select: { dhEvento: true, criadoEm: true } })
  return ev ? ev.dhEvento ?? ev.criadoEm : null
}

/** as datas de cancelamento de várias chaves (pra lista das arquivadas) */
export async function cancelamentosPorChave(db: Db, companyId: string, chaves: string[]): Promise<Map<string, Date>> {
  if (!chaves.length) return new Map()
  const evs = await db.stockSefazEventoRecebido.findMany({ where: { companyId, tpEvento: EVENTO_CANCELAMENTO, chave: { in: chaves } }, select: { chave: true, dhEvento: true, criadoEm: true } })
  return new Map(evs.map((e) => [e.chave, e.dhEvento ?? e.criadoEm]))
}

export type ResultadoDaCancelada = 'ARQUIVADA' | 'FORA_DA_FILA' | 'SEM_CANCELAMENTO' | 'SEM_NOTA'

/** A nota desta chave está na fila e tem cancelamento guardado → sai pra "arquivadas" (porta única). Idempotente. */
export async function arquivarSeCancelada(db: Db, companyId: string, chave: string): Promise<ResultadoDaCancelada> {
  const nfe = await db.stockNfe.findFirst({ where: { companyId, chave }, select: { id: true, status: true } })
  if (!nfe) return 'SEM_NOTA'
  if (!(await cancelamentoGuardado(db, companyId, chave))) return 'SEM_CANCELAMENTO'
  if (nfe.status !== NA_FILA) return 'FORA_DA_FILA'
  const arquivar = (tx: Prisma.TransactionClient) => arquivarNaTransacao(tx, { companyId, nfeId: nfe.id, motivo: 'CANCELADA_PELO_FORNECEDOR', userId: null, origem: 'CANCELAMENTO_SEFAZ' })
  if ('$transaction' in db) await (db as PrismaClient).$transaction(arquivar)
  else await arquivar(db)
  return 'ARQUIVADA'
}
