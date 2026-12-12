/**
 * R170 ② — O SWEEP DO CDB NUNCA É VENDA, nas 3 portas que ignoravam a trava (POST /api/transacoes,
 * PATCH /api/transacoes/lote e a categorização automática do import OFX) + a porta que já tinha
 * (PUT /api/transacoes/[id]), todas pela MESMA função (`lib/cdb/trava-da-venda.ts`).
 *
 * Banco de teste real; só a sessão é simulada (o teste não tem cookie). Teardown escopado pelo CNPJ.
 */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest'

const sessao = vi.hoisted(() => ({ ctx: null as unknown, userId: '' }))
vi.mock('@/lib/auth/rbac', async (orig) => ({ ...(await orig<Record<string, unknown>>()), getAuthContext: async () => sessao.ctx }))
vi.mock('@/lib/auth', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  getAuthUser: async () => ({ sub: sessao.userId, email: 'r170@teste.local', name: 'r170', role: 'OWNER' }),
}))

import { NextRequest } from 'next/server'
import { prisma } from '@/lib/db'
import { POST as postTransacao } from '@/app/api/transacoes/route'
import { PUT as putTransacao } from '@/app/api/transacoes/[id]/route'
import { PATCH as patchLote } from '@/app/api/transacoes/lote/route'
import { autoClassifyTransactions, buildRuleIndex } from '@/lib/ai-categorizer/apply'
import { carregarTipoPorCategoria } from '@/lib/cdb/trava-da-venda'
import { CODIGO_DA_VENDA_EM_SWEEP, TRAVA_DA_VENDA_EM_SWEEP } from '@/lib/cdb/detect'

const CNPJ = '29170170000270' // ⚠️ exclusivo deste arquivo
const EMAIL = `r170-sweep-${CNPJ}@teste.local`
let companyId = '', conta = '', vendas = '', aplicacao = ''

async function limpar() {
  const co = await prisma.company.findFirst({ where: { cnpj: CNPJ }, select: { id: true } })
  if (co) {
    const contas = (await prisma.bankAccount.findMany({ where: { companyId: co.id }, select: { id: true } })).map((c) => c.id)
    await prisma.auditLog.deleteMany({ where: { companyId: co.id } })
    await prisma.transaction.deleteMany({ where: { bankAccountId: { in: contas } } })
    await prisma.bankAccountOpeningEvent.deleteMany({ where: { bankAccountId: { in: contas } } }).catch(() => {})
    await prisma.vendaDiaria.deleteMany({ where: { companyId: co.id } }).catch(() => {})
    await prisma.bankAccount.deleteMany({ where: { companyId: co.id } })
    await prisma.category.deleteMany({ where: { companyId: co.id } })
    await prisma.userCompany.deleteMany({ where: { companyId: co.id } })
    await prisma.company.delete({ where: { id: co.id } })
  }
  await prisma.user.deleteMany({ where: { email: EMAIL } })
}

beforeAll(async () => {
  await limpar()
  companyId = (await prisma.company.create({ data: { name: 'PROFIT R170 TESTE', cnpj: CNPJ }, select: { id: true } })).id
  const user = await prisma.user.create({ data: { email: EMAIL, name: 'r170', password: 'x' }, select: { id: true } })
  await prisma.userCompany.create({ data: { userId: user.id, companyId, role: 'OWNER' } })
  sessao.userId = user.id
  sessao.ctx = { user: { id: user.id, name: 'r170', email: EMAIL }, company: { id: companyId }, role: { id: 'r', name: 'OWNER', isSystemDefault: true }, permissions: ['*'], requirePermission: () => {} }
  conta = (await prisma.bankAccount.create({ data: { companyId, name: 'banrisul', bankCode: '041', balance: 0 }, select: { id: true } })).id
  vendas = (await prisma.category.create({ data: { companyId, name: 'Receita de Vendas', type: 'INCOME', dreGroup: 'RECEITA_BRUTA' }, select: { id: true } })).id
  aplicacao = (await prisma.category.create({ data: { companyId, name: 'Aplicação CDB', type: 'TRANSFER', dreGroup: 'INVESTIMENTOS' }, select: { id: true } })).id
})
afterAll(limpar)

const linha = async (description: string, type: 'CREDIT' | 'DEBIT') =>
  (await prisma.transaction.create({
    data: { bankAccountId: conta, type, amount: 2295.09, description, date: new Date(Date.UTC(2026, 10, 4, 12)), lifecycle: 'EFFECTED', status: 'PENDING', origin: 'OFX' },
    select: { id: true },
  })).id
const req = (url: string, method: string, body: unknown) => new NextRequest(`http://t${url}`, { method, body: JSON.stringify(body) })

describe('R170 ② porta 1 — POST /api/transacoes', () => {
  it('resgate automático do CDB como Receita de Vendas → 422 VENDA_EM_SWEEP, nada criado', async () => {
    const antes = await prisma.transaction.count({ where: { bankAccountId: conta } })
    const r = await postTransacao(req('/api/transacoes', 'POST', {
      bankAccountId: conta, categoryId: vendas, date: '2026-11-04', description: 'RESGATE CDB AUTOMATICO', amount: 100, type: 'CREDIT',
    }))
    expect(r.status).toBe(422)
    expect(await r.json()).toEqual({ erro: TRAVA_DA_VENDA_EM_SWEEP, code: CODIGO_DA_VENDA_EM_SWEEP })
    expect(await prisma.transaction.count({ where: { bankAccountId: conta } })).toBe(antes)
  })
  it('negativo: venda de verdade (crédito de cartão) passa', async () => {
    const r = await postTransacao(req('/api/transacoes', 'POST', {
      bankAccountId: conta, categoryId: vendas, date: '2026-11-04', description: 'VENDA DINHEIRO COFRE', amount: 100, type: 'CREDIT',
    }))
    expect(r.status).toBe(201)
  })
})

describe('R170 ② porta 2 — PATCH /api/transacoes/lote', () => {
  it('lote com 1 sweep + 1 venda como Receita de Vendas → 422 e NENHUMA linha gravada', async () => {
    const sweep = await linha('RESGATE AUTOMATICO CDB', 'CREDIT')
    const venda = await linha('CREDITO CARTAO VISA', 'CREDIT')
    const r = await patchLote(req('/api/transacoes/lote', 'PATCH', { transactionIds: [sweep, venda], categoryId: vendas }))
    expect(r.status).toBe(422)
    expect((await r.json()).code).toBe(CODIGO_DA_VENDA_EM_SWEEP)
    const depois = await prisma.transaction.findMany({ where: { id: { in: [sweep, venda] } }, select: { categoryId: true } })
    expect(depois.every((t) => t.categoryId === null)).toBe(true)
  })
  it('negativo: lote só de vendas passa; sweep pra categoria NÃO-receita passa', async () => {
    const venda = await linha('CREDITO CARTAO MASTER', 'CREDIT')
    const r1 = await patchLote(req('/api/transacoes/lote', 'PATCH', { transactionIds: [venda], categoryId: vendas }))
    expect(r1.status).toBe(200)
    expect((await r1.json()).atualizadas).toBe(1)
    const sweep = await linha('APLICACAO AUTOMATICA CDB', 'DEBIT')
    const r2 = await patchLote(req('/api/transacoes/lote', 'PATCH', { transactionIds: [sweep], categoryId: aplicacao }))
    expect(r2.status).toBe(200)
  })
})

describe('R170 ② a porta que já tinha — PUT /api/transacoes/[id] (mesma função, mesma resposta)', () => {
  it('sem a dupla → 422 com o MESMO corpo; com a dupla → 200', async () => {
    const id = await linha('RESGATE CDB AUTOMATICO', 'CREDIT')
    const params = { params: Promise.resolve({ id }) } as never
    const r = await putTransacao(req(`/api/transacoes/${id}`, 'PUT', { categoryId: vendas }), params)
    expect(r.status).toBe(422)
    expect(await r.json()).toEqual({ erro: TRAVA_DA_VENDA_EM_SWEEP, code: CODIGO_DA_VENDA_EM_SWEEP })
    const ok = await putTransacao(req(`/api/transacoes/${id}`, 'PUT', { categoryId: vendas, vendaEmSweep: true }), { params: Promise.resolve({ id }) } as never)
    expect(ok.status).toBe(200)
  })
})

describe('R170 ② porta 3 — categorização automática do import OFX', () => {
  it('regra que mandaria o resgate pra Receita de Vendas NÃO aplica (PENDING); a venda normal aplica', async () => {
    const idx = buildRuleIndex(companyId, [
      { id: 'r1', companyId, tipoMatch: 'EXACT', padrao: 'resgate cdb automatico', categoryId: vendas, supplierId: null, confianca: 1, vezesAplicada: 9, isActive: true, fonte: 'MANUAL', dreGroupDaCategoria: 'RECEITA_BRUTA' },
      { id: 'r2', companyId, tipoMatch: 'EXACT', padrao: 'credito cartao elo', categoryId: vendas, supplierId: null, confianca: 1, vezesAplicada: 9, isActive: true, fonte: 'MANUAL', dreGroupDaCategoria: 'RECEITA_BRUTA' },
      { id: 'r3', companyId, tipoMatch: 'EXACT', padrao: 'aplicacao automatica cdb', categoryId: aplicacao, supplierId: null, confianca: 1, vezesAplicada: 9, isActive: true, fonte: 'MANUAL', dreGroupDaCategoria: 'INVESTIMENTOS' },
    ])
    const tipos = await carregarTipoPorCategoria(prisma, companyId)
    const base = { bankAccountId: conta, date: new Date(Date.UTC(2026, 10, 4)), amount: 10, origin: 'OFX' }
    const out = autoClassifyTransactions([
      { ...base, description: 'RESGATE CDB AUTOMATICO', type: 'CREDIT', dedupHash: 'h-sweep' },
      { ...base, description: 'CREDITO CARTAO ELO', type: 'CREDIT', dedupHash: 'h-venda' },
      { ...base, description: 'APLICACAO AUTOMATICA CDB', type: 'DEBIT', dedupHash: 'h-aplic' },
    ] as never, idx, undefined, undefined, (id) => tipos.get(id))
    const por = new Map(out.classified.map((c) => [c.dedupHash, c]))
    expect(por.get('h-sweep')?.status).toBe('PENDING')
    expect(por.get('h-sweep')?.categoryId ?? null).toBeNull()
    expect(por.get('h-venda')?.status).toBe('RECONCILED')
    expect(por.get('h-venda')?.categoryId).toBe(vendas)
    expect(por.get('h-aplic')?.categoryId).toBe(aplicacao) // sweep pra categoria não-receita segue automático
  })
  it('sem o mapa de tipos (caller esqueceu) a linha de sweep NUNCA se classifica sozinha (fail-closed)', () => {
    const idx = buildRuleIndex(companyId, [
      { id: 'r3', companyId, tipoMatch: 'EXACT', padrao: 'aplicacao automatica cdb', categoryId: aplicacao, supplierId: null, confianca: 1, vezesAplicada: 9, isActive: true, fonte: 'MANUAL', dreGroupDaCategoria: 'INVESTIMENTOS' },
    ])
    const out = autoClassifyTransactions([
      { bankAccountId: conta, date: new Date(Date.UTC(2026, 10, 4)), amount: 10, origin: 'OFX', description: 'APLICACAO AUTOMATICA CDB', type: 'DEBIT', dedupHash: 'h-x' },
    ] as never, idx)
    expect(out.classified[0].status).toBe('PENDING')
  })
})
