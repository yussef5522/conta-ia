// ⭐⭐ R114 (01/12/2026) — GET /api/conciliacao/conciliadas: a vista das conciliadas da mesa.
// Casca fina sobre `lerConciliadas` (lotes de 100 com cursor, grupo inteiro, avulsa sempre,
// busca por extrato/conta/valor/nº da nota). ⚠️ A tela antiga segue lendo /historico — intocada (R87).
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/db'
import { getAuthContext } from '@/lib/auth/rbac'
import { handleApiError } from '@/lib/api/handle-error'
import { lerConciliadas, contarConciliadas, periodoPadrao, FILTROS_DAS_CONCILIADAS } from '@/lib/conciliacao/conciliadas'

const dia = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const querySchema = z.object({
  empresaId: z.string().min(1),
  de: dia.optional(),
  ate: dia.optional(),
  banco: z.string().min(1).optional(),
  busca: z.string().trim().max(120).optional(),
  filtro: z.enum(FILTROS_DAS_CONCILIADAS).optional(),
  cursor: z.string().max(200).optional(),
  /** só a contagem da porta "✓ conciliadas · N" (o topo da mesa) */
  so: z.literal('contagem').optional(),
})

export async function GET(request: NextRequest) {
  try {
    const q = querySchema.parse(Object.fromEntries(new URL(request.url).searchParams))
    const ctx = await getAuthContext(request, q.empresaId)
    ctx.requirePermission('transaction.view')

    const padrao = !q.de || !q.ate ? await periodoPadrao(prisma, q.empresaId) : null
    const de = q.de ?? padrao?.de ?? new Date().toISOString().slice(0, 10)
    const ate = q.ate ?? padrao?.ate ?? de
    const contagem = await contarConciliadas(prisma, q.empresaId, de, ate)
    if (q.so === 'contagem') return NextResponse.json({ periodo: { de, ate }, ...contagem })

    const [r, bancos] = await Promise.all([
      lerConciliadas(prisma, { companyId: q.empresaId, de, ate, bancoId: q.banco ?? null, busca: q.busca ?? null, filtro: q.filtro ?? 'todas', cursor: q.cursor ?? null }),
      prisma.bankAccount.findMany({ where: { companyId: q.empresaId }, select: { id: true, name: true }, orderBy: { name: 'asc' } }),
    ])
    return NextResponse.json({ periodo: { de, ate }, ...contagem, ...r, bancos: bancos.map((b) => ({ id: b.id, nome: b.name })) })
  } catch (error) {
    return handleApiError(error)
  }
}
