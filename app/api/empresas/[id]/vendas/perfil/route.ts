// ⭐ R145 (08/12) — o perfil de recebimento NA TELA: PRÉVIA (declara o recompute) e SALVAR
// (exige a declaração aceita; rastro + recompute pela porta de sempre).
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/db'
import { getAuthContext } from '@/lib/auth/rbac'
import { handleApiError } from '@/lib/api/handle-error'
import { regraSchema, previaDaRegra, salvarRegra, PreviaMudouError } from '@/lib/vendas/perfil-na-tela'

interface Params { params: Promise<{ id: string }> }

const corpo = z.discriminatedUnion('acao', [
  z.object({ acao: z.literal('PREVIA'), regra: regraSchema }),
  z.object({ acao: z.literal('SALVAR'), regra: regraSchema, declaracao: z.string().min(1) }),
])

export async function POST(request: NextRequest, { params }: Params) {
  try {
    const { id: companyId } = await params
    const ctx = await getAuthContext(request, companyId)
    ctx.requirePermission('transaction.update')
    const b = corpo.parse(await request.json())
    if (b.acao === 'PREVIA') return NextResponse.json({ previa: await previaDaRegra(prisma, companyId, b.regra) })
    return NextResponse.json(await salvarRegra(prisma, ctx, companyId, b.regra, b.declaracao, request))
  } catch (e) {
    if (e instanceof PreviaMudouError) return NextResponse.json({ erro: e.message, previa: e.previa }, { status: 409 })
    const s = (e as { status?: number })?.status
    if (s && s >= 400 && s < 500) return NextResponse.json({ erro: (e as Error).message }, { status: s })
    return handleApiError(e)
  }
}
