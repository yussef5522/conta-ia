/**
 * ⭐ R91 (30/11) — recorrência OFERECIDA: GET detecta (não grava nada); POST = o DONO liga.
 * Ver `lib/contas-pagar/recorrencia.ts`.
 */
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/db'
import { getAuthContext } from '@/lib/auth/rbac'
import { handleApiError } from '@/lib/api/handle-error'
import { candidatosDeRecorrencia, ligarRecorrencia, desligarRecorrencia, recorrenciasLigadas, RecorrenciaError } from '@/lib/contas-pagar/recorrencia'
import { usosDaFolha } from '@/lib/contas-pagar/folha'
import { diaEmBrasilia } from '@/lib/datas/relogio-de-brasilia'
import { mesVizinho } from '@/lib/periodo/mes-corrente'

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id: companyId } = await params
    const ctx = await getAuthContext(request, companyId)
    ctx.requirePermission('transaction.view')
    // ⭐ R155 (10/12) — detectados COM PROVA + as ligadas (desligar existe) + a folha com NÚMERO
    const mes = diaEmBrasilia().slice(0, 7)
    const [candidatos, ligadas, folha] = await Promise.all([
      candidatosDeRecorrencia(prisma, companyId, new Date()),
      recorrenciasLigadas(prisma, companyId),
      usosDaFolha(prisma, companyId, [mes, mesVizinho(mes, -1)]),
    ])
    return NextResponse.json({ candidatos, certeiros: candidatos.filter((c) => c.certeiro).length, ligadas, folha })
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
    const corpo = await request.json()
    // ⭐ R155② — desligar é o mesmo balcão (o DONO desliga; as contas já geradas ficam)
    if (corpo && corpo.acao === 'desligar') {
      const d = z.object({ acao: z.literal('desligar'), scheduleId: z.string().min(1) }).parse(corpo)
      return NextResponse.json(await desligarRecorrencia(prisma, ctx, { companyId, scheduleId: d.scheduleId }))
    }
    const b = schema.parse(corpo)
    return NextResponse.json(await ligarRecorrencia(prisma, ctx, { companyId, ...b, hoje: new Date() }))
  } catch (error) {
    if (error instanceof RecorrenciaError) return NextResponse.json({ erro: error.message, code: error.code }, { status: 422 })
    return handleApiError(error)
  }
}
