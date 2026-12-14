// ⭐⭐⭐ R178 ③ — A MANIFESTAÇÃO NA RECUSA NOVA (lei docs/recebimentos-referencia-v3.html)
//
// Recusar (ação NOVA do usuário) AGENDA o evento conclusivo — nunca envia na hora:
//   NÃO É MINHA → 210220 Desconhecimento da Operação
//   RECUSADA NA ENTREGA / NÃO CHEGOU → 210240 Operação não Realizada (xJust obrigatório)
// A linha nasce `PENDENTE` em `stock_sefaz_event` com `proximoRetry = agora + CARÊNCIA`. Até lá,
// "desfazer" na tela (ou reabrir a nota) CANCELA o agendado e nada sai pra SEFAZ.
//
// ⛔ Manifestação tem efeito fiscal e é a ÚLTIMA que vale — por isso: carência, desfazer, e o
//    processador RE-CONFERE no envio que a nota continua arquivada por aquele motivo.
// ⛔ Nada aqui olha pro passado: as recusas antigas (as 34 da migração) nunca geram evento —
//    retroativo é decisão nominal do dono. Só `agendarManifestacao` cria linha, e só a recusa
//    nova chama.
// ⭐ R181 ③ — fila de retry com TETO: erro de rede volta pra fila com espera crescente; a
//    rejeição da SEFAZ (cStat ≠ OK) é final e fica registrada (nunca reenvia às cegas).
import type { PrismaClient, Prisma } from '@prisma/client'
import { prisma as defaultPrisma } from '@/lib/db'
import { TP_EVENTO, type TpEvento } from './evento'

type Db = PrismaClient | Prisma.TransactionClient

/** carência curta antes do evento sair (o "desfazer" vive nela) */
export const CARENCIA_MS = 10 * 60_000
/** teto de tentativas por erro de rede/infra */
export const TETO_TENTATIVAS = 5
const ESPERA_MS = [15, 30, 60, 120, 240].map((m) => m * 60_000)

export type MotivoQueManifesta = 'NAO_E_MINHA' | 'RECUSADA_NA_ENTREGA' | 'NAO_CHEGOU'

/** O evento e a justificativa FIXA por motivo (texto do sistema; a observação livre do usuário NUNCA vai pra SEFAZ). */
export const MANIFESTACAO_DO_MOTIVO: Record<MotivoQueManifesta, { tpEvento: TpEvento; justificativa?: string }> = {
  NAO_E_MINHA: { tpEvento: TP_EVENTO.DESCONHECIMENTO },
  RECUSADA_NA_ENTREGA: { tpEvento: TP_EVENTO.OP_NAO_REALIZADA, justificativa: 'Mercadoria recusada pelo destinatario no recebimento' },
  NAO_CHEGOU: { tpEvento: TP_EVENTO.OP_NAO_REALIZADA, justificativa: 'Mercadoria nao foi entregue ao destinatario' },
}
const MOTIVO_DO_EVENTO: Record<string, MotivoQueManifesta[]> = {
  [TP_EVENTO.DESCONHECIMENTO]: ['NAO_E_MINHA'],
  [TP_EVENTO.OP_NAO_REALIZADA]: ['RECUSADA_NA_ENTREGA', 'NAO_CHEGOU'],
}
const CONCLUSIVOS = [TP_EVENTO.DESCONHECIMENTO, TP_EVENTO.OP_NAO_REALIZADA]

/** Agenda (dentro da transação da recusa). Idempotente: já existe agendado/enviado pra chave+evento → não duplica. */
export async function agendarManifestacao(db: Db, input: { companyId: string; chave: string; motivo: MotivoQueManifesta; agora: Date }): Promise<{ eventoId: string; saiEm: Date } | null> {
  const m = MANIFESTACAO_DO_MOTIVO[input.motivo]
  const ja = await db.stockSefazEvent.findFirst({
    where: { companyId: input.companyId, chave: input.chave, tpEvento: m.tpEvento, status: { in: ['PENDENTE', 'ENVIADO'] } },
    select: { id: true, proximoRetry: true },
  })
  if (ja) return null
  const saiEm = new Date(input.agora.getTime() + CARENCIA_MS)
  const ev = await db.stockSefazEvent.create({
    data: { companyId: input.companyId, chave: input.chave, tpEvento: m.tpEvento, status: 'PENDENTE', tentativas: 0, proximoRetry: saiEm },
    select: { id: true },
  })
  return { eventoId: ev.id, saiEm }
}

/** Cancela o que ainda NÃO saiu (desfazer na carência, ou a nota foi desarquivada). */
export async function cancelarManifestacaoAgendada(db: Db, input: { companyId: string; chave: string }): Promise<number> {
  const r = await db.stockSefazEvent.updateMany({
    where: { companyId: input.companyId, chave: input.chave, tpEvento: { in: CONCLUSIVOS }, status: 'PENDENTE', tentativas: 0 },
    data: { status: 'CANCELADO', xMotivo: 'desfeito pelo usuário antes de sair', proximoRetry: null },
  })
  return r.count
}

export type Enviador = (input: { companyId: string; chave: string; tpEvento: TpEvento; justificativa?: string; registroId: string; now: Date }) => Promise<{ ok: boolean; cStat: string }>

/**
 * Envia os agendados vencidos. RE-CONFERE no envio: a nota tem que estar ARQUIVADA, com
 * arquivamento ativo cujo motivo pede ESTE evento. Se não estiver (desarquivada, mudou), cancela.
 */
export async function processarManifestacoes(input: { agora: Date; enviar: Enviador; companyId?: string; db?: PrismaClient }): Promise<{ enviadas: number; rejeitadas: number; reagendadas: number; esgotadas: number; canceladas: number }> {
  const db = input.db ?? defaultPrisma
  const out = { enviadas: 0, rejeitadas: 0, reagendadas: 0, esgotadas: 0, canceladas: 0 }
  const fila = await db.stockSefazEvent.findMany({
    where: { status: 'PENDENTE', tpEvento: { in: CONCLUSIVOS }, proximoRetry: { lte: input.agora }, ...(input.companyId ? { companyId: input.companyId } : {}) },
    orderBy: { proximoRetry: 'asc' },
  })
  for (const ev of fila) {
    const nfe = await db.stockNfe.findFirst({ where: { companyId: ev.companyId, chave: ev.chave }, select: { id: true, status: true } })
    const arq = nfe ? await db.stockNfeArquivamento.findFirst({ where: { companyId: ev.companyId, ativa: nfe.id }, select: { motivo: true } }) : null
    const motivosOk = MOTIVO_DO_EVENTO[ev.tpEvento] ?? []
    if (!nfe || nfe.status !== 'ARQUIVADA' || !arq || !motivosOk.includes(arq.motivo as MotivoQueManifesta)) {
      await db.stockSefazEvent.update({ where: { id: ev.id }, data: { status: 'CANCELADO', xMotivo: 'a nota não está mais arquivada por este motivo', proximoRetry: null } })
      out.canceladas++
      continue
    }
    const m = MANIFESTACAO_DO_MOTIVO[arq.motivo as MotivoQueManifesta]
    try {
      const r = await input.enviar({ companyId: ev.companyId, chave: ev.chave, tpEvento: ev.tpEvento as TpEvento, justificativa: m.justificativa, registroId: ev.id, now: input.agora })
      if (r.ok) out.enviadas++
      else out.rejeitadas++ // o enviador já gravou ERRO + cStat: rejeição é final
    } catch (e) {
      const atual = await db.stockSefazEvent.findUnique({ where: { id: ev.id }, select: { tentativas: true } })
      const t = atual?.tentativas ?? ev.tentativas + 1
      if (t >= TETO_TENTATIVAS) {
        await db.stockSefazEvent.update({ where: { id: ev.id }, data: { status: 'ERRO', xMotivo: `teto de ${TETO_TENTATIVAS} tentativas: ${(e as Error).message}`.slice(0, 250), proximoRetry: null } })
        out.esgotadas++
      } else {
        await db.stockSefazEvent.update({ where: { id: ev.id }, data: { status: 'PENDENTE', xMotivo: (e as Error).message.slice(0, 250), proximoRetry: new Date(input.agora.getTime() + ESPERA_MS[Math.min(t, ESPERA_MS.length - 1)]) } })
        out.reagendadas++
      }
    }
  }
  return out
}
