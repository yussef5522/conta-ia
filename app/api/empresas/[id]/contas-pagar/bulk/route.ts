// Sprint 5.0.3.0b — Bulk actions sobre PAYABLE (mark_paid + delete).
//
// POST body:
//   { action: 'mark_paid', transactionIds: string[], paymentDate: ISO }
//   { action: 'delete',    transactionIds: string[] }
//
// Multi-tenant: cada transactionId precisa pertencer a `companyId` via
// supplier/employee/category/bankAccount.companyId.
//
// mark_paid: rejeita 422 se ANY conta já foi efetivada com banco
// (semântica all-or-nothing — caller resolve).
//
// delete: permite tudo; se efetivada com banco, reverte saldo.

import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { reAncorarContas } from '@/lib/balance/recalcular'
import { getAuthContext } from '@/lib/auth/rbac'
import { handleApiError } from '@/lib/api/handle-error'
import { logAudit } from '@/lib/audit'
import { pagarContas, PagarError, declararContaDeSaida } from '@/lib/contas-pagar/pagar'
import { bulkActionSchema } from '@/lib/contas-pagar/bulk-actions'

interface Params {
  params: Promise<{ id: string }>
}

export const runtime = 'nodejs'
export const maxDuration = 60

/**
 * Carrega as N transactions com escopo da empresa via OR join.
 * Retorna `{ found, missing }` — IDs que não foram encontrados (ou não
 * pertencem à empresa) ficam em `missing` pra mensagem clara.
 */
async function loadOwnedTxs(
  ids: string[],
  empresaId: string,
): Promise<{
  found: Array<{
    id: string
    bankAccountId: string | null
    paymentDate: Date | null
    amount: number
    type: string
    description: string
    lifecycle: string
  }>
  missing: string[]
}> {
  const txs = await prisma.transaction.findMany({
    where: {
      id: { in: ids },
      // Bug-fix 28/05/2026: aceita PAYABLE OR EFFECTED-que-nasceu-PAYABLE.
      // Mas mark_paid SÓ deve operar sobre PAYABLE (validation depois detecta).
      OR: [
        { supplier: { companyId: empresaId } },
        { employee: { companyId: empresaId } },
        { category: { companyId: empresaId } },
        { bankAccount: { companyId: empresaId } },
      ],
      AND: {
        OR: [
          { lifecycle: 'PAYABLE' },
          {
            lifecycle: 'EFFECTED',
            dueDate: { not: null },
            type: 'DEBIT',
            reconciledWithId: null,
          },
        ],
      },
    },
    select: {
      id: true,
      bankAccountId: true,
      paymentDate: true,
      amount: true,
      type: true,
      description: true,
      lifecycle: true,
    },
  })
  const foundIds = new Set(txs.map((t) => t.id))
  const missing = ids.filter((id) => !foundIds.has(id))
  return { found: txs, missing }
}

export async function POST(request: NextRequest, { params }: Params) {
  try {
    const { id: empresaId } = await params
    const ctx = await getAuthContext(request, empresaId)
    const body = await request.json()
    const parsed = bulkActionSchema.parse(body)

    // Permission por ação (transaction.update / transaction.delete)
    ctx.requirePermission(
      parsed.action === 'delete' ? 'transaction.delete' : 'transaction.update',
    )

    const { found, missing } = await loadOwnedTxs(
      parsed.transactionIds,
      empresaId,
    )

    if (missing.length > 0) {
      return NextResponse.json(
        {
          erro: `${missing.length} contas não encontradas ou não pertencem a esta empresa`,
          code: 'BULK_MISSING_TXS',
          missingIds: missing,
        },
        { status: 404 },
      )
    }

    // ──── mark_paid ─────────────────────────────────────────────────────
    if (parsed.action === 'mark_paid') {
      /**
       * ⭐⭐⭐ R90 (30/11) — o lote vai pela MESMA porta da individual (`pagarContas`): um efeito só.
       * ⛔ Conta de saída obrigatória (sem ela a despesa não entra no DRE realizado).
       */
      try {
        const r = await pagarContas(prisma, ctx, {
          companyId: empresaId, ids: parsed.transactionIds, paymentDate: parsed.paymentDate,
          bankAccountId: parsed.bankAccountId ?? null, via: 'lote',
        })
        return NextResponse.json({ success: r.pagas.length, action: 'mark_paid', casaveis: r.casaveis, conta: r.conta })
      } catch (e) {
        if (e instanceof PagarError) return NextResponse.json({ erro: e.message, code: e.code }, { status: e.status })
        throw e
      }
    }

    // ──── ⭐ lei v3 (30/11): declarar conta de saída · mudar categoria ────
    if (parsed.action === 'set_account') {
      try {
        const r = await declararContaDeSaida(prisma, ctx, { companyId: empresaId, ids: parsed.transactionIds, bankAccountId: parsed.bankAccountId })
        return NextResponse.json({ success: r.declaradas, puladas: r.puladas, action: 'set_account' })
      } catch (e) {
        if (e instanceof PagarError) return NextResponse.json({ erro: e.message, code: e.code }, { status: e.status })
        throw e
      }
    }
    if (parsed.action === 'set_category') {
      const cat = await prisma.category.findFirst({ where: { id: parsed.categoryId, companyId: empresaId }, select: { id: true } })
      if (!cat) return NextResponse.json({ erro: 'Categoria não encontrada nesta empresa', code: 'CATEGORIA' }, { status: 404 })
      const velhas = await prisma.transaction.findMany({ where: { id: { in: found.map((t) => t.id) } }, select: { id: true, categoryId: true } })
      await prisma.$transaction(async (tx) => {
        await tx.transaction.updateMany({ where: { id: { in: velhas.map((v) => v.id) } }, data: { categoryId: cat.id } })
        // ⭐ R94 — rastro POR CONTA (o histórico da linha lê "categoria dada/trocada")
        for (const v of velhas) {
          await logAudit(ctx, { action: 'UPDATE', entityType: 'Transaction', entityId: v.id, fieldsChanged: { categoryId: { before: v.categoryId, after: cat.id } }, metadata: { bulkAction: 'set_category' }, request }, tx)
        }
      })
      return NextResponse.json({ success: velhas.length, action: 'set_category' })
    }

    // ──── delete ────────────────────────────────────────────────────────
    if (parsed.action === 'delete') {
      const result = await prisma.$transaction(async (tx) => {
        // Calcula reverso por bankAccount agregado
        const reverseByBank = new Map<string, number>()
        for (const t of found) {
          if (t.bankAccountId && t.paymentDate) {
            // Foi efetivada — reverter saldo
            const delta = t.type === 'CREDIT' ? -t.amount : t.amount
            reverseByBank.set(
              t.bankAccountId,
              (reverseByBank.get(t.bankAccountId) ?? 0) + delta,
            )
          }
        }

        await tx.transaction.deleteMany({
          where: { id: { in: found.map((t) => t.id) } },
        })

        // ⭐ item 4: as contas tocadas se re-ancoram (o mapa `reverseByBank` deixou de ser
        // a fonte do saldo e virou só a LISTA de quem precisa recalcular).
        await reAncorarContas(tx, [...reverseByBank.keys()])

        await logAudit(
          ctx,
          {
            action: 'DELETE',
            entityType: 'Transaction',
            entityId: found[0].id,
            metadata: {
              bulkAction: 'delete',
              count: found.length,
              ids: found.map((t) => t.id),
              balanceRevertedByBank: Object.fromEntries(reverseByBank),
            },
            request,
          },
          tx,
        )

        return { deleted: found.length }
      })

      console.log(
        `[BULK-DELETE] empresa=${empresaId} count=${result.deleted}`,
      )

      return NextResponse.json({
        success: result.deleted,
        action: 'delete',
      })
    }

    // unreachable — Zod já validou
    return NextResponse.json({ erro: 'Ação inválida' }, { status: 400 })
  } catch (error) {
    return handleApiError(error)
  }
}
