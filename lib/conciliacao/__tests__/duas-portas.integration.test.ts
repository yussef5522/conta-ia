/**
 * ⭐⭐⭐ R99 — AS DUAS PORTAS NO SEM-PALPITE, PELA ROTA REAL (30/11/2026, lei conciliação v3).
 * Banco de TESTE; só a sessão é simulada (`getAuthContext`). A caixa, a mesa e o resolver são as
 * rotas de verdade, e a gravação é a porta de sempre (`/api/conciliacao/resolver` → `resolverLinha`).
 *
 *   1. a saída OESA 700,47 cai SEM palpite na caixa (o automático falha: valor longe) e a rota da
 *      mesa entrega os QUASE-PALPITES por nome, com valor divergente e o porquê;
 *   2. a busca acha pelo Nº DA NOTA (o nNF da chave do vínculo do estoque, R93);
 *   3. o clique → o QUADRO DA DIFERENÇA → grava CASADA com rastro (desconto declarado);
 *   4. o par REAL da OESA (665,01, juros 35,46) → casada + o DRE recebe a despesa financeira;
 *   5. a entrada sem par → "é conta a receber" → casa pela mesma porta.
 */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { prisma } from '@/lib/db'
import { buscarAbertas } from '../regua-da-mesa'
import { corpoDoGesto } from '../prontos'
import { quadroDaDiferenca } from '../quadro-da-diferenca'
import type { ExtrasDaMesa } from '../mesa-extras'
import { computeDreResult } from '@/app/api/empresas/[id]/dre/route'

const CNPJ = '30112921000339' // ⚠️ exclusivo deste arquivo
const EMAIL = 'duas-portas-r99@teste.local'
let ctxAuth: unknown = null
vi.mock('@/lib/auth/rbac', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/auth/rbac')>()
  return { ...actual, getAuthContext: async () => ctxAuth }
})
const rotaMesa = await import('@/app/api/conciliacao/mesa/route')
const rotaCaixa = await import('@/app/api/conciliacao/caixa/route')
const rotaResolver = await import('@/app/api/conciliacao/resolver/route')

async function limpar() {
  const co = await prisma.company.findFirst({ where: { cnpj: CNPJ }, select: { id: true } })
  if (!co) return
  const contas = (await prisma.bankAccount.findMany({ where: { companyId: co.id }, select: { id: true } })).map((c) => c.id)
  await prisma.auditLog.deleteMany({ where: { companyId: co.id } })
  await prisma.stockPayableLink.deleteMany({ where: { companyId: co.id } })
  const w = { OR: [{ bankAccountId: { in: contas } }, { supplier: { companyId: co.id } }, { customer: { companyId: co.id } }, { category: { companyId: co.id } }] }
  await prisma.transaction.updateMany({ where: w, data: { reconciledWithId: null } })
  await prisma.transaction.deleteMany({ where: w })
  await prisma.company.delete({ where: { id: co.id } }).catch(() => {})
  await prisma.user.deleteMany({ where: { email: EMAIL } })
}

let companyId = '', stone = '', catMP = '', catVenda = ''
const C: Record<string, string> = {}
const L: Record<string, string> = {}

beforeAll(async () => {
  await limpar()
  companyId = (await prisma.company.create({ data: { name: 'duas portas r99', cnpj: CNPJ }, select: { id: true } })).id
  const user = await prisma.user.create({ data: { email: EMAIL, name: 'dono', password: 'x' }, select: { id: true } })
  ctxAuth = { user: { id: user.id, name: 'dono', email: EMAIL }, company: { id: companyId }, role: { id: 'r', name: 'OWNER', isSystemDefault: true }, permissions: ['*'], requirePermission: () => {} }
  stone = (await prisma.bankAccount.create({ data: { companyId, name: 'stone', bankCode: '197', balance: 0, accountType: 'CHECKING' }, select: { id: true } })).id
  catMP = (await prisma.category.create({ data: { companyId, name: 'Matéria-Prima - Alimentos', type: 'EXPENSE', dreGroup: 'CUSTO_PRODUTO_VENDIDO' }, select: { id: true } })).id
  catVenda = (await prisma.category.create({ data: { companyId, name: 'Receita de Vendas', type: 'INCOME', dreGroup: 'RECEITA_BRUTA' }, select: { id: true } })).id
  const oesa = (await prisma.supplier.create({ data: { companyId, razaoSocial: 'OESA COMERCIO E REPRESENTACOES SA' }, select: { id: true } })).id
  const valoni = (await prisma.supplier.create({ data: { companyId, razaoSocial: 'VALONI COMERCIO E REPRESENTACOES' }, select: { id: true } })).id
  const cli = (await prisma.customer.create({ data: { companyId, razaoSocial: 'CLIENTE ATACADO' } as never, select: { id: true } })).id
  const conta = async (lifecycle: 'PAYABLE' | 'RECEIVABLE', amount: number, description: string, venc: string, extra: Record<string, unknown>) =>
    (await prisma.transaction.create({
      data: { type: lifecycle === 'PAYABLE' ? 'DEBIT' : 'CREDIT', amount, description, date: new Date(`${venc}T00:00:00Z`), dueDate: new Date(`${venc}T00:00:00Z`), lifecycle, status: 'PENDING', origin: 'ESTOQUE_NF', ...extra },
      select: { id: true },
    })).id
  // ⚠️ todas a mais de 5% do valor da linha: o palpite automático CALA (é o estado sem-palpite da prod)
  C.oesa740 = await conta('PAYABLE', 740, 'OESA COMERCIO E REPRESENTACOES SA — NF 51340 (parcela 001)', '2026-11-25', { supplierId: oesa, categoryId: catMP })
  C.oesa665 = await conta('PAYABLE', 665.01, 'OESA COMERCIO E REPRESENTACOES SA — NF 4086444 (parcela 001)', '2026-11-26', { supplierId: oesa, categoryId: catMP })
  C.oesa1427 = await conta('PAYABLE', 1427.8, 'OESA COMERCIO E REPRESENTACOES SA — NF 4103203 (parcela 001)', '2026-12-09', { supplierId: oesa, categoryId: catMP })
  // ⛔ o falso-amigo: razão social genérica parecida ("COMERCIO E REPRESENTACOES") — nunca vira quase-palpite.
  // ⚠️ valor LONGE de propósito: com valor exato o motor de PALPITE (fora desta emenda) oferecia a VALONI —
  // a trava de falso-amigo dele aceita palavra de razão social (achado de 30/11, relatado, não mexido).
  C.valoni = await conta('PAYABLE', 900, 'VALONI COMERCIO E REPRESENTACOES', '2026-11-30', { supplierId: valoni, categoryId: catMP })
  // ⛔ o falso-amigo de 1ª palavra genérica ("COMERCIO" está na linha da OESA, mas não diz QUEM é)
  const pires = (await prisma.supplier.create({ data: { companyId, razaoSocial: 'COMERCIO DE BEBIDAS PIRES' }, select: { id: true } })).id
  C.pires = await conta('PAYABLE', 950, 'COMERCIO DE BEBIDAS PIRES', '2026-11-30', { supplierId: pires, categoryId: catMP })
  C.receber = await conta('RECEIVABLE', 650, 'CLIENTE ATACADO NF 77', '2026-11-20', { customerId: cli, categoryId: catVenda })
  // o nº da nota mora na chave de 44 dígitos do vínculo do estoque (nNF nas posições 26–34)
  const chave = (nnf: number) => `4326112975673200019855001${String(nnf).padStart(9, '0')}1000000000`.slice(0, 44)
  for (const [id, nnf, v] of [[C.oesa740, 51340, 740], [C.oesa665, 4086444, 665.01]] as const) {
    await prisma.stockPayableLink.create({ data: { companyId, origem: 'NFE', refId: `nfe-${nnf}`, nDup: '001', chave: chave(nnf), transactionId: id, supplierId: oesa, valor: v, dVenc: new Date('2026-11-25T00:00:00Z') } })
  }
  const linha = async (type: 'DEBIT' | 'CREDIT', amount: number, description: string, dia: string) =>
    (await prisma.transaction.create({ data: { bankAccountId: stone, type, amount, description, date: new Date(`${dia}T12:00:00Z`), lifecycle: 'EFFECTED', status: 'PENDING', origin: 'OFX' }, select: { id: true } })).id
  L.oesa = await linha('DEBIT', 700.47, 'OESA COMERCIO E REPRESENTACOES S A - Pagamento', '2026-11-30')
  L.oesaJuros = await linha('DEBIT', 700.47, 'OESA COMERCIO E REPRESENTACOES S A - Pagamento', '2026-11-30')
  L.entrada = await linha('CREDIT', 650, 'CREDITO TRANSFERENCIA CLIENTE ATACADO', '2026-11-21')
})
afterAll(limpar)

const req = (url: string, init?: { method?: string; body?: unknown }) =>
  new NextRequest(`http://local${url}`, init?.body ? { method: init.method ?? 'POST', body: JSON.stringify(init.body), headers: { 'content-type': 'application/json' } } : undefined)
async function lerMesa(): Promise<ExtrasDaMesa> {
  const r = await rotaMesa.GET(req(`/api/conciliacao/mesa?empresaId=${companyId}`))
  expect(r.status).toBe(200)
  return r.json()
}
async function resolver(corpo: Record<string, unknown>) {
  const r = await rotaResolver.POST(req('/api/conciliacao/resolver', { body: corpo }))
  const j = await r.json()
  expect(r.status, JSON.stringify(j)).toBe(200)
  return j
}
const ler = (id: string) => prisma.transaction.findUniqueOrThrow({ where: { id }, select: { reconciledWithId: true, status: true, lifecycle: true } })

describe('⭐⭐⭐ R99 — as duas portas no sem-palpite, pela rota real', () => {
  it('1 · a OESA 700,47 está na caixa SEM palpite, e a rota da mesa traz os quase-palpites por nome (valor divergente, porquê, sem falso-amigo)', async () => {
    const r = await rotaCaixa.GET(req(`/api/conciliacao/caixa?empresaId=${companyId}`))
    const caixa = await r.json() as { linhas: { id: string; palpite: unknown }[] }
    const naCaixa = caixa.linhas.find((l) => l.id === L.oesa)
    expect(naCaixa).toBeDefined()
    expect(naCaixa!.palpite).toBeNull()

    const mesa = await lerMesa()
    const q = mesa.quase[L.oesa]
    expect(q.map((x) => x.contaId)).toEqual([C.oesa665, C.oesa740, C.oesa1427]) // nome igual → o valor mais perto primeiro
    expect(q.find((x) => x.contaId === C.oesa740)!.porque).toBe('nome bate · valor difere −39,53 → quadro da diferença')
    expect(q.find((x) => x.contaId === C.oesa665)!.porque).toBe('nome bate · valor difere +35,46 → quadro da diferença')
    expect(q.some((x) => x.contaId === C.valoni || x.contaId === C.pires)).toBe(false)
    // ⛔ quase-palpite é OFERTA: nada foi gravado por ler a mesa
    expect((await ler(C.oesa740)).reconciledWithId).toBeNull()
  })

  it('2 · a busca da mesa acha pelo Nº DA NOTA ("51.340", "nf 51340") — e a nota vem na rota', async () => {
    const mesa = await lerMesa()
    expect(mesa.abertas.find((a) => a.id === C.oesa740)?.nota).toBe('51340')
    for (const q of ['51.340', '51340', 'nf 51340']) expect(buscarAbertas(mesa.abertas, q).map((a) => a.id), q).toEqual([C.oesa740])
  })

  it('3 · clique no quase-palpite → QUADRO DA DIFERENÇA (desconto declarado) → grava CASADA pela porta de sempre, com rastro', async () => {
    const q = quadroDaDiferenca({ caminho: 'busca-manual', valorDaLinha: 700.47, valorDaConta: 740, dataDaLinha: '2026-11-30T12:00:00Z', vencimentoDaConta: '2026-11-25T00:00:00Z', motivo: 'DESCONTO', atrasoOk: false })
    expect(q.respondido).toBe(true)
    await resolver(corpoDoGesto(companyId, L.oesa, 'CASAR_PAGAR', { contaIds: [C.oesa740] }, { categoryId: null, ...q.escolhas }))
    expect((await ler(C.oesa740)).reconciledWithId).toBe(L.oesa)
    const rastro = await prisma.auditLog.findMany({ where: { companyId, entityId: L.oesa }, select: { metadata: true } })
    expect(rastro.some((a) => JSON.parse(a.metadata ?? '{}').gesto === 'CASAR_PAGAR')).toBe(true)
    // e a conta casada sai da oferta da próxima leitura
    expect((await lerMesa()).abertas.some((a) => a.id === C.oesa740)).toBe(false)
  })

  it('4 · o par REAL da OESA (665,01 + juros 35,46): casada, e o DRE realizado recebe a DESPESA FINANCEIRA', async () => {
    const dre = async () => {
      const r = await computeDreResult(companyId, {
        startDate: new Date('2026-11-01T00:00:00Z'), endDate: new Date('2026-11-30T23:59:59Z'), regime: 'cash', view: 'realizado',
        searchRange: { start: new Date('2026-11-01T00:00:00Z'), end: new Date('2026-11-30T23:59:59Z') }, comparison: undefined,
      })
      return Math.round((r.totals.lucroLiquido ?? 0) * 100) / 100
    }
    const antes = await dre()
    const q = quadroDaDiferenca({ caminho: 'busca-manual', valorDaLinha: 700.47, valorDaConta: 665.01, dataDaLinha: '2026-11-30T12:00:00Z', vencimentoDaConta: '2026-11-26T00:00:00Z', motivo: 'JUROS', atrasoOk: false })
    expect(q.destino).toMatchObject({ lancamento: 'DESPESA_FINANCEIRA', valor: 35.46, dre: true })
    await resolver(corpoDoGesto(companyId, L.oesaJuros, 'CASAR_PAGAR', { contaIds: [C.oesa665] }, { categoryId: null, ...q.escolhas }))
    expect((await ler(C.oesa665)).reconciledWithId).toBe(L.oesaJuros)
    expect(await prisma.transaction.count({ where: { reconciledWithId: L.oesaJuros, origin: 'ADJUSTMENT' } })).toBe(1)
    // a conta (665,01, matéria-prima) + os juros (35,46, financeira) = os 700,47 que saíram do banco
    expect(Math.round((antes - (await dre())) * 100) / 100).toBe(700.47)
  })

  it('5 · a ENTRADA sem par: "é conta a receber" acha a conta pelo nome e casa pela mesma porta', async () => {
    const mesa = await lerMesa()
    expect(mesa.quase[L.entrada].map((x) => x.contaId)).toEqual([C.receber])
    expect(mesa.quase[L.entrada][0].porque).toBe('nome bate · valor exato')
    await resolver(corpoDoGesto(companyId, L.entrada, 'CASAR_RECEBER', { contaIds: [C.receber] }, { categoryId: null }))
    expect((await ler(C.receber)).reconciledWithId).toBe(L.entrada)
  })
})
