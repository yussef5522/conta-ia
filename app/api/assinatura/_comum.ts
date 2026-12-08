// ⭐ R134 · R137 — o comum das rotas do cliente: sessão + empresa do cookie → o estado da cobrança (com `podeAgir`).
import type { NextRequest } from 'next/server'
import { getAuthUser } from '@/lib/auth'
import { CURRENT_EMPRESA_COOKIE } from '@/lib/auth/current-empresa-cookie'
import { prisma } from '@/lib/db'
import { lerCobrancaDoCliente } from '@/lib/cobranca/cliente'

export async function cobrancaDoPedido(req: NextRequest) {
  const user = await getAuthUser(req)
  if (!user) return { user: null, cobranca: null }
  return { user, cobranca: await lerCobrancaDoCliente(user.sub, req.cookies.get(CURRENT_EMPRESA_COOKIE)?.value ?? null, prisma) }
}

export function ipDoPedido(req: NextRequest): string {
  return req.headers.get('x-forwarded-for')?.split(',')[0].trim() ?? req.headers.get('x-real-ip') ?? '127.0.0.1'
}
