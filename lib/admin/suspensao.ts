// ⭐⭐ R110 — SUSPENSÃO = SÓ-LEITURA (Sprint Admin 2, 02/12/2026; lei docs/admin-referencia-v5.html, pino P13).
//
// "Inadimplente/vencido vira SÓ-LEITURA com aviso na tela do cliente — dado intocado, volta ao pagar."
// Aqui mora a SUSPENSÃO MANUAL (o botão da ficha). O proxy pergunta, a cada pedido de ESCRITA na API:
// a empresa em escopo está suspensa? Se sim → 403 EMPRESA_SUSPENSA. Leitura (GET/HEAD) passa sempre.
//
// ESCOPO (a empresa de quem o pedido fala):
//   1. o id no caminho `/api/empresas/<id>/…`;
//   2. o cookie de empresa atual (`current_empresa_id`, só gravado com VinculoProvado);
//   3. e, se o usuário só tem empresas suspensas, qualquer escrita dele (não há pra onde escapar).
// ⚠️ Lacuna declarada: rota que recebe companyId SÓ no corpo, com o cookie apontando pra OUTRA empresa
// viva do mesmo usuário, não é vista aqui (o proxy não lê corpo). Usuário de 1 empresa (todos hoje) é
// coberto pelo item 3.
//
// Cache de 30s por empresa (o mesmo do relógio); a ação do admin esquece na hora (mesmo processo).

import type { PrismaClient } from '@prisma/client'
import { prisma as defaultPrisma } from '@/lib/db'
import { empresasDoUsuario } from '@/lib/subscription/por-empresa'

const TTL_MS = 30_000
const cacheEmpresa = new Map<string, { ate: number; suspensa: boolean }>()
const cacheUsuario = new Map<string, { ate: number; empresas: string[] }>()

export function esquecerCacheDaSuspensao(): void {
  cacheEmpresa.clear()
  cacheUsuario.clear()
}

/** escrita que NUNCA é barrada (sair, trocar a própria senha, ler o próprio estado, telemetria de erro) */
export const ESCRITA_SEMPRE_LIVRE = [
  '/api/auth/logout',
  '/api/auth/me',
  '/api/entrar-como/sair',
  '/api/client-error-report',
  '/api/empresas/select-and-redirect', // trocar de empresa é LEITURA de contexto
  '/api/assinatura', // ⭐ R137 — a empresa suspensa PAGA por aqui (Pix agora · cartão): a volta não pode estar trancada
]

const METODOS_DE_LEITURA = new Set(['GET', 'HEAD', 'OPTIONS'])

export function ehEscrita(metodo: string): boolean {
  return !METODOS_DE_LEITURA.has(metodo.toUpperCase())
}

export function empresaDoCaminho(pathname: string): string | null {
  const m = pathname.match(/^\/api\/empresas\/([^/]+)\//)
  if (!m) return null
  const id = m[1]
  return id === 'atual' || id === 'select-and-redirect' ? null : id
}

async function suspensa(companyId: string, db: PrismaClient, t: number): Promise<boolean> {
  const c = cacheEmpresa.get(companyId)
  if (c && c.ate > t) return c.suspensa
  const e = await db.company.findUnique({ where: { id: companyId }, select: { suspensaEm: true } })
  const v = !!e?.suspensaEm
  if (cacheEmpresa.size > 5000) cacheEmpresa.clear()
  cacheEmpresa.set(companyId, { ate: t + TTL_MS, suspensa: v })
  return v
}

/**
 * Este pedido de ESCRITA cai numa empresa suspensa? Devolve o id dela, `null` (livre), ou `undefined`
 * (não consegui saber — banco fora: o proxy deixa passar, como o relógio; nunca bloqueia no escuro).
 */
export async function escritaEmEmpresaSuspensa(
  p: { userId: string; pathname: string; metodo: string; empresaDoCookie: string | null },
  db: PrismaClient = defaultPrisma,
  agora: Date = new Date(),
): Promise<string | null | undefined> {
  if (!ehEscrita(p.metodo)) return null
  if (!p.pathname.startsWith('/api/')) return null
  if (ESCRITA_SEMPRE_LIVRE.some((x) => p.pathname === x || p.pathname.startsWith(x + '/'))) return null
  const t = agora.getTime()
  try {
    const doCaminho = empresaDoCaminho(p.pathname)
    for (const id of [doCaminho, p.empresaDoCookie]) {
      if (id && (await suspensa(id, db, t))) return id
    }
    let u = cacheUsuario.get(p.userId)
    if (!u || u.ate <= t) {
      u = { ate: t + TTL_MS, empresas: await empresasDoUsuario(p.userId, db) }
      if (cacheUsuario.size > 5000) cacheUsuario.clear()
      cacheUsuario.set(p.userId, u)
    }
    if (u.empresas.length === 0) return null
    for (const id of u.empresas) if (!(await suspensa(id, db, t))) return null
    return u.empresas[0]
  } catch {
    console.error('[suspensao] falha ao ler a suspensão ao vivo — o pedido segue (nunca bloqueia no escuro)')
    return undefined
  }
}

/** a empresa (do cookie, ou a única do usuário) está suspensa? — pro aviso na tela do cliente */
export async function avisoDeSuspensao(
  userId: string, empresaDoCookie: string | null, db: PrismaClient = defaultPrisma,
): Promise<{ companyId: string; desde: Date } | null> {
  try {
    const ids = empresaDoCookie ? [empresaDoCookie] : await empresasDoUsuario(userId, db)
    if (ids.length === 0) return null
    const e = await db.company.findFirst({
      where: { id: { in: ids }, suspensaEm: { not: null } },
      select: { id: true, suspensaEm: true },
    })
    return e ? { companyId: e.id, desde: e.suspensaEm! } : null
  } catch {
    return null
  }
}
