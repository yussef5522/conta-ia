// ⛔ O GERENCIADOR ANTIGO MORREU (mini de 08/12/2026 — o dono dispensou a convivência até quinta).
// Executa o PROXY DE VERDADE (REGRA 3): o endereço velho, anônimo OU logado, cai na casa nova por redirect
// PERMANENTE — e o caso NEGATIVO (REGRA 6): o app do cliente tem `/dashboard` e `/clientes` próprios, que
// NUNCA podem ser engolidos. R162③ (11/12): `/admin/clientes` também MORREU → 308 → Sala 2 (usuários em #s2u).

import { describe, it, expect, beforeAll } from 'vitest'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { NextRequest } from 'next/server'
import { proxy } from '@/proxy'
import { signAdminToken, ADMIN_COOKIE_NAME } from '@/lib/admin-auth/jwt'
import { destinoDaRotaMorta } from '@/lib/admin/rotas-mortas'

const ADMIN = 'admin.localhost'
const APP = 'app.localhost'
let token = ''

beforeAll(async () => {
  process.env.JWT_SECRET ??= 'segredo-de-teste-com-tamanho-suficiente-pra-hs256'
  process.env.JWT_SECRET_ADMIN ??= 'segredo-admin-de-teste-com-tamanho-suficiente-hs256'
  token = await signAdminToken({ sub: 'g-teste', email: 'dono@teste', name: 'Dono', role: 'OWNER' })
})

function pedir(host: string, caminho: string, logado: boolean) {
  const headers: Record<string, string> = { host }
  if (logado) headers.cookie = `${ADMIN_COOKIE_NAME}=${token}`
  return proxy(new NextRequest(`http://${host}${caminho}`, { headers }))
}
const destino = (r: Response) => {
  const l = r.headers.get('location')
  return l ? new URL(l).pathname : null
}

describe('P-1 · o endereço velho cai na casa nova (308), anônimo e logado', () => {
  const casos: Array<[string, string]> = [
    ['/admin/dashboard', '/admin/visao'],
    ['/dashboard', '/admin/visao'], // atalho do host do admin
    ['/admin/cupons', '/admin/sala-de-cupons'],
    ['/cupons', '/admin/sala-de-cupons'], // atalho do host do admin
    ['/admin/cupons/novo', '/admin/sala-de-cupons'],
    ['/admin/cupons/cmpd1m77m00004wq4q28vx0pp', '/admin/sala-de-cupons'],
  ]
  for (const logado of [false, true]) {
    for (const [de, para] of casos) {
      it(`${logado ? 'logado' : 'anônimo'} · ${de} → ${para}`, async () => {
        const r = await pedir(ADMIN, de, logado)
        expect(r.status).toBe(308)
        expect(destino(r)).toBe(para)
      })
    }
  }
})

describe('⛔ o que NÃO pode ser engolido', () => {
  it('app do cliente: /dashboard e /clientes seguem do app (nada de 308)', async () => {
    for (const c of ['/dashboard', '/clientes']) {
      const r = await pedir(APP, c, false)
      expect(r.status).not.toBe(308)
    }
  })
  it('app do cliente: /admin/dashboard continua 404 (o admin não existe fora do host dele)', async () => {
    expect((await pedir(APP, '/admin/dashboard', true)).status).toBe(404)
  })
  it('R162③ — /admin/clientes (e o atalho /clientes do admin) MORREU: 308 → Sala 2, e a tela saiu do repo', async () => {
    for (const c of ['/admin/clientes', '/clientes', '/admin/clientes/u1']) {
      const r = await pedir(ADMIN, c, true)
      expect(r.status).toBe(308)
      expect(new URL(r.headers.get('location')!).pathname).toBe('/admin/empresas')
    }
    expect(destinoDaRotaMorta('/admin/clientesX')).toBeNull() // primo de nome não casa
    expect(existsSync(join(process.cwd(), 'app/admin/clientes/page.tsx'))).toBe(false)
    expect(existsSync(join(process.cwd(), 'app/api/admin/clientes/route.ts'))).toBe(false)
    expect(existsSync(join(process.cwd(), 'app/admin/components/admin-sidebar.tsx'))).toBe(false)
  })
  it('a Sala 8 e os primos de nome não casam com o prefixo morto', () => {
    for (const c of ['/admin/sala-de-cupons', '/admin/cuponsX', '/admin/dashboards', '/admin/visao']) {
      expect(destinoDaRotaMorta(c)).toBeNull()
    }
  })
})
