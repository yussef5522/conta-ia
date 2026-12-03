// ⭐ REGRA 1 — medido em prod (03/12): `/visao` sem sessão respondia 200 (a página de 403) em vez de mandar
// pro login. O rewrite do host admin passa ANTES do gate de sessão do proxy; a página é a única trava.
import { describe, expect, test, vi, beforeEach } from 'vitest'

const jar = new Map<string, string>()
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: (n: string) => (jar.has(n) ? { value: jar.get(n)! } : undefined) }),
  headers: async () => new Headers({ 'user-agent': 'vitest' }),
}))

vi.hoisted(() => {
  process.env.JWT_SECRET_ADMIN ??= 'segredo-admin-de-teste-nao-e-de-producao-32+'
})

import { exigirOwnerNaPagina } from '@/lib/admin/guarda'
import { ADMIN_COOKIE_NAME } from '@/lib/admin-auth/jwt'

const redirecionou = async () => {
  try {
    await exigirOwnerNaPagina()
    return null
  } catch (e) {
    return String((e as { digest?: string }).digest ?? (e as Error).message)
  }
}

describe('as salas sem sessão de admin vão pro LOGIN (nunca renderizam)', () => {
  beforeEach(() => jar.clear())
  test('sem cookie → redirect /admin/login', async () => {
    expect(await redirecionou()).toMatch(/NEXT_REDIRECT.*\/admin\/login/)
  })
  test('cookie inválido → redirect /admin/login', async () => {
    jar.set(ADMIN_COOKIE_NAME, 'lixo.lixo.lixo')
    expect(await redirecionou()).toMatch(/NEXT_REDIRECT.*\/admin\/login/)
  })
})
