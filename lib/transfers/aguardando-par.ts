/**
 * ⭐ A PORTA ÚNICA DO "É TRANSFERÊNCIA MINHA, O OUTRO LADO AINDA NÃO CHEGOU" (Pending Transfer,
 * modelo QuickBooks/Xero de 27/06). Marca `pendingTransfer=true` + a direção pelo sinal (DEBIT=OUT,
 * CREDIT=IN): a linha sai do DRE, do fluxo e das filas NA HORA, mesmo sem o par real. Quando o par
 * chega (scan retroativo ou o match de 1 clique em /transferencias), as duas viram TRANSFER.
 *
 * Quem chama: a marcação do import (`ofx-v3/aplicar-marcacao.ts`) e a pergunta "que conta é essa?"
 * do fluxo de caixa (R70, 28/11). ⚠️ NÃO muda `type` (preserva contentHash/sinal no seen-ledger).
 */
import type { Prisma, PrismaClient } from '@prisma/client'

type Db = PrismaClient | Prisma.TransactionClient

export const NOTA_AGUARDANDO_PAR = '[V3:AGUARDANDO_PAR_TRANSFERENCIA]'

export function dadosDeAguardandoPar(type: string, agora: Date = new Date()): Prisma.TransactionUncheckedUpdateInput {
  const direction: 'OUT' | 'IN' | null = type === 'DEBIT' ? 'OUT' : type === 'CREDIT' ? 'IN' : null
  return {
    categoryId: null,
    notes: NOTA_AGUARDANDO_PAR,
    pendingTransfer: true,
    pendingTransferDirection: direction,
    pendingTransferSince: agora,
  }
}

/** @returns 'skipped' quando a linha já está num par de transferência */
export async function marcarAguardandoPar(
  db: Db,
  tx: { id: string; type: string; transferGroupId: string | null },
  agora: Date = new Date(),
): Promise<'applied' | 'skipped'> {
  if (tx.transferGroupId) return 'skipped'
  await db.transaction.update({ where: { id: tx.id }, data: dadosDeAguardandoPar(tx.type, agora) })
  return 'applied'
}
