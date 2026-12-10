/**
 * ⭐ R91 (30/11) — a FOLHA em lote: `previa` (repete o mês anterior ou lê a lista colada) e `lancar`
 * (N contas de uma vez, cada uma ligada ao funcionário). Ver `lib/contas-pagar/folha.ts`.
 */
import { MEIOS } from '@/lib/contas-pagar/meio'
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/db'
import { getAuthContext } from '@/lib/auth/rbac'
import { handleApiError } from '@/lib/api/handle-error'
import { previaDaFolha, lancarFolha, FolhaError } from '@/lib/contas-pagar/folha'

const mes = z.string().regex(/^\d{4}-\d{2}$/)
// ⚠️ UM ramo por `acao` (o zod recusa discriminador repetido no build): a fonte da prévia mora dentro
const schema = z.discriminatedUnion('acao', [
  z.object({
    acao: z.literal('previa'), fonte: z.enum(['mes-anterior', 'lista']), categoryId: z.string().min(1), vencimento: z.coerce.date(),
    mesAnterior: mes.optional(), texto: z.string().max(20_000).optional(),
  }),
  z.object({ acao: z.literal('lancar'), categoryId: z.string().min(1), mes, vencimento: z.coerce.date(), itens: z.array(z.object({ nome: z.string().trim().min(1).max(120), valor: z.number().positive() })).min(1).max(300), meio: z.enum(MEIOS).nullable().optional() }),
])

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id: companyId } = await params
    const ctx = await getAuthContext(request, companyId)
    const b = schema.parse(await request.json())
    if (b.acao === 'previa') {
      ctx.requirePermission('transaction.view')
      if (b.fonte === 'lista' ? !b.texto?.trim() : !b.mesAnterior) {
        return NextResponse.json({ erro: 'A prévia pede a lista colada ou o mês anterior.', code: 'FOLHA_VAZIA' }, { status: 422 })
      }
      return NextResponse.json(await previaDaFolha(prisma, companyId, b.fonte === 'lista'
        ? { fonte: 'lista', texto: b.texto ?? '', categoryId: b.categoryId, vencimento: b.vencimento }
        : { fonte: 'mes-anterior', mesAnterior: b.mesAnterior ?? '', categoryId: b.categoryId, vencimento: b.vencimento }))
    }
    ctx.requirePermission('transaction.create')
    return NextResponse.json(await lancarFolha(prisma, ctx, { companyId, categoryId: b.categoryId, vencimento: b.vencimento, mes: b.mes, itens: b.itens, meio: b.meio ?? null }))
  } catch (error) {
    if (error instanceof FolhaError) return NextResponse.json({ erro: error.message, code: error.code }, { status: 422 })
    return handleApiError(error)
  }
}
