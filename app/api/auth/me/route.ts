// GET /api/auth/me — sessão atual
// DELETE /api/auth/me — exclui própria conta (autoatendimento)
//   Sprint Gestão de Conta (31/05/2026)
//   ⭐⭐ R163⑥ (Admin v4, 11/12/2026): UMA PORTA SÓ — a autoexclusão passa pela MESMA porta do machado do admin
//   (lib/admin/exclusao-lgpd: mesmo mapa, Asaas primeiro, rastro de intenção e conclusão FORA da transação).
//   Antes apagava sem rastro nenhum.

import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import bcrypt from 'bcryptjs'
import { getAuthUser, COOKIE_NAME } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { excluirUsuarioLGPD } from '@/lib/admin/exclusao-lgpd/porta'
import { origemDoPedido } from '@/lib/admin/rastro'

export async function GET(request: NextRequest) {
  const user = await getAuthUser(request)
  if (!user) {
    return NextResponse.json({ erro: 'Não autenticado' }, { status: 401 })
  }

  const dbUser = await prisma.user.findUnique({
    where: { id: user.sub },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      mustChangePassword: true,
      createdAt: true,
    },
  })

  if (!dbUser) {
    return NextResponse.json({ erro: 'Usuário não encontrado' }, { status: 404 })
  }

  return NextResponse.json({ usuario: dbUser })
}

const deleteSchema = z.object({
  currentPassword: z.string().min(1, 'Senha atual obrigatória'),
  confirmText: z
    .string()
    .refine((v) => v === 'EXCLUIR', 'Digite EXCLUIR pra confirmar'),
})

export async function DELETE(request: NextRequest) {
  const sessionUser = await getAuthUser(request)
  if (!sessionUser) {
    return NextResponse.json({ erro: 'Não autenticado' }, { status: 401 })
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ erro: 'Body JSON inválido' }, { status: 400 })
  }
  const parsed = deleteSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json(
      { erro: parsed.error.issues[0]?.message ?? 'Dados inválidos' },
      { status: 400 },
    )
  }

  // Re-auth: confirma senha atual
  const user = await prisma.user.findUnique({
    where: { id: sessionUser.sub },
    select: { id: true, email: true, password: true },
  })
  if (!user) {
    return NextResponse.json({ erro: 'Usuário não encontrado' }, { status: 404 })
  }

  const valid = await bcrypt.compare(parsed.data.currentPassword, user.password)
  if (!valid) {
    return NextResponse.json(
      { erro: 'Senha atual incorreta' },
      { status: 401 },
    )
  }

  // a porta única: Asaas primeiro → transação do mapa → rastro (gerenciadorId null = o próprio titular)
  let r: Awaited<ReturnType<typeof excluirUsuarioLGPD>>
  try {
    r = await excluirUsuarioLGPD(prisma, {
      userId: user.id,
      quem: { tipo: 'AUTOEXCLUSAO', gerenciadorId: null, origem: origemDoPedido(request) },
      motivo: 'autoexclusão pelo titular (Minha conta)',
    })
  } catch {
    console.error('[auth/me] falha inesperada na autoexclusão (detalhe omitido)')
    return NextResponse.json({ erro: 'Falha inesperada — sua conta NÃO foi excluída. Tente de novo.' }, { status: 500 })
  }
  if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: r.status })

  // Limpa cookie de auth + responde sucesso
  const response = NextResponse.json({ success: true })
  response.cookies.delete(COOKIE_NAME)
  return response
}
