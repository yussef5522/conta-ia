// ⭐ R141 — SALA 8: pausar · reativar · desativar (lógico — os resgates ficam). Rastro COUPON_* por gravarRastro.
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/db'
import { exigirOwner, autorDe, lerCorpo, responder } from '@/lib/admin/guarda'
import { mudarStatusDoCupom } from '@/lib/coupons/sala'

const schema = z.object({ gesto: z.enum(['PAUSAR', 'REATIVAR', 'DESATIVAR']) })

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = await exigirOwner(req)
  if (!g.ok) return g.response
  const { id } = await params
  const p = schema.safeParse(await lerCorpo(req))
  if (!p.success) return NextResponse.json({ erro: 'Gesto inválido' }, { status: 400 })
  return responder(() => mudarStatusDoCupom(prisma, autorDe(g.dono), id, p.data.gesto))
}
