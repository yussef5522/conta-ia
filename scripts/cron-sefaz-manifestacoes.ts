// ⭐⭐ A LINHA DE 5 MINUTOS — só manifestação (R178 ③ / R181 ③). Casca de CLI; o miolo e as provas moram em
// `lib/stock/sefaz/linha-de-manifestacoes.ts`. Linha do crontab (prod), com a trava de instância única:
//   */5 * * * * cd /opt/conta-ia && /usr/bin/flock -n /tmp/conta-ia-manifestacoes.lock /usr/bin/npx tsx scripts/cron-sefaz-manifestacoes.ts >> /var/log/conta-ia-sefaz-manifestacoes.log 2>&1
// ⛔ Log sem chave de acesso e sem dado pessoal: só contagens.
import { PrismaClient } from '@prisma/client'
import { rodarLinhaDeManifestacoes } from '../lib/stock/sefaz/linha-de-manifestacoes'
import { enviarEvento } from '../lib/stock/sefaz/ciencia'

const prisma = new PrismaClient()

async function main() {
  const agora = new Date()
  const r = await rodarLinhaDeManifestacoes({ db: prisma, agora, enviar: (x) => enviarEvento({ ...x, db: prisma }) })
  if (r.resultado) {
    const m = r.resultado
    console.log(`[manifestacoes ${agora.toISOString()}] ${r.pendentes} pendente(s) · ${m.enviadas} enviada(s) · ${m.rejeitadas} rejeitada(s) · ${m.reagendadas} reagendada(s) · ${m.esgotadas} no teto · ${m.canceladas} cancelada(s)`)
  }
}

main()
  .catch((e) => {
    const m = String((e as Error)?.message ?? '')
    console.error(`[manifestacoes] ${(e as Error)?.name === 'SefazForaDeProducaoError' ? m : 'erro (mensagem suprimida — pode conter credencial)'}`)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
