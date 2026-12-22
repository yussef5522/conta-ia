// ⭐⭐ A LINHA DE 5 MINUTOS — só manifestação (R178 ③ / R181 ③). Casca de CLI; o miolo e as provas moram em
// `lib/stock/sefaz/linha-de-manifestacoes.ts`. Linha do crontab (prod), com a trava de instância única:
//   */5 * * * * cd /opt/conta-ia && /usr/bin/flock -n /tmp/conta-ia-manifestacoes.lock /usr/bin/npx tsx scripts/cron-sefaz-manifestacoes.ts >> /var/log/conta-ia-sefaz-manifestacoes.log 2>&1
// ⛔ Log sem chave de acesso e sem dado pessoal: só contagens.
import { PrismaClient } from '@prisma/client'
import { rodarLinhaDeManifestacoes } from '../lib/stock/sefaz/linha-de-manifestacoes'
import { enviarEvento } from '../lib/stock/sefaz/ciencia'
import { appendFileSync, existsSync } from 'node:fs'
import { rodarRoboDaSefaz } from '../lib/stock/sefaz/rodada-completa'
import type { EnviarAlarme } from '../lib/stock/sefaz/alarme'
import { sendEmail } from '../lib/email/send'

const prisma = new PrismaClient()

const LOG_DO_ROBO = '/var/log/conta-ia-sefaz.log'
const ALERT_TO = process.env.JUDGE_ALERT_EMAIL
const BASE = process.env.APP_BASE_URL ?? 'https://app.caixaos.com.br'
// o MESMO canal do alarme da linha horária (sendEmail → JUDGE_ALERT_EMAIL)
const enviarAlarme: EnviarAlarme = async ({ assunto, html }) => {
  if (!ALERT_TO) return { ok: false, motivo: 'JUDGE_ALERT_EMAIL não configurado' }
  const r = await sendEmail({ to: ALERT_TO, subject: assunto, html, type: 'sefaz-robo-alarme' })
  return r.success && !r.skipped ? { ok: true } : { ok: false, motivo: r.skipped ? 'RESEND ausente' : (r.error ?? 'falhou') }
}

async function main() {
  const agora = new Date()
  const r = await rodarLinhaDeManifestacoes({ db: prisma, agora, enviar: (x) => enviarEvento({ ...x, db: prisma }) })
  if (r.resultado) {
    const m = r.resultado
    console.log(`[manifestacoes ${agora.toISOString()}] ${r.pendentes} pendente(s) · ${m.enviadas} enviada(s) · ${m.rejeitadas} rejeitada(s) · ${m.reagendadas} reagendada(s) · ${m.esgotadas} no teto · ${m.canceladas} cancelada(s)`)
  }
  // ⭐⭐ C2 (22/12, conserto único) — depois das manifestações (que saem IGUAIS), a rodada do robô quando a espera venceu.
  // O que ela escreve vai pro log do robô (o mesmo da linha horária); falha dela não muda o resultado desta linha.
  try {
    const paraOLogDoRobo = (x: string) => { if (existsSync(LOG_DO_ROBO)) appendFileSync(LOG_DO_ROBO, `${x}\n`); else console.log(x) }
    await rodarRoboDaSefaz({ db: prisma, agora: () => new Date(), enviarAlarme, base: BASE, log: paraOLogDoRobo, erro: paraOLogDoRobo }, 'ESPERA_VENCIDA')
  } catch (e) {
    console.error(`[manifestacoes] rodada do robô: ${(e as Error)?.name === 'SefazForaDeProducaoError' ? String((e as Error).message) : 'erro (mensagem suprimida — pode conter credencial)'}`)
  }
}

main()
  .catch((e) => {
    const m = String((e as Error)?.message ?? '')
    console.error(`[manifestacoes] ${(e as Error)?.name === 'SefazForaDeProducaoError' ? m : 'erro (mensagem suprimida — pode conter credencial)'}`)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
