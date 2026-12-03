// ⭐⭐ R120 (03/12, lei v9) — o gesto ENSINA: a mesa chama esta rota logo depois de gravar uma resposta
// com categoria (CATEGORIA / RECEBIMENTO_VENDA / AVULSA_CONFIRMADA) e a regra nasce de UMA confirmação.
// ⛔ A régua velha (2× igual → oferta → clique) morreu: na profit ela nunca disparou.
// ⛔ Esta rota NÃO concilia nada — só registra o aprendizado (com rastro). A linha foi gravada antes,
// pela porta única `/api/conciliacao/resolver`. O palpite que a regra gera nunca confirma sozinho.
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/db'
import { getAuthContext } from '@/lib/auth/rbac'
import { logAudit } from '@/lib/audit'
import { aprenderDoGesto } from '@/lib/conciliacao/regras-na-caixa'

const schema = z.object({ empresaId: z.string().min(1), txId: z.string().min(1), categoryId: z.string().min(1) })

export async function POST(request: NextRequest) {
  const p = schema.safeParse(await request.json().catch(() => null))
  if (!p.success) return NextResponse.json({ erro: 'Pedido inválido.' }, { status: 400 })
  const ctx = await getAuthContext(request, p.data.empresaId)
  if (!ctx) return NextResponse.json({ erro: 'Sessão expirada ou não autenticado' }, { status: 401 })
  if (!ctx.permissions.some((k) => k === '*' || k === 'transaction.update')) {
    return NextResponse.json({ erro: 'Sem permissão.', permission: 'transaction.update' }, { status: 403 })
  }
  const regra = await aprenderDoGesto(prisma, p.data.empresaId, p.data.txId, p.data.categoryId)
  if (!regra) return NextResponse.json({ ok: true, regra: null })
  if (regra.nasceu) {
    await logAudit(ctx, {
      action: 'CREATE', entityType: 'AiLearningRule', entityId: regra.regraId,
      metadata: { gesto: 'REGRA_DO_GESTO', tipo: regra.tipo, categoria: regra.categoria, txId: p.data.txId },
      request,
    }).catch(() => {})
  }
  return NextResponse.json({ ok: true, regra })
}
