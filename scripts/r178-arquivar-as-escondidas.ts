// ⭐⭐ R178 ② — a migração AUTORIZADA das notas escondidas (decisão do dono, 13/12/2026):
// as 34 recusadas/"não é minha" (R$ 86.192,73 = 28 NÃO É MINHA + 6 RECUSADA NA ENTREGA) saem de
// AGUARDANDO_MERCADORIA para ARQUIVADA pela porta única, origem MIGRACAO_R178. SEM evento SEFAZ.
// Casca de CLI — a lógica e a prova moram em `lib/stock/recebimentos/migrar-escondidas.ts`.
// ⛔ REGRA 8b (aborta se a empresa não existe neste banco) · sem `--aplicar` = só a foto.
//
// Uso (servidor, depois do pg_dump conferido):
//   npx tsx scripts/r178-arquivar-as-escondidas.ts --empresa <id> --n 34 --centavos 8619273 --chaves /tmp/34-chaves.txt --corte 2026-12-14T01:23:00Z [--aplicar]
// ⚠️ o arquivo de chaves mora FORA do repo (chave de emitente pessoa física carrega o CPF).
import { PrismaClient } from '@prisma/client'
import { readFileSync } from 'node:fs'
import { exigirEmpresaNesteBanco } from '../lib/scripts/prova-banco'
import { migrarEscondidas } from '../lib/stock/recebimentos/migrar-escondidas'

const arg = (k: string) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : undefined }

async function foto(db: PrismaClient, companyId: string) {
  const g = await db.stockNfe.groupBy({ by: ['status'], where: { companyId }, _count: { _all: true } })
  return JSON.stringify(Object.fromEntries(g.map((x) => [x.status, x._count._all])))
}

async function main() {
  const companyId = arg('--empresa'); const n = Number(arg('--n')); const centavos = Number(arg('--centavos'))
  if (!companyId || !Number.isInteger(n) || !Number.isInteger(centavos)) throw new Error('uso: --empresa <id> --n <N> --centavos <C> [--aplicar]')
  const db = new PrismaClient()
  try {
    await exigirEmpresaNesteBanco(db, companyId)
    console.log('FOTO ANTES', await foto(db, companyId), '· eventos SEFAZ', await db.stockSefazEvent.count({ where: { companyId } }))
    const arqChaves = arg('--chaves')
    const nominais = arqChaves ? readFileSync(arqChaves, 'utf8').split(/\s+/).map((x) => x.trim()).filter((x) => /^\d{44}$/.test(x)) : undefined
    const corte = arg('--corte') ? new Date(arg('--corte')!) : undefined
    const r = await migrarEscondidas(db, companyId, { n, centavos, nominais, corteDoDossie: corte }, process.argv.includes('--aplicar'))
    console.log(`ALVO ${r.alvos.length} notas · ${(r.centavos / 100).toFixed(2)}`)
    for (const a of r.alvos) console.log(`  CHAVE ${a.chave} · ${a.motivo} · ${(a.centavos / 100).toFixed(2)}`)
    for (const x of r.naoMigraram) console.log(`  NÃO MIGRA ${x.chave} · ${x.motivo}`)
    for (const x of r.posDossie) console.log(`  PÓS-DOSSIÊ (migra, autorizado) ${x.chave} · ${x.motivo} · ${(x.centavos / 100).toFixed(2)}`)
    if (!r.aplicou) { console.log('DRY-RUN — nada gravado (use --aplicar)'); return }
    console.log('FOTO DEPOIS', await foto(db, companyId), '· eventos SEFAZ', await db.stockSefazEvent.count({ where: { companyId } }),
      '· arquivadas pela migração', await db.stockNfeArquivamento.count({ where: { companyId, origem: 'MIGRACAO_R178', ativa: { not: null } } }))
  } finally {
    await db.$disconnect()
  }
}

// ⛔ MÁSCARA DE CREDENCIAL: só as mensagens DESTE script saem; erro de driver/Prisma é suprimido (pode trazer a URI)
main().catch((e) => {
  const m = String((e as Error)?.message ?? '')
  const nome = (e as Error)?.name
  console.error(/^(ABORTA|uso:)/.test(m) || nome === 'BancoErradoError' ? m : 'erro do banco/driver (mensagem suprimida — pode conter credencial)')
  process.exit(1)
})
