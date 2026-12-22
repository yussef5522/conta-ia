// ⭐⭐ PROTEÇÃO (a) — A RODADA DO ROBÔ, por empresa (22/12/2026, mudança de plano do dono).
// O lote dos pulados roda ISOLADO: erro, timeout ou exceção dele fica registrado (linha no log + marca LOTE_ERRO)
// e o distNSU da MESMA rodada roda mesmo assim. Só o 656 do lote bloqueia a rodada (a SEFAZ bloqueia o CNPJ
// por 1 h nos 3 tipos de consulta — NT 2014.002 §3.11.4.2, Observação): aí o distNSU vê o bloqueio e pula.
// O cron (scripts/cron-sefaz-download.ts) é casca: chama ESTA função com os fios reais.
import type { PrismaClient, Prisma } from '@prisma/client'
import type { ResultadoDoBuscador } from './pulados'
import type { DownloadResult } from './download'

type Db = PrismaClient | Prisma.TransactionClient

export interface ResultadoDaRodada {
  lote: ResultadoDoBuscador | { erro: string }
  download: DownloadResult | { erro: string }
}

export async function rodadaDoRobo(input: {
  db: Db
  companyId: string
  agora: Date
  lote: () => Promise<ResultadoDoBuscador>
  download: () => Promise<DownloadResult>
}): Promise<ResultadoDaRodada> {
  let lote: ResultadoDaRodada['lote']
  try {
    lote = await input.lote()
  } catch (e) {
    // ⛔ a exceção do lote (conexão, banco, bug) NÃO derruba a rodada: fica registrada e o distNSU segue
    const erro = e instanceof Error ? `${e.name}: ${e.message}`.slice(0, 200) : 'falha sem detalhe'
    lote = { erro }
    await input.db.stockSefazLog.create({ data: { criadoEm: input.agora, companyId: input.companyId, nsuInicial: '', nsuFinal: '', nDocs: 0, cStat: 'LOTE_ERRO', xMotivo: `lote de pulados quebrou (o distNSU seguiu): ${erro}`.slice(0, 250), tempoMs: 0 } }).catch(() => {})
  }
  let download: ResultadoDaRodada['download']
  try {
    download = await input.download()
  } catch (e) {
    download = { erro: e instanceof Error ? e.message : 'falha sem detalhe' }
  }
  return { lote, download }
}
