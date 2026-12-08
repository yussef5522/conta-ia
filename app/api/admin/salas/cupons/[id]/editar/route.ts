// ⭐ R141 — SALA 8: EDITAR nasce (descrição · validade · limites; o código é imutável). Rastro COUPON_UPDATED de→para.
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { exigirOwner, autorDe, lerCorpo, responder } from '@/lib/admin/guarda'
import { editarCupom, esquemaEditar } from '@/lib/coupons/sala'

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = await exigirOwner(req)
  if (!g.ok) return g.response
  const { id } = await params
  const p = esquemaEditar.safeParse(await lerCorpo(req))
  if (!p.success) return NextResponse.json({ erro: p.error.issues[0]?.message ?? 'Pedido inválido' }, { status: 400 })
  return responder(() => editarCupom(prisma, autorDe(g.dono), id, p.data))
}
