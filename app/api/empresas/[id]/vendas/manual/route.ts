// ⭐ R143 ⑫ (08/12) — lançar (POST) e excluir (DELETE ?id=) venda à mão, com rastro.
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { getAuthContext } from '@/lib/auth/rbac'
import { handleApiError } from '@/lib/api/handle-error'
import { vendaManualSchema, lancarVendaManual, excluirVendaManual } from '@/lib/vendas/venda-manual'

interface Params { params: Promise<{ id: string }> }

const comStatus = (e: unknown) => {
  const s = (e as { status?: number })?.status
  return s && s >= 400 && s < 500 ? NextResponse.json({ erro: (e as Error).message }, { status: s }) : null
}

export async function POST(request: NextRequest, { params }: Params) {
  try {
    const { id: companyId } = await params
    const ctx = await getAuthContext(request, companyId)
    ctx.requirePermission('transaction.create')
    const body = vendaManualSchema.parse(await request.json())
    const v = await lancarVendaManual(prisma, ctx, companyId, body, request)
    return NextResponse.json({ id: v.id }, { status: 201 })
  } catch (e) {
    return comStatus(e) ?? handleApiError(e)
  }
}

export async function DELETE(request: NextRequest, { params }: Params) {
  try {
    const { id: companyId } = await params
    const ctx = await getAuthContext(request, companyId)
    ctx.requirePermission('transaction.delete')
    const id = request.nextUrl.searchParams.get('id') ?? ''
    if (!id) return NextResponse.json({ erro: 'informe ?id=' }, { status: 400 })
    return NextResponse.json(await excluirVendaManual(prisma, ctx, companyId, id, request))
  } catch (e) {
    return comStatus(e) ?? handleApiError(e)
  }
}
