// Sprint CDB/Royalties (02/08/2026) — POST confirma a reclassificação de CDB.
// Aceita só categorias-alvo de CDB da empresa. NUNCA toca amount/date/balance.
//
// ⭐⭐ v11 R127 · 3.4 (03/12/2026) — A PORTA ÚNICA. Antes este POST gravava DIRETO no banco
// (`transaction.update` em loop, sem rastro e sem o bolso). Agora cada linha passa pela MESMA sequência
// da rota `/api/conciliacao/resolver` (`comAntesDoGesto` → `resolverLinha`, gesto CATEGORIA): grava o que
// o antigo gravava campo a campo (categoryId · status pela escada · classificationSource MANUAL) MAIS o
// rastro do gesto e o vínculo da perna com o BOLSO do CDB. A trava da venda em sweep (R125) vale aqui também.
// O preview (GET) segue igual.

import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/db'
import { getAuthContext } from '@/lib/auth/rbac'
import { handleApiError } from '@/lib/api/handle-error'
import { CDB_TARGET_CATEGORY } from '@/lib/cdb/detect'
import { reclassificarCdb } from '@/lib/cdb/reclassificar'

export const runtime = 'nodejs'
interface Params { params: Promise<{ id: string }> }

const bodySchema = z.object({
  assignments: z.array(z.object({ txId: z.string().min(1), categoryId: z.string().min(1) })).min(1).max(1000),
})

export async function POST(request: NextRequest, { params }: Params) {
  try {
    const { id: empresaId } = await params
    const ctx = await getAuthContext(request, empresaId)
    ctx.requirePermission('transaction.update')

    const body = bodySchema.parse(await request.json())

    // Categorias-alvo válidas de CDB DESTA empresa (isolamento + só CDB).
    const targetCats = await prisma.category.findMany({
      where: { companyId: empresaId, name: { in: Object.values(CDB_TARGET_CATEGORY) } },
      select: { id: true },
    })
    const r = await reclassificarCdb(prisma, ctx, empresaId, body.assignments, new Set(targetCats.map((c) => c.id)))
    return NextResponse.json(r)
  } catch (error) {
    return handleApiError(error)
  }
}
