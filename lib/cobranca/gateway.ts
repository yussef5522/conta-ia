// ⭐ O GATEWAY da régua (Sprint Admin 3, 07/12/2026) — a interface que a régua conhece, e a do Asaas.
// A régua nunca fala com `fetch`: recebe um `GatewayDeCobranca`. Teste injeta um falso (falha simulada);
// prod usa o Asaas — SANDBOX enquanto o dono não virar a chave (ASAAS_ENV + $aact_hmlg_).
// ⛔ Nada aqui loga corpo/erro cru: o motivo de falha volta como CÓDIGO (o do Asaas) ou como classe.
import { asaasRequest } from '@/lib/asaas/client'
import { AsaasApiError, AsaasNetworkError } from '@/lib/asaas/errors'
import type { Forma } from './regua'

export interface NovaCobranca {
  customerId: string
  forma: Forma
  valor: number
  vencimento: string // YYYY-MM-DD
  descricao: string
  referencia: string // externalReference = "fatura:<id>"
}

export type ResultadoDoCartao = { ok: true; status: string } | { ok: false; motivo: string }

export interface GatewayDeCobranca {
  /** a cobrança que já existe com esta referência (o cron pode ter caído entre o gateway e o banco) */
  buscarPorReferencia(referencia: string): Promise<{ id: string } | null>
  criarCobranca(c: NovaCobranca): Promise<{ id: string }>
  /** cobra a MESMA cobrança com o token guardado (retry nunca cria cobrança nova) */
  cobrarCartao(paymentId: string, cartaoToken: string): Promise<ResultadoDoCartao>
  /** o token do cartão de um pagamento já feito (o webhook nem sempre traz) */
  tokenDoCartao(paymentId: string): Promise<string | null>
}

const PAGO = new Set(['CONFIRMED', 'RECEIVED', 'RECEIVED_IN_CASH'])

function motivoDe(e: unknown): string {
  if (e instanceof AsaasApiError) return `ASAAS_${e.statusCode}:${e.body?.errors?.[0]?.code ?? 'sem_codigo'}`
  if (e instanceof AsaasNetworkError) return 'ASAAS_REDE'
  return 'ERRO_INESPERADO'
}

export const gatewayAsaas: GatewayDeCobranca = {
  async buscarPorReferencia(referencia) {
    const r = await asaasRequest<{ data?: Array<{ id: string; deleted?: boolean }> }>(
      `/payments?externalReference=${encodeURIComponent(referencia)}&limit=1`,
    )
    const p = (r.data ?? []).find((x) => !x.deleted)
    return p ? { id: p.id } : null
  },
  async criarCobranca(c) {
    const p = await asaasRequest<{ id: string }>('/payments', {
      method: 'POST',
      body: {
        customer: c.customerId, billingType: c.forma, value: c.valor, dueDate: c.vencimento,
        description: c.descricao, externalReference: c.referencia,
      },
    })
    return { id: p.id }
  },
  async cobrarCartao(paymentId, cartaoToken) {
    try {
      const p = await asaasRequest<{ status?: string }>(`/payments/${encodeURIComponent(paymentId)}/payWithCreditCard`, {
        method: 'POST', body: { creditCardToken: cartaoToken },
      })
      return p.status && PAGO.has(p.status) ? { ok: true, status: p.status } : { ok: false, motivo: `STATUS_${p.status ?? 'VAZIO'}` }
    } catch (e) {
      return { ok: false, motivo: motivoDe(e) }
    }
  },
  async tokenDoCartao(paymentId) {
    try {
      const p = await asaasRequest<{ creditCard?: { creditCardToken?: string } }>(`/payments/${encodeURIComponent(paymentId)}`)
      return p.creditCard?.creditCardToken ?? null
    } catch {
      return null
    }
  },
}

export { motivoDe as motivoDoErroDoGateway }
