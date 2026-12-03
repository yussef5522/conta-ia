/**
 * ⭐⭐⭐ MESA v8 — R119 A CATEGORIA MORA NA COLUNA DA RESPOSTA: AS PROVAS NO BANCO (PARTE 3 da emenda de 02/12/2026).
 *
 * Rotas REAIS, banco de teste:
 *   3.2 · o caso Cristian completo: a mesa lê as abertas (nome + frequentes do credor) → marca 2 (uma com nome,
 *         uma sem) → a sem nome segura o OK → dá nome pela PÍLULA (`/api/conciliacao/dar-nome`) → a soma fecha →
 *         grava N:1 pela porta de sempre (`/api/conciliacao/resolver`); a categoria fica NA CONTA, com rastro
 *       · trocar o nome de uma conta já nomeada: gravada, vínculo/estado INTOCADOS, rastro com a anterior
 *       · PEDE_CATEGORIA forçado (corpo sem categoria): recusa sem escrever nada; a releitura acende a pílula âmbar
 *   3.3 · equivalência R87: dar-nome-na-pílula + OK × o caminho antigo (categoria no corpo do gesto) → banco idêntico
 */
import { describe, it, expect, beforeEach, afterAll, vi } from 'vitest'

const sessao = vi.hoisted(() => ({ ctx: null as unknown, userId: '' }))
vi.mock('@/lib/auth/rbac', async (orig) => ({ ...(await orig<Record<string, unknown>>()), getAuthContext: async () => sessao.ctx }))
vi.mock('@/lib/auth', async (orig) => ({ ...(await orig<Record<string, unknown>>()), getAuthUser: async () => ({ sub: sessao.userId }) }))

import { NextRequest } from 'next/server'
import { prisma } from '@/lib/db'
import { POST as resolverRota } from '@/app/api/conciliacao/resolver/route'
import { POST as darNomeRota } from '@/app/api/conciliacao/dar-nome/route'
import { GET as mesaRota } from '@/app/api/conciliacao/mesa/route'
import { POST as bulkRota } from '@/app/api/empresas/[id]/contas-pagar/bulk/route'
import { POST as desfazerRota } from '@/app/api/conciliacao/desfazer-na-mesa/route'
import { corpoDoGesto } from '../prontos'
import { buscaPodeGravar, chipsDaPilula, reguaDoLote } from '../pilula-da-categoria'
import type { ExtrasDaMesa } from '../mesa-extras'

const CNPJS = { A: '02122026000119', B: '02122026000290' } // ⚠️ exclusivos deste arquivo
const email = (cnpj: string) => `mesa-v8-${cnpj}@teste.local`

async function limpar(cnpj: string) {
  const co = await prisma.company.findFirst({ where: { cnpj }, select: { id: true } })
  if (co) {
    const companyId = co.id
    const contas = (await prisma.bankAccount.findMany({ where: { companyId }, select: { id: true } })).map((c) => c.id)
    await prisma.auditLog.deleteMany({ where: { companyId } })
    await prisma.conciliacaoBaixaParcial.deleteMany({ where: { companyId } })
    const w = { OR: [{ bankAccountId: { in: contas } }, { supplier: { companyId } }] }
    await prisma.transaction.updateMany({ where: w, data: { reconciledWithId: null } })
    await prisma.transaction.deleteMany({ where: w })
    await prisma.userCompany.deleteMany({ where: { companyId } })
    await prisma.company.delete({ where: { id: companyId } }).catch(() => {})
  }
  await prisma.user.deleteMany({ where: { email: email(cnpj) } })
}

async function mundo(cnpj: string) {
  await limpar(cnpj)
  const companyId = (await prisma.company.create({ data: { name: `mesa v8 ${cnpj}`, cnpj }, select: { id: true } })).id
  const user = await prisma.user.create({ data: { email: email(cnpj), name: 'yussef', password: 'x' }, select: { id: true } })
  await prisma.userCompany.create({ data: { userId: user.id, companyId } })
  const ctx = { user: { id: user.id, name: 'yussef', email: email(cnpj) }, company: { id: companyId }, role: { id: 'r', name: 'OWNER', isSystemDefault: true }, permissions: ['*'], requirePermission: () => {} } as never
  const stone = (await prisma.bankAccount.create({ data: { companyId, name: 'stone', bankCode: '197', balance: 0 }, select: { id: true } })).id
  const cat = async (name: string, dreGroup: string) => (await prisma.category.create({ data: { companyId, name, type: 'EXPENSE', dreGroup }, select: { id: true } })).id
  const mpa = await cat('Matéria-Prima - Alimentos', 'CUSTO_PRODUTO_VENDIDO')
  const emb = await cat('Embalagens', 'CUSTO_PRODUTO_VENDIDO')
  const luz = await cat('Energia Elétrica', 'DESPESAS_ADMINISTRATIVAS')
  const duda = (await prisma.supplier.create({ data: { companyId, razaoSocial: 'duda' }, select: { id: true } })).id
  const ceee = (await prisma.supplier.create({ data: { companyId, razaoSocial: 'CEEE EQUATORIAL' }, select: { id: true } })).id
  // a história do credor: a duda foi Matéria-Prima - Alimentos 3× e Embalagens 1× (a ordem dos chips)
  const pago = (amount: number, categoryId: string, dia: string) => prisma.transaction.create({ data: { bankAccountId: stone, supplierId: duda, categoryId, type: 'DEBIT', amount, description: 'duda (paga)', date: new Date(`${dia}T12:00:00Z`), lifecycle: 'EFFECTED', status: 'RECONCILED', origin: 'MANUAL' } })
  await pago(40, mpa, '2026-10-02'); await pago(41, mpa, '2026-10-09'); await pago(42, emb, '2026-10-16')
  const conta = async (supplierId: string, amount: number, description: string, categoryId: string | null) => (await prisma.transaction.create({
    data: { supplierId, categoryId, type: 'DEBIT', amount, description, date: new Date('2026-11-23T00:00:00Z'), dueDate: new Date('2026-11-23T00:00:00Z'), lifecycle: 'PAYABLE', status: 'PENDING', origin: 'ESTOQUE_NF' },
    select: { id: true },
  })).id
  const c1630 = await conta(duda, 16.3, 'duda · NF 1', mpa)
  const c27474 = await conta(duda, 274.74, 'duda · NF 2', null)
  const cLuz = await conta(ceee, 168.39, 'luz · manual', luz)
  // ⭐ a linha do Cristian com o valor que a soma das 2 da duda fecha (no extrato real eram 300,00 e faltavam 8,96 — P35)
  const linha = (await prisma.transaction.create({
    data: { bankAccountId: stone, type: 'DEBIT', amount: 291.04, description: 'Cristian de Matos Fortes - Transferência | Pix', date: new Date('2026-11-23T12:00:00Z'), lifecycle: 'EFFECTED', status: 'PENDING', origin: 'OFX' },
    select: { id: true },
  })).id
  return { cnpj, companyId, userId: user.id, ctx, stone, mpa, emb, luz, duda, ceee, c1630, c27474, cLuz, linha }
}
type W = Awaited<ReturnType<typeof mundo>>
let m: W
const entrar = (w: W) => { sessao.ctx = w.ctx; sessao.userId = w.userId }
beforeEach(async () => { m = await mundo(CNPJS.A); entrar(m) })
afterAll(async () => { await limpar(CNPJS.A); await limpar(CNPJS.B) })

const req = (url: string, method = 'GET', body?: unknown) => new NextRequest(`http://t${url}`, { method, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) })
const lerMesa = async (w: W) => (await (await mesaRota(req(`/api/conciliacao/mesa?empresaId=${w.companyId}`))).json()) as ExtrasDaMesa
const darNome = async (w: W, contaIds: string[], categoryId: string) => darNomeRota(req('/api/conciliacao/dar-nome', 'POST', { empresaId: w.companyId, contaIds, categoryId }))
const casarN1 = async (w: W, contaIds: string[], categoryId: string | null) =>
  resolverRota(req('/api/conciliacao/resolver', 'POST', corpoDoGesto(w.companyId, w.linha, 'CASAR_PAGAR', { contaIds }, { categoryId, diferenca: null, distanciaAceita: null })))
const SELECT_CONTA = { status: true, lifecycle: true, categoryId: true, reconciledWithId: true, reconcileGroupId: true, paymentDate: true, bankAccountId: true, amount: true, date: true, dueDate: true, notes: true, supplierId: true } as const
const contaDB = (id: string) => prisma.transaction.findUniqueOrThrow({ where: { id }, select: SELECT_CONTA })
const rastroDe = (companyId: string, entityId: string) => prisma.auditLog.findMany({ where: { companyId, entityId }, orderBy: { timestamp: 'asc' }, select: { action: true, fieldsChanged: true, metadata: true, userId: true } })

describe('3.2 · o caso Cristian completo, pelas rotas reais', () => {
  it('busca → marca 2 (uma com nome, uma sem) → a sem nome segura o OK → dá nome pela pílula → fecha → N:1 pela porta de sempre, categoria NA CONTA com rastro', async () => {
    // 1) a mesa lê as abertas DO BANCO: a pílula de cada uma + as frequentes do credor da que falta
    const x = await lerMesa(m)
    const ab = (id: string) => x.abertas.find((a) => a.id === id)!
    expect(ab(m.c1630)).toMatchObject({ categoria: 'Matéria-Prima - Alimentos', categoriaId: m.mpa })
    expect(ab(m.c27474)).toMatchObject({ categoria: null, categoriaId: null })
    expect(ab(m.cLuz)).toMatchObject({ categoria: 'Energia Elétrica' })
    expect(ab(m.c27474).catsDoCredor).toEqual([m.mpa, m.emb]) // 3× (as 2 pagas + a 16,30) × 1×
    // os chips na ORDEM: o do credor primeiro, com o texto da lei
    const cats = await prisma.category.findMany({ where: { companyId: m.companyId }, select: { id: true, name: true } })
    const chips = chipsDaPilula(cats, ab(m.c27474).catsDoCredor ?? [], x.frequentes.EXPENSE)
    expect(chips.map((c) => c.rotulo).slice(0, 2)).toEqual(['Matéria-Prima - Alimentos · frequente do credor', 'Embalagens'])

    // 2) marca as 2 da duda: a soma FECHA, mas a sem nome SEGURA o OK
    const marcadas = [m.c1630, m.c27474]
    const nomeDe = (xs: ExtrasDaMesa) => (id: string) => xs.abertas.find((a) => a.id === id)?.categoria ?? null
    const valorDe = (id: string) => ab(id).valor
    expect(reguaDoLote({ fecha: true, marcadas, nomeDe: nomeDe(x) }).semNome).toEqual([m.c27474])
    expect(buscaPodeGravar({ marcadas, valorDe, valorDaLinha: 291.04, quadro: null, nomeDe: nomeDe(x) })).toBe(false)

    // 3) dá nome pela PÍLULA (o 1º chip): a porta grava SÓ a categoria, na conta, com rastro
    const antes = await contaDB(m.c27474)
    const r = await darNome(m, [m.c27474], chips[0].cat.id)
    expect(r.status).toBe(200)
    expect(await r.json()).toMatchObject({ ok: true, gravadas: [{ contaId: m.c27474, antes: null }], categoria: { id: m.mpa, nome: 'Matéria-Prima - Alimentos' } })
    expect(await contaDB(m.c27474)).toEqual({ ...antes, categoryId: m.mpa }) // ⛔ nada além do nome mudou (status PENDING, aberta)
    const rastro = await rastroDe(m.companyId, m.c27474)
    expect(rastro).toHaveLength(1)
    expect(rastro[0]).toMatchObject({ action: 'UPDATE', userId: m.userId })
    expect(JSON.parse(rastro[0].fieldsChanged!)).toEqual({ categoryId: { before: null, after: m.mpa } })
    expect(JSON.parse(rastro[0].metadata!)).toEqual({ bulkAction: 'set_category', via: 'mesa' })

    // 4) a mesa relê: a conta SEGUE aberta, agora com nome — e o OK acende
    const y = await lerMesa(m)
    expect(y.abertas.find((a) => a.id === m.c27474)).toMatchObject({ categoria: 'Matéria-Prima - Alimentos' })
    expect(buscaPodeGravar({ marcadas, valorDe, valorDaLinha: 291.04, quadro: null, nomeDe: nomeDe(y) })).toBe(true)

    // 5) o OK: N:1 pela porta de sempre, SEM categoria no corpo (as contas já dizem)
    const g = await casarN1(m, marcadas, null)
    expect(g.status).toBe(200)
    const l = await prisma.transaction.findUniqueOrThrow({ where: { id: m.linha }, select: { status: true } })
    expect(l.status).toBe('RECONCILED')
    const casadas = await prisma.transaction.findMany({ where: { id: { in: marcadas } }, select: { categoryId: true, reconcileGroupId: true, reconciledWithId: true } })
    expect(casadas.every((c) => c.categoryId === m.mpa && c.reconcileGroupId === `caixa-${m.linha}`)).toBe(true)
    // as duas saíram das abertas; a luz ficou
    expect((await lerMesa(m)).abertas.map((a) => a.id)).toEqual([m.cLuz])
  })

  it('trocar o nome de uma conta já nomeada pela pílula: gravada, vínculo e estado INTOCADOS, rastro com a anterior', async () => {
    // a luz com o nome errado: Energia Elétrica → Embalagens (e de volta), sem mexer em nada mais
    const antes = await contaDB(m.cLuz)
    expect((await darNome(m, [m.cLuz], m.emb)).status).toBe(200)
    expect(await contaDB(m.cLuz)).toEqual({ ...antes, categoryId: m.emb })
    const [r1] = await rastroDe(m.companyId, m.cLuz)
    expect(JSON.parse(r1.fieldsChanged!)).toEqual({ categoryId: { before: m.luz, after: m.emb } })

    // ⭐ a conta PAGA esperando o extrato (R90, o vínculo da baixa): trocar o nome não toca banco, data de pagamento nem status
    await prisma.transaction.update({ where: { id: m.cLuz }, data: { lifecycle: 'EFFECTED', status: 'RECONCILED', bankAccountId: m.stone, paymentDate: new Date('2026-11-24T12:00:00Z') } })
    const paga = await contaDB(m.cLuz)
    expect((await darNome(m, [m.cLuz], m.luz)).status).toBe(200)
    expect(await contaDB(m.cLuz)).toEqual({ ...paga, categoryId: m.luz })

    // ⛔ conta de OUTRA empresa: a porta recusa tudo, nada gravado
    const B = await mundo(CNPJS.B)
    entrar(m)
    const fora = await darNome(m, [m.c27474, B.c27474], m.mpa)
    expect(fora.status).toBe(404)
    expect((await fora.json()).code).toBe('CONTA_FORA')
    expect((await contaDB(m.c27474)).categoryId).toBeNull()
    expect((await contaDB(B.c27474)).categoryId).toBeNull()
    // ⛔ e já casada (saiu das abertas): recusa
    expect((await darNome(m, [m.c1630], m.emb)).status).toBe(200)
    await prisma.transaction.update({ where: { id: m.c1630 }, data: { lifecycle: 'EFFECTED', reconciledWithId: m.linha } })
    expect((await darNome(m, [m.c1630], m.mpa)).status).toBe(404)
  })

  it('a MESMA porta atende Contas a Pagar: o set_category do lote grava igual (rastro sem o "via mesa")', async () => {
    const r = await bulkRota(req(`/api/empresas/${m.companyId}/contas-pagar/bulk`, 'POST', { action: 'set_category', transactionIds: [m.c27474], categoryId: m.emb }), { params: Promise.resolve({ id: m.companyId }) } as never)
    expect(r.status).toBe(200)
    expect(await r.json()).toEqual({ success: 1, action: 'set_category' })
    expect((await contaDB(m.c27474)).categoryId).toBe(m.emb)
    const [a] = await rastroDe(m.companyId, m.c27474)
    expect(JSON.parse(a.metadata!)).toEqual({ bulkAction: 'set_category' })
  })

  it('PEDE_CATEGORIA forçado (corpo sem categoria): a recusa não escreve nada — e a releitura acende a pílula âmbar da que falta', async () => {
    const antes = await Promise.all([m.c1630, m.c27474, m.linha].map(contaDB))
    const g = await casarN1(m, [m.c1630, m.c27474], null)
    expect(g.status).toBe(422)
    expect((await g.json()).code).toBe('PEDE_CATEGORIA')
    expect(await Promise.all([m.c1630, m.c27474, m.linha].map(contaDB))).toEqual(antes)
    // a tela relê as abertas (o `carregar` do PEDE_CATEGORIA) e a régua aponta a pílula que abre sozinha
    const x = await lerMesa(m)
    expect(reguaDoLote({ fecha: true, marcadas: [m.c1630, m.c27474], nomeDe: (id) => x.abertas.find((a) => a.id === id)?.categoria ?? null }).semNome).toEqual([m.c27474])
    // ... dá nome ali, e o MESMO OK passa
    expect((await darNome(m, [m.c27474], m.mpa)).status).toBe(200)
    expect((await casarN1(m, [m.c1630, m.c27474], null)).status).toBe(200)
  })
})

describe('3.3 · R87 — dar nome na pílula + OK × o caminho antigo (categoria no corpo do gesto) → banco idêntico, campo a campo', () => {
  /** o retrato do que o gesto escreveu, com os ids trocados pelo PAPEL de cada registro */
  async function retrato(w: W) {
    const rot = new Map<string, string>([[w.stone, 'STONE'], [w.mpa, 'MPA'], [w.emb, 'EMB'], [w.luz, 'LUZ'], [w.duda, 'DUDA'], [w.ceee, 'CEEE'], [w.c1630, 'C1630'], [w.c27474, 'C27474'], [w.cLuz, 'CLUZ'], [w.linha, 'LINHA'], [`caixa-${w.linha}`, 'GRUPO']])
    const n = (x: unknown): unknown => (typeof x === 'string' && rot.has(x) ? rot.get(x) : Array.isArray(x) ? x.map(n) : x && typeof x === 'object' && !(x instanceof Date) ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, n(v)])) : x)
    const ids = [w.c1630, w.c27474, w.cLuz, w.linha]
    const txs = await prisma.transaction.findMany({
      where: { id: { in: ids } }, orderBy: { amount: 'asc' },
      select: { ...SELECT_CONTA, id: true, type: true, description: true, origin: true, classificationSource: true, competenceDate: true, reconciledFrom: { select: { id: true } } },
    })
    // o rastro do RECONCILE (o "U" lê dele): ação + o que mudou; o `antes` da categoria sai à parte (declarado abaixo)
    const audits = await prisma.auditLog.findMany({ where: { companyId: w.companyId, entityId: { in: ids } }, orderBy: [{ entityId: 'asc' }, { timestamp: 'asc' }], select: { action: true, entityType: true, entityId: true, fieldsChanged: true, metadata: true } })
    const doReconcile = audits.filter((a) => !(a.metadata ?? '').includes('set_category')).map((a) => {
      const meta = a.metadata ? JSON.parse(a.metadata) as Record<string, unknown> : null
      if (meta && typeof meta.antes === 'object' && meta.antes) delete (meta.antes as Record<string, unknown>).categoryBefore
      // o rastro do GESTO guarda o corpo: no caminho antigo o nome viajava nele (`categoryId`); na pílula, tem linha própria
      if (meta && a.entityId === w.linha) delete meta.categoryId
      return { ...a, metadata: meta, fieldsChanged: a.fieldsChanged ? JSON.parse(a.fieldsChanged) : null }
    })
    return n({ txs, doReconcile, contas: await prisma.transaction.count({ where: { OR: [{ bankAccountId: w.stone }, { supplier: { companyId: w.companyId } }] } }) })
  }

  it('o banco dos dois mundos é idêntico; a única diferença é o RASTRO do nome, que agora tem linha própria (antes → depois)', async () => {
    const B = await mundo(CNPJS.B)
    // A — o caminho antigo: o OK leva a categoria no corpo, e o servidor grava na conta sem nome (o R113/PEDE)
    entrar(m)
    expect((await casarN1(m, [m.c1630, m.c27474], m.mpa)).status).toBe(200)
    // B — a pílula: dá nome pela porta R85, depois o MESMO OK sem categoria
    entrar(B)
    expect((await darNome(B, [B.c27474], B.mpa)).status).toBe(200)
    expect((await casarN1(B, [B.c1630, B.c27474], null)).status).toBe(200)

    const [ra, rb] = [await retrato(m), await retrato(B)]
    expect(rb).toEqual(ra)

    // ⭐ o rastro DECLARADO: no mundo B o nome tem a sua própria linha (null → MPA, via mesa); o `antes` da categoria no
    // reconcile diz MPA em B e null em A — o "U" NÃO devolve a categoria nos dois (R115: a categoria FICA na conta)
    const nome = (await rastroDe(B.companyId, B.c27474)).filter((a) => (a.metadata ?? '').includes('set_category'))
    expect(nome.map((a) => JSON.parse(a.fieldsChanged!))).toEqual([{ categoryId: { before: null, after: B.mpa } }])
    expect((await rastroDe(m.companyId, m.c27474)).filter((a) => (a.metadata ?? '').includes('set_category'))).toEqual([])
    const corpoDoGestoNoRastro = async (w: W) => (await rastroDe(w.companyId, w.linha)).map((a) => (a.metadata ? JSON.parse(a.metadata) : {}) as Record<string, unknown>).find((x) => 'contaIds' in x)
    expect((await corpoDoGestoNoRastro(m))?.categoryId).toBe(m.mpa) // A: o nome veio no corpo do OK
    expect((await corpoDoGestoNoRastro(B))?.categoryId).toBeUndefined() // B: o nome veio pela pílula (linha própria, acima)

    // e o desfazer da mesa devolve os dois mundos ao MESMO estado (a categoria fica, as contas voltam a abertas)
    entrar(m); expect((await desfazerRota(req('/api/conciliacao/desfazer-na-mesa', 'POST', { empresaId: m.companyId, txId: m.linha, categoriaAnterior: null }))).status).toBe(200)
    entrar(B); expect((await desfazerRota(req('/api/conciliacao/desfazer-na-mesa', 'POST', { empresaId: B.companyId, txId: B.linha, categoriaAnterior: null }))).status).toBe(200)
    const depois = async (w: W) => {
      const r = await retrato(w) as { txs: unknown[] }
      return r.txs
    }
    expect(await depois(B)).toEqual(await depois(m))
    expect((await contaDB(m.c27474)).categoryId).toBe(m.mpa)
  })
})
