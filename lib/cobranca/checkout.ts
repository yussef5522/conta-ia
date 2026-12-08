// ⭐⭐ A ATIVAÇÃO PELO PAGAMENTO DO CHECKOUT — porta única dos 3 caminhos (Sprint Admin 3, 07/12/2026).
//
// O 1º pagamento (checkout Pix ou cartão) chega por TRÊS caminhos: o webhook, o polling do Pix (/status) e,
// no cartão, a volta do hosted (/assinar/sucesso — esta só marca provisório, sem período). Antes cada um
// estendia a assinatura por conta própria: o Pix confirmado pelo polling E pelo webhook SOMAVA dois ciclos
// (o webhook estendia a partir de max(agora, fim atual)) e o polling dava 30 dias onde o webhook dava 1 mês.
//
// Agora: o MESMO paymentId ativa UMA vez (fatura com gatewayPaymentId @unique; sem empresa, o rastro com o
// paymentId é a chave). Período = mês/ano de calendário a partir de max(agora, fim atual). Tudo carimbado.
import type { Prisma, PrismaClient, Subscription } from '@prisma/client'
import { precoParaCobrar } from '@/lib/planos/contrato'
import type { PlanoVigente } from '@/lib/planos/vitrine'
import { gravarRastro } from '@/lib/admin/rastro'
import { diaBR, fimDoPeriodo, instanteDoDia, valorDaFatura, valorDoCheckout, beneficiosDaAssinatura, MINIMO_DO_GATEWAY, type Ciclo, type Forma, type OrigemDoPago, type ValorDaFatura } from './regua'
export { valorDoCheckout }
import { registrarEvento, cortesiaNaFatura } from './fatura'
import { lerReguaVigente } from './regua-do-dono'
import { ancorarDuracaoSePendente } from '@/lib/coupons/ancorar'

const r2 = (n: number) => Math.round(n * 100) / 100
const brl = (v: number) => v.toFixed(2).replace('.', ',')

/** o checkout não vai ao gateway: o benefício zerou o valor (CORTESIA) ou deixou abaixo do mínimo (R140) */
export const checkoutSemGateway = (v: ValorDaFatura) => v.cortesia || v.abaixoDoMinimo

export type DecisaoDoCheckout =
  | { vai: 'GATEWAY'; valor: number; cheio: number; beneficio: string | null }
  | { vai: 'ATIVADO_SEM_GATEWAY'; valor: number; cheio: number; beneficio: string | null; periodoFim: Date }
  | { vai: 'RECUSADO'; motivo: string }

/**
 * ⭐ R141 — a decisão do 1º pagamento, UMA pra Pix e cartão: preço (grandfathering) → benefício → gateway ou
 * cortesia. As duas rotas só traduzem a resposta.
 */
export async function decidirCheckout(
  db: PrismaClient,
  sub: Subscription,
  plano: PlanoVigente,
  ciclo: Ciclo,
  por: string,
  agora: Date,
): Promise<DecisaoDoCheckout> {
  const preco = precoParaCobrar(sub, plano, ciclo)
  const v = valorDoCheckout(sub, plano.codigo, ciclo, preco.valor, agora)
  if (!checkoutSemGateway(v)) return { vai: 'GATEWAY', valor: v.valor, cheio: preco.valor, beneficio: v.descricao }
  const r = await db.$transaction((tx) => ativarSemGateway(tx, {
    subscriptionId: sub.id, planId: plano.codigo, ciclo, base: preco.valor, versaoId: preco.versaoId ?? sub.planoCatalogoId, valor: v, por, agora,
  }))
  if (!r.ok) return { vai: 'RECUSADO', motivo: r.motivo }
  return { vai: 'ATIVADO_SEM_GATEWAY', valor: v.valor, cheio: preco.valor, beneficio: v.descricao, periodoFim: r.periodoFim }
}

export interface AtivacaoSemGateway {
  subscriptionId: string
  planId: string
  ciclo: Ciclo
  /** o preço CHEIO do plano (vira o contratado — a régua aplica o benefício em cima dele) */
  base: number
  versaoId: string | null
  valor: ValorDaFatura
  por: string
  agora: Date
}

export const ACAO_ATIVADA_SEM_GATEWAY = 'ASSINATURA_ATIVADA_SEM_GATEWAY'

/**
 * ⭐ R141 — cupom de 100% (ou que deixa abaixo do mínimo do gateway) ATIVA sem cobrança: a fatura do 1º ciclo
 * nasce e vira CORTESIA carimbada pela porta de sempre (`cortesiaNaFatura`), o contrato (preço CHEIO + ciclo
 * + forma) fica guardado pra régua seguir emitindo — cortesia enquanto o benefício valer, cheia depois.
 * O WHERE repete o status lido: dois cliques não ativam duas vezes.
 */
export async function ativarSemGateway(tx: Tx, a: AtivacaoSemGateway): Promise<{ ok: true; periodoFim: Date; faturaId: string | null } | { ok: false; motivo: 'SEM_ASSINATURA' | 'JA_ATIVA' | 'NAO_E_CORTESIA' }> {
  if (!checkoutSemGateway(a.valor)) return { ok: false, motivo: 'NAO_E_CORTESIA' }
  const s = await tx.subscription.findUnique({ where: { id: a.subscriptionId } })
  if (!s) return { ok: false, motivo: 'SEM_ASSINATURA' }
  if (s.status === 'ACTIVE' || s.status === 'GRANTED') return { ok: false, motivo: 'JA_ATIVA' }
  const inicio = s.currentPeriodEnd && s.currentPeriodEnd.getTime() > a.agora.getTime() ? s.currentPeriodEnd : a.agora
  const fim = fimDoPeriodo(inicio, a.ciclo)
  const tomou = await tx.subscription.updateMany({
    where: { id: s.id, status: s.status },
    data: {
      status: 'ACTIVE', trialEndsAt: null, canceledAt: null, currentPeriodEnd: fim, planId: a.planId,
      precoContratado: a.base, cicloContratado: a.ciclo, planoCatalogoId: a.versaoId, precoContratadoEm: a.agora,
      formaDeCobranca: s.formaDeCobranca ?? 'PIX',
    },
  })
  if (tomou.count !== 1) return { ok: false, motivo: 'JA_ATIVA' }
  await ancorarDuracaoSePendente(tx, s.id, inicio, a.ciclo)
  let faturaId: string | null = null
  if (s.companyId) {
    const regua = await lerReguaVigente(tx, a.agora)
    const f = await tx.faturaPlataforma.create({
      data: {
        companyId: s.companyId, subscriptionId: s.id, planId: a.planId, planoCatalogoId: a.versaoId, ciclo: a.ciclo,
        periodoInicio: inicio, periodoFim: fim, precoBase: a.valor.precoBase, desconto: a.valor.desconto, descontoDescricao: a.valor.descricao,
        valor: a.valor.valor, formaDeCobranca: s.formaDeCobranca ?? 'PIX', vencimento: instanteDoDia(diaBR(a.agora)), status: 'AGENDADA',
        diasRetry: regua.diasRetry.join(','), diaSuspensao: regua.diaSuspensao,
      },
    })
    faturaId = f.id
    await registrarEvento(tx, f.id, 'EMITIDA', 'CHECKOUT', '', { caminho: 'checkout sem gateway', valor: a.valor.valor })
    const abaixo = a.valor.abaixoDoMinimo ? { descricao: `abaixo do mínimo (R$ ${brl(a.valor.valor)} < R$ ${brl(MINIMO_DO_GATEWAY)})${s.descontoOrigem ? ` · ${s.descontoOrigem}` : ''}` } : undefined
    await cortesiaNaFatura(tx, f.id, a.por, a.agora, 'CHECKOUT', abaixo)
  }
  await gravarRastro(tx, {
    gerenciadorId: null, acao: ACAO_ATIVADA_SEM_GATEWAY, entidade: { tipo: 'Subscription', id: s.id },
    metadata: {
      companyId: s.companyId, planId: a.planId, ciclo: a.ciclo, precoCheio: a.base, valor: a.valor.valor, descricao: a.valor.descricao,
      origem: s.descontoOrigem, abaixoDoMinimo: a.valor.abaixoDoMinimo, faturaId, por: a.por, periodo: [diaBR(inicio), diaBR(fim)],
    },
  })
  return { ok: true, periodoFim: fim, faturaId }
}

type Tx = Prisma.TransactionClient

export const ACAO_ATIVADA = 'ASSINATURA_ATIVADA_PELO_PAGAMENTO'

export interface AtivacaoPeloCheckout {
  subscriptionId: string
  paymentId: string
  valor: number
  forma: Forma | null
  ciclo: Ciclo
  planId: string | null
  origem: Extract<OrigemDoPago, 'WEBHOOK' | 'CHECKOUT_PIX' | 'CHECKOUT_CARTAO'>
  por: string
  agora: Date
  /** contrato do grandfathering (contratoNaAtivacao) — vai junto, como antes */
  contrato?: object | null
  cartaoToken?: string | null
  /** cliente do Asaas DONO do token (o hosted cria o próprio) — a próxima cobrança usa ele */
  gatewayCustomerId?: string | null
  gatewaySubscriptionId?: string | null
  /** R134 — token + o que se mostra do cartão (vem do webhook) */
  cartaoMostravel?: Record<string, unknown> | null
}

/** o preço CHEIO por trás do cobrado: o do contrato novo, senão o guardado do mesmo plano+ciclo, senão o próprio cobrado */
function precoCheioDaAtivacao(
  s: { planId: string; precoContratado: { toString(): string } | null; cicloContratado: string | null },
  a: { valor: number; planId: string | null; ciclo: Ciclo; contrato?: object | null },
): number {
  const doContrato = (a.contrato as { precoContratado?: number } | null | undefined)?.precoContratado
  const guardado = s.precoContratado && (a.planId ?? s.planId) === s.planId && s.cicloContratado === a.ciclo ? r2(Number(s.precoContratado.toString())) : null
  const cheio = doContrato ?? guardado ?? a.valor
  return cheio > a.valor ? r2(cheio) : a.valor
}

export type ResultadoDaAtivacao = { ativou: true; periodoFim: Date; faturaId: string | null } | { ativou: false; motivo: 'JA_ATIVADO' | 'GRANTED' | 'SEM_ASSINATURA' }

export async function ativarPeloCheckout(tx: Tx, a: AtivacaoPeloCheckout): Promise<ResultadoDaAtivacao> {
  const s = await tx.subscription.findUnique({ where: { id: a.subscriptionId } })
  if (!s) return { ativou: false, motivo: 'SEM_ASSINATURA' }
  // dados do cartão valem mesmo quando o pagamento já tinha ativado (o webhook traz o token depois do polling)
  const cartao = {
    ...(a.cartaoMostravel ?? {}),
    ...(a.cartaoToken ? { cartaoToken: a.cartaoToken } : {}),
    ...(a.cartaoToken && a.gatewayCustomerId ? { gatewayCustomerId: a.gatewayCustomerId } : {}),
    ...(a.forma && !s.formaDeCobranca ? { formaDeCobranca: a.forma } : {}),
  }
  const jaFatura = await tx.faturaPlataforma.findUnique({ where: { gatewayPaymentId: a.paymentId }, select: { id: true } })
  const jaRastro = jaFatura ? null : await tx.gerenciadorAuditLog.findFirst({ where: { action: ACAO_ATIVADA, entityType: 'PAYMENT', entityId: a.paymentId }, select: { id: true } })
  if (jaFatura || jaRastro) {
    if (Object.keys(cartao).length) await tx.subscription.update({ where: { id: s.id }, data: cartao })
    if (jaFatura) await registrarEvento(tx, jaFatura.id, 'PAGO_REPETIDO', a.origem === 'WEBHOOK' ? 'WEBHOOK' : 'CHECKOUT', a.por, { origem: a.origem })
    return { ativou: false, motivo: 'JA_ATIVADO' }
  }
  if (s.status === 'GRANTED') return { ativou: false, motivo: 'GRANTED' }

  let inicio = s.currentPeriodEnd && s.currentPeriodEnd.getTime() > a.agora.getTime() ? s.currentPeriodEnd : a.agora
  let faturaId: string | null = null
  // R141 — o cobrado pode vir com o benefício (cupom/cortesia): a fatura guarda o CHEIO e o desconto, carimbados
  const precoCheio = precoCheioDaAtivacao(s, a)
  const doBeneficio = precoCheio > a.valor ? valorDaFatura(precoCheio, a.ciclo, beneficiosDaAssinatura(s, a.planId ?? s.planId), inicio) : null
  if (s.companyId && a.valor > 0) {
    const colide = await tx.faturaPlataforma.findUnique({ where: { companyId_periodoInicio: { companyId: s.companyId, periodoInicio: inicio } }, select: { id: true } })
    if (colide) inicio = a.agora // a régua já tem fatura nesse começo: o checkout vira período próprio, sem colidir a chave
    const f = await tx.faturaPlataforma.create({
      data: {
        companyId: s.companyId, subscriptionId: s.id, planId: a.planId ?? s.planId, planoCatalogoId: s.planoCatalogoId,
        ciclo: a.ciclo, periodoInicio: inicio, periodoFim: fimDoPeriodo(inicio, a.ciclo), precoBase: precoCheio, desconto: r2(precoCheio - a.valor),
        descontoDescricao: precoCheio > a.valor ? (doBeneficio?.descricao ?? `desconto R$ ${brl(r2(precoCheio - a.valor))}`) : null,
        valor: a.valor, formaDeCobranca: a.forma ?? 'PIX', vencimento: instanteDoDia(diaBR(a.agora)),
        status: 'PAGA', gatewayPaymentId: a.paymentId, pagaEm: a.agora, pagaOrigem: a.origem, pagaPor: a.por,
      },
    })
    faturaId = f.id
    await registrarEvento(tx, f.id, 'EMITIDA', 'CHECKOUT', '', { caminho: 'checkout', forma: a.forma })
    await registrarEvento(tx, f.id, 'PAGA', a.origem === 'WEBHOOK' ? 'WEBHOOK' : 'CHECKOUT', '', { origem: a.origem, por: a.por })
  }
  await tx.subscription.update({
    where: { id: s.id },
    data: {
      status: 'ACTIVE', trialEndsAt: null, canceledAt: null, currentPeriodEnd: fimDoPeriodo(inicio, a.ciclo),
      ...(a.planId ? { planId: a.planId } : {}),
      ...(a.gatewaySubscriptionId && !s.gatewaySubscriptionId ? { gatewaySubscriptionId: a.gatewaySubscriptionId } : {}),
      ...cartao,
      ...(a.contrato ?? {}),
    },
  })
  await ancorarDuracaoSePendente(tx, s.id, inicio, a.ciclo)
  await gravarRastro(tx, {
    gerenciadorId: null, acao: ACAO_ATIVADA, entidade: { tipo: 'PAYMENT', id: a.paymentId },
    metadata: {
      subscriptionId: s.id, companyId: s.companyId, valor: a.valor, forma: a.forma, origem: a.origem, por: a.por, faturaId, periodo: [diaBR(inicio), diaBR(fimDoPeriodo(inicio, a.ciclo))],
      ...(precoCheio > a.valor ? { precoCheio, beneficio: s.descontoOrigem ?? 'cortesia' } : {}),
    },
  })
  return { ativou: true, periodoFim: fimDoPeriodo(inicio, a.ciclo), faturaId }
}
