// ⭐⭐ R119 — A PÍLULA DA COLUNA DA RESPOSTA (mesa v8, 02/12/2026).
//
// ⛔ Casca fina: a gravação é a porta de sempre do "dar nome" (`darNomeAsContas`, R85/R94) — a mesma
// do `set_category` de Contas a Pagar, com rastro por conta. Só a categoria da CONTA muda; o vínculo,
// o status e a linha do banco não são tocados (o casamento, quando vier, HERDA dela).

import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/db'
import { getAuthContext } from '@/lib/auth/rbac'
import { darNomeAsContas, DarNomeError } from '@/lib/contas-pagar/dar-nome'

const schema = z.object({
  empresaId: z.string().min(1),
  contaIds: z.array(z.string().min(1)).min(1).max(50),
  categoryId: z.string().min(1),
})

export async function POST(request: NextRequest) {
  const p = schema.safeParse(await request.json().catch(() => null))
  if (!p.success) return NextResponse.json({ erro: 'Pedido inválido.' }, { status: 400 })
  const ctx = await getAuthContext(request, p.data.empresaId)
  if (!ctx) return NextResponse.json({ erro: 'Sessão expirada ou não autenticado' }, { status: 401 })
  if (!ctx.permissions.some((k) => k === '*' || k === 'transaction.update')) {
    return NextResponse.json({ erro: 'Sem permissão pra dar nome às contas.', permission: 'transaction.update' }, { status: 403 })
  }
  try {
    const r = await darNomeAsContas(prisma, ctx, { companyId: p.data.empresaId, ids: p.data.contaIds, categoryId: p.data.categoryId, via: 'mesa', request })
    return NextResponse.json({ ok: true, ...r })
  } catch (e) {
    if (e instanceof DarNomeError) return NextResponse.json({ erro: e.message, code: e.code }, { status: e.status })
    // ⛔ sem a mensagem crua (a exceção do Prisma pode carregar a URI do banco)
    console.error('[conciliacao/dar-nome] falha inesperada')
    return NextResponse.json({ erro: 'A categoria não gravou — nada foi alterado; dá pra tentar de novo.', code: 'FALHA_INESPERADA' }, { status: 500 })
  }
}
