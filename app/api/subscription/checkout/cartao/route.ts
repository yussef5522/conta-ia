// Sprint Asaas 3B (31/05/2026) — POST /api/subscription/checkout/cartao
//
// Cria sessão de checkout HOSTED RECURRENT cartão.
// Retorna a URL pro frontend redirecionar (asaas.com).
//
// 🛡️ Nenhum dado de cartão neste endpoint. Cartão só toca asaas.com.

import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getAuthUser } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { COPY_DOS_PLANOS, ehPlanoId, type PlanoId } from '@/lib/planos/config'
import { planoVigente } from '@/lib/planos/catalogo'
import { decidirCheckout } from '@/lib/cobranca/checkout'
import { isValidCpfCnpj, onlyDigits } from '@/lib/validation/cpf-cnpj'
import { createOrGetCustomerForUser } from '@/lib/asaas/customers'
import {
  buildCheckoutHostedUrl,
  createHostedCheckout,
} from '@/lib/asaas/checkout-hosted'
import { getAsaasEnv } from '@/lib/asaas/client'
import { getOrCreateSubscription } from '@/lib/subscription/queries'

const schema = z.object({
  planId: z.enum(['inicio', 'controle', 'inteligencia', 'performance']),
  ciclo: z.enum(['MONTHLY', 'YEARLY']),
  cpfCnpj: z.string().min(11),
})

function appUrlFromRequest(request: NextRequest): string {
  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host')
  const proto = request.headers.get('x-forwarded-proto') ?? 'https'
  if (process.env.NEXT_PUBLIC_APP_URL) return process.env.NEXT_PUBLIC_APP_URL
  return host ? `${proto}://${host}` : 'https://app.caixaos.com.br'
}

export async function POST(request: NextRequest) {
  const sessionUser = await getAuthUser(request)
  if (!sessionUser) {
    return NextResponse.json({ erro: 'Não autenticado' }, { status: 401 })
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ erro: 'JSON inválido' }, { status: 400 })
  }
  const parsed = schema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json(
      { erro: parsed.error.issues[0]?.message ?? 'Dados inválidos' },
      { status: 400 },
    )
  }

  const cpfCnpjDigits = onlyDigits(parsed.data.cpfCnpj)
  if (!isValidCpfCnpj(cpfCnpjDigits)) {
    return NextResponse.json(
      { erro: 'CPF/CNPJ inválido', code: 'INVALID_CPF_CNPJ' },
      { status: 400 },
    )
  }

  const planId = parsed.data.planId as PlanoId
  // ⭐ R105 (Sprint Admin 1, 02/12/2026): o preço vem do CATÁLOGO (dado com vigência), não do código.
  if (!ehPlanoId(planId)) {
    return NextResponse.json({ erro: 'Plano não existe' }, { status: 400 })
  }
  const plano = await planoVigente(planId)
  if (!plano) {
    // ausência ≠ zero: sem versão vigente o plano não está à venda — nunca um preço default
    return NextResponse.json(
      { erro: 'Este plano está sem preço vigente no catálogo.', code: 'PLANO_SEM_PRECO_VIGENTE' },
      { status: 503 },
    )
  }

  // 🚨 Bloqueio GRANTED
  // ⛔ QUEM ASSINA É A EMPRESA (30/08/2026). `getOrCreateSubscription` CRIARIA uma
  // assinatura pra quem não tem — inclusive pra um funcionário convidado que caísse aqui
  // por um link. Checkout é gesto de DONO.
  const { podeGerenciarPlano } = await import('@/lib/subscription/por-empresa')
  if (!(await podeGerenciarPlano(sessionUser.sub))) {
    return NextResponse.json(
      { erro: 'Só o responsável pela empresa pode contratar ou mudar o plano.', code: 'FORBIDDEN' },
      { status: 403 },
    )
  }
  const sub = await getOrCreateSubscription(sessionUser.sub)
  if (sub.status === 'GRANTED') {
    return NextResponse.json(
      {
        erro: 'Sua conta tem acesso vitalício. Nenhuma assinatura necessária.',
        code: 'GRANTED_NO_CHECKOUT',
      },
      { status: 403 },
    )
  }
  if (sub.status === 'ACTIVE') {
    return NextResponse.json(
      { erro: 'Você já tem uma assinatura ativa.', code: 'ALREADY_ACTIVE' },
      { status: 409 },
    )
  }

  const user = await prisma.user.findUnique({
    where: { id: sessionUser.sub },
    select: { id: true, name: true, email: true, cpfCnpj: true },
  })
  if (!user) {
    return NextResponse.json({ erro: 'User não encontrado' }, { status: 404 })
  }
  if (!user.cpfCnpj) {
    await prisma.user.update({
      where: { id: user.id },
      data: { cpfCnpj: cpfCnpjDigits },
    })
  }

  // Cria customer no Asaas (idempotente)
  await createOrGetCustomerForUser({
    userId: user.id,
    name: user.name,
    email: user.email,
    cpfCnpj: cpfCnpjDigits,
  })

  // Cria checkout hosted
  const ciclo = parsed.data.ciclo
  // ⭐ grandfathering (o guardado) + ⭐ R141 o benefício da assinatura — a MESMA decisão do Pix.
  // Zerou (ou ficou abaixo do mínimo do gateway) → ativa como CORTESIA, sem hosted.
  const decisao = await decidirCheckout(prisma, sub, plano, ciclo, 'checkout:cartao', new Date())
  if (decisao.vai === 'RECUSADO') return NextResponse.json({ erro: 'Assinatura mudou durante o pedido — recarregue.', code: decisao.motivo }, { status: 409 })
  if (decisao.vai === 'ATIVADO_SEM_GATEWAY') {
    return NextResponse.json({ ativadoSemCobranca: true, valor: decisao.valor, cheio: decisao.cheio, beneficio: decisao.beneficio, currentPeriodEnd: decisao.periodoFim.toISOString() })
  }
  const valor = decisao.valor

  const appUrl = appUrlFromRequest(request)
  const checkout = await createHostedCheckout({
    // ⚠️ Sprint 3B post-fix (01/06/2026): customerData REMOVIDO.
    // O Asaas em RECURRENT exige customerData COMPLETO (10 campos: name
    // + email + cpfCnpj + phone + address + addressNumber + postalCode
    // + city ID IBGE + ...) OU NENHUM. Pra evitar coletar endereço/CEP
    // no nosso UI (fricção + sem uso real), NÃO enviamos. Cliente
    // preenche tudo no hosted Asaas (mesmo form do cartão).
    // Detalhes: docs/sprints/asaas-3b-impl.md.
    items: [
      {
        name: `CAIXAOS ${plano.nome} (${ciclo === 'YEARLY' ? 'anual' : 'mensal'})`,
        description: COPY_DOS_PLANOS[plano.codigo].tagline,
        quantity: 1,
        value: Math.round(valor * 100) / 100,
      },
    ],
    callback: {
      successUrl: `${appUrl}/assinar/sucesso`,
      cancelUrl: `${appUrl}/assinar?cancel=1`,
      expiredUrl: `${appUrl}/assinar?expired=1`,
    },
    // ⚠️ CRÍTICO: o externalReference é como o webhook (3C) vai
    // identificar quem pagou. NÃO remover.
    externalReference: `user:${user.id}|plan:${planId}|ciclo:${ciclo}${decisao.cheio > valor ? `|cheio:${decisao.cheio.toFixed(2)}` : ''}`,
    minutesToExpire: 30,
  })

  // Salva checkoutSessionId pra dedup + callback
  await prisma.subscription.updateMany({
    where: { userId: user.id },
    data: { checkoutSessionId: checkout.id },
  })

  const env = getAsaasEnv()
  const checkoutUrl = buildCheckoutHostedUrl(env, checkout.id)

  return NextResponse.json({
    checkoutId: checkout.id,
    checkoutUrl,
    env, // pro front saber se está em sandbox
  })
}
