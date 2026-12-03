// ⭐ R108 — sair do ENTRAR COMO (o botão da faixa roxa). Encerra a sessão (rastro IMPERSONATE_FIM com a
// duração real) e apaga o cookie: o navegador volta a não ter sessão no app.
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { verifyToken, COOKIE_NAME } from '@/lib/auth'
import { encerrarEntrarComo } from '@/lib/admin/socorro'
import { CURRENT_EMPRESA_COOKIE } from '@/lib/auth/current-empresa-cookie'

export async function POST(req: NextRequest) {
  const token = req.cookies.get(COOKIE_NAME)?.value
  let sid: string | null = null
  if (token) {
    try {
      sid = (await verifyToken(token)).imp?.sid ?? null
    } catch {
      sid = null
    }
  }
  if (!sid) return NextResponse.json({ erro: 'Não há sessão de entrar-como aberta.' }, { status: 400 })
  await encerrarEntrarComo(prisma, sid, 'SAIU')
  const res = NextResponse.json({ ok: true })
  res.cookies.delete(COOKIE_NAME)
  res.cookies.delete(CURRENT_EMPRESA_COOKIE)
  return res
}
