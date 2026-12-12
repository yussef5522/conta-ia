// Sprint 4.0.2 — POST /api/conciliacao/bulk-confirmar
// Body: { pairs: [{ ofxTransactionId, candidateId }, ...] }
// Aplica N conciliações em sequência (não-atomic globalmente — cada par é atomic).

import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/db'
import { getAuthContext } from '@/lib/auth/rbac'
import { handleApiError } from '@/lib/api/handle-error'
import {
  reconcileTransactions,
  ReconciliationError,
} from '@/lib/conciliacao/reconcile'
import { confirmarProntos } from '@/lib/conciliacao/prontos'
import { contasSemCategoria, fraseDoPedeCategoria } from '@/lib/conciliacao/resolver-linha'

const bulkSchema = z.object({
  pairs: z
    .array(
      z.object({
        ofxTransactionId: z.string().cuid(),
        candidateId: z.string().cuid(),
      }),
    )
    .min(1)
    .max(100),
})

/**
 * ⭐⭐ R77 (29/11) — "CONFIRMAR N PRONTOS" da mesa. O cliente manda só os IDS; o servidor re-lê a
 * caixa e confirma o que AINDA é pronto, cada um pela porta do OK (`resolverLinha`). Rodar 2× é
 * idempotente: o que já saiu da caixa conta como pulado, nunca grava de novo.
 */
const prontosSchema = z.object({
  empresaId: z.string().min(1),
  prontos: z.array(z.string().min(1)).min(1).max(200),
})

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const pr = prontosSchema.safeParse(body)
    if (pr.success) {
      const ctxP = await getAuthContext(request, pr.data.empresaId)
      if (!ctxP) return NextResponse.json({ erro: 'Sessão expirada ou não autenticado' }, { status: 401 })
      ctxP.requirePermission('transaction.update')
      const r = await confirmarProntos(prisma, pr.data.empresaId, pr.data.prontos, ctxP)
      return NextResponse.json({ ok: true, ...r })
    }
    const data = bulkSchema.parse(body)

    // Resolve companyId pelo primeiro OFX (todos devem ser da mesma empresa —
    // se houver pares cross-empresa, cada reconcileTransactions rejeita)
    const firstOfx = await prisma.transaction.findUnique({
      where: { id: data.pairs[0].ofxTransactionId },
      select: { bankAccount: { select: { companyId: true } } },
    })
    if (!firstOfx?.bankAccount) {
      return NextResponse.json({ erro: 'Tx OFX primária não encontrada' }, { status: 404 })
    }

    const ctx = await getAuthContext(request, firstOfx.bankAccount.companyId)
    ctx.requirePermission('transaction.update')

    let reconciled = 0
    let failed = 0
    const errors: Array<{ pair: { ofxTransactionId: string; candidateId: string }; error: string }> = []

    for (const pair of data.pairs) {
      // ⭐⭐ R173 ② — o lote legado passa pela MESMA trava do CASAR da mesa (antes escapava dela)
      const sem = await contasSemCategoria(prisma, [pair.candidateId])
      if (sem.length) {
        failed++
        errors.push({ pair, error: `PEDE_CATEGORIA: ${fraseDoPedeCategoria(sem[0])}` })
        continue
      }
      try {
        await reconcileTransactions(pair, ctx)
        reconciled++
      } catch (e) {
        failed++
        errors.push({
          pair,
          error: e instanceof ReconciliationError ? e.reason : 'Erro desconhecido',
        })
      }
    }

    return NextResponse.json({ ok: true, reconciled, failed, errors })
  } catch (error) {
    return handleApiError(error)
  }
}
