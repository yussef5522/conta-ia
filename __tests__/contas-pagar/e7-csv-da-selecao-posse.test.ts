/**
 * ⭐ E7 (emenda v2.1, 16/12/2026) — o CSV DA SELEÇÃO (`POST /api/empresas/:id/contas-pagar/export`, R203 ⑧) é
 * guardado dos DOIS lados, pela ROTA REAL:
 *  (a) id de conta de OUTRA empresa misturado na lista NÃO sai no arquivo — e a resposta é byte a byte a mesma de sem
 *      ele (não revela que existe);
 *  (b) sem sessão = recusado (401), e sessão de quem não é da empresa também não leva nada;
 *  (c) o caminho bom: TODAS as marcadas da empresa atual saem, inclusive as que nunca foram desenhadas (paga + aberta,
 *      grupos diferentes, fora de qualquer filtro da página).
 * Empresas de teste com CNPJ exclusivo deste arquivo; teardown só do que ele criou.
 */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest'

const sessao = vi.hoisted(() => ({ userId: '' }))
vi.mock('@/lib/auth', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  getAuthUser: async () => (sessao.userId ? { sub: sessao.userId, email: 'e7@teste.local', name: 'dono', role: 'OWNER' } : null),
}))

import { NextRequest } from 'next/server'
import { prisma } from '@/lib/db'
import { POST } from '@/app/api/empresas/[id]/contas-pagar/export/route'

const CNPJ_A = '16122026000606' // ⚠️ exclusivos deste arquivo
const CNPJ_B = '16122026000707'
const EMAILS = [`e7-dono-a-${CNPJ_A}@teste.local`, `e7-dono-b-${CNPJ_B}@teste.local`]
const d = (iso: string) => new Date(`${iso}T12:00:00.000Z`)

const ids: Record<string, string> = {}
let A = '', B = '', donoA = '', donoB = ''

async function limpar() {
  for (const cnpj of [CNPJ_A, CNPJ_B]) {
    const co = await prisma.company.findFirst({ where: { cnpj }, select: { id: true } })
    if (!co) continue
    const bancos = (await prisma.bankAccount.findMany({ where: { companyId: co.id }, select: { id: true } })).map((b) => b.id)
    await prisma.transaction.deleteMany({ where: { OR: [{ supplier: { companyId: co.id } }, { bankAccountId: { in: bancos } }] } })
    await prisma.auditLog.deleteMany({ where: { companyId: co.id } })
    await prisma.supplier.deleteMany({ where: { companyId: co.id } })
    await prisma.bankAccount.deleteMany({ where: { companyId: co.id } })
    await prisma.userCompanyRole.deleteMany({ where: { companyId: co.id } })
    await prisma.role.deleteMany({ where: { companyId: co.id } })
    await prisma.userCompany.deleteMany({ where: { companyId: co.id } })
    await prisma.company.delete({ where: { id: co.id } })
  }
  await prisma.user.deleteMany({ where: { email: { in: EMAILS } } })
}

async function permissao(key: string) {
  return (await prisma.permission.findUnique({ where: { key }, select: { id: true } }))
    ?? prisma.permission.create({ data: { key, name: key, group: 'teste' }, select: { id: true } })
}

async function empresaCom(cnpj: string, email: string, prefixo: string) {
  const empresa = (await prisma.company.create({ data: { name: `E7 ${prefixo}`, cnpj }, select: { id: true } })).id
  const userId = (await prisma.user.create({ data: { email, name: 'dono', password: 'x' }, select: { id: true } })).id
  await prisma.userCompany.create({ data: { userId, companyId: empresa, role: 'OWNER' } })
  const roleId = (await prisma.role.create({ data: { companyId: empresa, name: 'dono' }, select: { id: true } })).id
  await prisma.rolePermission.create({ data: { roleId, permissionId: (await permissao('*')).id } })
  await prisma.userCompanyRole.create({ data: { companyId: empresa, userId, roleId } })
  const banco = (await prisma.bankAccount.create({ data: { companyId: empresa, name: 'Stone', bankCode: '197', balance: 0 }, select: { id: true } })).id
  const forn = (await prisma.supplier.create({ data: { companyId: empresa, razaoSocial: `FORNECEDOR ${prefixo} LTDA` }, select: { id: true } })).id
  const conta = async (k: string, x: { v: number; paga?: boolean; desc: string }) => {
    ids[k] = (await prisma.transaction.create({
      data: x.paga
        ? { type: 'DEBIT', lifecycle: 'EFFECTED', status: 'RECONCILED', origin: 'MANUAL', amount: x.v, description: x.desc, date: d('2026-12-10'), dueDate: d('2026-12-10'), paymentDate: d('2026-12-10'), bankAccountId: banco, supplierId: forn }
        : { type: 'DEBIT', lifecycle: 'PAYABLE', status: 'PENDING', origin: 'MANUAL', amount: x.v, description: x.desc, date: d('2027-02-20'), dueDate: d('2027-02-20'), supplierId: forn },
      select: { id: true },
    })).id
  }
  return { empresa, userId, conta }
}

beforeAll(async () => {
  await limpar()
  const a = await empresaCom(CNPJ_A, EMAILS[0], 'A')
  const b = await empresaCom(CNPJ_B, EMAILS[1], 'B')
  A = a.empresa; B = b.empresa; donoA = a.userId; donoB = b.userId
  await a.conta('a1', { v: 111.11, desc: 'E7-A aberta longe' })
  await a.conta('a2', { v: 222.22, paga: true, desc: 'E7-A paga' })
  await b.conta('b1', { v: 999.99, desc: 'E7-B SEGREDO DA OUTRA' })
}, 60_000)
afterAll(async () => { sessao.userId = ''; await limpar() })

async function exportar(empresa: string, transactionIds: string[]) {
  const req = new NextRequest(`http://tela.test/api/empresas/${empresa}/contas-pagar/export`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ transactionIds }),
  })
  const res = await POST(req, { params: Promise.resolve({ id: empresa }) })
  return { status: res.status, texto: await res.text() }
}

describe('E7 — o CSV da seleção só leva o que é da empresa, e só pra quem tem sessão', () => {
  it('(c) caminho bom: todas as marcadas da empresa atual saem, inclusive paga + aberta fora de qualquer filtro', async () => {
    sessao.userId = donoA
    const r = await exportar(A, [ids.a1, ids.a2])
    expect(r.status, r.texto.slice(0, 200)).toBe(200)
    expect(r.texto).toContain('E7-A aberta longe')
    expect(r.texto).toContain('E7-A paga')
  })

  it('(a) id da OUTRA empresa misturado não sai — e a resposta é idêntica à de sem ele (não revela que existe)', async () => {
    sessao.userId = donoA
    const com = await exportar(A, [ids.a1, ids.b1, ids.a2])
    const sem = await exportar(A, [ids.a1, ids.a2])
    expect(com.status).toBe(200)
    expect(com.texto).not.toContain('SEGREDO DA OUTRA')
    expect(com.texto).not.toContain('999,99')
    expect(com.texto).toBe(sem.texto)
  })

  it('(b) sem sessão = 401; dono de B pedindo pela empresa A = recusado e sem conteúdo', async () => {
    sessao.userId = ''
    const anon = await exportar(A, [ids.a1])
    expect(anon.status).toBe(401)
    expect(anon.texto).not.toContain('E7-A')
    sessao.userId = donoB
    const intruso = await exportar(A, [ids.a1, ids.b1])
    expect([401, 403, 404]).toContain(intruso.status)
    expect(intruso.texto).not.toContain('E7-')
  })
})
