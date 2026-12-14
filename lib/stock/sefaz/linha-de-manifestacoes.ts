// ⭐⭐ R178 ③ + R181 ③ — A LINHA DE 5 MINUTOS (crontab de prod, autorizada pelo dono em 13/12, nominal).
//
// Só ENVIA manifestação: as conclusivas com carência vencida e não desfeitas + a Confirmação que falhou
// por rede (até o teto). ⛔ NUNCA chama a distribuição de DF-e (nem importa o download) — a régua do 656
// é do cron de hora em hora, sozinho. ⛔ Sem pendência, sai sem tocar a rede (nem abre o certificado).
// ⛔ Só em produção (`exigirProducaoParaSefaz`). A trava de instância única é o `flock -n` da linha do
// crontab; a trava por EVENTO (troca condicional PENDENTE → ENVIANDO) mora no `processarManifestacoes`.
import type { PrismaClient } from '@prisma/client'
import { processarManifestacoes, TETO_TENTATIVAS, type Enviador } from './manifestacao'
import { TP_EVENTO } from './evento'
import { exigirProducaoParaSefaz } from './ambiente'

export async function pendenciasDaLinha(db: PrismaClient, agora: Date): Promise<number> {
  return db.stockSefazEvent.count({
    where: {
      proximoRetry: { lte: agora },
      OR: [
        { status: 'PENDENTE', tpEvento: { in: [TP_EVENTO.DESCONHECIMENTO, TP_EVENTO.OP_NAO_REALIZADA] } },
        { status: 'ERRO', tpEvento: TP_EVENTO.CONFIRMACAO, cStat: null, tentativas: { lt: TETO_TENTATIVAS } },
      ],
    },
  })
}

export async function rodarLinhaDeManifestacoes(input: { db: PrismaClient; agora: Date; enviar: Enviador; host?: string }) {
  const pend = await pendenciasDaLinha(input.db, input.agora)
  if (pend === 0) return { pendentes: 0, resultado: null } // ⛔ nada a fazer: nenhuma rede, nenhum certificado
  exigirProducaoParaSefaz(input.host)
  const resultado = await processarManifestacoes({ agora: input.agora, enviar: input.enviar, db: input.db })
  return { pendentes: pend, resultado }
}
