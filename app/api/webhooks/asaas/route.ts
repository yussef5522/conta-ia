// Sprint Asaas FATIA 3C (02/06/2026) — POST /api/webhooks/asaas
//
// Recebe eventos do Asaas. Fluxo:
//   1. Valida header `asaas-access-token` (timingSafeEqual) → 401 se inválido
//   2. Parse body JSON
//   3. Idempotência: se asaasEventId já existe em WebhookEvent → 200 imediato
//   4. Cria WebhookEvent (status=RECEIVED) — UNIQUE garante race-safety
//   5. Roteia por event type:
//        - ACTIVATE  → Subscription.status=ACTIVE + currentPeriodEnd estende
//        - PAST_DUE  → Subscription.status=PAST_DUE
//        - CANCEL    → Subscription.status=CANCELED + canceledAt
//        - IGNORE    → grava como IGNORED (auditoria)
//   6. Marca status final (PROCESSED / IGNORED / ERROR)
//   7. Retorna 200 (exceto auth fail = 401)
//
// 🛡️ Segurança:
//   - Token NUNCA aparece em log
//   - Subscription não localizada → ERROR + 200 (não trava fila Asaas)
//   - Doc Asaas: 15 falhas consecutivas pausam a fila

import { validadeDoFormulario } from '@/lib/cobranca/validade'
import { NextRequest, NextResponse } from 'next/server'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/db'
import { ehPlanoId } from '@/lib/planos/config'
import { versoesDoPlano } from '@/lib/planos/catalogo'
import { contratoNaAtivacao } from '@/lib/planos/contrato'
import {
  validateAsaasToken,
  parseExternalReference,
  calculateNextPeriodEnd,
  routeEvent,
} from '@/lib/asaas/webhook'
import { beneficiosDaAssinatura } from '@/lib/cobranca/regua'
import { pagarFatura, estornarFatura } from '@/lib/cobranca/fatura'
import { marcarVencida, ehReferenciaDeFatura } from '@/lib/cobranca/ciclo'
import { ativarPeloCheckout } from '@/lib/cobranca/checkout'
import { gatewayAsaas } from '@/lib/cobranca/gateway'
import type { Forma } from '@/lib/cobranca/regua'
import type {
  AsaasWebhookEvent,
  WebhookEventStatus,
} from '@/lib/asaas/types'

const ACCESS_TOKEN_HEADER = 'asaas-access-token'

interface IdentifiedSubscription {
  id: string
  userId: string
  status: string
  currentPeriodEnd: Date | null
  gatewaySubscriptionId: string | null
  // ⭐ R105 — o contrato guardado (grandfathering): só a ativação que muda plano/ciclo o reescreve
  planId: string
  precoContratado: Prisma.Decimal | null
  cicloContratado: string | null
  // ⭐ R141 — o benefício (cupom/cortesia) com que o checkout cobrou: o contrato guarda o CHEIO
  descontoTipo: string | null
  descontoValor: Prisma.Decimal | null
  descontoAte: Date | null
  mesesGratisAte: Date | null
  descontoOrigem: string | null
  descontoPlano: string | null
}

const SELECT_IDENTIFICADA = {
  id: true,
  userId: true,
  status: true,
  currentPeriodEnd: true,
  gatewaySubscriptionId: true,
  planId: true,
  precoContratado: true,
  cicloContratado: true,
  descontoTipo: true,
  descontoValor: true,
  descontoAte: true,
  mesesGratisAte: true,
  descontoOrigem: true,
  descontoPlano: true,
} as const

export async function POST(request: NextRequest) {
  // ============================================================
  // 1. Validação de origem
  // ============================================================
  const expected = (process.env.ASAAS_WEBHOOK_TOKEN ?? '').trim()
  if (!expected) {
    // Config faltando — falha fechada. Loga sem expor nada.
    console.error('[webhook] ASAAS_WEBHOOK_TOKEN não configurado')
    return new NextResponse('Unauthorized', { status: 401 })
  }
  const received = request.headers.get(ACCESS_TOKEN_HEADER)
  if (!validateAsaasToken(received, expected)) {
    console.error('[webhook] auth fail', {
      hasHeader: !!received,
      // NUNCA loga o conteúdo do token recebido nem o esperado.
    })
    return new NextResponse('Unauthorized', { status: 401 })
  }

  // ============================================================
  // 2. Parse body
  // ============================================================
  let body: AsaasWebhookEvent
  try {
    body = (await request.json()) as AsaasWebhookEvent
  } catch {
    console.error('[webhook] body JSON inválido')
    return NextResponse.json({ ok: false, erro: 'Invalid JSON' }, { status: 400 })
  }

  const asaasEventId = body?.id
  const eventType = body?.event
  if (!asaasEventId || !eventType) {
    console.error('[webhook] body sem id/event', {
      hasId: !!asaasEventId,
      hasEvent: !!eventType,
    })
    return NextResponse.json(
      { ok: false, erro: 'Body must include id and event' },
      { status: 400 },
    )
  }

  // ============================================================
  // 3. Idempotência (fast path)
  // ============================================================
  const existing = await prisma.webhookEvent.findUnique({
    where: { asaasEventId },
    select: { id: true, status: true },
  })
  if (existing) {
    console.log('[webhook] idempotent skip', {
      asaasEventId,
      eventType,
      previousStatus: existing.status,
    })
    return NextResponse.json({
      ok: true,
      eventId: asaasEventId,
      status: 'IDEMPOTENT_SKIP',
    })
  }

  // ============================================================
  // 4. Roteia + processa
  // ============================================================
  const action = routeEvent(eventType)
  const paymentId = body.payment?.id ?? null
  const payloadStr = JSON.stringify(body)

  // Caso IGNORE: grava + retorna sem processar
  if (action === 'IGNORE') {
    await safeCreateWebhookEvent({
      asaasEventId,
      eventType,
      paymentId,
      subscriptionId: null,
      payload: payloadStr,
      status: 'IGNORED',
      errorMessage: null,
    })
    return NextResponse.json({
      ok: true,
      eventId: asaasEventId,
      status: 'IGNORED',
    })
  }

  // Casos com efeito → precisa identificar Subscription
  const identified = await identifySubscription(body)
  if (!identified) {
    console.warn('[webhook] subscription não localizada', {
      asaasEventId,
      eventType,
      paymentId,
      // externalReference é controlado por nós — seguro pra log de debug
      externalReference: body.payment?.externalReference ?? null,
      asaasCustomerId: body.payment?.customer ?? null,
      asaasSubscriptionId: body.payment?.subscription ?? null,
    })
    await safeCreateWebhookEvent({
      asaasEventId,
      eventType,
      paymentId,
      subscriptionId: null,
      payload: payloadStr,
      status: 'ERROR',
      errorMessage: 'Subscription não localizada (externalReference/gatewayIds não bateram).',
    })
    // 200 pra Asaas não travar fila (15 falhas consecutivas pausam)
    return NextResponse.json({
      ok: true,
      eventId: asaasEventId,
      status: 'ERROR',
    })
  }

  // ⭐⭐ R105 — GRANDFATHERING (Sprint Admin 1, 02/12/2026): na ativação, a assinatura passa a
  // GUARDAR o contrato — o valor que o gateway COBROU, o plano e o ciclo do externalReference.
  // Renovação do mesmo plano+ciclo não reescreve (o preço nasce uma vez). Sem ref → não mexe.
  let contrato: ReturnType<typeof contratoNaAtivacao> = null
  if (action === 'ACTIVATE') {
    const ref = parseExternalReference(body.payment?.externalReference)
    if (ref && ehPlanoId(ref.planId)) {
      contrato = contratoNaAtivacao(
        identified,
        { planId: ref.planId, ciclo: ref.ciclo },
        body.payment?.value,
        await versoesDoPlano(ref.planId),
        new Date(),
        beneficiosDaAssinatura(identified, ref.planId), // R141 — o checkout cobrou COM o benefício
        ref.cheio ?? null, // R141 — o cheio declarado pelo checkout
      )
    }
  }

  // ⭐⭐ Sprint Admin 3 — a fatura da RÉGUA (emitida por nós) é achada pelo paymentId ou pela referência
  // "fatura:<id>". Pix, boleto e cartão passam pelo MESMO caminho (billingType não muda a porta, só o carimbo).
  const faturaDaRegua = await acharFaturaDaRegua(body)
  const forma = formaDoPagamento(body.payment?.billingType)
  let cartaoToken = body.payment?.creditCard?.creditCardToken ?? null
  if (action === 'ACTIVATE' && forma === 'CREDIT_CARD' && !cartaoToken && paymentId) {
    cartaoToken = await gatewayAsaas.tokenDoCartao(paymentId) // o webhook nem sempre traz; fora da transação (rede)
  }

  // Aplica efeito + grava WebhookEvent no MESMO atomic
  try {
    await prisma.$transaction(async (tx) => {
      // Cria WebhookEvent (race-safe via UNIQUE em asaasEventId)
      await tx.webhookEvent.create({
        data: {
          asaasEventId,
          eventType,
          paymentId,
          subscriptionId: identified.id,
          payload: payloadStr,
          status: 'PROCESSED',
          processedAt: new Date(),
        },
      })

      if (action === 'ACTIVATE' && faturaDaRegua) {
        const r = await pagarFatura(tx, {
          faturaId: faturaDaRegua, origem: 'WEBHOOK', por: `webhook:${asaasEventId}`, em: new Date(),
          eventoOrigem: 'WEBHOOK', detalhe: { billingType: body.payment?.billingType ?? null, paymentId },
        })
        if (!r.ok) throw new Error(`fatura da régua não recebeu o pagamento: ${r.erro}`)
        if (cartaoToken) {
          await tx.subscription.update({ where: { id: identified.id }, data: { ...dadosDoCartao(cartaoToken, body), ...(body.payment?.customer ? { gatewayCustomerId: body.payment.customer } : {}) } })
        }
      } else if (action === 'ACTIVATE') {
        // ⭐ o 1º pagamento (checkout): a MESMA porta do polling do Pix — o mesmo paymentId ativa UMA vez
        if (!paymentId) throw new Error('pagamento sem id')
        await ativarPeloCheckout(tx, {
          subscriptionId: identified.id, paymentId, valor: Number(body.payment?.value ?? 0), forma,
          ciclo: inferCiclo(body) ?? 'MONTHLY', planId: parseExternalReference(body.payment?.externalReference)?.planId ?? null,
          origem: 'WEBHOOK', por: `webhook:${asaasEventId}`, agora: new Date(), contrato,
          cartaoToken, gatewayCustomerId: body.payment?.customer ?? null, gatewaySubscriptionId: body.payment?.subscription ?? null,
          cartaoMostravel: cartaoToken ? dadosDoCartao(cartaoToken, body) : null,
        })
      } else if (faturaDaRegua && paymentId && (eventType === 'PAYMENT_REFUNDED' || eventType === 'PAYMENT_CHARGEBACK_REQUESTED')) {
        // ⭐⭐ R139 — estorno DESFAZ: a fatura reabre (marco ESTORNADA), a assinatura NÃO é cancelada
        await estornarFatura(tx, { faturaId: faturaDaRegua, paymentId, evento: eventType, por: `webhook:${asaasEventId}`, em: new Date() })
      } else if (faturaDaRegua && action === 'CANCEL') {
        // cobrança da régua apagada no gateway (ex.: reemissão) — a assinatura não se cancela por isso
      } else if (action === 'PAST_DUE' && faturaDaRegua) {
        await marcarVencida(tx, faturaDaRegua, 'WEBHOOK')
        await tx.subscription.updateMany({ where: { id: identified.id, status: 'ACTIVE' }, data: { status: 'PAST_DUE' } })
      } else if (action === 'PAST_DUE') {
        await tx.subscription.update({
          where: { id: identified.id },
          data: { status: 'PAST_DUE' },
        })
      } else if (action === 'CANCEL') {
        await tx.subscription.update({
          where: { id: identified.id },
          data: {
            status: 'CANCELED',
            canceledAt: new Date(),
          },
        })
      }
    })

    console.log('[webhook] processed', {
      asaasEventId,
      eventType,
      action,
      subscriptionId: identified.id,
    })
    return NextResponse.json({
      ok: true,
      eventId: asaasEventId,
      status: 'PROCESSED',
      action,
    })
  } catch (err) {
    // Race: outro request criou o WebhookEvent no meio. Idempotência
    // garantida pela UNIQUE. Tratamos como sucesso.
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === 'P2002'
    ) {
      console.log('[webhook] race idempotent (P2002)', {
        asaasEventId,
        eventType,
      })
      return NextResponse.json({
        ok: true,
        eventId: asaasEventId,
        status: 'IDEMPOTENT_RACE',
      })
    }
    // Outro erro inesperado: registra como ERROR mas retorna 200 pra
    // Asaas não travar fila. Investigação manual via logs.
    const msg = err instanceof Error ? err.message : 'unknown error'
    console.error('[webhook] processamento falhou', {
      asaasEventId,
      eventType,
      action,
      subscriptionId: identified.id,
      err: msg,
    })
    await safeCreateWebhookEvent({
      asaasEventId,
      eventType,
      paymentId,
      subscriptionId: identified.id,
      payload: payloadStr,
      status: 'ERROR',
      errorMessage: msg,
    })
    return NextResponse.json({
      ok: true,
      eventId: asaasEventId,
      status: 'ERROR',
    })
  }
}

// ============================================================
// Helpers internos
// ============================================================

/**
 * 3 camadas pra achar Subscription:
 *   1. externalReference (preferida — controlada por nós)
 *   2. gatewaySubscriptionId (cartão Asaas)
 *   3. gatewayCustomerId (fallback Pix one-off)
 */
async function identifySubscription(
  body: AsaasWebhookEvent,
): Promise<IdentifiedSubscription | null> {
  const payment = body.payment
  if (!payment) return null

  // Camada 0 (Sprint Admin 3): a fatura da régua — a assinatura é a dela
  const faturaId = await acharFaturaDaRegua(body)
  if (faturaId) {
    const f = await prisma.faturaPlataforma.findUnique({ where: { id: faturaId }, select: { subscriptionId: true } })
    const sub = f && (await prisma.subscription.findUnique({ where: { id: f.subscriptionId }, select: SELECT_IDENTIFICADA }))
    if (sub) return sub
  }

  // Camada 1: externalReference
  const parsed = parseExternalReference(payment.externalReference)
  if (parsed) {
    const sub = await prisma.subscription.findUnique({
      where: { userId: parsed.userId },
      select: SELECT_IDENTIFICADA,
    })
    if (sub) return sub
  }

  // Camada 2: gatewaySubscriptionId (Asaas cartão)
  if (payment.subscription) {
    const sub = await prisma.subscription.findFirst({
      where: { gatewaySubscriptionId: payment.subscription },
      select: SELECT_IDENTIFICADA,
    })
    if (sub) return sub
  }

  // Camada 3: gatewayCustomerId (fallback Pix)
  if (payment.customer) {
    const sub = await prisma.subscription.findFirst({
      where: { gatewayCustomerId: payment.customer },
      select: SELECT_IDENTIFICADA,
    })
    if (sub) return sub
  }

  return null
}

/** a fatura da régua deste pagamento: pelo paymentId (emitida por nós) ou pela referência "fatura:<id>" */
async function acharFaturaDaRegua(body: AsaasWebhookEvent): Promise<string | null> {
  const p = body.payment
  if (!p) return null
  // já paga (pela régua OU pelo checkout) → a porta do pago devolve PAGO_REPETIDO: nada estende 2×
  const porPagamento = p.id ? await prisma.faturaPlataforma.findUnique({ where: { gatewayPaymentId: p.id }, select: { id: true } }) : null
  if (porPagamento) return porPagamento.id
  const id = ehReferenciaDeFatura(p.externalReference)
  if (!id) return null
  const f = await prisma.faturaPlataforma.findUnique({ where: { id }, select: { id: true } })
  return f?.id ?? null
}

/** R134 — o que se GUARDA do cartão: o token + o que se MOSTRA (últimos 4, bandeira). Número completo nunca vem nem fica.
 *  ⛔ R170 ④a (11/12/2026) — VALIDADE: a lei pediu "gravada no 1º checkout (webhook traz)", e o webhook NÃO traz. Provas no
 *  repo: o objeto `payment.creditCard` do Asaas (lib/asaas/types.ts) só tem token/últimos 4/bandeira; o GET /payments/{id}
 *  (gateway.tokenDoCartao) idem; o checkout é HOSPEDADO (o cartão é digitado no Asaas — __tests__/asaas/checkout-hosted
 *  prova que nenhum campo de validade passa por nós). Então NULL = DESCONHECIDA, declarada: a tela diz "validade não
 *  informada", o aviso de validade não afirma mês que não sabe, e a rede de baixo é a recusa "cartão vencido" virar
 *  DEFINITIVA (R170 ④d: para de tentar e pede cartão novo). Se um payload futuro trouxer expiryMonth/expiryYear, grava. */
function dadosDoCartao(token: string, body: AsaasWebhookEvent) {
  const cc = body.payment?.creditCard
  const u4 = (cc?.creditCardNumber ?? '').replace(/\D/g, '').slice(-4)
  return {
    cartaoToken: token, cartaoUltimos4: u4.length === 4 ? u4 : null, cartaoBandeira: cc?.creditCardBrand ?? null,
    cartaoValidade: validadeDoPayload(cc), cartaoGuardadoEm: new Date(), cartaoInvalidoEm: null,
  }
}

/** "MM/AAAA" só se o payload DECLARAR mês e ano (hoje o Asaas não manda — ver acima); senão null = desconhecida */
function validadeDoPayload(cc: unknown): string | null {
  const c = (cc ?? {}) as { expiryMonth?: unknown; expiryYear?: unknown }
  const mes = String(c.expiryMonth ?? '').replace(/\D/g, '')
  const ano = String(c.expiryYear ?? '').replace(/\D/g, '')
  if (!/^(0?[1-9]|1[0-2])$/.test(mes) || !/^(\d{2}|\d{4})$/.test(ano)) return null
  return validadeDoFormulario(mes, ano)
}

function formaDoPagamento(b: string | null | undefined): Forma | null {
  return b === 'PIX' || b === 'BOLETO' || b === 'CREDIT_CARD' ? b : null
}

/** Infere ciclo do externalReference, com fallback MONTHLY. */
function inferCiclo(body: AsaasWebhookEvent): 'MONTHLY' | 'YEARLY' | null {
  const parsed = parseExternalReference(body.payment?.externalReference)
  return parsed?.ciclo ?? null
}

/**
 * Cria WebhookEvent ignorando colisão UNIQUE (idempotência race).
 * Usado nos paths IGNORE / ERROR (fora do $transaction principal).
 */
async function safeCreateWebhookEvent(data: {
  asaasEventId: string
  eventType: string
  paymentId: string | null
  subscriptionId: string | null
  payload: string
  status: WebhookEventStatus
  errorMessage: string | null
}): Promise<void> {
  try {
    await prisma.webhookEvent.create({
      data: {
        asaasEventId: data.asaasEventId,
        eventType: data.eventType,
        paymentId: data.paymentId,
        subscriptionId: data.subscriptionId,
        payload: data.payload,
        status: data.status,
        errorMessage: data.errorMessage,
        processedAt: new Date(),
      },
    })
  } catch (err) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === 'P2002'
    ) {
      // Race idempotente — outro request já gravou. OK.
      return
    }
    throw err
  }
}
