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

/** recusa: o CÓDIGO e o TEXTO do gateway (o mapa R135 classifica; o texto nunca carrega segredo — é a mensagem do banco) */
export type ResultadoDoCartao = { ok: true; status: string } | { ok: false; motivo: string; texto: string | null }

export interface CartaoParaTokenizar {
  numero: string; nomeNoCartao: string; mesValidade: string; anoValidade: string; cvv: string
  titular: { nome: string; email: string; cpfCnpj: string; cep: string; numeroEndereco: string; telefone: string }
}
export interface CartaoGuardado { token: string; ultimos4: string | null; bandeira: string | null }

export interface GatewayDeCobranca {
  /** a cobrança que já existe com esta referência (o cron pode ter caído entre o gateway e o banco) */
  buscarPorReferencia(referencia: string): Promise<{ id: string } | null>
  criarCobranca(c: NovaCobranca): Promise<{ id: string }>
  /** cobra a MESMA cobrança com o token guardado (retry nunca cria cobrança nova) */
  cobrarCartao(paymentId: string, cartaoToken: string): Promise<ResultadoDoCartao>
  /** o token do cartão de um pagamento já feito (o webhook nem sempre traz) */
  tokenDoCartao(paymentId: string): Promise<string | null>
  /** R134 — trocar cartão SEM cobrar: o número passa só em memória, vai pro Asaas e volta o token */
  tokenizar(customerId: string, c: CartaoParaTokenizar, ip: string): Promise<{ ok: true; cartao: CartaoGuardado } | { ok: false; motivo: string; texto: string | null }>
  /** R137 — "pagar com Pix agora": a MESMA cobrança vira Pix (medido 08/12: mesmo id, e o cartão segue podendo pagar) */
  pixDaFatura(paymentId: string): Promise<{ copiaECola: string; imagemBase64: string } | null>
  /** R137 — a página da fatura no Asaas (o cliente paga com cartão digitado LÁ — o número nunca passa por nós) */
  linkDaFatura(paymentId: string, forma: Forma): Promise<string | null>
}

const PAGO = new Set(['CONFIRMED', 'RECEIVED', 'RECEIVED_IN_CASH'])

function textoDe(e: unknown): string | null {
  if (e instanceof AsaasApiError) return e.body?.errors?.[0]?.description?.slice(0, 200) ?? null
  return null
}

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
      return p.status && PAGO.has(p.status) ? { ok: true, status: p.status } : { ok: false, motivo: `STATUS_${p.status ?? 'VAZIO'}`, texto: null }
    } catch (e) {
      return { ok: false, motivo: motivoDe(e), texto: textoDe(e) }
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
  async tokenizar(customerId, c, ip) {
    try {
      const r = await asaasRequest<{ creditCardToken?: string; creditCardNumber?: string; creditCardBrand?: string }>('/creditCard/tokenizeCreditCard', {
        method: 'POST',
        body: {
          customer: customerId,
          creditCard: { holderName: c.nomeNoCartao, number: c.numero, expiryMonth: c.mesValidade, expiryYear: c.anoValidade, ccv: c.cvv },
          creditCardHolderInfo: { name: c.titular.nome, email: c.titular.email, cpfCnpj: c.titular.cpfCnpj, postalCode: c.titular.cep, addressNumber: c.titular.numeroEndereco, phone: c.titular.telefone },
          remoteIp: ip,
        },
      })
      if (!r.creditCardToken) return { ok: false, motivo: 'SEM_TOKEN', texto: null }
      const u4 = (r.creditCardNumber ?? '').replace(/\D/g, '').slice(-4)
      return { ok: true, cartao: { token: r.creditCardToken, ultimos4: u4.length === 4 ? u4 : null, bandeira: r.creditCardBrand ?? null } }
    } catch (e) {
      return { ok: false, motivo: motivoDe(e), texto: textoDe(e) }
    }
  },
  async pixDaFatura(paymentId) {
    try {
      const atual = await asaasRequest<{ billingType?: string; value?: number; dueDate?: string }>(`/payments/${encodeURIComponent(paymentId)}`)
      if (atual.billingType !== 'PIX') {
        await asaasRequest(`/payments/${encodeURIComponent(paymentId)}`, { method: 'PUT', body: { billingType: 'PIX', value: atual.value, dueDate: atual.dueDate } })
      }
      const q = await asaasRequest<{ payload?: string; encodedImage?: string }>(`/payments/${encodeURIComponent(paymentId)}/pixQrCode`)
      return q.payload && q.encodedImage ? { copiaECola: q.payload, imagemBase64: q.encodedImage } : null
    } catch {
      return null
    }
  },
  async linkDaFatura(paymentId, forma) {
    try {
      const atual = await asaasRequest<{ billingType?: string; value?: number; dueDate?: string; invoiceUrl?: string }>(`/payments/${encodeURIComponent(paymentId)}`)
      if (forma === 'CREDIT_CARD' && atual.billingType !== 'CREDIT_CARD') {
        await asaasRequest(`/payments/${encodeURIComponent(paymentId)}`, { method: 'PUT', body: { billingType: 'CREDIT_CARD', value: atual.value, dueDate: atual.dueDate } })
      }
      return atual.invoiceUrl ?? null
    } catch {
      return null
    }
  },
}

export { motivoDe as motivoDoErroDoGateway }
