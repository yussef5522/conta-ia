// ⭐ SALA 3 — as 4 ferramentas do SOCORRO (Sprint Admin 2, 02/12/2026; lei R108, pino P11).
// R162② (Admin v4, 11/12): RESET · TROCAR EMAIL · ENCERRAR SESSÕES são de OPERADOR e OWNER (a lista de usuários
// da Sala 2 chama esta MESMA rota — a tela antiga permitia, nada regride). ENTRAR COMO continua só OWNER.
// ENTRAR COMO · RESET (senha de uso único) · TROCAR EMAIL (re-auth + aviso ao antigo) · ENCERRAR SESSÕES.
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/db'
import { exigirOwner, exigirGerenciador, autorDe, lerCorpo, responder } from '@/lib/admin/guarda'
import { abrirEntrarComo, resetUsoUnico, trocarEmail, encerrarSessoes } from '@/lib/admin/socorro'
import { reAuthGerenciador } from '@/lib/admin-clientes/re-auth'
import { sendEmail } from '@/lib/email/send'

const motivo = z.string().trim().min(5, 'Motivo obrigatório (mínimo 5 caracteres)')
const schema = z.discriminatedUnion('acao', [
  z.object({ acao: z.literal('ENTRAR_COMO'), companyId: z.string().min(1), motivo }),
  z.object({ acao: z.literal('RESET'), identidadeConferida: motivo, senhaGerenciador: z.string().min(1, 'Sua senha do painel é obrigatória') }),
  z.object({ acao: z.literal('TROCAR_EMAIL'), emailNovo: z.string().email('Email inválido'), motivo, senhaGerenciador: z.string().min(1, 'Sua senha do painel é obrigatória') }),
  z.object({ acao: z.literal('ENCERRAR_SESSOES'), motivo }),
])

/** o endereço do APP (não o do admin): env, senão o host do admin sem o "admin." */
function urlDoApp(req: NextRequest): string {
  if (process.env.NEXT_PUBLIC_APP_URL) return process.env.NEXT_PUBLIC_APP_URL.replace(/\/$/, '')
  const host = (req.headers.get('host') ?? '').replace(/^admin\./, '')
  return `${host.startsWith('localhost') ? 'http' : 'https'}://${host}`
}

const escapar = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const corpo = await lerCorpo(req)
  const ehEntrarComo = (corpo as { acao?: unknown } | null)?.acao === 'ENTRAR_COMO'
  // a guarda decide pelo PAPEL antes de qualquer validação: ENTRAR_COMO só OWNER; o resto, OPERADOR ou OWNER
  const g = ehEntrarComo ? await exigirOwner(req) : await exigirGerenciador(req)
  if (!g.ok) return g.response
  const p = schema.safeParse(corpo)
  if (!p.success) return NextResponse.json({ erro: p.error.issues[0]?.message ?? 'Pedido inválido' }, { status: 400 })
  const { id: userId } = await params
  const autor = autorDe(g.dono)
  const b = p.data

  if (b.acao === 'ENTRAR_COMO') {
    return responder(async () => {
      const r = await abrirEntrarComo(prisma, autor, { userId, companyId: b.companyId, motivo: b.motivo })
      if (!r.ok) return r
      // o link de passagem vale 2 min e uma vez; o token cru só existe nesta resposta
      return { ok: true as const, link: `${urlDoApp(req)}/api/entrar-como/resgatar?t=${r.token}`, expiraEm: r.expiraEm }
    })
  }
  if (b.acao === 'ENCERRAR_SESSOES') return responder(() => encerrarSessoes(prisma, autor, { userId, motivo: b.motivo }))

  const ra = await reAuthGerenciador(g.dono.id, b.senhaGerenciador, b.acao === 'RESET' ? 'reset-password' : 'change-email')
  if (!ra.ok) return NextResponse.json({ erro: ra.code === 'RATE_LIMITED' ? 'Muitas tentativas — aguarde.' : 'Senha do painel incorreta.' }, { status: ra.code === 'RATE_LIMITED' ? 429 : 401 })

  if (b.acao === 'RESET') {
    return responder(async () => {
      const r = await resetUsoUnico(prisma, autor, { userId, identidadeConferida: b.identidadeConferida })
      if (!r.ok) return r
      // ⚠️ mostrada UMA vez, nesta resposta — não fica no banco (só o hash) nem no rastro
      return { ok: true as const, senhaTemporaria: r.senhaTemporaria, email: r.email, nome: r.nome }
    })
  }

  return responder(async () => {
    const r = await trocarEmail(prisma, autor, { userId, emailNovo: b.emailNovo, motivo: b.motivo })
    if (!r.ok) return r
    // aviso ao email ANTIGO (R108) — depois do commit; falha de envio é DECLARADA, nunca escondida
    const aviso = await sendEmail({
      to: r.emailAntigo,
      subject: 'CAIXAOS — o email da sua conta foi trocado',
      type: 'admin-trocar-email-aviso',
      userId,
      html: `<p>Olá, ${escapar(r.nome)}.</p><p>A pedido do suporte, o email de acesso da sua conta CAIXAOS foi trocado para <b>${escapar(r.emailNovo)}</b>.</p><p>Se você não pediu isso, responda este email agora.</p>`,
    }).catch(() => ({ success: false as const, skipped: false }))
    // ⛔ "skipped" (sem RESEND_API_KEY) NÃO é "enviado" — nenhum rótulo promete mais do que entrega
    const avisoAoAntigo = aviso.success && !('skipped' in aviso && aviso.skipped)
      ? 'enviado'
      : 'skipped' in aviso && aviso.skipped
        ? 'NÃO enviado (email desligado neste ambiente — avise por outro canal)'
        : 'NÃO enviado (o email não saiu — avise por outro canal)'
    return { ok: true as const, emailNovo: r.emailNovo, avisoAoAntigo }
  })
}
