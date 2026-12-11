// ⭐⭐ R111 — CRON DIÁRIO DO TRIAL (Sprint Admin 1, 02/12/2026; lei docs/admin-referencia-v5.html P14).
//
// Crontab (servidor, root):  15 3 * * *  cd /opt/conta-ia && /usr/bin/npx tsx scripts/cron-trial.ts >> /var/log/conta-ia-trial.log 2>&1
// Ver antes, sem gravar:     npx tsx scripts/cron-trial.ts --simular
//
// Motor: lib/subscription/relogio.ts (`expirarTrialsVencidos`). Só TRIAL com trialEndsAt vencido vira
// EXPIRED; GRANTED/ACTIVE/PAST_DUE/CANCELED nunca entram. Cada expiração grava rastro de plataforma
// (gerenciador_audit_log, action SUBSCRIPTION_TRIAL_EXPIRADO). Idempotente.
// LGPD: imprime só IDs (nada de nome/e-mail). ⛔ Erro sem `err.message` (pode carregar a URI do banco).

import { PrismaClient } from '@prisma/client'
import { expirarTrialsVencidos } from '../lib/subscription/relogio'

async function main() {
  const simular = process.argv.includes('--simular')
  const db = new PrismaClient()
  const agora = new Date()
  try {
    const r = await expirarTrialsVencidos(db, agora, { simular })
    console.log(`[cron-trial] ${agora.toISOString()} ${simular ? 'SIMULAÇÃO (nada gravado)' : 'GRAVADO'} · trials vencidos → EXPIRED: ${r.length}`)
    for (const t of r) {
      console.log(`  - sub ${t.subscriptionId} · empresa ${t.companyId ?? '(sem empresa)'} · trial venceu ${t.trialEndsAt.toISOString().slice(0, 10)}`)
    }
  } catch {
    console.error('[cron-trial] FALHOU (detalhe omitido: a exceção pode carregar a URI do banco)')
    process.exitCode = 1
  } finally {
    await db.$disconnect()
  }
}

void main()
