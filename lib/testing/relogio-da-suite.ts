/**
 * ⭐⭐ ESTABILIZAR (10/12/2026) — O RELÓGIO SIMULADO TEM QUE SER UM SÓ (código SÓ DE TESTE).
 *
 * `RELOGIO_DA_SUITE` (ver `vitest.setup.ts`) falsifica o `Date` do JavaScript. Mas o `@default(now())` e o
 * `@updatedAt` do Prisma são carimbados pelo MOTOR (Rust), que lê o relógio REAL do sistema: numa rodada
 * simulada pra 31/12 23h59, o código achava "hoje = 31/12" e o banco gravava `createdAt = 10/12` — 30 vermelhos
 * que NÃO eram bomba de calendário, eram dois relógios (medido: `uma-ordem-um-cartao` procurava ±2h em torno
 * do "agora" falso e o lote nascia no agora real).
 *
 * A cura: no modo simulado, todo `PrismaClient` nasce estendido — os campos de data com default `now()` e os
 * `@updatedAt` recebem o `new Date()` do JavaScript (o relógio da suíte) quando a chamada não os declara.
 * Fora do modo simulado este arquivo não é carregado; produção nunca o importa.
 *
 * ⚠️ Cobre create/createMany/upsert/update/updateMany de topo (o que os testes e as portas usam). Escrita
 * aninhada (`create` dentro de relação) segue no relógio do motor — declarado, não escondido.
 */
import type { PrismaClient } from '@prisma/client'

type Campos = { criados: string[]; atualizados: string[] }
type Dmmf = { datamodel: { models: ReadonlyArray<{ name: string; fields: ReadonlyArray<{ name: string; isUpdatedAt?: boolean; default?: unknown }> }> } }

export function camposDoRelogio(dmmf: Dmmf): Record<string, Campos> {
  const out: Record<string, Campos> = {}
  for (const m of dmmf.datamodel.models) {
    const criados = m.fields.filter((f) => (f.default as { name?: string } | undefined)?.name === 'now').map((f) => f.name)
    const atualizados = m.fields.filter((f) => f.isUpdatedAt).map((f) => f.name)
    if (criados.length || atualizados.length) out[m.name.charAt(0).toLowerCase() + m.name.slice(1)] = { criados, atualizados }
  }
  return out
}

export function comRelogioDaSuite<T extends PrismaClient>(client: T, campos: Record<string, Campos>): T {
  const carimbar = (d: unknown, c: Campos, nascendo: boolean) => {
    if (!d || typeof d !== 'object' || Array.isArray(d)) return
    const agora = new Date()
    const o = d as Record<string, unknown>
    if (nascendo) for (const k of c.criados) if (o[k] === undefined) o[k] = agora
    for (const k of c.atualizados) if (o[k] === undefined) o[k] = agora
  }
  const ext = client.$extends({
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          const chave = model.charAt(0).toLowerCase() + model.slice(1)
          const c = campos[chave]
          const a = args as Record<string, unknown>
          if (c && a) {
            if (operation === 'create') carimbar(a.data, c, true)
            else if (operation === 'createMany' || operation === 'createManyAndReturn') {
              if (Array.isArray(a.data)) for (const d of a.data) carimbar(d, c, true)
              else carimbar(a.data, c, true)
            } else if (operation === 'update' || operation === 'updateMany') carimbar(a.data, c, false)
            else if (operation === 'upsert') { carimbar(a.create, c, true); carimbar(a.update, c, false) }
          }
          return query(args)
        },
      },
    },
  })
  // o cliente estendido não tem `$on` (os testes de N+1 escutam as queries): o MESMO motor, então o `$on` do base vale
  const on = client.$on.bind(client)
  return new Proxy({} as object, {
    get: (_t, p) => { if (p === '$on') return on; const v = Reflect.get(ext, p); return typeof v === 'function' ? v.bind(ext) : v },
    has: (_t, p) => p === '$on' || p in ext,
  }) as unknown as T
}
