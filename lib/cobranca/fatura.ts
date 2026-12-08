// ⭐⭐ AS PORTAS DA FATURA (Sprint Admin 3, 07/12/2026; lei R106 · R109 · R110).
//
//   registrarEvento  — todo marco da régua vira linha (idempotente por fatura+tipo+marco)
//   pagarFatura      — ⛔ a ÚNICA porta que põe "PAGA": carimba origem + quem + quando, ativa a assinatura
//                      até o fim DO PERÍODO DA FATURA (determinístico: pagar 2× não soma 2 ciclos) e
//                      reativa a empresa que a PRÓPRIA RÉGUA suspendeu
//   suspenderPorCobranca — D+15: só-leitura, marca SUSPENSO_POR_COBRANCA (a régua só desfaz o que ela fez)
//
// ⛔ Nenhuma função daqui chama o gateway: quem fala com o Asaas é o ciclo (lib/cobranca/ciclo.ts) e o webhook.
import type { Prisma, PrismaClient } from '@prisma/client'
import { gravarRastro, type Db } from '@/lib/admin/rastro'
import { SUSPENSO_POR_COBRANCA, diaBR, diaBaseDaFatura, venceuHaDias, type OrigemDoPago } from './regua'
import { reguaDaFatura } from './regua-do-dono'
import { resolverAviso } from '@/lib/avisos/central'

/** as origens de aviso (sininho) que nascem de UMA fatura — o alvo é sempre o id da fatura */
export const ORIGENS_DE_AVISO_DA_FATURA = ['COBRANCA_PLATAFORMA', 'COBRANCA_PLATAFORMA_SUSPENSAO', 'COBRANCA_FALHA'] as const

export type TipoDeEvento =
  | 'EMITIDA' | 'FALHOU' | 'RETRY_AGENDADO' | 'RETRY_TENTADO' | 'LEMBRETE' | 'VENCEU'
  | 'SUSPENSA' | 'PAGA' | 'REATIVADA' | 'CORTESIA' | 'PAGO_REPETIDO'
  | 'ESTORNADA' | 'RECUSA_DEFINITIVA' | 'CARTAO_INVALIDO' | 'AVISO' | 'RETRY_PAUSADO' | 'RETRY_RETOMADO' | 'COBRAR_AGORA' | 'PIX_GERADO' | 'REEMITIDA'
export type OrigemDoEvento = 'CRON_EMISSOR' | 'CRON_RETRY' | 'CRON_LEMBRETE' | 'CRON_VENCIMENTO' | 'CRON_SUSPENSOR' | 'WEBHOOK' | 'ADMIN' | 'CHECKOUT' | 'CLIENTE'

export const ACAO_COBRANCA = {
  PAGA: 'FATURA_PAGA',
  ESTORNADA: 'FATURA_ESTORNADA',
  SUSPENSA: 'EMPRESA_SUSPENSA_POR_COBRANCA',
  REATIVADA: 'EMPRESA_REATIVADA_PELO_PAGAMENTO',
} as const

/** estados em que a fatura ainda deve dinheiro */
export const EM_ABERTO = ['EMITIDA', 'FALHOU', 'VENCIDA', 'ESTORNADA'] as const

type Tx = Prisma.TransactionClient

export async function naTransacao<T>(db: Db, fn: (tx: Tx) => Promise<T>): Promise<T> {
  const c = db as PrismaClient
  if (typeof c.$transaction === 'function') return c.$transaction((tx) => fn(tx))
  return fn(db as Tx)
}

/** grava o marco UMA vez (re-rodar o cron devolve o mesmo); `detalhe` nunca carrega token/segredo */
export async function registrarEvento(
  db: Db, faturaId: string, tipo: TipoDeEvento, origem: OrigemDoEvento, marco = '', detalhe?: Record<string, unknown>,
): Promise<{ novo: boolean }> {
  const existe = await db.eventoDaFatura.findUnique({ where: { faturaId_tipo_marco: { faturaId, tipo, marco } }, select: { id: true } })
  if (existe) return { novo: false }
  await db.eventoDaFatura.create({ data: { faturaId, tipo, marco, origem, detalhe: detalhe ? JSON.stringify(detalhe) : null } })
  return { novo: true }
}

export interface Pagamento {
  faturaId: string
  origem: OrigemDoPago
  /** quem: gerenciadorId · "webhook:<evento>" · "cron:retry" · "checkout:pix" */
  por: string
  em: Date
  eventoOrigem: OrigemDoEvento
  detalhe?: Record<string, unknown>
  /** pagamento MANUAL: o gerenciador que marcou (vai pro rastro de plataforma) */
  gerenciadorId?: string | null
}

export type ResultadoDoPagamento = { ok: true; jaEstavaPaga: boolean; reativou: boolean } | { ok: false; erro: string }

/**
 * ⛔⛔ A PORTA ÚNICA DO "PAGA" (P-8). Idempotente: fatura já paga → evento PAGO_REPETIDO (marco = quem tentou
 * de novo), nada muda. O CHECK `chk_faturas_plataforma_paga_carimbada` é a última trava: PAGA sem
 * origem/quem/quando o banco recusa.
 */
export async function pagarFatura(db: Db, p: Pagamento): Promise<ResultadoDoPagamento> {
  if (!p.por.trim()) return { ok: false, erro: 'pagamento sem carimbo de quem' }
  return naTransacao(db, async (tx) => {
    const f = await tx.faturaPlataforma.findUnique({ where: { id: p.faturaId } })
    if (!f) return { ok: false as const, erro: 'fatura não encontrada' }
    if (f.status === 'PAGA' || f.status === 'CORTESIA') {
      await registrarEvento(tx, f.id, 'PAGO_REPETIDO', p.eventoOrigem, p.por, { origem: p.origem })
      return { ok: true as const, jaEstavaPaga: true, reativou: false }
    }
    if (f.status === 'CANCELADA') return { ok: false as const, erro: 'fatura cancelada não recebe pagamento' }
    const valor = Number(f.valor.toString())
    if (!(valor > 0)) return { ok: false as const, erro: 'fatura de valor zero é cortesia, não pagamento' }
    const r = await tx.faturaPlataforma.updateMany({
      where: { id: f.id, status: f.status },
      data: { status: 'PAGA', pagaEm: p.em, pagaOrigem: p.origem, pagaPor: p.por, proximaTentativaEm: null },
    })
    if (r.count !== 1) throw new Error('MUDOU_NO_MEIO')
    // R139 — depois de um estorno o pago volta a acontecer: o marco é OUTRO (o histórico do 1º fica intacto)
    await registrarEvento(tx, f.id, 'PAGA', p.eventoOrigem, f.reabertaEm ? `pos-estorno:${diaBR(f.reabertaEm)}` : '', { origem: p.origem, por: p.por, ...(p.detalhe ?? {}) })
    await avancarAssinatura(tx, f.subscriptionId, f.periodoFim)
    await gravarRastro(tx, {
      gerenciadorId: p.gerenciadorId ?? null, acao: ACAO_COBRANCA.PAGA, entidade: { tipo: 'FaturaPlataforma', id: f.id },
      metadata: { companyId: f.companyId, valor, origem: p.origem, por: p.por, ...(p.detalhe?.motivo ? { motivo: p.detalhe.motivo } : {}), periodo: [diaBR(f.periodoInicio), diaBR(f.periodoFim)] },
    })
    const reativou = await reativarSePagou(tx, f.companyId, f.id, p.em, p.eventoOrigem, f.reabertaEm)
    // R136 — pagou: os avisos desta fatura somem sozinhos do sininho (o banner some porque o ESTADO mudou)
    for (const origem of ORIGENS_DE_AVISO_DA_FATURA) await resolverAviso(f.companyId, origem, f.id, tx)
    return { ok: true as const, jaEstavaPaga: false, reativou }
  })
}

/**
 * meses grátis / desconto de 100% / R140 abaixo do mínimo do gateway: a fatura vira CORTESIA (valor 0), carimbada, e o
 * ciclo anda. `zerar` = o valor ainda não é zero (abaixo do mínimo): o desconto vira a base inteira, com o motivo dito.
 */
export async function cortesiaNaFatura(tx: Tx, faturaId: string, por: string, em: Date, origem: OrigemDoEvento, zerar?: { descricao: string }): Promise<void> {
  const f = await tx.faturaPlataforma.findUniqueOrThrow({ where: { id: faturaId } })
  if (f.status !== 'AGENDADA') return
  await tx.faturaPlataforma.update({
    where: { id: f.id },
    data: {
      status: 'CORTESIA', pagaEm: em, pagaOrigem: 'CORTESIA', pagaPor: por,
      ...(zerar ? { desconto: f.precoBase, valor: 0, descontoDescricao: zerar.descricao } : {}),
    },
  })
  await registrarEvento(tx, f.id, 'CORTESIA', origem, '', { motivo: zerar?.descricao ?? f.descontoDescricao, ...(zerar ? { valorOriginal: Number(f.valor.toString()) } : {}) })
  await avancarAssinatura(tx, f.subscriptionId, f.periodoFim)
}

/** a assinatura vai até o fim do período pago — nunca encolhe, nunca soma por conta própria */
async function avancarAssinatura(tx: Tx, subscriptionId: string, periodoFim: Date): Promise<void> {
  const s = await tx.subscription.findUnique({ where: { id: subscriptionId }, select: { status: true, currentPeriodEnd: true } })
  if (!s || s.status === 'GRANTED' || s.status === 'CANCELED') return
  const fim = s.currentPeriodEnd && s.currentPeriodEnd.getTime() > periodoFim.getTime() ? s.currentPeriodEnd : periodoFim
  await tx.subscription.update({ where: { id: subscriptionId }, data: { status: 'ACTIVE', currentPeriodEnd: fim, trialEndsAt: null, canceledAt: null } })
}

/**
 * Pagou → a empresa que a RÉGUA suspendeu volta sozinha — desde que não reste OUTRA fatura vencida há D+15.
 * ⛔ Suspensão manual do dono (suspensaPor = gerenciadorId) a régua NUNCA desfaz.
 */
async function reativarSePagou(tx: Tx, companyId: string, faturaId: string, em: Date, origem: OrigemDoEvento, reabertaEm: Date | null = null): Promise<boolean> {
  const c = await tx.company.findUnique({ where: { id: companyId }, select: { suspensaEm: true, suspensaPor: true, suspensaMotivo: true } })
  if (!c?.suspensaEm || c.suspensaPor !== SUSPENSO_POR_COBRANCA) return false
  const hoje = diaBR(em)
  const outras = await tx.faturaPlataforma.findMany({
    where: { companyId, id: { not: faturaId }, status: { in: [...EM_ABERTO] } }, select: { vencimento: true, reabertaEm: true, diasRetry: true, diaSuspensao: true },
  })
  if (outras.some((o) => venceuHaDias(diaBaseDaFatura(o), hoje) >= reguaDaFatura(o).diaSuspensao)) return false
  const r = await tx.company.updateMany({
    where: { id: companyId, suspensaPor: SUSPENSO_POR_COBRANCA },
    data: { suspensaEm: null, suspensaMotivo: null, suspensaPor: null },
  })
  if (r.count !== 1) return false
  await registrarEvento(tx, faturaId, 'REATIVADA', origem, reabertaEm ? `pos-estorno:${diaBR(reabertaEm)}` : '', { suspensaDesde: c.suspensaEm.toISOString() })
  await gravarRastro(tx, {
    gerenciadorId: null, acao: ACAO_COBRANCA.REATIVADA, entidade: { tipo: 'Company', id: companyId },
    metadata: { faturaId, suspensaDesde: c.suspensaEm.toISOString(), motivoDaSuspensao: c.suspensaMotivo, quem: 'régua da cobrança' },
  })
  return true
}

/** D+15 — só-leitura, dado intocado (R110). Empresa já suspensa (por quem for) não é tocada. */
export async function suspenderPorCobranca(tx: Tx, faturaId: string, em: Date): Promise<boolean> {
  const f = await tx.faturaPlataforma.findUniqueOrThrow({ where: { id: faturaId } })
  const motivo = `Fatura ${diaBR(f.periodoInicio)}→${diaBR(f.periodoFim)} vencida em ${diaBaseDaFatura(f)}, sem pagamento há ${reguaDaFatura(f).diaSuspensao} dias`
  const r = await tx.company.updateMany({
    where: { id: f.companyId, suspensaEm: null },
    data: { suspensaEm: em, suspensaMotivo: motivo, suspensaPor: SUSPENSO_POR_COBRANCA },
  })
  if (r.count !== 1) return false
  await tx.faturaPlataforma.update({ where: { id: f.id }, data: { suspendeuEm: em } })
  await registrarEvento(tx, f.id, 'SUSPENSA', 'CRON_SUSPENSOR', f.reabertaEm ? `pos-estorno:${diaBR(f.reabertaEm)}` : '', { modo: 'só-leitura', dadosApagados: false })
  await gravarRastro(tx, {
    gerenciadorId: null, acao: ACAO_COBRANCA.SUSPENSA, entidade: { tipo: 'Company', id: f.companyId },
    metadata: { faturaId: f.id, modo: 'só-leitura', motivo, dadosApagados: false, quem: 'régua da cobrança' },
  })
  return true
}

/**
 * ⭐⭐ R139 — ESTORNO DESFAZ. A fatura PAGA reabre como ESTORNADA: os carimbos do pago saem da LINHA (o CHECK exige — fatura
 * não paga não carrega carimbo de pago) e vão INTEIROS pro marco ESTORNADA; o marco PAGA de antes fica onde estava (a fita
 * não se reescreve). A régua recomeça do estorno (`reabertaEm`): a emissão cria cobrança NOVA na mesma fatura, lembrete e
 * suspensão contam daqui. Só estorna o pagamento QUE PAGOU (paymentId igual) — evento atrasado de cobrança velha não mexe.
 */
export async function estornarFatura(tx: Tx, e: { faturaId: string; paymentId: string; evento: string; por: string; em: Date }): Promise<boolean> {
  const f = await tx.faturaPlataforma.findUnique({ where: { id: e.faturaId } })
  if (!f || f.status !== 'PAGA' || f.gatewayPaymentId !== e.paymentId) return false
  const r = await tx.faturaPlataforma.updateMany({
    where: { id: f.id, status: 'PAGA', gatewayPaymentId: e.paymentId },
    data: {
      status: 'ESTORNADA', gatewayPaymentId: null, pagaEm: null, pagaOrigem: null, pagaPor: null,
      tentativas: 0, proximaTentativaEm: null, ultimaRecusa: null, recusaDefinitiva: false, retryPausado: false,
      reabertaEm: e.em, suspendeuEm: null,
    },
  })
  if (r.count !== 1) return false
  await registrarEvento(tx, f.id, 'ESTORNADA', 'WEBHOOK', e.paymentId, {
    evento: e.evento, por: e.por, paymentId: e.paymentId,
    pagoAntes: { em: f.pagaEm?.toISOString() ?? null, origem: f.pagaOrigem, por: f.pagaPor },
  })
  await tx.subscription.updateMany({ where: { id: f.subscriptionId, status: 'ACTIVE' }, data: { status: 'PAST_DUE' } })
  await gravarRastro(tx, {
    gerenciadorId: null, acao: ACAO_COBRANCA.ESTORNADA, entidade: { tipo: 'FaturaPlataforma', id: f.id },
    metadata: { companyId: f.companyId, paymentId: e.paymentId, evento: e.evento, por: e.por, valor: Number(f.valor.toString()), reabertaEm: e.em.toISOString() },
  })
  return true
}
