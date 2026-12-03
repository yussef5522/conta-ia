// ⭐ R108 — ENTRAR COMO, o lado do APP (Sprint Admin 2, 02/12/2026). Troca o link de passagem (uso único,
// 2 min) por um auth_token DO USUÁRIO com `imp` e exp = fim da sessão (30 min). O poder é o do usuário:
// nada do admin atravessa. A faixa roxa nasce do `imp` no layout do dashboard.
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { signTokenAte, COOKIE_NAME, COOKIE_OPTIONS } from '@/lib/auth'
import { resgatarEntrarComo } from '@/lib/admin/socorro'
import { CURRENT_EMPRESA_COOKIE } from '@/lib/auth/current-empresa-cookie'
import { isAdminHost } from '@/lib/middleware/subdomain'

export async function GET(req: NextRequest) {
  if (isAdminHost(req.headers.get('host'))) return new NextResponse('Not Found', { status: 404 })
  const t = req.nextUrl.searchParams.get('t') ?? ''
  const r = await resgatarEntrarComo(prisma, t)
  if (!r.ok) return new NextResponse(`Entrar como: ${r.erro}. Gere um novo link na ficha.`, { status: 410 })
  const user = await prisma.user.findUnique({ where: { id: r.userId }, select: { id: true, email: true, name: true, role: true } })
  if (!user) return new NextResponse('Entrar como: usuário não existe mais.', { status: 410 })
  const token = await signTokenAte(
    {
      sub: user.id, email: user.email, name: user.name, role: user.role,
      // a sessão de socorro VÊ o sistema; não herda pendência de troca de senha nem a pede
      mustChangePassword: false, subscriptionExpired: false,
      imp: { sid: r.sessaoId, por: r.por, ate: r.expiraEm.getTime() },
    },
    r.expiraEm,
  )
  const maxAge = Math.max(1, Math.floor((r.expiraEm.getTime() - Date.now()) / 1000))
  const res = NextResponse.redirect(new URL('/dashboard', req.url))
  res.cookies.set(COOKIE_NAME, token, { ...COOKIE_OPTIONS, maxAge })
  // a empresa da ficha (o vínculo foi PROVADO ao abrir a sessão: o usuário pertence a ela)
  res.cookies.set(CURRENT_EMPRESA_COOKIE, r.companyId, { httpOnly: true, secure: COOKIE_OPTIONS.secure, sameSite: 'lax', path: '/', maxAge })
  return res
}
