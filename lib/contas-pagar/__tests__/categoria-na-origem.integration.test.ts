/**
 * ⭐⭐⭐ R177 — A CATEGORIA NASCE NA ORIGEM (12/12/2026, lei `docs/mesa-emenda-referencia-v4.html`), contra o banco de TESTE.
 * Prova 4 do sprint: TODO caminho que cria conta a pagar recusa a conta sem categoria COM NOME; a regra do fornecedor
 * preenche sozinha; parcelas e série herdam da mãe; as ÚNICAS exceções são as tipadas (ESTOQUE_NF · lixeira).
 */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { NextRequest } from 'next/server'
import { prisma } from '@/lib/db'
import { criarPelaPorta, PortaError } from '../porta-rapida'
import { lembrarRegra } from '../regra-do-fornecedor'
import { ligarRecorrencia, RecorrenciaError } from '../recorrencia'
import { createContaPendente, ContaCreateError } from '@/lib/contas-ap-ar/create'
import { generateRecurringTransactions } from '@/lib/recurrence/generator'
import { exigirCategoriaNaOrigem, CategoriaObrigatoriaError, RAZOES_SEM_CATEGORIA } from '../categoria-na-origem'
import { semComentarios } from '@/__tests__/regras-ui/_leitura-de-fonte'

let CTX: unknown = null
vi.mock('@/lib/auth/rbac', async (orig) => ({ ...(await orig<object>()), getAuthContext: vi.fn(async () => CTX) }))

/** ⚠️ CNPJ e e-mail exclusivos deste arquivo (teardown escopado neles) */
const CNPJ = '62262000000190'
const EMAIL = 'categoria-na-origem-r177@teste.local'
const dia = (s: string) => new Date(`${s}T00:00:00.000Z`)
let companyId = ''
let ctx: never
const ids: Record<string, string> = {}
const DA_EMPRESA = () => ({ OR: [{ category: { companyId } }, { supplier: { companyId } }, { bankAccount: { companyId } }] })
const contarContas = () => prisma.transaction.count({ where: DA_EMPRESA() })
/** a categoria GRAVADA (o que a porta devolve tem select estreito — a prova é o banco) */
const gravadas = async (cs: Array<{ id: string }>) => (await prisma.transaction.findMany({ where: { id: { in: cs.map((c) => c.id) } }, orderBy: { dueDate: 'asc' }, select: { categoryId: true, categoriaRegraId: true } }))

async function limpar() {
  const co = await prisma.company.findFirst({ where: { cnpj: CNPJ }, select: { id: true } })
  if (co) {
    await prisma.auditLog.deleteMany({ where: { companyId: co.id } })
    await prisma.transaction.deleteMany({ where: { OR: [{ category: { companyId: co.id } }, { supplier: { companyId: co.id } }, { bankAccount: { companyId: co.id } }] } })
    await prisma.recurringSchedule.deleteMany({ where: { companyId: co.id } })
    await prisma.regraDoFornecedor.deleteMany({ where: { companyId: co.id } })
    await prisma.supplier.deleteMany({ where: { companyId: co.id } })
    await prisma.category.deleteMany({ where: { companyId: co.id } })
    await prisma.company.delete({ where: { id: co.id } }).catch(() => {})
  }
  await prisma.user.deleteMany({ where: { email: EMAIL } })
}

beforeAll(async () => {
  await limpar()
  companyId = (await prisma.company.create({ data: { name: 'categoria na origem r177', cnpj: CNPJ }, select: { id: true } })).id
  const user = await prisma.user.create({ data: { email: EMAIL, name: 'dono', password: 'x' }, select: { id: true } })
  ctx = { user: { id: user.id, name: 'dono', email: EMAIL }, company: { id: companyId }, role: { id: 'r', name: 'OWNER', isSystemDefault: true }, permissions: ['*'], requirePermission: () => {} } as never
  CTX = ctx
  ids.seg = (await prisma.category.create({ data: { companyId, name: 'Monitoramento e Segurança', type: 'EXPENSE', dreGroup: 'DESPESAS_ADMINISTRATIVAS' }, select: { id: true } })).id
  ids.emb = (await prisma.category.create({ data: { companyId, name: 'Embalagens', type: 'EXPENSE', dreGroup: 'CUSTO_PRODUTO_VENDIDO' }, select: { id: true } })).id
  ids.semRegra = (await prisma.supplier.create({ data: { companyId, razaoSocial: 'FORNECEDOR SEM REGRA' }, select: { id: true } })).id
  ids.comRegra = (await prisma.supplier.create({ data: { companyId, razaoSocial: 'NC ELETROSUL MONITORAMENTO' }, select: { id: true } })).id
  await lembrarRegra(prisma, ctx, { companyId, supplierId: ids.comRegra, categoryId: ids.seg })
})
afterAll(limpar)

const base = () => ({ companyId, description: 'conta', amount: 100, dueDate: dia('2027-01-07') })

describe('⭐ a régua, pura', () => {
  it('categoria resolvida passa; sem ela, só a razão TIPADA passa; o resto é recusado COM NOME', () => {
    expect(() => exigirCategoriaNaOrigem({ categoryId: 'c' })).not.toThrow()
    for (const r of RAZOES_SEM_CATEGORIA) expect(() => exigirCategoriaNaOrigem({ categoryId: null, semCategoriaPorLei: r })).not.toThrow()
    expect(() => exigirCategoriaNaOrigem({ categoryId: null, descricao: 'Pagamento Boleto' })).toThrow(CategoriaObrigatoriaError)
    expect(() => exigirCategoriaNaOrigem({ categoryId: null, descricao: 'Pagamento Boleto' })).toThrow('Falta a categoria de «Pagamento Boleto»')
    expect(() => exigirCategoriaNaOrigem({ categoryId: null, semCategoriaPorLei: 'INVENTADA' as never })).toThrow(CategoriaObrigatoriaError)
  })
})

describe('⭐⭐ prova 4 — a PORTA RÁPIDA (única · parcelada · repete)', () => {
  it('fornecedor SEM regra e sem categoria → recusa COM NOME (campo categoryId); nada nasce', async () => {
    const antes = await contarContas()
    const e = await criarPelaPorta(prisma, ctx, { ...base(), description: 'Pagamento Boleto', supplierId: ids.semRegra }).catch((x) => x)
    expect(e).toBeInstanceOf(PortaError)
    expect(e).toMatchObject({ campo: 'categoryId' })
    expect((e as Error).message).toBe('Falta a categoria de «Pagamento Boleto» — escolha uma (o fornecedor não tem regra que a preencha).')
    expect(await contarContas()).toBe(antes)
  })
  it('a REGRA preenche sozinha (com rastro) — sem clique', async () => {
    const r = await criarPelaPorta(prisma, ctx, { ...base(), description: 'eletrosul', supplierId: ids.comRegra })
    const [g] = await gravadas(r.criadas)
    expect(g.categoryId).toBe(ids.seg)
    expect(g.categoriaRegraId).toBeTruthy()
  })
  it('parcelada: as N parcelas HERDAM a categoria da mãe (declarada ou pela regra)', async () => {
    const d = await criarPelaPorta(prisma, ctx, { ...base(), description: 'embalagem', categoryId: ids.emb, modo: { tipo: 'parcelada', n: 3 } })
    expect((await gravadas(d.criadas)).map((c) => c.categoryId)).toEqual([ids.emb, ids.emb, ids.emb])
    const r = await criarPelaPorta(prisma, ctx, { ...base(), description: 'monitoramento', supplierId: ids.comRegra, modo: { tipo: 'parcelada', n: 2 } })
    expect((await gravadas(r.criadas)).map((c) => c.categoryId)).toEqual([ids.seg, ids.seg])
  })
  it('parcelada sem categoria e sem regra → recusa, e NENHUMA parcela nasce (tudo ou nada)', async () => {
    const antes = await contarContas()
    await expect(criarPelaPorta(prisma, ctx, { ...base(), supplierId: ids.semRegra, modo: { tipo: 'parcelada', n: 3 } })).rejects.toMatchObject({ campo: 'categoryId' })
    expect(await contarContas()).toBe(antes)
  })
  it('repete: a SÉRIE guarda a categoria resolvida (a da regra) e as próximas nascem com ela', async () => {
    const r = await criarPelaPorta(prisma, ctx, { ...base(), description: 'monitoramento mensal', supplierId: ids.comRegra, dueDate: dia('2027-01-10'), modo: { tipo: 'repete' } })
    const serie = await prisma.recurringSchedule.findUnique({ where: { id: r.scheduleId! }, select: { categoryId: true } })
    expect(serie?.categoryId).toBe(ids.seg)
    const contas = await prisma.transaction.findMany({ where: { recurringScheduleId: r.scheduleId! }, select: { categoryId: true } })
    expect(contas.length).toBeGreaterThan(1)
    expect(new Set(contas.map((c) => c.categoryId))).toEqual(new Set([ids.seg]))
  })
  it('repete sem categoria e sem regra → recusa; nenhuma série nasce', async () => {
    const series = await prisma.recurringSchedule.count({ where: { companyId } })
    await expect(criarPelaPorta(prisma, ctx, { ...base(), supplierId: ids.semRegra, modo: { tipo: 'repete' } })).rejects.toMatchObject({ campo: 'categoryId' })
    expect(await prisma.recurringSchedule.count({ where: { companyId } })).toBe(series)
  })
})

describe('⭐⭐ prova 4 — os OUTROS caminhos (série ligada · generator · duplicar · exceções tipadas)', () => {
  it('ligar recorrência de fornecedor SEM regra e sem categoria → recusa com nome', async () => {
    await expect(ligarRecorrencia(prisma, ctx, { companyId, supplierId: ids.semRegra, valor: 50, dia: 5, categoryId: null, aproximado: false, hoje: dia('2026-12-12') }))
      .rejects.toMatchObject({ code: 'CATEGORIA', message: expect.stringContaining('Falta a categoria de «FORNECEDOR SEM REGRA»') })
    await expect(ligarRecorrencia(prisma, ctx, { companyId, supplierId: ids.semRegra, valor: 50, dia: 5, categoryId: null, aproximado: false, hoje: dia('2026-12-12') })).rejects.toBeInstanceOf(RecorrenciaError)
  })
  it('o generator: série ANTIGA sem categoria e sem regra → erro COM NOME no relatório da série; nenhuma conta nasce', async () => {
    const s = await prisma.recurringSchedule.create({ data: { companyId, description: 'serie legada', type: 'PAYABLE', amount: 30, frequency: 'MONTHLY', dayOfMonth: 3, startDate: dia('2026-12-01'), supplierId: ids.semRegra, createdById: (ctx as { user: { id: string } }).user.id }, select: { id: true } })
    const r = await generateRecurringTransactions({ referenceDate: dia('2026-12-02'), scheduleId: s.id, windowDays: 40 })
    expect(r.generated).toBe(0)
    expect(r.errors).toBe(1)
    expect(JSON.stringify(r.errorDetails)).toContain('Falta a categoria de «serie legada»')
    expect(await prisma.transaction.count({ where: { recurringScheduleId: s.id } })).toBe(0)
  })
  it('duplicar uma conta ANTIGA sem categoria (fornecedor sem regra) → 400 COM NOME; nada nasce', async () => {
    const velha = await prisma.transaction.create({ data: { supplierId: ids.semRegra, type: 'DEBIT', amount: 12, date: dia('2026-12-05'), dueDate: dia('2026-12-05'), description: 'conta velha', lifecycle: 'PAYABLE', status: 'PENDING', origin: 'MANUAL' }, select: { id: true } })
    const antes = await contarContas()
    const { POST } = await import('@/app/api/contas-a-pagar/[id]/duplicar/route')
    const res = await POST(new NextRequest(`http://t.local/api/contas-a-pagar/${velha.id}/duplicar`, { method: 'POST' }), { params: Promise.resolve({ id: velha.id }) } as never)
    expect(res.status).toBe(400)
    expect(await res.json()).toMatchObject({ code: 'CATEGORIA_OBRIGATORIA', campo: 'categoryId', erro: expect.stringContaining('Falta a categoria de «conta velha»') })
    expect(await contarContas()).toBe(antes)
  })
  it('as exceções DITAS: ESTOQUE_NF nasce sem categoria (decisão do dono pendente); a mesma conta sem a razão é recusada', async () => {
    const nf = await createContaPendente({ companyId, lifecycle: 'PAYABLE', description: 'NF 123', amount: 99, dueDate: dia('2027-01-20'), supplierId: ids.semRegra, origin: 'ESTOQUE_NF', semCategoriaPorLei: 'ESTOQUE_NF' }, ctx)
    expect(nf.categoryId).toBeNull()
    await expect(createContaPendente({ companyId, lifecycle: 'PAYABLE', description: 'NF 124', amount: 99, dueDate: dia('2027-01-20'), supplierId: ids.semRegra, origin: 'ESTOQUE_NF' }, ctx))
      .rejects.toBeInstanceOf(ContaCreateError)
  })
})

/** ⛔ "N caminhos, 1 esquecido": cada criador de conta a pagar USA a régua (lido sem comentário — menção ≠ uso) */
describe('⛔⛔ prova 4 — TODO criador de conta a pagar passa pela categoria obrigatória', () => {
  const ler = (p: string) => semComentarios(readFileSync(join(process.cwd(), p), 'utf8'))
  it.each([
    ['lib/contas-ap-ar/create.ts', 'exigirCategoriaNaOrigem({ categoryId: categoriaEfetiva.categoryId, descricao: input.description, semCategoriaPorLei: input.semCategoriaPorLei })'],
    ['lib/recurrence/generator.ts', "if (lifecycle === 'PAYABLE') exigirCategoriaNaOrigem({ categoryId: categoriaDaSerie.categoryId, descricao: schedule.description })"],
    ['app/api/contas-a-pagar/[id]/duplicar/route.ts', 'exigirCategoriaNaOrigem({ categoryId: categoria.categoryId, descricao: original.description })'],
    ['app/api/empresas/[id]/contas-pagar/import/[batchId]/resolve-row/route.ts', "if (lifecycle === 'PAYABLE') exigirCategoriaNaOrigem({ categoryId: categoria.categoryId, descricao: descricao ?? favorecido })"],
    ['app/api/empresas/[id]/contas-pagar/import/[batchId]/confirm/route.ts', "if (lifecycle === 'PAYABLE' && !categoriaDaLinha.categoryId) {"],
    ['lib/contas-pagar/porta-rapida.ts', "if (!categoriaDaSerie) throw new PortaError(fraseDaCategoriaObrigatoria(input.description), 'CONTA', 'categoryId', 400)"],
    ['lib/contas-pagar/recorrencia.ts', "if (!categoriaDaSerie) throw new RecorrenciaError(fraseDaCategoriaObrigatoria(sup.nomeFantasia ?? sup.razaoSocial), 'CATEGORIA')"],
    ['lib/contas-pagar/folha.ts', 'categoryId'],
  ])('%s', (p, uso) => expect(ler(p)).toContain(uso))
  it('as exceções são SÓ as tipadas, e cada uma é dita onde nasce', () => {
    expect(ler('lib/stock/ponte-contas-pagar.ts').split("semCategoriaPorLei: 'ESTOQUE_NF'").length - 1).toBe(2)
    expect(ler('lib/contas-pagar/lixeira.ts')).toContain("semCategoriaPorLei: 'RESTAURAR_DA_LIXEIRA'")
  })
})
