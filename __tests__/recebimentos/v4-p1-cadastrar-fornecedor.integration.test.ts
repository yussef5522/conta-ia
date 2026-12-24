// RECEBIMENTOS v4 · parte 1 (23/12/2026) — B5 · R245 ⑤: "Cadastrar fornecedor" CADASTRA, pela porta que já existe
// (POST /api/empresas/[id]/fornecedores), com o nome e o CNPJ da nota, sem duplicar CNPJ. Antes: só escondia o selo.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'

const sessao = vi.hoisted(() => ({ ctx: null as unknown }))
vi.mock('@/lib/auth/rbac', async (orig) => ({ ...(await orig<Record<string, unknown>>()), getAuthContext: async () => sessao.ctx }))
vi.mock('@/lib/audit', () => ({ logAudit: async () => {} }))

import { NextRequest } from 'next/server'
import { prisma } from '@/lib/db'
import { POST } from '@/app/api/empresas/[id]/fornecedores/route'
import { cadastrarFornecedorDaNota } from '@/components/recebimentos/cadastrar-fornecedor'

const CNPJ_EMPRESA = '88123456004742' // ⚠️ exclusivo deste arquivo
const CNPJ_NOTA = '11222333000181' // válido (dígitos verificadores)
const OUTRO_CNPJ = '11444777000161' // válido
let companyId = ''

/** o fetch da tela, entregue direto à rota real */
const fetcher = async (url: string, init: { method: 'POST'; headers: Record<string, string>; body: string }) => {
  const res = await POST(new NextRequest(`http://t${url}`, init), { params: Promise.resolve({ id: companyId }) })
  return { status: res.status, json: () => res.json() }
}
const fornecedores = () => prisma.supplier.findMany({ where: { companyId }, select: { razaoSocial: true, cnpj: true } })

beforeEach(async () => {
  await prisma.company.deleteMany({ where: { cnpj: CNPJ_EMPRESA } })
  companyId = (await prisma.company.create({ data: { cnpj: CNPJ_EMPRESA, name: 'V4 P1 CADASTRAR FORNECEDOR' } })).id
  sessao.ctx = { user: { id: 'u-v4p1', name: 'v4p1', email: 'v4p1@teste.local' }, company: { id: companyId }, role: { id: 'r', name: 'OWNER', isSystemDefault: true }, permissions: ['*'], requirePermission: () => {} }
})
afterEach(async () => {
  await prisma.supplier.deleteMany({ where: { companyId } })
  await prisma.company.deleteMany({ where: { id: companyId } })
})

describe('B5 — cadastrar fornecedor cadastra (nome + CNPJ da nota), sem duplicar CNPJ', () => {
  it('1º clique: nasce 1 fornecedor com o nome e o CNPJ da nota', async () => {
    const r = await cadastrarFornecedorDaNota(companyId, { nome: 'DISTRIBUIDORA TESTE LTDA', cnpj: CNPJ_NOTA }, fetcher)
    expect(r).toMatchObject({ ok: true, criou: true })
    expect(await fornecedores()).toEqual([{ razaoSocial: 'DISTRIBUIDORA TESTE LTDA', cnpj: CNPJ_NOTA }])
  })

  it('CNPJ já cadastrado (mesmo formatado, outro nome): usa o que existe — nada nasce', async () => {
    const primeiro = await cadastrarFornecedorDaNota(companyId, { nome: 'DISTRIBUIDORA TESTE LTDA', cnpj: CNPJ_NOTA }, fetcher)
    const r = await cadastrarFornecedorDaNota(companyId, { nome: 'DISTRIB TESTE', cnpj: '11.222.333/0001-81' }, fetcher)
    expect(r).toEqual({ ok: true, criou: false, supplierId: (primeiro as { supplierId: string }).supplierId })
    expect((await fornecedores()).length).toBe(1)
  })

  it('nome idêntico com OUTRO CNPJ (matriz/filial): não força — devolve a frase da porta e nada nasce', async () => {
    await cadastrarFornecedorDaNota(companyId, { nome: 'DISTRIBUIDORA TESTE LTDA', cnpj: CNPJ_NOTA }, fetcher)
    const r = await cadastrarFornecedorDaNota(companyId, { nome: 'DISTRIBUIDORA TESTE LTDA', cnpj: OUTRO_CNPJ }, fetcher)
    expect(r.ok).toBe(false)
    expect((r as { erro: string }).erro).toContain('Já existe "DISTRIBUIDORA TESTE LTDA"')
    expect((await fornecedores()).length).toBe(1)
  })
})
