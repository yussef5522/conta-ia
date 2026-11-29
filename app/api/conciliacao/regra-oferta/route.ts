// ⭐ R80 — "confirmou 2× igual → vira regra?". GET pergunta se há oferta; POST aceita.
// ⛔ A régua é re-checada no servidor no aceite (a tela não cria regra que o dado não sustenta).
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/db'
import { getAuthContext } from '@/lib/auth/rbac'
import { logAudit } from '@/lib/audit'
import { ofertaDeRegra, aceitarOfertaDeRegra } from '@/lib/conciliacao/regras-na-caixa'

const schema = z.object({ empresaId: z.string().min(1), txId: z.string().min(1), categoryId: z.string().min(1) })

export async function GET(request: NextRequest) {
  const u = new URL(request.url).searchParams
  const p = schema.safeParse({ empresaId: u.get('empresaId'), txId: u.get('txId'), categoryId: u.get('categoryId') })
  if (!p.success) return NextResponse.json({ oferta: null })
  const ctx = await getAuthContext(request, p.data.empresaId)
  if (!ctx) return NextResponse.json({ erro: 'Sessão expirada ou não autenticado' }, { status: 401 })
  const oferta = await ofertaDeRegra(prisma, p.data.empresaId, p.data.txId, p.data.categoryId).catch(() => null)
  return NextResponse.json({ oferta })
}

export async function POST(request: NextRequest) {
  const p = schema.safeParse(await request.json().catch(() => null))
  if (!p.success) return NextResponse.json({ erro: 'Pedido inválido.' }, { status: 400 })
  const ctx = await getAuthContext(request, p.data.empresaId)
  if (!ctx) return NextResponse.json({ erro: 'Sessão expirada ou não autenticado' }, { status: 401 })
  if (!ctx.permissions.some((k) => k === '*' || k === 'transaction.update')) {
    return NextResponse.json({ erro: 'Sem permissão.', permission: 'transaction.update' }, { status: 403 })
  }
  const o = await aceitarOfertaDeRegra(prisma, p.data.empresaId, p.data.txId, p.data.categoryId)
  if (!o) return NextResponse.json({ erro: 'Não há mais oferta pra esta linha (já existe regra ou o padrão não se repetiu).' }, { status: 409 })
  await logAudit(ctx, { action: 'CREATE', entityType: 'AiLearningRule', entityId: o.padrao, metadata: { gesto: 'REGRA_DA_OFERTA', categoria: o.categoria, vezes: o.vezes }, request }).catch(() => {})
  return NextResponse.json({ ok: true, regra: o })
}
