// ⭐⭐ R123 (03/12, lei v10) — o 2º nível da oferta "APRENDER": a FAMÍLIA (operação + conta + direção →
// categoria). Só no CLIQUE do dono. ⛔ Esta rota não concilia nada: a regra só gera palpite MÉDIA que
// entra na PRÉVIA do lote (R122) — família nunca confirma sozinha. ⛔ Nunca por valor.
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/db'
import { getAuthContext } from '@/lib/auth/rbac'
import { logAudit } from '@/lib/audit'
import { aprenderAFamilia } from '@/lib/conciliacao/regras-na-caixa'

const schema = z.object({ empresaId: z.string().min(1), txId: z.string().min(1), categoryId: z.string().min(1) })

export async function POST(request: NextRequest) {
  const p = schema.safeParse(await request.json().catch(() => null))
  if (!p.success) return NextResponse.json({ erro: 'Pedido inválido.' }, { status: 400 })
  const ctx = await getAuthContext(request, p.data.empresaId)
  if (!ctx) return NextResponse.json({ erro: 'Sessão expirada ou não autenticado' }, { status: 401 })
  if (!ctx.permissions.some((k) => k === '*' || k === 'transaction.update')) {
    return NextResponse.json({ erro: 'Sem permissão.', permission: 'transaction.update' }, { status: 403 })
  }
  const familia = await aprenderAFamilia(prisma, p.data.empresaId, p.data.txId, p.data.categoryId)
  if (!familia) return NextResponse.json({ erro: 'Esta linha não tem cara de família (ou é a própria empresa).' }, { status: 409 })
  await logAudit(ctx, {
    action: 'CREATE', entityType: 'AiLearningRule', entityId: familia.regraId,
    metadata: { gesto: 'REGRA_DA_FAMILIA', prefixo: familia.prefixo, categoria: familia.categoria, nasceu: familia.nasceu, txId: p.data.txId },
    request,
  }).catch(() => {})
  return NextResponse.json({ ok: true, familia })
}
