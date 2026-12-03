import { SignJWT, jwtVerify } from 'jose'
import { type NextRequest } from 'next/server'

export interface TokenPayload {
  sub: string
  email: string
  name: string
  role: string
  // Sprint Gestão de Conta (31/05/2026) — flag de force-change.
  // Quando true, middleware bloqueia qualquer rota != /trocar-senha
  // (e API que não seja change-password/logout). Setada pelo login
  // quando User.mustChangePassword=true. Zerada após user trocar senha.
  mustChangePassword?: boolean
  // Sprint Engine de Assinatura FATIA 1 (31/05/2026) — flag de bloqueio.
  // Quando true (subscription EXPIRED ou TRIAL com trialEndsAt passado),
  // middleware redireciona pra /assinar. Setada no login a partir do
  // status efetivo da Subscription. Stale até próximo login (aceitável
  // pro MVP — Fatia 3 webhook do gateway vai forçar refresh).
  subscriptionExpired?: boolean
  // ⭐ R108 — ENTRAR COMO (Sprint Admin 2, 02/12/2026). Presente SÓ na sessão de socorro: o token é
  // do USUÁRIO (o poder é o dele, nunca o do admin), com `sid` = sessoes_entrar_como.id, `por` = nome do
  // admin (pra faixa roxa) e `ate` = fim em ms. O exp do JWT é o mesmo `ate` (teto de 30 min).
  imp?: { sid: string; por: string; ate: number }
  // emitido em (segundos) — o jose grava sozinho; o proxy compara com users.sessoesValidasDesde
  iat?: number
  // ⭐ emitido em MILISSEGUNDOS (Sprint Admin 2): o `iat` do JWT é em segundos, e um token nascido no
  // MESMO segundo do "encerrar sessões" sobrevivia (medido na prova). A régua de revogação usa este.
  iatMs?: number
}

function getSecret(): Uint8Array {
  const secret = process.env.JWT_SECRET
  if (!secret) throw new Error('JWT_SECRET não configurado')
  return new TextEncoder().encode(secret)
}

export async function signToken(payload: TokenPayload): Promise<string> {
  return new SignJWT({ ...payload, iatMs: Date.now() })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('1d')
    .sign(getSecret())
}

/** token com fim EXATO (entrar-como: 30 min). Mesmo segredo e mesmo cookie do login comum. */
export async function signTokenAte(payload: TokenPayload, ate: Date): Promise<string> {
  return new SignJWT({ ...payload, iatMs: Date.now() })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(Math.floor(ate.getTime() / 1000))
    .sign(getSecret())
}

export async function verifyToken(token: string): Promise<TokenPayload> {
  const { payload } = await jwtVerify(token, getSecret())
  return payload as unknown as TokenPayload
}

export async function getAuthUser(request: NextRequest): Promise<TokenPayload | null> {
  const token = request.cookies.get('auth_token')?.value
  if (!token) return null
  try {
    return await verifyToken(token)
  } catch {
    return null
  }
}

export const COOKIE_NAME = 'auth_token'

// COOKIE_SECURE override: por padrão, secure=true em produção (HTTPS only).
// Quando o servidor ainda não tem SSL configurado (ex: pré-DNS/Let's Encrypt),
// definir COOKIE_SECURE=false no .env permite o cookie persistir sobre HTTP.
// Default mantém comportamento seguro: prod = secure, dev = insecure.
const cookieSecure =
  process.env.COOKIE_SECURE !== undefined
    ? process.env.COOKIE_SECURE === 'true'
    : process.env.NODE_ENV === 'production'

export const COOKIE_OPTIONS = {
  httpOnly: true,
  secure: cookieSecure,
  sameSite: 'lax' as const,
  maxAge: 60 * 60 * 24,
  path: '/',
}
