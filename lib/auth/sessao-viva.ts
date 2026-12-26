// ⭐⭐ R108 — ENCERRAR SESSÕES SEM ESPERAR O TOKEN DE 24h MORRER (Sprint Admin 2, 02/12/2026).
//
// Lei docs/admin-referencia-v5.html: "Destravar: encerrar sessões do usuário (mata o auth_token de 24h
// esperar)". O auth_token é um JWT sem estado; a revogação vira um INSTANTE no usuário
// (`users.sessoesValidasDesde`): todo token emitido antes dele morre no proxy.
//
// Também é aqui que a sessão de ENTRAR COMO morre quando o admin sai (ou encerra): token com `imp`
// cuja linha em sessoes_entrar_como está encerrada é token morto, mesmo com exp no futuro.
//
// Cache de 30s por usuário (mesma régua do relógio). A ação do admin esquece o cache na hora (mesmo
// processo). Banco fora → `null` (não sei) e o proxy deixa passar: nunca derruba sessão no escuro.

import type { PrismaClient } from '@prisma/client'
import { prisma as defaultPrisma } from '@/lib/db'

const TTL_MS = 30_000
const cacheUsuario = new Map<string, { ate: number; desde: Date | null }>()
const cacheImp = new Map<string, { ate: number; viva: boolean }>()

export function esquecerCacheDaSessao(): void {
  cacheUsuario.clear()
  cacheImp.clear()
}

/**
 * A régua pura: token emitido ANTES do instante de revogação está morto. Precisão de MILISSEGUNDO
 * (`iatMs`); token antigo, sem `iatMs`, conta como emitido no INÍCIO do seu segundo (`iat`×1000) — no
 * empate, morre (encerrar sessões é ação de segurança: na dúvida, derruba).
 */
export function tokenRevogado(t: { iat?: number; iatMs?: number }, sessoesValidasDesde: Date | null): boolean {
  if (!sessoesValidasDesde) return false
  const emitido = typeof t.iatMs === 'number' ? t.iatMs : typeof t.iat === 'number' ? t.iat * 1000 : null
  // sem data de emissão não há como provar que nasceu depois: morto
  if (emitido === null) return true
  // ⭐ (25/12, v4 · parte 4 · D) `<=`: o EMPATE morre, como o comentário sempre prometeu (era `<` — o token do mesmo ms do reset passava)
  return emitido <= sessoesValidasDesde.getTime()
}

export async function sessaoMorta(
  p: { userId: string; iat?: number; iatMs?: number; impSid?: string | null },
  db: PrismaClient = defaultPrisma,
  agora: Date = new Date(),
): Promise<boolean | null> {
  const t = agora.getTime()
  try {
    let u = cacheUsuario.get(p.userId)
    if (!u || u.ate <= t) {
      const linha = await db.user.findUnique({ where: { id: p.userId }, select: { sessoesValidasDesde: true } })
      // usuário que não existe mais: sessão morta
      if (!linha) return true
      u = { ate: t + TTL_MS, desde: linha.sessoesValidasDesde }
      if (cacheUsuario.size > 5000) cacheUsuario.clear()
      cacheUsuario.set(p.userId, u)
    }
    if (tokenRevogado({ iat: p.iat, iatMs: p.iatMs }, u.desde)) return true
    if (p.impSid) {
      let i = cacheImp.get(p.impSid)
      if (!i || i.ate <= t) {
        const s = await db.sessaoEntrarComo.findUnique({ where: { id: p.impSid }, select: { encerradaEm: true, expiraEm: true } })
        i = { ate: t + TTL_MS, viva: !!s && !s.encerradaEm && s.expiraEm > agora }
        cacheImp.set(p.impSid, i)
      }
      if (!i.viva) return true
    }
    return false
  } catch {
    console.error('[sessao-viva] falha ao ler a revogação ao vivo — o pedido segue (nunca derruba no escuro)')
    return null
  }
}
