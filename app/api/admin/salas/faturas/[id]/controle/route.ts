// ⭐ SALA 5 · ⑦ a fita — ‖ pausar · ▶ retomar · cobrar agora · lembrar (Sprint Admin v2, 08/12/2026). OWNER + carimbo + rastro.
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/db'
import { exigirOwner, autorDe, lerCorpo, responder } from '@/lib/admin/guarda'
import { gatewayAsaas } from '@/lib/cobranca/gateway'
import { controlarFatura } from '@/lib/cobranca/controles'

const schema = z.object({ acao: z.enum(['PAUSAR', 'RETOMAR', 'COBRAR_AGORA', 'LEMBRAR']), motivo: z.string().trim().max(300).nullable().optional() })

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = await exigirOwner(req)
  if (!g.ok) return g.response
  const p = schema.safeParse(await lerCorpo(req))
  if (!p.success) return NextResponse.json({ erro: p.error.issues[0]?.message ?? 'Pedido inválido' }, { status: 400 })
  const { id } = await params
  return responder(() => controlarFatura(prisma, gatewayAsaas, autorDe(g.dono), { faturaId: id, ...p.data }))
}
