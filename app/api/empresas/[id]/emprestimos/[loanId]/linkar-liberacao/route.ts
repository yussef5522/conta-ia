// POST/GET /api/empresas/[id]/emprestimos/[loanId]/linkar-liberacao
//
// GET  → sugere top CREDITs candidatos (valor próximo do principal, data próxima da disbursement)
// POST → linka a tx ao Loan.disbursementTransactionId (sai da receita do DRE)

import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/db'
import { getAuthContext } from '@/lib/auth/rbac'
import { handleApiError } from '@/lib/api/handle-error'
import { exigeContaDoEmprestimo, MutuoSemContaError } from '@/lib/loans/exige-conta'
import { candidatasDeLiberacao } from '@/lib/loans/candidatas-de-liberacao'

interface Params {
  params: Promise<{ id: string; loanId: string }>
}


// ============================================================================
// GET — sugestão de tx CREDIT pra liberação
// ============================================================================
export async function GET(request: NextRequest, { params }: Params) {
  try {
    const { id: empresaId, loanId } = await params
    const ctx = await getAuthContext(request, empresaId)
    ctx.requirePermission('transaction.view')

    const loan = await prisma.loan.findUnique({
      where: { id: loanId },
      select: {
        companyId: true,
        bankAccountId: true,
        principal: true,
        disbursementDate: true,
        disbursementTransactionId: true,
      },
    })
    if (!loan) return NextResponse.json({ erro: 'Não encontrado' }, { status: 404 })
    if (loan.companyId !== empresaId) {
      return NextResponse.json({ erro: 'Outra empresa' }, { status: 403 })
    }

    const candidates = await candidatasDeLiberacao(prisma, {
      bankAccountId: exigeContaDoEmprestimo(loan, 'vincular a liberação'),
      principal: loan.principal,
      disbursementDate: loan.disbursementDate,
    })

    return NextResponse.json({
      jaVinculada: !!loan.disbursementTransactionId,
      candidates,
    })
  } catch (error) {
    return handleApiError(error)
  }
}

// ============================================================================
// POST — linka tx → Loan.disbursementTransactionId
// ============================================================================
const linkSchema = z.object({
  transactionId: z.string().cuid(),
})

export async function POST(request: NextRequest, { params }: Params) {
  try {
    const { id: empresaId, loanId } = await params
    const ctx = await getAuthContext(request, empresaId)
    ctx.requirePermission('transaction.update')

    const body = await request.json()
    const { transactionId } = linkSchema.parse(body)

    const loan = await prisma.loan.findUnique({
      where: { id: loanId },
      select: { companyId: true, bankAccountId: true, disbursementTransactionId: true },
    })
    if (!loan) return NextResponse.json({ erro: 'Não encontrado' }, { status: 404 })
    if (loan.companyId !== empresaId) return NextResponse.json({ erro: 'Outra empresa' }, { status: 403 })

    // Multi-tenant: confirma tx pertence à mesma conta do Loan
    const tx = await prisma.transaction.findUnique({
      where: { id: transactionId },
      select: { id: true, type: true, bankAccountId: true, loanDisbursement: { select: { id: true } } },
    })
    if (!tx) return NextResponse.json({ erro: 'Tx não encontrada' }, { status: 404 })
    // ⛔ `null !== null` é FALSE — sem este guard, uma transação SEM conta seria aprovada
    // como se fosse do contrato. O guard que protegia viraria porta aberta, em silêncio.
    if (!loan.bankAccountId || !tx.bankAccountId || tx.bankAccountId !== loan.bankAccountId) {
      return NextResponse.json(
        { erro: 'Tx deve ser da mesma conta do empréstimo' },
        { status: 400 },
      )
    }
    if (tx.type !== 'CREDIT') {
      return NextResponse.json({ erro: 'Liberação deve ser CREDIT' }, { status: 400 })
    }
    if (tx.loanDisbursement && tx.loanDisbursement.id !== loanId) {
      return NextResponse.json(
        { erro: 'Tx já está vinculada a outro empréstimo' },
        { status: 409 },
      )
    }

    await prisma.loan.update({
      where: { id: loanId },
      data: { disbursementTransactionId: transactionId },
    })

    return NextResponse.json({ ok: true })
  } catch (error) {
    return handleApiError(error)
  }
}

// DELETE — desvincula
export async function DELETE(request: NextRequest, { params }: Params) {
  try {
    const { id: empresaId, loanId } = await params
    const ctx = await getAuthContext(request, empresaId)
    ctx.requirePermission('transaction.update')

    const loan = await prisma.loan.findUnique({
      where: { id: loanId },
      select: { companyId: true },
    })
    if (!loan) return NextResponse.json({ erro: 'Não encontrado' }, { status: 404 })
    if (loan.companyId !== empresaId) return NextResponse.json({ erro: 'Outra empresa' }, { status: 403 })

    await prisma.loan.update({
      where: { id: loanId },
      data: { disbursementTransactionId: null },
    })
    return NextResponse.json({ ok: true })
  } catch (error) {
    return handleApiError(error)
  }
}
