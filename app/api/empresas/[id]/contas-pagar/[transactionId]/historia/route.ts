/** ⭐ R94 (30/11) — o histórico da conta (só leitura do rastro que já existe). */
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { getAuthContext } from '@/lib/auth/rbac'
import { handleApiError } from '@/lib/api/handle-error'
import { historiaDaConta } from '@/lib/contas-pagar/historia'

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string; transactionId: string }> }) {
  try {
    const { id: empresaId, transactionId } = await params
    const ctx = await getAuthContext(request, empresaId)
    ctx.requirePermission('transaction.view')
    const atos = await historiaDaConta(prisma, empresaId, transactionId)
    if (!atos) return NextResponse.json({ erro: 'Conta não encontrada' }, { status: 404 })
    return NextResponse.json({ atos })
  } catch (error) {
    return handleApiError(error)
  }
}
