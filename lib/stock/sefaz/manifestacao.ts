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
import { autorizacaoDoXml, diaBr, situacaoDoPrazo, type SituacaoDoPrazo } from '../recebimentos/prazo-sefaz'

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

/**
 * ⛔⛔ D (v3.1 fecho, 15/12) — A PORTA ÚNICA DO "O QUE A LINHA DE 5 MINUTOS PEGA". O processador, a contagem que acorda
 * a linha e o "aguardando envio" do cartão leem ESTA função. O caso: a Confirmação de 13/09 (M. Ivan) ficou PENDENTE
 * sem `proximoRetry` — a linha nunca a pegaria, e o cartão dizia "1 aguardando envio" pra sempre (3 leitores, 3 réguas).
 * `agora` = o que sai NESTA rodada; sem `agora` = tudo que ainda VAI sair (o que o cartão conta).
 */
export function ondeALinhaPega(agora?: Date): Prisma.StockSefazEventWhereInput {
  return {
    proximoRetry: agora ? { lte: agora } : { not: null },
    OR: [
      { status: 'PENDENTE', tpEvento: { in: CONCLUSIVOS } },
      // ⭐ 8.3 — a Confirmação (210200) que falhou por REDE (sem cStat) volta, até o teto; rejeição da SEFAZ (com cStat) não
      { status: 'ERRO', tpEvento: TP_EVENTO.CONFIRMACAO, cStat: null, tentativas: { lt: TETO_TENTATIVAS } },
    ],
  }
}

/**
 * ⭐ O LIMITE OFICIAL DA TROCA (NT 2020.001 v1.50 + Ajuste SINIEF 14/26): cada manifestação CONCLUSIVA
 * pode ser registrada até 2× por NF-e, dentro de 90 dias da autorização — e vale a ÚLTIMA. Passou disso,
 * a SEFAZ rejeita (594 sequência / 596 prazo): o sistema não manda pra apanhar, diz o porquê.
 */
export const MAXIMO_POR_TIPO = 2
export type BloqueioDaManifestacao = 'LIMITE' | 'PRAZO' | null
export function bloqueioDaManifestacao(e: { enviadosDoTipo: number; prazo: SituacaoDoPrazo }): BloqueioDaManifestacao {
  if (e.enviadosDoTipo >= MAXIMO_POR_TIPO) return 'LIMITE'
  if (e.prazo.estado === 'VENCIDA') return 'PRAZO'
  return null
}

async function prazoDaChave(db: Db, companyId: string, chave: string, agora: Date): Promise<SituacaoDoPrazo> {
  const n = await db.stockNfe.findFirst({ where: { companyId, chave }, select: { docXml: true } })
  return situacaoDoPrazo(autorizacaoDoXml(n?.docXml), diaBr(agora), false)
}

/** Agenda (dentro da transação da recusa). Idempotente: já existe agendado pra chave+evento → não duplica. */
export async function agendarManifestacao(db: Db, input: { companyId: string; chave: string; motivo: MotivoQueManifesta; agora: Date }): Promise<{ eventoId: string; saiEm: Date } | { bloqueio: Exclude<BloqueioDaManifestacao, null> } | null> {
  const m = MANIFESTACAO_DO_MOTIVO[input.motivo]
  const ja = await db.stockSefazEvent.findFirst({
    where: { companyId: input.companyId, chave: input.chave, tpEvento: m.tpEvento, status: { in: ['PENDENTE', 'ENVIANDO'] } },
    select: { id: true },
  })
  if (ja) return null
  const enviadosDoTipo = await db.stockSefazEvent.count({ where: { companyId: input.companyId, chave: input.chave, tpEvento: m.tpEvento, status: 'ENVIADO' } })
  const bloqueio = bloqueioDaManifestacao({ enviadosDoTipo, prazo: await prazoDaChave(db, input.companyId, input.chave, input.agora) })
  if (bloqueio) return { bloqueio }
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
  const escopo = input.companyId ? { companyId: input.companyId } : {}
  // ENVIANDO preso (o processo morreu no meio) volta pra fila depois de 15 min
  await db.stockSefazEvent.updateMany({ where: { ...escopo, status: 'ENVIANDO', atualizadoEm: { lt: new Date(input.agora.getTime() - 15 * 60_000) } }, data: { status: 'PENDENTE' } })
  const fila = await db.stockSefazEvent.findMany({
    where: { ...escopo, ...ondeALinhaPega(input.agora) },
    orderBy: { proximoRetry: 'asc' },
  })
  for (const ev0 of fila) {
    // ⛔ TRAVA POR EVENTO: só quem troca o status (condicional) envia — a linha de 5 min e qualquer outro
    // processo nunca mandam o MESMO evento duas vezes
    const pegou = await db.stockSefazEvent.updateMany({ where: { id: ev0.id, status: ev0.status, proximoRetry: { lte: input.agora } }, data: { status: 'ENVIANDO' } })
    if (pegou.count !== 1) continue
    const ev = ev0
    if (ev.tpEvento === TP_EVENTO.CONFIRMACAO) {
      const nota = await db.stockNfe.findFirst({ where: { companyId: ev.companyId, chave: ev.chave }, select: { status: true } })
      if (nota?.status !== 'CONFIRMADA') {
        await db.stockSefazEvent.update({ where: { id: ev.id }, data: { status: 'CANCELADO', xMotivo: 'a nota não está mais recebida', proximoRetry: null } })
        out.canceladas++
        continue
      }
      try {
        const r = await input.enviar({ companyId: ev.companyId, chave: ev.chave, tpEvento: TP_EVENTO.CONFIRMACAO, registroId: ev.id, now: input.agora })
        if (r.ok) out.enviadas++; else out.rejeitadas++
      } catch (e) { await reagendarOuEsgotar(db, ev.id, ev.tentativas, input.agora, e, out) }
      continue
    }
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
      await reagendarOuEsgotar(db, ev.id, ev.tentativas, input.agora, e, out)
    }
  }
  return out
}

/** Erro de REDE: volta pra fila com espera crescente; no teto vira ERRO com o motivo (e para). */
async function reagendarOuEsgotar(db: PrismaClient, id: string, tentativasAntes: number, agora: Date, e: unknown, out: { reagendadas: number; esgotadas: number }) {
  const atual = await db.stockSefazEvent.findUnique({ where: { id }, select: { tentativas: true, tpEvento: true } })
  const t = atual?.tentativas ?? tentativasAntes + 1
  const motivo = (e as Error)?.message ?? 'erro'
  if (t >= TETO_TENTATIVAS) {
    await db.stockSefazEvent.update({ where: { id }, data: { status: 'ERRO', cStat: null, xMotivo: `teto de ${TETO_TENTATIVAS} tentativas: ${motivo}`.slice(0, 250), proximoRetry: null, tentativas: TETO_TENTATIVAS } })
    out.esgotadas++
  } else {
    const volta = atual?.tpEvento === TP_EVENTO.CONFIRMACAO ? 'ERRO' : 'PENDENTE'
    await db.stockSefazEvent.update({ where: { id }, data: { status: volta, cStat: null, xMotivo: motivo.slice(0, 250), proximoRetry: new Date(agora.getTime() + ESPERA_MS[Math.min(t, ESPERA_MS.length - 1)]) } })
    out.reagendadas++
  }
}
