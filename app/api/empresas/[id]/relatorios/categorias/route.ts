// Sprint 5.0.4.0a (a3) — GET Análise por Categoria (Top N).

import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getAuthContext } from '@/lib/auth/rbac'
import { handleApiError } from '@/lib/api/handle-error'
import { relatorioDeCategorias } from '@/lib/relatorios/relatorio-de-categorias'

const querySchema = z.object({
  from: z.string().date(),
  to: z.string().date(),
  tipo: z.enum(['DESPESA', 'RECEITA', 'TODOS']).default('DESPESA'),
  topN: z.coerce.number().int().min(1).max(50).default(10),
  regime: z.enum(['competencia', 'caixa']).default('competencia'),
})

interface Params {
  params: Promise<{ id: string }>
}

export const runtime = 'nodejs'

export async function GET(request: NextRequest, { params }: Params) {
  try {
    const { id: empresaId } = await params
    const ctx = await getAuthContext(request, empresaId)
    ctx.requirePermission('dre.view')

    const sp = request.nextUrl.searchParams
    // Sprint Filtro de Data Parte B: aceita ?inicio=&fim= como alias de from/to
    const raw = Object.fromEntries(sp.entries())
    if (!raw.from && raw.inicio) raw.from = raw.inicio as string
    if (!raw.to && raw.fim) raw.to = raw.fim as string
    const input = querySchema.parse(raw)

    const start = new Date(`${input.from}T00:00:00.000Z`)
    const end = new Date(`${input.to}T23:59:59.999Z`)

    // ⭐⭐⭐ R146 (08/12) + R169 (11/12): a porta única do relatório — Receita pela régua do R146,
    // Despesa = o número da DRE por construção, Todos = ENTRADAS × SAÍDAS (nunca uma soma única)
    const result = await relatorioDeCategorias(empresaId, {
      tipo: input.tipo,
      periodo: { start, end },
      regime: input.regime,
      topN: input.topN,
    })
    return NextResponse.json(result)
  } catch (error) {
    return handleApiError(error)
  }
}
