// ⭐ R71/R75 (28/11) — a fila viva do fluxo de caixa se RESOLVE AQUI, sem sair da tela.
// Cada resposta passa pela porta dona dela:
//   · CATEGORIA → `classifyWithLearning` (a mesma do "classificar com aprendizado") + a regra
//     aprendida banco + descrição (`CONTA_DESCRICAO`), que vira o palpite da próxima vez;
//   · TRANSFERENCIA_MINHA → `marcarAguardandoPar` (a porta do import: pendingTransfer);
//   · RENOVACAO → o destino da diferença do par (R67) em `fluxo_renovacao_destino`.
// (A PARCELA não passa aqui: a tela chama a rota da parcela, a porta única do empréstimo.)
// ⛔ Nada se resolve sozinho: esta rota só escreve o que o dono clicou.

import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/db'
import { getAuthContext } from '@/lib/auth/rbac'
import { handleApiError } from '@/lib/api/handle-error'
import { resolverDaFila } from '@/lib/fluxo-caixa/resolver-fila'

interface Params { params: Promise<{ id: string }> }

const schema = z.discriminatedUnion('acao', [
  z.object({ acao: z.literal('CATEGORIA'), txIds: z.array(z.string().cuid()).min(1).max(50), categoryId: z.string().cuid() }),
  z.object({ acao: z.literal('TRANSFERENCIA_MINHA'), txIds: z.array(z.string().cuid()).min(1).max(50) }),
  z.object({
    acao: z.literal('RENOVACAO'), creditoId: z.string().cuid(), debitoId: z.string().cuid(),
    destino: z.enum(['DIVIDA_NOVA', 'JUROS_TARIFA', 'OUTRA']), texto: z.string().max(300).optional(),
  }),
])

export async function POST(request: NextRequest, { params }: Params) {
  try {
    const { id: companyId } = await params
    const ctx = await getAuthContext(request, companyId)
    ctx.requirePermission('transaction.update')
    const input = schema.parse(await request.json())
    const r = await resolverDaFila(prisma, ctx, input, request)
    return NextResponse.json(r)
  } catch (e) {
    return handleApiError(e)
  }
}
