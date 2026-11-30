/** ⭐ o radar da semana + o "dar nome" (só leitura) — `lib/contas-pagar/radar.ts` */
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { getAuthContext } from '@/lib/auth/rbac'
import { handleApiError } from '@/lib/api/handle-error'
import { lerRadar } from '@/lib/contas-pagar/radar'
import { diaEmBrasilia } from '@/lib/datas/relogio-de-brasilia'

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id: empresaId } = await params
    const ctx = await getAuthContext(request, empresaId)
    ctx.requirePermission('transaction.view')
    return NextResponse.json(await lerRadar(prisma, empresaId, diaEmBrasilia()))
  } catch (error) {
    return handleApiError(error)
  }
}
