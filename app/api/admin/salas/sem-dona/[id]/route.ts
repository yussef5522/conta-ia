// ⭐ SALA 2 — as assinaturas SEM DONA (Sprint Admin 2, 02/12/2026; lei R111): ligar a uma empresa, ou excluir
// (excluir pede re-auth). Rastro na mesma transação; a foto do que saiu fica no rastro.
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/db'
import { exigirOwner, autorDe, lerCorpo, responder } from '@/lib/admin/guarda'
import { ligarAssinaturaSemDona, excluirAssinaturaSemDona } from '@/lib/admin/acoes'
import { reAuthGerenciador } from '@/lib/admin-clientes/re-auth'

const motivo = z.string().trim().min(5, 'Motivo obrigatório (mínimo 5 caracteres)')
const schema = z.discriminatedUnion('acao', [
  z.object({ acao: z.literal('LIGAR'), companyId: z.string().min(1), motivo }),
  z.object({ acao: z.literal('EXCLUIR'), motivo, senhaGerenciador: z.string().min(1, 'Sua senha do painel é obrigatória') }),
])

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = await exigirOwner(req)
  if (!g.ok) return g.response
  const p = schema.safeParse(await lerCorpo(req))
  if (!p.success) return NextResponse.json({ erro: p.error.issues[0]?.message ?? 'Pedido inválido' }, { status: 400 })
  const { id } = await params
  const autor = autorDe(g.dono)
  const b = p.data
  if (b.acao === 'LIGAR') return responder(() => ligarAssinaturaSemDona(prisma, autor, { subscriptionId: id, companyId: b.companyId, motivo: b.motivo }))
  const ra = await reAuthGerenciador(g.dono.id, b.senhaGerenciador, 'excluir-assinatura')
  if (!ra.ok) return NextResponse.json({ erro: ra.code === 'RATE_LIMITED' ? 'Muitas tentativas — aguarde.' : 'Senha do painel incorreta.' }, { status: ra.code === 'RATE_LIMITED' ? 429 : 401 })
  return responder(() => excluirAssinaturaSemDona(prisma, autor, { subscriptionId: id, motivo: b.motivo }))
}
