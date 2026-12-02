/**
 * ⭐⭐ A PORTA DE VOLTA DO GRUPO N:1 — UMA função, dois botões (01/12/2026, R115).
 *
 * Nasceu dentro de `POST /api/conciliacao/desfazer-grupo/[groupId]` (Fase B.3 + B.4.1) e saiu de lá
 * SEM MUDAR UMA LINHA de comportamento, pra que a mesa (`desfazerNaMesa`) desfaça os ajustes de
 * grupo antigo pela MESMA porta — antes ela os recusava e mandava pra tela velha (R115 · 2.5).
 * ⛔ Cópia é bug (REGRA 4): a rota antiga agora é casca fina sobre isto.
 *
 *   - contas normais (PAYABLE/RECEIVABLE/EFFECTED órfã) → `undoReconciliation`
 *   - tx de ajuste (origin='ADJUSTMENT', B.4.1) → DELETE atômico, com audit ANTES (forense)
 */
import type { PrismaClient } from '@prisma/client'
import type { AuthContext } from '@/lib/auth/rbac'
import { logAudit } from '@/lib/audit'
import { undoReconciliation, ReconciliationError } from './reconcile'
import { desfazerBaixasDoGrupo } from './aplicar-baixa-parcial'

export interface MembroDoGrupo {
  id: string; origin: string; amount: number; description: string; categoryId: string | null; type: string
}

export interface ResultadoDoGrupo {
  ok: boolean; groupId: string; undone: number; adjustmentsDeleted: number; failed: number; total: number
  /** ⭐ v7 P34 — as baixas parciais (`ConciliacaoBaixaParcial`) que o grupo tinha e saíram junto */
  baixasDesfeitas: number
  errors: Array<{ id: string; error: string }>
}

export async function desfazerGrupo(db: PrismaClient, ctx: AuthContext, groupId: string, members: readonly MembroDoGrupo[]): Promise<ResultadoDoGrupo> {
  const adjustments = members.filter((m) => m.origin === 'ADJUSTMENT')
  const candidates = members.filter((m) => m.origin !== 'ADJUSTMENT')

  let undone = 0
  let adjustmentsDeleted = 0
  let failed = 0
  const errors: Array<{ id: string; error: string }> = []

  // 1) Undo das candidates normais (reusa undoReconciliation Sprint A-effected)
  for (const c of candidates) {
    try {
      await undoReconciliation(c.id, ctx)
      undone += 1
    } catch (e) {
      failed += 1
      errors.push({ id: c.id, error: e instanceof ReconciliationError ? e.reason : 'Erro desconhecido' })
    }
  }

  // 2) DELETE atomic dos adjustments (Fase B.4.1)
  if (adjustments.length > 0) {
    await db.$transaction(async (trx) => {
      for (const adj of adjustments) {
        // Audit ANTES de deletar (preserva metadata pro histórico forense)
        await logAudit(
          ctx,
          {
            action: 'DELETE',
            entityType: 'Adjustment',
            entityId: adj.id,
            metadata: {
              reason: 'desfazer-grupo cascade',
              reconcileGroupId: groupId,
              origin: 'ADJUSTMENT',
              amount: adj.amount,
              description: adj.description,
              categoryId: adj.categoryId,
              type: adj.type,
            },
          },
          trx,
        )
        await trx.transaction.delete({ where: { id: adj.id } })
        adjustmentsDeleted += 1
      }
    })
  }

  /**
   * 3) ⭐⭐ v7 P34 (01/12) — AS BAIXAS PARCIAIS DO GRUPO SAEM JUNTO. A baixa parcial (find & match
   * com diferença) liga a conta ao grupo SÓ pelo texto do `reconcileGroupId` — nada cascateia no
   * banco. Sem este passo, desfazer o grupo deixava a baixa viva e a conta seguia "paga" no
   * `jaPagoPorConta` (o dinheiro de volta em aberto contado como pago). A função dona é a de sempre.
   */
  const baixasDesfeitas = await desfazerBaixasDoGrupo(groupId, db)

  return { ok: failed === 0, groupId, undone, adjustmentsDeleted, failed, total: members.length, errors, baixasDesfeitas }
}
