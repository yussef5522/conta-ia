// ⭐⭐ A ATIVAÇÃO PELO PAGAMENTO DO CHECKOUT — porta única dos 3 caminhos (Sprint Admin 3, 07/12/2026).
//
// O 1º pagamento (checkout Pix ou cartão) chega por TRÊS caminhos: o webhook, o polling do Pix (/status) e,
// no cartão, a volta do hosted (/assinar/sucesso — esta só marca provisório, sem período). Antes cada um
// estendia a assinatura por conta própria: o Pix confirmado pelo polling E pelo webhook SOMAVA dois ciclos
// (o webhook estendia a partir de max(agora, fim atual)) e o polling dava 30 dias onde o webhook dava 1 mês.
//
// Agora: o MESMO paymentId ativa UMA vez (fatura com gatewayPaymentId @unique; sem empresa, o rastro com o
// paymentId é a chave). Período = mês/ano de calendário a partir de max(agora, fim atual). Tudo carimbado.
import type { Prisma } from '@prisma/client'
import { gravarRastro } from '@/lib/admin/rastro'
import { diaBR, fimDoPeriodo, instanteDoDia, type Ciclo, type Forma, type OrigemDoPago } from './regua'
import { registrarEvento } from './fatura'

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
  if (s.companyId && a.valor > 0) {
    const colide = await tx.faturaPlataforma.findUnique({ where: { companyId_periodoInicio: { companyId: s.companyId, periodoInicio: inicio } }, select: { id: true } })
    if (colide) inicio = a.agora // a régua já tem fatura nesse começo: o checkout vira período próprio, sem colidir a chave
    const f = await tx.faturaPlataforma.create({
      data: {
        companyId: s.companyId, subscriptionId: s.id, planId: a.planId ?? s.planId, planoCatalogoId: s.planoCatalogoId,
        ciclo: a.ciclo, periodoInicio: inicio, periodoFim: fimDoPeriodo(inicio, a.ciclo), precoBase: a.valor, desconto: 0,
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
  await gravarRastro(tx, {
    gerenciadorId: null, acao: ACAO_ATIVADA, entidade: { tipo: 'PAYMENT', id: a.paymentId },
    metadata: { subscriptionId: s.id, companyId: s.companyId, valor: a.valor, forma: a.forma, origem: a.origem, por: a.por, faturaId, periodo: [diaBR(inicio), diaBR(fimDoPeriodo(inicio, a.ciclo))] },
  })
  return { ativou: true, periodoFim: fimDoPeriodo(inicio, a.ciclo), faturaId }
}
