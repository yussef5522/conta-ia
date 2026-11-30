/**
 * ⭐ R89 (30/11) — GET das linhas que vencem em OUTRAS telas (parcelas, faturas). Só leitura.
 * ⛔ Nunca cria conta: ver `lib/contas-pagar/de-outras-telas.ts`.
 */
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { getAuthContext } from '@/lib/auth/rbac'
import { handleApiError } from '@/lib/api/handle-error'
import { lerDeOutrasTelas } from '@/lib/contas-pagar/de-outras-telas'
import { diaDoBrasil } from '@/lib/margem/dia'

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id: empresaId } = await params
    const ctx = await getAuthContext(request, empresaId)
    ctx.requirePermission('transaction.view')
    return NextResponse.json(await lerDeOutrasTelas(prisma, empresaId, diaDoBrasil(new Date())))
  } catch (error) {
    return handleApiError(error)
  }
}
