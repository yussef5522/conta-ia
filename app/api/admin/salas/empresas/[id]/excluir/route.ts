// ⭐ SALA 2 — EXCLUIR empresa ÓRFÃ (Sprint Admin 2, 02/12/2026; lei R110): dupla confirmação (digitar o nome)
// + re-auth do gerenciador + rastro. A trava é o DADO (0 usuários, 0 transações, sem assinatura), não o botão.
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/db'
import { exigirOwner, autorDe, lerCorpo, responder } from '@/lib/admin/guarda'
import { excluirEmpresaOrfa, conferirExclusao } from '@/lib/admin/acoes'
import { reAuthGerenciador } from '@/lib/admin-clientes/re-auth'

const schema = z.object({
  nomeDigitado: z.string().min(1, 'Digite o nome da empresa pra confirmar'),
  motivo: z.string().trim().min(5, 'Motivo obrigatório (mínimo 5 caracteres)'),
  senhaGerenciador: z.string().min(1, 'Sua senha do painel é obrigatória'),
})

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = await exigirOwner(req)
  if (!g.ok) return g.response
  const p = schema.safeParse(await lerCorpo(req))
  if (!p.success) return NextResponse.json({ erro: p.error.issues[0]?.message ?? 'Pedido inválido' }, { status: 400 })
  const { id } = await params
  // nome errado / empresa viva respondem ANTES da re-auth (não queimam tentativa do limite)
  const previa = await conferirExclusao(prisma, { companyId: id, nomeDigitado: p.data.nomeDigitado, motivo: p.data.motivo })
  if (!previa.ok) return NextResponse.json({ erro: previa.erro }, { status: previa.status })
  const ra = await reAuthGerenciador(g.dono.id, p.data.senhaGerenciador, 'excluir-empresa')
  if (!ra.ok) return NextResponse.json({ erro: ra.code === 'RATE_LIMITED' ? 'Muitas tentativas — aguarde.' : 'Senha do painel incorreta.' }, { status: ra.code === 'RATE_LIMITED' ? 429 : 401 })
  return responder(() => excluirEmpresaOrfa(prisma, autorDe(g.dono), { companyId: id, nomeDigitado: p.data.nomeDigitado, motivo: p.data.motivo }))
}
