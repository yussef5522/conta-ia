// ⛔⛔ CURA DE FERRO — select-and-redirect checa o vínculo ANTES de gravar o cookie de empresa
// (Sprint Admin 1, 02/12/2026; lei docs/admin-referencia-v5.html). Banco de teste real.
//
// Executa as duas rotas que gravam `current_empresa_id` (porta única: `setCurrentEmpresaCookie`
// só aceita `VinculoProvado`), com o `cookies()` do Next trocado por um pote que registra o set.

import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { prisma } from '@/lib/db'
import { signToken, COOKIE_NAME } from '@/lib/auth'

const gravados: Array<{ name: string; value: string }> = []
vi.mock('next/headers', () => ({
  cookies: async () => ({
    set: (c: { name: string; value: string }) => { gravados.push({ name: c.name, value: c.value }) },
    get: () => undefined,
    delete: () => {},
  }),
}))

const { GET: selectAndRedirect } = await import('@/app/api/empresas/[id]/select-and-redirect/route')
const { POST: empresaAtual } = await import('@/app/api/empresas/atual/route')
const { ACAO_SELECAO_RECUSADA } = await import('@/lib/auth/vinculo-com-empresa')

const P = `sar-${Date.now()}-${process.pid}`
let empresaId = ''
let roleId = ''
let membroLegado = ''
let membroRbac = ''
let estranho = ''

async function usuario(sufixo: string) {
  const u = await prisma.user.create({
    data: { name: `T ${sufixo}`, email: `${P}-${sufixo}@dev.local`, password: 'x-hash-de-teste' },
  })
  return u.id
}
async function token(userId: string) {
  return signToken({ sub: userId, email: `${userId}@dev.local`, name: 'T', role: 'USER' } as never)
}
function req(url: string, tk: string | null, init: { method?: string; body?: unknown } = {}) {
  const headers: Record<string, string> = { 'content-type': 'application/json' }
  if (tk) headers.cookie = `${COOKIE_NAME}=${tk}`
  return new NextRequest(url, {
    method: init.method ?? 'GET',
    headers,
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  })
}
const params = (id: string) => ({ params: Promise.resolve({ id }) })

beforeAll(async () => {
  const c = await prisma.company.create({ data: { name: `Empresa ${P}`, cnpj: `${Date.now()}`.slice(-14).padStart(14, '9') } })
  empresaId = c.id
  const r = await prisma.role.create({ data: { name: `OPERADOR_${P}`, companyId: c.id } })
  roleId = r.id
  membroLegado = await usuario('legado')
  membroRbac = await usuario('rbac')
  estranho = await usuario('estranho')
  await prisma.userCompany.create({ data: { userId: membroLegado, companyId: empresaId, role: 'OWNER' } })
  await prisma.userCompanyRole.create({ data: { userId: membroRbac, companyId: empresaId, roleId } })
})

beforeEach(() => { gravados.length = 0 })

afterAll(async () => {
  await prisma.gerenciadorAuditLog.deleteMany({ where: { entityId: empresaId } }).catch(() => {})
  await prisma.userCompanyRole.deleteMany({ where: { companyId: empresaId } }).catch(() => {})
  await prisma.userCompany.deleteMany({ where: { companyId: empresaId } }).catch(() => {})
  await prisma.role.deleteMany({ where: { id: roleId } }).catch(() => {})
  await prisma.user.deleteMany({ where: { email: { startsWith: P } } }).catch(() => {})
  await prisma.company.deleteMany({ where: { id: empresaId } }).catch(() => {})
})

describe('GET /api/empresas/[id]/select-and-redirect', () => {
  test('usuário SEM vínculo → 403, cookie NÃO gravado, rastro gravado', async () => {
    const antes = await prisma.gerenciadorAuditLog.count({ where: { action: ACAO_SELECAO_RECUSADA, entityId: empresaId } })
    const res = await selectAndRedirect(req(`http://localhost/api/empresas/${empresaId}/select-and-redirect?to=/dre`, await token(estranho)), params(empresaId))
    expect(res.status).toBe(403)
    expect(gravados).toEqual([])
    const rastro = await prisma.gerenciadorAuditLog.findMany({ where: { action: ACAO_SELECAO_RECUSADA, entityId: empresaId } })
    expect(rastro.length).toBe(antes + 1)
    const meta = JSON.parse(rastro[rastro.length - 1].metadata ?? '{}')
    expect(meta).toMatchObject({ userId: estranho, origem: 'select-and-redirect' })
  })

  test('membro (porta legada) → redireciona e grava o cookie da empresa', async () => {
    const res = await selectAndRedirect(req(`http://localhost/api/empresas/${empresaId}/select-and-redirect?to=/dre`, await token(membroLegado)), params(empresaId))
    expect(res.status).toBe(307)
    expect(new URL(res.headers.get('location')!).pathname).toBe('/dre')
    expect(gravados).toEqual([{ name: 'current_empresa_id', value: empresaId }])
  })

  test('membro só pelo RBAC (convidado) → também passa', async () => {
    const res = await selectAndRedirect(req(`http://localhost/api/empresas/${empresaId}/select-and-redirect`, await token(membroRbac)), params(empresaId))
    expect(res.status).toBe(307)
    expect(gravados).toEqual([{ name: 'current_empresa_id', value: empresaId }])
  })

  test('sem sessão → /login, nada gravado', async () => {
    const res = await selectAndRedirect(req(`http://localhost/api/empresas/${empresaId}/select-and-redirect`, null), params(empresaId))
    expect(new URL(res.headers.get('location')!).pathname).toBe('/login')
    expect(gravados).toEqual([])
  })
})

describe('POST /api/empresas/atual (a irmã — mesma porta)', () => {
  test('sem vínculo → 403 e nada gravado', async () => {
    const res = await empresaAtual(req('http://localhost/api/empresas/atual', await token(estranho), { method: 'POST', body: { empresaId } }))
    expect(res.status).toBe(403)
    expect(gravados).toEqual([])
  })
  test('convidado só pelo RBAC → 200 (antes era recusado: checava só a porta antiga)', async () => {
    const res = await empresaAtual(req('http://localhost/api/empresas/atual', await token(membroRbac), { method: 'POST', body: { empresaId } }))
    expect(res.status).toBe(200)
    expect(gravados).toEqual([{ name: 'current_empresa_id', value: empresaId }])
  })
})
