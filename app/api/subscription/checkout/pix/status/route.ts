// Sprint Asaas 3B (31/05/2026) — GET /api/subscription/checkout/pix/status
//
// Polling chamado pela UI a cada 3s. Quando Asaas reportar RECEIVED/
// CONFIRMED, marca Subscription ACTIVE + currentPeriodEnd.
//
// ⚠️ Webhook (3C) é a fonte definitiva. Esse polling é UX rápida.

import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getAuthUser } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { getPaymentStatus, isPaymentConfirmed } from '@/lib/asaas/pix'
import { ehPlanoId, type PlanoId } from '@/lib/planos/config'
import { versoesDoPlano } from '@/lib/planos/catalogo'
import { contratoNaAtivacao } from '@/lib/planos/contrato'
import { parseExternalReference } from '@/lib/asaas/webhook'
import { ativarPeloCheckout } from '@/lib/cobranca/checkout'
import { beneficiosDaAssinatura } from '@/lib/cobranca/regua'

const querySchema = z.object({
  paymentId: z.string().min(5),
})

export async function GET(request: NextRequest) {
  const sessionUser = await getAuthUser(request)
  if (!sessionUser) {
    return NextResponse.json({ erro: 'Não autenticado' }, { status: 401 })
  }

  const url = new URL(request.url)
  const parsed = querySchema.safeParse({
    paymentId: url.searchParams.get('paymentId') ?? '',
  })
  if (!parsed.success) {
    return NextResponse.json({ erro: 'paymentId obrigatório' }, { status: 400 })
  }

  const payment = await getPaymentStatus(parsed.data.paymentId)

  // 🛡️ Confirma que o paymentId pertence ao user (multi-tenant defesa)
  // O externalReference que salvamos tem `user:USERID|plan:...|ciclo:...|dias:DIAS`
  const expectedPrefix = `user:${sessionUser.sub}|`
  if (
    payment.externalReference &&
    !payment.externalReference.startsWith(expectedPrefix)
  ) {
    return NextResponse.json(
      { erro: 'paymentId não pertence ao usuário' },
      { status: 403 },
    )
  }

  // Confirmado: ativa subscription
  if (isPaymentConfirmed(payment.status)) {
    // ⭐⭐ Sprint Admin 3 (07/12/2026) — a MESMA porta do webhook (`ativarPeloCheckout`): o mesmo paymentId
    // ativa UMA vez. Antes o polling dava 30 dias e o webhook somava +1 mês em cima (dois ciclos por um Pix).
    // ⭐ R105 — o contrato (grandfathering) segue pela MESMA decisão (`contratoNaAtivacao`).
    const refParsed = parseExternalReference(payment.externalReference)
    const atual = await prisma.subscription.findUnique({
      where: { userId: sessionUser.sub },
      select: { id: true, planId: true, precoContratado: true, cicloContratado: true, status: true, descontoTipo: true, descontoValor: true, descontoAte: true, mesesGratisAte: true, descontoOrigem: true, descontoPlano: true },
    })
    if (!atual) return NextResponse.json({ erro: 'assinatura não encontrada' }, { status: 404 })
    let contrato: ReturnType<typeof contratoNaAtivacao> = null
    if (atual.status !== 'GRANTED' && refParsed && ehPlanoId(refParsed.planId)) {
      contrato = contratoNaAtivacao(atual, { planId: refParsed.planId, ciclo: refParsed.ciclo }, payment.value, await versoesDoPlano(refParsed.planId), new Date(), beneficiosDaAssinatura(atual, refParsed.planId), refParsed.cheio ?? null)
    }
    const planId: PlanoId | null = refParsed && ehPlanoId(refParsed.planId) ? refParsed.planId : null
    const r = await prisma.$transaction((tx) => ativarPeloCheckout(tx, {
      subscriptionId: atual.id, paymentId: parsed.data.paymentId, valor: Number(payment.value ?? 0), forma: 'PIX',
      ciclo: refParsed?.ciclo ?? 'MONTHLY', planId, origem: 'CHECKOUT_PIX', por: 'checkout:pix-status', agora: new Date(), contrato,
    }))
    const sub = await prisma.subscription.findUnique({ where: { id: atual.id }, select: { currentPeriodEnd: true } })
    const currentPeriodEnd = r.ativou ? r.periodoFim : sub?.currentPeriodEnd ?? new Date()

    return NextResponse.json({
      status: 'CONFIRMED',
      asaasStatus: payment.status,
      currentPeriodEnd: currentPeriodEnd.toISOString(),
    })
  }

  return NextResponse.json({
    status: 'PENDING',
    asaasStatus: payment.status,
  })
}
