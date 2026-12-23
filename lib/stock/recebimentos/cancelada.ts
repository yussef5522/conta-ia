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
import { naoSeRecebe } from './nao-se-recebe'

type Db = PrismaClient | Prisma.TransactionClient
export const EVENTO_CANCELAMENTO = '110111'

// ⛔ 23/12 (B2) — `cancelamentoGuardado`/`cancelamentosPorChave` morreram: a prova (110111 · cSitNFe · 650/651) mora SÓ na
// régua única `nao-se-recebe.ts` (guarda, fila, selo, arquivo e robô leem dela).

export type ResultadoDaCancelada = 'ARQUIVADA' | 'FORA_DA_FILA' | 'SEM_CANCELAMENTO' | 'SEM_NOTA'

/**
 * A nota desta chave está na fila e NÃO SE RECEBE → sai pra "arquivadas" (porta única). Idempotente.
 * ⭐ 23/12 (B3) — a prova é a régua única (`naoSeRecebe`): 110111 · cSitNFe 3 → CANCELADA_PELO_FORNECEDOR;
 * cSitNFe 2 · Ciência/Desconhecimento com 650/651 → CANCELADA_OU_NEGADA. Origem a mesma do A4, sem usuário.
 */
export async function arquivarSeCancelada(db: Db, companyId: string, chave: string): Promise<ResultadoDaCancelada> {
  const nfe = await db.stockNfe.findFirst({ where: { companyId, chave }, select: { id: true, status: true, cSitNFe: true } })
  if (!nfe) return 'SEM_NOTA'
  const r = await naoSeRecebe(db, companyId, { chave, cSitNFe: nfe.cSitNFe })
  if (!r) return 'SEM_CANCELAMENTO'
  if (nfe.status !== NA_FILA) return 'FORA_DA_FILA'
  const arquivar = (tx: Prisma.TransactionClient) => arquivarNaTransacao(tx, { companyId, nfeId: nfe.id, motivo: r.motivo, userId: null, origem: 'CANCELAMENTO_SEFAZ' })
  if ('$transaction' in db) await (db as PrismaClient).$transaction(arquivar)
  else await arquivar(db)
  return 'ARQUIVADA'
}
