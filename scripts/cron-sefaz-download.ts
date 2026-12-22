// ESTOQUE FASE 0 item 6 — CRON horário do download SEFAZ. Roda pra toda empresa com
// certificado ATIVO. Respeita o bloqueio "consumo indevido" (o próprio download pula
// se blockedUntil > agora). Uma empresa falhando não para as outras. Agendado no
// crontab: 0 * * * * npx tsx scripts/cron-sefaz-download.ts >> /var/log/conta-ia-sefaz.log
//
// Espelha scripts/cron-judge.ts (PrismaClient próprio, npx tsx).

import { PrismaClient } from '@prisma/client'
import { rodarRoboDaSefaz } from '../lib/stock/sefaz/rodada-completa'
import { type EnviarAlarme } from '../lib/stock/sefaz/alarme'
import { sendEmail } from '../lib/email/send'

const prisma = new PrismaClient()
const ALERT_TO = process.env.JUDGE_ALERT_EMAIL
const BASE = process.env.APP_BASE_URL ?? 'https://app.caixaos.com.br'

// ⭐ D2 (22/12/2026) — o MESMO canal do juiz (sendEmail → JUDGE_ALERT_EMAIL), sem obra nova
const enviarAlarme: EnviarAlarme = async ({ assunto, html }) => {
  if (!ALERT_TO) return { ok: false, motivo: 'JUDGE_ALERT_EMAIL não configurado' }
  const r = await sendEmail({ to: ALERT_TO, subject: assunto, html, type: 'sefaz-robo-alarme' })
  return r.success && !r.skipped ? { ok: true } : { ok: false, motivo: r.skipped ? 'RESEND ausente' : (r.error ?? 'falhou') }
}

// ⭐ C2 (22/12, conserto único) — a rodada mora em `lib/stock/sefaz/rodada-completa.ts` (a linha de 5 min dispara a MESMA
// quando a espera vence); a linha horária segue aqui, igual, com a trava de instância única compartilhada.
async function main() {
  await rodarRoboDaSefaz({ db: prisma, agora: () => new Date(), enviarAlarme, base: BASE, log: (x) => console.log(x), erro: (x) => console.error(x) }, 'HORA')
  await prisma.$disconnect()
}
main().catch((e) => {
  console.error('[sefaz] erro fatal:', (e as Error).message)
  process.exit(1)
})
