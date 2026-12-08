// ⭐ R140 — a régua é do dono: editar os dias de retry e o dia da suspensão (Sprint Admin v2, 08/12/2026).
// Versão nova com vigência + rastro de→para; nunca retroativa (a fatura copia a régua na emissão).
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/db'
import { exigirOwner, autorDe, lerCorpo, responder } from '@/lib/admin/guarda'
import { mudarRegua } from '@/lib/cobranca/regua-do-dono'

const schema = z.object({
  diasRetry: z.array(z.number().int().min(1).max(30)).min(1).max(5),
  diaSuspensao: z.number().int().min(1).max(60),
  motivo: z.string().trim().max(300).nullable().optional(),
})

export async function POST(req: NextRequest) {
  const g = await exigirOwner(req)
  if (!g.ok) return g.response
  const p = schema.safeParse(await lerCorpo(req))
  if (!p.success) return NextResponse.json({ erro: p.error.issues[0]?.message ?? 'Pedido inválido' }, { status: 400 })
  return responder(() => mudarRegua(prisma, autorDe(g.dono), p.data))
}
