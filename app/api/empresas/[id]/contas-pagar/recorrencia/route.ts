/**
 * ⭐ R91 (30/11) — recorrência OFERECIDA: GET detecta (não grava nada); POST = o DONO liga.
 * Ver `lib/contas-pagar/recorrencia.ts`.
 */
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/db'
import { getAuthContext } from '@/lib/auth/rbac'
import { handleApiError } from '@/lib/api/handle-error'
import { candidatosDeRecorrencia, ligarRecorrencia, RecorrenciaError } from '@/lib/contas-pagar/recorrencia'

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id: companyId } = await params
    const ctx = await getAuthContext(request, companyId)
    ctx.requirePermission('transaction.view')
    const candidatos = await candidatosDeRecorrencia(prisma, companyId, new Date())
    return NextResponse.json({ candidatos, certeiros: candidatos.filter((c) => c.certeiro).length })
  } catch (error) {
    return handleApiError(error)
  }
}

const schema = z.object({ supplierId: z.string().min(1), valor: z.number().positive(), dia: z.number().int().min(1).max(28), categoryId: z.string().nullable(), aproximado: z.boolean() })

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id: companyId } = await params
    const ctx = await getAuthContext(request, companyId)
    ctx.requirePermission('transaction.create')
    const b = schema.parse(await request.json())
    return NextResponse.json(await ligarRecorrencia(prisma, ctx, { companyId, ...b, hoje: new Date() }))
  } catch (error) {
    if (error instanceof RecorrenciaError) return NextResponse.json({ erro: error.message, code: error.code }, { status: 422 })
    return handleApiError(error)
  }
}
