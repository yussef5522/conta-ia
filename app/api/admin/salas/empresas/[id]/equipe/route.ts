// ⭐ R164⑧ — REMOVER DA EQUIPE pela ficha da empresa (Sprint Admin v5, 11/12/2026; lei docs/admin-referencia-v5.html).
// Tira SÓ o vínculo (as duas tabelas) com rastro ADMIN_REMOVER_DA_EQUIPE — a conta continua. ≠ EXCLUIR (o machado).
// A ficha é sala do OWNER (exigirOwnerNaPagina) — a ação também.
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/db'
import { exigirOwner, autorDe, lerCorpo, responder } from '@/lib/admin/guarda'
import { removerDaEquipe } from '@/lib/admin/socorro'

const schema = z.object({ userId: z.string().min(1), motivo: z.string().trim().min(5, 'Motivo obrigatório (mínimo 5 caracteres)') })

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = await exigirOwner(req)
  if (!g.ok) return g.response
  const p = schema.safeParse(await lerCorpo(req))
  if (!p.success) return NextResponse.json({ erro: p.error.issues[0]?.message ?? 'Pedido inválido' }, { status: 400 })
  const { id } = await params
  return responder(() => removerDaEquipe(prisma, autorDe(g.dono), { userId: p.data.userId, companyId: id, motivo: p.data.motivo }))
}
