// ⭐⭐⭐ R163 — O MACHADO LGPD na Sala 2 (Sprint Admin v4, 11/12/2026; lei docs/admin-referencia-v5.html).
//   GET  → ① o ESPELHO: o que morre e o que fica, com contagens vivas (só OWNER)
//   POST → ② a CHAVE (só OWNER + re-auth + e-mail digitado + motivo) → a porta única (lib/admin/exclusao-lgpd)
// O socorro (reset · e-mail · sessões) é OPERADOR+OWNER; o machado NÃO.
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/db'
import { exigirOwner, lerCorpo } from '@/lib/admin/guarda'
import { reAuthGerenciador } from '@/lib/admin-clientes/re-auth'
import { espelhoDaExclusao, excluirUsuarioLGPD } from '@/lib/admin/exclusao-lgpd/porta'

export const dynamic = 'force-dynamic'

const schema = z.object({
  emailDigitado: z.string().trim().min(1, 'Digite o e-mail do usuário pra confirmar'),
  motivo: z.string().trim().min(5, 'Motivo obrigatório (mínimo 5 caracteres)'),
  senhaGerenciador: z.string().min(1, 'Sua senha do painel é obrigatória'),
})

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = await exigirOwner(req)
  if (!g.ok) return g.response
  const { id } = await params
  try {
    const espelho = await espelhoDaExclusao(prisma, id)
    if (!espelho) return NextResponse.json({ erro: 'Usuário não encontrado' }, { status: 404 })
    return NextResponse.json({ ok: true, espelho })
  } catch {
    console.error('[admin/exclusao] falha ao montar o espelho (detalhe omitido)')
    return NextResponse.json({ erro: 'Falha ao montar o espelho.' }, { status: 500 })
  }
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = await exigirOwner(req)
  if (!g.ok) return g.response
  const p = schema.safeParse(await lerCorpo(req))
  if (!p.success) return NextResponse.json({ erro: p.error.issues[0]?.message ?? 'Pedido inválido' }, { status: 400 })
  const { id } = await params

  const ra = await reAuthGerenciador(g.dono.id, p.data.senhaGerenciador, 'delete-user')
  if (!ra.ok) {
    return NextResponse.json(
      { erro: ra.code === 'RATE_LIMITED' ? 'Muitas tentativas — aguarde.' : 'Senha do painel incorreta.' },
      { status: ra.code === 'RATE_LIMITED' ? 429 : 401 },
    )
  }
  const alvo = await prisma.user.findUnique({ where: { id }, select: { email: true } })
  if (!alvo) return NextResponse.json({ erro: 'Usuário não encontrado' }, { status: 404 })
  if (alvo.email.trim().toLowerCase() !== p.data.emailDigitado.trim().toLowerCase()) {
    return NextResponse.json({ erro: 'O e-mail digitado não confere com o do usuário — nada foi apagado.' }, { status: 400 })
  }
  try {
    const r = await excluirUsuarioLGPD(prisma, {
      userId: id,
      quem: { tipo: 'ADMIN', gerenciadorId: g.dono.id, origem: g.dono.origem },
      motivo: p.data.motivo,
    })
    if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: r.status })
    return NextResponse.json({ ok: true, contagens: r.contagens, asaas: r.asaas })
  } catch {
    console.error('[admin/exclusao] falha inesperada (detalhe omitido)')
    return NextResponse.json({ erro: 'Falha inesperada — confira o rastro antes de repetir.' }, { status: 500 })
  }
}
