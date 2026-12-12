/**
 * ⭐ R167 ① — a casa das TAXAS DO CONTRATO (lei `docs/vendas-referencia-v2.html`). POST grava a versão da
 * vigência pela porta única (`gravarTaxasDoContrato`, rastro no audit_log). Permissão = a de quem edita o
 * perfil de recebimento hoje (`transaction.update`, a mesma rota irmã `/vendas/perfil`).
 */
import { NextRequest, NextResponse } from 'next/server'
import { ZodError } from 'zod'
import { prisma } from '@/lib/db'
import { getAuthContext } from '@/lib/auth/rbac'
import { handleApiError } from '@/lib/api/handle-error'
import { taxasSchema, gravarTaxasDoContrato, lerTaxasDoContrato } from '@/lib/vendas/taxas-do-contrato'

interface Params { params: Promise<{ id: string }> }

export async function GET(request: NextRequest, { params }: Params) {
  try {
    const { id: companyId } = await params
    const ctx = await getAuthContext(request, companyId)
    ctx.requirePermission('transaction.view')
    return NextResponse.json({ versoes: await lerTaxasDoContrato(prisma, companyId) })
  } catch (e) {
    return handleApiError(e)
  }
}

export async function POST(request: NextRequest, { params }: Params) {
  try {
    const { id: companyId } = await params
    const ctx = await getAuthContext(request, companyId)
    ctx.requirePermission('transaction.update')
    const entrada = taxasSchema.parse(await request.json())
    return NextResponse.json(await gravarTaxasDoContrato(prisma, ctx, companyId, entrada, request))
  } catch (e) {
    if (e instanceof ZodError) return NextResponse.json({ erro: e.issues[0]?.message ?? 'taxa inválida' }, { status: 400 })
    return handleApiError(e)
  }
}
