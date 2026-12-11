// ⭐⭐ R111 — O RELÓGIO DA ASSINATURA ANDA SOZINHO (Sprint Admin 1, 02/12/2026).
//
// Lei: docs/admin-referencia-v5.html (pino P14): "Cron diário: TRIAL vencido → EXPIRED (os 3 fantasmas de
// hoje morrem) · Bloqueio NÃO espera re-login (hoje o flag vive no JWT de 24h) · A assinatura é DA
// EMPRESA."
//
// DUAS PEÇAS, cada uma com uma porta:
//
//   1. `expirarTrialsVencidos` — o cron (scripts/cron-trial.ts). Torna VERDADE NO BANCO o que hoje só
//      existia na leitura (`computeEffectiveStatus` calculava EXPIRED "lazy" e nunca gravava). Só toca
//      `status = 'TRIAL'` com `trialEndsAt` declarado e vencido: GRANTED, ACTIVE, PAST_DUE, CANCELED
//      e TRIAL sem data NUNCA entram (o WHERE é a trava, não um if). Idempotente: a 2ª rodada acha 0.
//      Cada expiração grava rastro de plataforma NA MESMA transação (R109: rastro antes de responder).
//
//   2. `assinaturaBloqueadaAgora` — o que o proxy pergunta a cada pedido: a assinatura que vale pra
//      este usuário (`assinaturaEfetiva` — a DA EMPRESA) está EXPIRADA agora? Lê o banco (cache de
//      30s por usuário), então a cortesia dada agora LIBERA e o trial vencido agora BLOQUEIA sem
//      esperar o JWT de 24h. Banco fora → `null` (não sei) e o proxy volta ao flag do JWT.
//
// ⚠️ "Bloqueado" aqui é EXATAMENTE a régua do login (`effectiveStatus === 'EXPIRED'`): mesma função,
// mesmo resultado — só muda QUANDO se pergunta. PAST_DUE → suspensão suave é R110 (sprint 4).

import type { PrismaClient } from '@prisma/client'
import { prisma as defaultPrisma } from '@/lib/db'
import { assinaturaEfetiva } from './por-empresa'
import { computeEffectiveStatus } from './access'

export const ACAO_TRIAL_EXPIRADO = 'SUBSCRIPTION_TRIAL_EXPIRADO'

export interface TrialExpirado {
  subscriptionId: string
  companyId: string | null
  userId: string
  trialEndsAt: Date
}

export async function expirarTrialsVencidos(
  db: PrismaClient = defaultPrisma,
  agora: Date = new Date(),
  opcoes: { simular?: boolean; somenteIds?: string[] } = {},
): Promise<TrialExpirado[]> {
  const vencidos = await db.subscription.findMany({
    where: {
      status: 'TRIAL',
      trialEndsAt: { not: null, lte: agora },
      // escopo opcional (teste em banco compartilhado) — só ESTREITA, nunca alarga a trava
      ...(opcoes.somenteIds ? { id: { in: opcoes.somenteIds } } : {}),
    },
    select: { id: true, companyId: true, userId: true, trialEndsAt: true },
    orderBy: { trialEndsAt: 'asc' },
  })
  const out: TrialExpirado[] = []
  for (const s of vencidos) {
    const item = { subscriptionId: s.id, companyId: s.companyId, userId: s.userId, trialEndsAt: s.trialEndsAt! }
    if (opcoes.simular) {
      out.push(item)
      continue
    }
    const feito = await db.$transaction(async (tx) => {
      // ⛔ o WHERE repete a condição: se alguém deu cortesia entre a leitura e aqui, não expira
      const r = await tx.subscription.updateMany({
        where: { id: s.id, status: 'TRIAL', trialEndsAt: { not: null, lte: agora } },
        data: { status: 'EXPIRED' },
      })
      if (r.count !== 1) return false
      await tx.gerenciadorAuditLog.create({
        data: {
          gerenciadorId: null, // evento de SISTEMA
          action: ACAO_TRIAL_EXPIRADO,
          entityType: 'Subscription',
          entityId: s.id,
          metadata: JSON.stringify({
            de: 'TRIAL', para: 'EXPIRED', companyId: s.companyId, userId: s.userId,
            trialEndsAt: s.trialEndsAt!.toISOString(), origem: 'cron-trial',
          }),
        },
      })
      return true
    })
    if (feito) out.push(item)
  }
  return out
}

// ───────────────────────────────────────────────────────────────────────────────────────────────

const TTL_MS = 30_000
const cache = new Map<string, { ate: number; bloqueada: boolean }>()

/** A assinatura que vale pra este usuário está EXPIRADA agora? `null` = não consegui saber. */
export async function assinaturaBloqueadaAgora(
  userId: string,
  db: PrismaClient = defaultPrisma,
  agora: Date = new Date(),
  opcoes: { semCache?: boolean } = {},
): Promise<boolean | null> {
  const t = agora.getTime()
  if (!opcoes.semCache) {
    const c = cache.get(userId)
    if (c && c.ate > t) return c.bloqueada
  }
  try {
    const a = await assinaturaEfetiva(userId, db)
    // ⚠️ SEM assinatura ≠ bloqueado (o convidado não tem o que expirar) — a mesma régua do login
    const bloqueada = a
      ? computeEffectiveStatus({ status: a.status, planId: a.planId, trialEndsAt: a.trialEndsAt }, agora) === 'EXPIRED'
      : false
    if (cache.size > 5000) cache.clear()
    cache.set(userId, { ate: t + TTL_MS, bloqueada })
    return bloqueada
  } catch {
    // ⛔ sem err.message (a exceção do Prisma pode carregar a URI)
    console.error('[relogio] falha ao ler a assinatura ao vivo — o proxy usa o flag do JWT')
    return null
  }
}

/** só pra teste: esquece o cache */
export function esquecerCacheDoRelogio(): void {
  cache.clear()
}
