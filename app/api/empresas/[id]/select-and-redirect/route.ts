// Sprint 5.0.2.h — Route Handler que SETA cookie de empresa + redireciona.
//
// Resolve bug ERROR digest 1446651374:
//   "Cookies can only be modified in a Server Action or Route Handler"
//
// Antes (Sprint 4.0.5.b), pages /empresas/[id]/X faziam setCurrentEmpresaCookie
// + redirect direto. Next.js 15+ bloqueia cookies.set em Server Component render.
//
// Agora os pages antigos redirecionam pra ESTE route handler, que tem
// permissão pra setar cookies. Ele seta + redireciona pro destino final.

//
// ⛔⛔ CURA DE FERRO (Sprint Admin 1, 02/12/2026): gravava o cookie com QUALQUER id da URL, sem
// checar vínculo. Agora: sem sessão → /login; sem vínculo → 403 + rastro (gravado ANTES de
// responder); o cookie só nasce com `VinculoProvado` (lib/auth/vinculo-com-empresa.ts).

import { NextRequest, NextResponse } from 'next/server'
import { setCurrentEmpresaCookie } from '@/lib/auth/current-empresa-cookie'
import { provarVinculoComEmpresa } from '@/lib/auth/vinculo-com-empresa'
import { verifyToken, COOKIE_NAME } from '@/lib/auth'

interface Params {
  params: Promise<{ id: string }>
}

// Whitelist de destinos permitidos (evita open redirect)
const ALLOWED_TARGETS = new Set([
  '/pendentes',
  '/dre',
  '/categorias',
  '/regras',
  '/fornecedores',
  '/permissoes',
  '/usuarios',
  '/imports',
  '/bancos',
  '/transacoes',
])

export async function GET(request: NextRequest, { params }: Params) {
  const { id } = await params
  const url = new URL(request.url)
  const to = url.searchParams.get('to') ?? '/'

  // Anti open-redirect: só path interno + whitelist
  let target = '/'
  if (to.startsWith('/') && !to.startsWith('//')) {
    const pathOnly = to.split('?')[0]
    if (ALLOWED_TARGETS.has(pathOnly)) {
      target = to
    }
  }

  const token = request.cookies.get(COOKIE_NAME)?.value
  const payload = token ? await verifyToken(token).catch(() => null) : null
  if (!payload?.sub) {
    return NextResponse.redirect(new URL('/login', request.url))
  }

  const prova = await provarVinculoComEmpresa(payload.sub, id, {
    origem: 'select-and-redirect',
    ipAddress: request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null,
    userAgent: request.headers.get('user-agent'),
  })
  if (!prova) {
    return NextResponse.json({ erro: 'Sem acesso a essa empresa' }, { status: 403 })
  }

  await setCurrentEmpresaCookie(prova)
  return NextResponse.redirect(new URL(target, request.url))
}
