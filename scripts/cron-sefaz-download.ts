// ESTOQUE FASE 0 item 6 — CRON horário do download SEFAZ. Roda pra toda empresa com
// certificado ATIVO. Respeita o bloqueio "consumo indevido" (o próprio download pula
// se blockedUntil > agora). Uma empresa falhando não para as outras. Agendado no
// crontab: 0 * * * * npx tsx scripts/cron-sefaz-download.ts >> /var/log/conta-ia-sefaz.log
//
// Espelha scripts/cron-judge.ts (PrismaClient próprio, npx tsx).

import { PrismaClient } from '@prisma/client'
import { runSefazDownload } from '../lib/stock/sefaz/download'
import { garantirCienciaPendentes } from '../lib/stock/sefaz/garantir-ciencia'
import { runBuscarPulados } from '../lib/stock/sefaz/pulados'
import { rodadaDoRobo } from '../lib/stock/sefaz/rodada'
import { avisarIncidenteSefaz, type EnviarAlarme } from '../lib/stock/sefaz/alarme'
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

async function main() {
  const certs = await prisma.stockCertificate.findMany({ where: { status: 'ATIVO' }, select: { companyId: true } })
  const companyIds = [...new Set(certs.map((c) => c.companyId))]
  const stamp = new Date().toISOString()
  console.log(`[sefaz ${stamp}] ${companyIds.length} empresa(s) com cert ativo`)

  for (const companyId of companyIds) {
    // ⭐ B2 (22/12) — PRIMEIRO o lote dos NSUs pulados (consNSU, orçamento do plano do lote, ≤ 15/h somando a busca por
    // chave), DEPOIS o distNSU. Lote só sem bloqueio (a "hora do meio" não consulta: perícia 0-E sem prova).
    // ⭐ (a) a rodada é rodadaDoRobo: o lote roda ISOLADO — erro dele não impede o distNSU; só o 656 bloqueia.
    const rod = await rodadaDoRobo({ db: prisma, companyId, agora: new Date(), lote: () => runBuscarPulados({ companyId }), download: () => runSefazDownload({ companyId }) })
    if ('erro' in rod.lote) console.error(`[sefaz ${stamp}] ${companyId}: pulados ERRO (o distNSU seguiu) ${rod.lote.erro}`)
    else if (rod.lote.parouPor !== 'NADA_A_BUSCAR') {
      const b = rod.lote
      const tipos = Object.entries(b.porTipo).map(([t, n]) => `${n} ${t}`).join(' · ') || '—'
      console.log(`[sefaz ${stamp}] ${companyId}: pulados — orçamento ${b.orcamentoDoLote ?? '—'} · ${b.buscados} buscado(s) · ${b.recuperados} recuperado(s) (${tipos}) · ${b.naoExiste} não existe(m) · ${b.falhas} falha(s) · parou: ${b.parouPor}`)
    }
    try {
      if ('erro' in rod.download) throw new Error(rod.download.erro)
      const r = rod.download
      console.log(`[sefaz ${stamp}] ${companyId}: cStat ${r.cStat} · ${r.paginas}pág · ${r.totalDocs}docs · novas ${r.novas} · hist ${r.historicas}${r.blocked ? ` · BLOQUEADO até ${r.bloqueadoAte}` : ''}`)

      // CIÊNCIA das resumo-only (fix do bug da Focatto, 23/08). Sem isto a SEFAZ NUNCA
      // entrega o XML completo e a nota mora na fila — o download sozinho não resolve,
      // porque não há o que baixar até a manifestação. Idempotente: nota já manifestada
      // é pulada, então rodar de hora em hora não gera enxurrada de eventos.
      const c = await garantirCienciaPendentes({ companyId, db: prisma })
      if (c.candidatas > 0) {
        console.log(`[sefaz ${stamp}] ${companyId}: ciência — ${c.candidatas} resumo-only · ${c.enviadas} enviada(s) · ${c.jaManifestadas} já ok · ${c.desistidas} desistida(s) · ${c.erros.length} erro(s)`)
        for (const e of c.erros) console.error(`[sefaz ${stamp}]   ciência FALHOU ${e.emitNome ?? e.chave}: ${e.cStat ?? ''} ${e.motivo}`)
        // a Ciência é deferida: o XML completo vem na PRÓXIMA rodada do download.
      }
      // ⛔ as manifestações NÃO moram aqui: a linha de 5 min (scripts/cron-sefaz-manifestacoes.ts) é a única
      // que envia — os dois crons nunca disputam a mesma fila (decisão do dono, 13/12).
    } catch (e) {
      console.error(`[sefaz ${stamp}] ${companyId}: ERRO ${(e as Error).message}`)
    }
    // ⭐ D2 (22/12) — nota parada vira alarme NA HORA, uma vez por incidente (roda mesmo se o download falhou)
    try {
      const a = await avisarIncidenteSefaz({ db: prisma, companyId, agora: new Date(), enviar: enviarAlarme, urlRecebimentos: `${BASE}/empresas/${companyId}/estoque/recebimentos` })
      if (a !== 'NADA') console.log(`[sefaz ${stamp}] ${companyId}: alarme — ${a}`)
    } catch (e) {
      console.error(`[sefaz ${stamp}] ${companyId}: alarme ERRO ${(e as Error).message}`)
    }
  }
  await prisma.$disconnect()
}

main().catch((e) => {
  console.error('[sefaz] erro fatal:', (e as Error).message)
  process.exit(1)
})
