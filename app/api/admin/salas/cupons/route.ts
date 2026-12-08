// ⭐ R141 — SALA 8: criar cupom (Sprint Admin v3, 08/12/2026). Guarda OWNER + rastro COUPON_CREATED por gravarRastro.
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { exigirOwner, autorDe, lerCorpo, responder } from '@/lib/admin/guarda'
import { criarCupom, esquemaCriar } from '@/lib/coupons/sala'

export async function POST(req: NextRequest) {
  const g = await exigirOwner(req)
  if (!g.ok) return g.response
  const p = esquemaCriar.safeParse(await lerCorpo(req))
  if (!p.success) return NextResponse.json({ erro: p.error.issues[0]?.message ?? 'Pedido inválido' }, { status: 400 })
  return responder(() => criarCupom(prisma, autorDe(g.dono), p.data))
}
