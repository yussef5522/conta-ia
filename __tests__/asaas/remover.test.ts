// ⭐ R163⑤ — Asaas PRIMEIRO: a remoção remota, com fetch MOCK (nunca customer real). Sprint Admin v4, 11/12/2026.
import { describe, expect, it } from 'vitest'
import { removerClienteNoAsaas } from '@/lib/asaas/remover'

const env = { ASAAS_ENV: 'sandbox', ASAAS_API_KEY: '$aact_chave_de_teste_nao_e_real_000000000000' }
type Resp = { status: number; body?: unknown }
function fetchMock(respostas: Record<string, Resp>) {
  const chamadas: string[] = []
  const f = (async (url: string | URL, init?: RequestInit) => {
    const path = String(url).replace(/^https:\/\/[^/]+\/v3/, '')
    chamadas.push(`${init?.method} ${path}`)
    const r = respostas[path] ?? { status: 500 }
    return new Response(r.body === undefined ? '' : JSON.stringify(r.body), { status: r.status, headers: { 'content-type': 'application/json' } })
  }) as unknown as typeof fetch
  return { f, chamadas }
}

describe('removerClienteNoAsaas', () => {
  it('cancela a assinatura e DEPOIS apaga o customer (DELETE nos 2 endpoints da doc oficial)', async () => {
    const { f, chamadas } = fetchMock({
      '/subscriptions/sub_1': { status: 200, body: { deleted: true, id: 'sub_1' } },
      '/customers/cus_1': { status: 200, body: { deleted: true, id: 'cus_1' } },
    })
    const r = await removerClienteNoAsaas({ gatewaySubscriptionId: 'sub_1', gatewayCustomerId: 'cus_1' }, { env, fetch: f })
    expect(r).toEqual({ ok: true, assinatura: 'REMOVIDA', customer: 'REMOVIDO' })
    expect(chamadas).toEqual(['DELETE /subscriptions/sub_1', 'DELETE /customers/cus_1'])
  })

  it('404 = já não existe lá (o objetivo do ritual) — segue', async () => {
    const { f } = fetchMock({ '/subscriptions/sub_2': { status: 404 }, '/customers/cus_2': { status: 404 } })
    expect(await removerClienteNoAsaas({ gatewaySubscriptionId: 'sub_2', gatewayCustomerId: 'cus_2' }, { env, fetch: f }))
      .toEqual({ ok: true, assinatura: 'JA_NAO_EXISTIA', customer: 'JA_NAO_EXISTIA' })
  })

  it('erro que não é 404 → PARA no passo, com nome, e não chama o seguinte', async () => {
    const { f, chamadas } = fetchMock({ '/subscriptions/sub_3': { status: 400, body: { errors: [{ code: 'invalid_action', description: 'x' }] } } })
    const r = await removerClienteNoAsaas({ gatewaySubscriptionId: 'sub_3', gatewayCustomerId: 'cus_3' }, { env, fetch: f })
    expect(r).toEqual({ ok: false, passo: 'ASSINATURA', erro: 'Asaas respondeu 400 em /subscriptions/sub_3' })
    expect(chamadas).toEqual(['DELETE /subscriptions/sub_3'])
  })

  it('falha no customer depois da assinatura removida → passo CUSTOMER', async () => {
    const { f } = fetchMock({ '/subscriptions/sub_4': { status: 200, body: { deleted: true } }, '/customers/cus_4': { status: 401, body: { errors: [{ code: 'invalid_access_token', description: 'x' }] } } })
    const r = await removerClienteNoAsaas({ gatewaySubscriptionId: 'sub_4', gatewayCustomerId: 'cus_4' }, { env, fetch: f })
    expect(r).toMatchObject({ ok: false, passo: 'CUSTOMER' })
  })

  it('sem ids → nenhuma chamada (nem precisa de chave configurada)', async () => {
    const { f, chamadas } = fetchMock({})
    expect(await removerClienteNoAsaas({ gatewaySubscriptionId: null, gatewayCustomerId: null }, { env: {}, fetch: f }))
      .toEqual({ ok: true, assinatura: 'NAO_TINHA', customer: 'NAO_TINHA' })
    expect(chamadas).toEqual([])
  })

  it('a mensagem de erro nunca carrega a chave', async () => {
    const { f } = fetchMock({ '/customers/cus_5': { status: 500 } })
    const r = await removerClienteNoAsaas({ gatewaySubscriptionId: null, gatewayCustomerId: 'cus_5' }, { env, fetch: f })
    expect(JSON.stringify(r)).not.toContain(env.ASAAS_API_KEY)
  })
})
