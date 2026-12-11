// ⭐⭐ R106 · R110 — CRON DIÁRIO DA COBRANÇA (Sprint Admin 3, 07/12/2026; lei docs/admin-referencia-v5.html SALA 5).
//
// Crontab (servidor, root):  30 3 * * *  cd /opt/conta-ia && /usr/bin/npx tsx scripts/cron-cobranca.ts >> /var/log/conta-ia-cobranca.log 2>&1
//
// Ordem: emitir → cartão (tentativa 0 + retry D+1·D+3·D+7 na MESMA fatura) → vencer → lembrar (D−3·D0·D+3) → suspender (D+15).
// Motor: lib/cobranca/ciclo.ts. Idempotente (rodar 2× no mesmo dia não duplica fatura, evento nem aviso).
// Trava: travas_de_cron "cobranca" (dois não rodam juntos; vence em 30 min se o processo morrer).
// ⛔ ASAAS = SANDBOX: o script RECUSA rodar com ASAAS_ENV de produção. A virada é decisão do dono (chave nova).
// ⛔ Log só contagens; erro pelo mascarador (`mensagemSegura`) — a exceção do Prisma carrega a URI do banco.
// ⛔ o tsx não lê o .env: sem isto o ASAAS_API_KEY chega vazio (o Prisma lê o banco sozinho, o Asaas não)
import { loadEnvConfig } from '@next/env'
loadEnvConfig(process.cwd())
import { PrismaClient } from '@prisma/client'
import { hostname } from 'os'
import { rodarCicloDaCobranca } from '../lib/cobranca/ciclo'
import { gatewayAsaas } from '../lib/cobranca/gateway'
import { comTrava } from '../lib/cobranca/trava'
import { mensagemSegura } from '../lib/security/erro-seguro'

async function main() {
  const env = (process.env.ASAAS_ENV ?? 'sandbox').trim().toLowerCase()
  const key = (process.env.ASAAS_API_KEY ?? '').trim()
  if (env !== 'sandbox' || !key.startsWith('$aact_hmlg_')) {
    console.error(`[cron-cobranca] RECUSADO: Asaas fora do sandbox (env=${env}). Nada rodou.`)
    process.exitCode = 1
    return
  }
  const db = new PrismaClient()
  const agora = new Date()
  const dono = `${hostname()}:${process.pid}`
  try {
    const r = await comTrava(db, 'cobranca', dono, agora, 30 * 60_000, () => rodarCicloDaCobranca(db, gatewayAsaas, agora))
    if (!r.rodou) {
      console.log(`[cron-cobranca] ${agora.toISOString()} PULADO: outro ciclo está com a trava`)
      return
    }
    const linha = Object.entries(r.resultado).map(([etapa, c]) => `${etapa}{${Object.entries(c).map(([k, v]) => `${k}:${v}`).join(' ')}}`).join(' · ')
    console.log(`[cron-cobranca] ${agora.toISOString()} OK · ${linha}`)
  } catch (e) {
    console.error(`[cron-cobranca] FALHOU · ${mensagemSegura(e)}`)
    process.exitCode = 1
  } finally {
    await db.$disconnect()
  }
}

void main()
