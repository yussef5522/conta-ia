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
    // Decode externalReference pra pegar plan/ciclo/dias
    const ref = payment.externalReference ?? ''
    const matchPlan = ref.match(/plan:([^|]+)/)
    const matchCiclo = ref.match(/ciclo:([^|]+)/)
    const matchDias = ref.match(/dias:(\d+)/)
    const planId = (matchPlan?.[1] ?? 'inteligencia') as PlanoId
    const dias = matchDias ? parseInt(matchDias[1], 10) : 30
    const currentPeriodEnd = new Date(Date.now() + dias * 24 * 60 * 60 * 1000)

    // ⭐⭐ R105 — GRANDFATHERING (Sprint Admin 1, 02/12/2026). Este é o 2º caminho de ATIVAÇÃO (o 1º é
    // o webhook): os dois gravam o contrato pela MESMA decisão (`contratoNaAtivacao`). Sem isto, o
    // polling trocava o `planId` e deixava o preço do plano VELHO no registro — e o webhook, vendo
    // "mesmo plano com preço", não corrigia mais.
    const refParsed = parseExternalReference(payment.externalReference)
    let contrato: ReturnType<typeof contratoNaAtivacao> = null
    const atual = await prisma.subscription.findUnique({
      where: { userId: sessionUser.sub },
      select: { planId: true, precoContratado: true, cicloContratado: true, status: true },
    })
    if (atual && atual.status !== 'GRANTED' && refParsed && ehPlanoId(refParsed.planId)) {
      contrato = contratoNaAtivacao(
        atual,
        { planId: refParsed.planId, ciclo: refParsed.ciclo },
        payment.value,
        await versoesDoPlano(refParsed.planId),
        new Date(),
      )
    }

    await prisma.subscription.updateMany({
      where: { userId: sessionUser.sub, status: { not: 'GRANTED' } },
      data: {
        status: 'ACTIVE',
        planId,
        trialEndsAt: null,
        currentPeriodEnd,
        // ciclo registrado via reference no Asaas (3C webhook usará)
        ...(contrato ?? {}),
      },
    })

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
