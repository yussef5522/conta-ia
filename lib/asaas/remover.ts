// ⭐⭐ R163⑤ — ASAAS PRIMEIRO: a remoção REMOTA do cliente antes de qualquer delete local (Sprint Admin v4, 11/12/2026).
//
// Doc oficial conferida em 11/12/2026:
//   - DELETE /v3/subscriptions/{id} → 200 { deleted: true, id } — remove também as cobranças pendentes/vencidas
//     da assinatura (as pagas ficam registradas). https://docs.asaas.com/reference/remover-assinatura
//   - DELETE /v3/customers/{id}     → 200 { deleted: true, id } — remove junto as assinaturas e as cobranças
//     pendentes/vencidas do cliente (NÃO estorna pagas). https://docs.asaas.com/reference/remover-cliente
//   - 404 = recurso não encontrado (inclusive id de outra conta). A doc NÃO documenta idempotência nem o
//     status de um 2º DELETE — por isso 404 aqui é lido como "já não existe lá" (o objetivo do ritual), e
//     qualquer OUTRO erro aborta o ritual inteiro com o nome do passo.
//   - O creditCardToken NÃO tem endpoint de revogação: ele é preso ao customer
//     (https://docs.asaas.com/reference/tokenizacao-de-cartao-de-credito) — apagar o customer é o que o mata lá;
//     aqui o token morre junto com a linha da assinatura.
// ⛔ Este módulo só é chamado de DENTRO do ritual de exclusão (lib/admin/exclusao-lgpd). Teste usa fetch MOCK.
import { asaasRequest, type FetchLike } from './client'
import { AsaasApiError } from './errors'
import type { AsaasEnvSource } from './config'

export interface DepsAsaas {
  env?: AsaasEnvSource
  fetch?: FetchLike
}

export type PassoRemoto = 'ASSINATURA' | 'CUSTOMER'
export type ResultadoRemoto =
  | { ok: true; assinatura: 'REMOVIDA' | 'JA_NAO_EXISTIA' | 'NAO_TINHA'; customer: 'REMOVIDO' | 'JA_NAO_EXISTIA' | 'NAO_TINHA' }
  | { ok: false; passo: PassoRemoto; erro: string }

async function apagar(path: string, deps: DepsAsaas): Promise<'REMOVIDO' | 'JA_NAO_EXISTIA'> {
  try {
    await asaasRequest<{ deleted?: boolean; id?: string }>(path, { method: 'DELETE' }, deps)
    return 'REMOVIDO'
  } catch (e) {
    if (e instanceof AsaasApiError && e.statusCode === 404) return 'JA_NAO_EXISTIA'
    throw e
  }
}

/** nome do erro SEM a mensagem crua (pode carregar URL/ids): classe + status */
function nomeDoErro(e: unknown): string {
  if (e instanceof AsaasApiError) return `Asaas respondeu ${e.statusCode} em ${e.path}`
  if (e instanceof Error) return e.name === 'Error' ? 'falha de rede/config do Asaas' : e.name
  return 'falha desconhecida do Asaas'
}

/**
 * Cancela a assinatura e apaga o customer no Asaas, NESTA ordem. Para no primeiro erro (que não seja 404).
 * Ids nulos = nada a fazer lá.
 */
export async function removerClienteNoAsaas(
  ids: { gatewaySubscriptionId: string | null; gatewayCustomerId: string | null },
  deps: DepsAsaas = {},
): Promise<ResultadoRemoto> {
  let assinatura: 'REMOVIDA' | 'JA_NAO_EXISTIA' | 'NAO_TINHA' = 'NAO_TINHA'
  let customer: 'REMOVIDO' | 'JA_NAO_EXISTIA' | 'NAO_TINHA' = 'NAO_TINHA'
  if (ids.gatewaySubscriptionId) {
    try {
      const r = await apagar(`/subscriptions/${encodeURIComponent(ids.gatewaySubscriptionId)}`, deps)
      assinatura = r === 'REMOVIDO' ? 'REMOVIDA' : 'JA_NAO_EXISTIA'
    } catch (e) {
      return { ok: false, passo: 'ASSINATURA', erro: nomeDoErro(e) }
    }
  }
  if (ids.gatewayCustomerId) {
    try {
      customer = await apagar(`/customers/${encodeURIComponent(ids.gatewayCustomerId)}`, deps)
    } catch (e) {
      return { ok: false, passo: 'CUSTOMER', erro: nomeDoErro(e) }
    }
  }
  return { ok: true, assinatura, customer }
}
