/**
 * ⭐⭐ v7 R118 (01/12/2026) — A CATEGORIA DE ANTES DO GESTO, NO RASTRO.
 *
 * ⛔ A medição que criou isto: a vista das conciliadas precisa desfazer a linha SÓ-CATEGORIZADA
 * devolvendo a categoria anterior — e o rastro do gesto CATEGORIA guardava só a NOVA
 * (`resolverLinha` grava `categoryId` e o audit leva `categoryId`). O "U" da mesa devolvia porque
 * o CLIENTE lembrava; uma sessão depois, ninguém lembrava.
 *
 * ⭐ O motor (`resolverLinha`) fica intocado: as DUAS portas que o chamam pra categoria — a rota
 * do OK (`/api/conciliacao/resolver`) e o lote (`confirmarProntos`) — passam por AQUI.
 * ⚠️ O passado não se reprocessa: gesto anterior a isto não tem a linha, e o desfazer DECLARA.
 */
import type { PrismaClient } from '@prisma/client'
import type { AuthContext } from '@/lib/auth/rbac'
import { logAudit } from '@/lib/audit'

/** os gestos cujo desfazer é "devolver a categoria" (o ramo final do `desfazerNaMesa`) */
export const GESTOS_QUE_TROCAM_CATEGORIA = ['CATEGORIA', 'RECEBIMENTO_VENDA', 'ESTORNO', 'IGNORAR'] as const

export async function comAntesDoGesto<T>(
  db: PrismaClient, ctx: AuthContext | null | undefined,
  x: { companyId: string; txId: string; acao: string },
  gesto: () => Promise<T>,
): Promise<T> {
  if (!(GESTOS_QUE_TROCAM_CATEGORIA as readonly string[]).includes(x.acao) || !ctx) return gesto()
  const antes = await db.transaction.findFirst({ where: { id: x.txId, bankAccount: { companyId: x.companyId } }, select: { categoryId: true } })
  const r = await gesto()
  if (antes) {
    await logAudit(ctx, {
      action: 'UPDATE', entityType: 'Transaction', entityId: x.txId,
      metadata: { gesto: 'ANTES_DO_GESTO', acao: x.acao, categoriaAnterior: antes.categoryId },
    }).catch(() => {})
  }
  return r
}
