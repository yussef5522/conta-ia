/**
 * ⭐⭐⭐ CONTAS A PAGAR v1.3 (lei `docs/cap-referencia-v1-3.html`) contra um banco DE VERDADE (SQLite de teste).
 *
 *   R154 — QUANDO VENCE: Σ das caixas ≡ VENCIDAS + HOJE + A VENCER dos cards, AO CENTAVO (com vencida de mês
 *          anterior e conta sem vencimento — as caixas condicionais existem pra isso fechar);
 *          POR FORNECEDOR: pago + a pagar = total em cada linha; o sem-dono é marcado.
 *   R156 — a TRÍADE particiona as pagas do mês: banco ✓ + caixa ✓ + aguardando = PAGAS.
 *   R157 — VARRER: o 1º clique grava pela porta; a regra NUNCA nasce sozinha; "lembrar" faz a PRÓXIMA conta
 *          nascer com a categoria (pela porta de criação); desfazer limpa; sugestão só com história.
 *   R155 — desligar existe; a folha conta lotes por mês.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { prisma } from '@/lib/db'
import { buildPayableListWhere, listPayableSchema, baseDosKpisDePagas } from '../list-filters'
import { whereDoStatus, RECORTES_DA_TRIADE } from '../escopo'
import { lerQuandoVence, whereDasAbertasDosCards } from '../quando-vence'
import { lerRadar } from '../radar'
import { lerPorFornecedor } from '../por-fornecedor'
import { lerVarrer, lembrarRegra, desfazerRegra, outrasSemNomeDoFornecedor, categoriaPelaRegra } from '../regra-do-fornecedor'
import { darNomeAsContas, devolverNome } from '../dar-nome'
import { ligarRecorrencia, desligarRecorrencia, recorrenciasLigadas, candidatosDeRecorrencia } from '../recorrencia'
import { usosDaFolha, lancarFolha } from '../folha'
import { createContaPendente } from '@/lib/contas-ap-ar/create'

/** ⚠️ CNPJ e e-mail exclusivos deste arquivo */
const CNPJ = '10120612000177'
const EMAIL = 'cap-v13@teste.local'
const NOW = new Date('2026-12-09T15:00:00Z')
const HOJE = '2026-12-09'
const dia = (s: string) => new Date(`${s}T00:00:00.000Z`)
const r2 = (n: number) => Math.round(n * 100) / 100

let companyId = ''
let ctx: never
const ids: Record<string, string> = {}

async function limpar() {
  const co = await prisma.company.findFirst({ where: { cnpj: CNPJ }, select: { id: true } })
  if (co) {
    await prisma.auditLog.deleteMany({ where: { companyId: co.id } })
    await prisma.transaction.deleteMany({ where: { OR: [{ category: { companyId: co.id } }, { supplier: { companyId: co.id } }, { employee: { companyId: co.id } }, { bankAccount: { companyId: co.id } }] } })
    await prisma.recurringSchedule.deleteMany({ where: { companyId: co.id } })
    await prisma.regraDoFornecedor.deleteMany({ where: { companyId: co.id } })
    await prisma.company.delete({ where: { id: co.id } }).catch(() => {})
  }
  await prisma.user.deleteMany({ where: { email: EMAIL } })
}

async function conta(data: Record<string, unknown>) {
  return (await prisma.transaction.create({ data: { type: 'DEBIT', status: 'PENDING', origin: 'MANUAL', lifecycle: 'PAYABLE', description: 'conta', ...data } as never, select: { id: true } })).id
}

beforeAll(async () => {
  await limpar()
  companyId = (await prisma.company.create({ data: { name: 'cap v1.3', cnpj: CNPJ }, select: { id: true } })).id
  const user = await prisma.user.create({ data: { email: EMAIL, name: 'dono', password: 'x' }, select: { id: true } })
  ctx = { user: { id: user.id, name: 'dono', email: EMAIL }, company: { id: companyId }, role: { id: 'r', name: 'OWNER', isSystemDefault: true }, permissions: ['*'], requirePermission: () => {} } as never
  ids.mp = (await prisma.category.create({ data: { companyId, name: 'MP Alimentos', type: 'EXPENSE' }, select: { id: true } })).id
  ids.emb = (await prisma.category.create({ data: { companyId, name: 'Embalagens', type: 'EXPENSE' }, select: { id: true } })).id
  ids.box = (await prisma.supplier.create({ data: { companyId, razaoSocial: 'BOX PAPER EMBALAGENS LTDA' }, select: { id: true } })).id
  ids.casper = (await prisma.supplier.create({ data: { companyId, razaoSocial: 'CASPER ALIMENTOS' }, select: { id: true } })).id
  ids.stone = (await prisma.bankAccount.create({ data: { companyId, name: 'stone', bankName: 'stone', accountType: 'CHECKING' }, select: { id: true } })).id
  ids.cofre = (await prisma.bankAccount.create({ data: { companyId, name: 'caixa loja/cofre', bankName: 'cofre', accountType: 'CASH' }, select: { id: true } })).id
  // ABERTAS: uma de novembro (vencida de mês anterior), uma de 03/12 (vencida do mês), hoje, semanas 2–5, janeiro, sem data
  await conta({ supplierId: ids.casper, categoryId: ids.mp, amount: 100.11, date: dia('2026-11-20'), dueDate: dia('2026-11-20') })
  await conta({ supplierId: ids.casper, categoryId: ids.mp, amount: 200.22, date: dia('2026-12-03'), dueDate: dia('2026-12-03') })
  await conta({ supplierId: ids.casper, categoryId: ids.mp, amount: 1002.98, date: dia(HOJE), dueDate: dia(HOJE) })
  ids.box1 = await conta({ supplierId: ids.box, amount: 5975.71, date: dia('2026-12-15'), dueDate: dia('2026-12-15') })
  ids.box2 = await conta({ supplierId: ids.box, amount: 5975.71, date: dia('2026-12-30'), dueDate: dia('2026-12-30') })
  ids.box3 = await conta({ supplierId: ids.box, amount: 5975.72, date: dia('2027-01-29'), dueDate: dia('2027-01-29') })
  await conta({ supplierId: ids.casper, categoryId: ids.mp, amount: 333.33, date: dia('2026-12-22'), dueDate: dia('2026-12-22') })
  ids.fgts = await conta({ categoryId: null, bankAccountId: ids.stone, amount: 10156.55, description: 'fgts', date: dia('2026-12-18'), dueDate: dia('2026-12-18') })
  await conta({ supplierId: ids.casper, categoryId: ids.mp, amount: 44.44, date: dia(HOJE), dueDate: null })
  // PAGAS de dezembro: conciliada (aponta pra linha do OFX), no caixa, aguardando extrato
  const ofx = (await prisma.transaction.create({ data: { bankAccountId: ids.stone, type: 'DEBIT', amount: 700, date: dia('2026-12-04'), description: 'PIX CASPER', lifecycle: 'EFFECTED', status: 'RECONCILED', origin: 'OFX' }, select: { id: true } })).id
  await prisma.transaction.create({ data: { supplierId: ids.casper, categoryId: ids.mp, bankAccountId: ids.stone, type: 'DEBIT', amount: 700, date: dia('2026-12-04'), dueDate: dia('2026-12-04'), paymentDate: dia('2026-12-04'), description: 'casper', lifecycle: 'EFFECTED', status: 'RECONCILED', origin: 'MANUAL', reconciledWithId: ofx } })
  await prisma.transaction.create({ data: { categoryId: ids.mp, bankAccountId: ids.cofre, type: 'DEBIT', amount: 532, date: dia('2026-12-01'), dueDate: dia('2026-11-30'), paymentDate: dia('2026-12-01'), description: 'entregadores delivery', lifecycle: 'EFFECTED', status: 'RECONCILED', origin: 'MANUAL' } })
  await prisma.transaction.create({ data: { supplierId: ids.casper, categoryId: ids.mp, bankAccountId: ids.stone, type: 'DEBIT', amount: 90.5, date: dia('2026-12-08'), dueDate: dia('2026-12-08'), paymentDate: dia('2026-12-08'), description: 'casper boleto', lifecycle: 'EFFECTED', status: 'PENDING', origin: 'MANUAL' } })
  // a HISTÓRIA da Casper (categorizada) — a Box Paper não tem nenhuma
  await prisma.transaction.create({ data: { supplierId: ids.casper, categoryId: ids.mp, bankAccountId: ids.stone, type: 'DEBIT', amount: 10, date: dia('2026-10-01'), dueDate: dia('2026-10-01'), paymentDate: dia('2026-10-01'), description: 'casper out', lifecycle: 'EFFECTED', status: 'RECONCILED', origin: 'MANUAL' } })
})
afterAll(limpar)

async function somaCards() {
  const base = buildPayableListWhere(listPayableSchema.parse({ empresaId: companyId }), NOW)
  let n = 0, v = 0
  for (const e of ['VENCIDA', 'VENCE_HOJE', 'A_PAGAR'] as const) {
    const a = await prisma.transaction.aggregate({ where: { AND: [base, whereDoStatus(e, NOW)] } as never, _count: { _all: true }, _sum: { amount: true } })
    n += a._count._all; v += a._sum.amount ?? 0
  }
  return { n, v: r2(v) }
}

describe('⭐⭐ R154 — QUANDO VENCE', () => {
  it('Σ das caixas ≡ VENCIDAS + HOJE + A VENCER dos cards, AO CENTAVO (com ANTES e SEM VENCIMENTO)', async () => {
    const q = await lerQuandoVence(prisma, companyId, HOJE)
    const cards = await somaCards()
    expect(q.total).toEqual(cards)
    expect(r2(q.caixas.reduce((s, c) => s + c.v, 0))).toBe(cards.v)
    expect(q.caixas.reduce((s, c) => s + c.n, 0)).toBe(cards.n)
    const por = Object.fromEntries(q.caixas.map((c) => [c.id, [c.n, c.v]]))
    expect(por).toEqual({
      ANTES: [1, 100.11], S1: [1, 200.22], S2: [1, 1002.98], S3: [2, r2(5975.71 + 10156.55)], S4: [1, 333.33], S5: [1, 5975.71], PROXIMOS: [1, 5975.72], SEM_DATA: [1, 44.44],
    })
  })

  it('POR FORNECEDOR: DOIS cadastros com a MESMA razão social são UM fornecedor (o caso DOCEOLI medido em prod)', async () => {
    const dup = (await prisma.supplier.create({ data: { companyId, razaoSocial: 'CASPER ALIMENTOS ' }, select: { id: true } })).id
    const t = await conta({ supplierId: dup, categoryId: ids.mp, amount: 4545.97, date: dia('2026-12-21'), dueDate: dia('2026-12-21') })
    const f = await lerPorFornecedor(prisma, companyId, '2026-12', NOW)
    const casper = f.filter((l) => l.nome.startsWith('CASPER'))
    expect(casper).toHaveLength(1)
    expect(casper[0].aPagar).toBe(r2(200.22 + 1002.98 + 333.33 + 4545.97))
    await prisma.transaction.delete({ where: { id: t } })
    await prisma.supplier.delete({ where: { id: dup } })
  })

  it('POR FORNECEDOR: pago + a pagar = total em cada linha; "fgts" é sem dono; a Box Paper só a pagar', async () => {
    const f = await lerPorFornecedor(prisma, companyId, '2026-12', NOW)
    for (const l of f) expect(r2(l.pago + l.aPagar)).toBe(l.total)
    const fgts = f.find((l) => l.nome === 'fgts')!
    expect(fgts).toMatchObject({ semDono: true, pago: 0, aPagar: 10156.55 })
    // dezembro: a de 29/01 é de janeiro (fora); a sem data não tem mês (fora)
    expect(f.find((l) => l.nome.startsWith('BOX'))).toMatchObject({ pago: 0, aPagar: r2(5975.71 * 2), n: 2 })
    // a Casper: paga 700 (conciliada) + 90,50 (aguardando) e a pagar 200,22 + 1.002,98 + 333,33 (a de novembro é de nov)
    expect(f.find((l) => l.nome.startsWith('CASPER'))).toMatchObject({ pago: 790.5, aPagar: r2(200.22 + 1002.98 + 333.33) })
  })
})

describe('⭐⭐ R156 — a tríade particiona as pagas do mês', () => {
  it('banco 1 ✓ + caixa 1 ✓ + aguardando 1 = PAGAS 3; o cofre nunca é aguardando', async () => {
    const input = listPayableSchema.parse({ empresaId: companyId })
    const base = baseDosKpisDePagas(input, NOW)
    const conta = async (e: Parameters<typeof whereDoStatus>[0]) => prisma.transaction.aggregate({ where: { AND: [base, whereDoStatus(e, NOW, '2026-12')] } as never, _count: { _all: true }, _sum: { amount: true } })
    const tudo = await conta('PAGA')
    const partes = await Promise.all(RECORTES_DA_TRIADE.map(conta))
    expect(partes.map((p) => p._count._all)).toEqual([1, 1, 1])
    expect(partes.map((p) => p._sum.amount)).toEqual([700, 532, 90.5])
    expect(partes.reduce((s, p) => s + p._count._all, 0)).toBe(tudo._count._all)
    expect(r2(partes.reduce((s, p) => s + (p._sum.amount ?? 0), 0))).toBe(tudo._sum.amount)
  })
})

describe('⭐⭐⭐ R157 — VARRER e a REGRA POR FORNECEDOR', () => {
  it('o painel lista as abertas sem categoria; a Box Paper SEM história vem neutra (sem sugestão)', async () => {
    const v = await lerVarrer(prisma, companyId)
    expect(v.total.n).toBe(4)
    const b = v.linhas.find((l) => l.id === ids.box1)!
    expect(b).toMatchObject({ outras: 2, sugestao: null })
    expect(v.linhas.find((l) => l.id === ids.fgts)).toMatchObject({ semDono: true, outras: 0 })
    expect(v.regras).toEqual([])
  })

  it('sugestão SÓ com história: a Casper (passado categorizado) sugere a categoria dela', async () => {
    const c = await conta({ supplierId: ids.casper, amount: 1, date: dia('2026-12-20'), dueDate: dia('2026-12-20') })
    const v = await lerVarrer(prisma, companyId)
    expect(v.linhas.find((l) => l.id === c)?.sugestao?.categoryId).toBe(ids.mp)
    await prisma.transaction.delete({ where: { id: c } })
  })

  it('1º clique grava SÓ aquela conta; a regra NÃO nasce sozinha (a próxima da Box Paper nasce sem categoria)', async () => {
    await darNomeAsContas(prisma, ctx, { companyId, ids: [ids.box1], categoryId: ids.emb, via: 'contas-a-pagar' })
    expect((await prisma.transaction.findUnique({ where: { id: ids.box1 } }))?.categoryId).toBe(ids.emb)
    expect((await prisma.transaction.findUnique({ where: { id: ids.box2 } }))?.categoryId).toBeNull()
    expect(await prisma.regraDoFornecedor.count({ where: { companyId } })).toBe(0)
    // ⭐ R177 (lei `docs/mesa-emenda-referencia-v4.html`) — sem regra, a próxima da Box Paper NÃO nasce sem categoria:
    // é recusada COM NOME (a categoria nasce na origem). A regra seguir sem nascer sozinha é o que esta prova mede.
    await expect(createContaPendente({ companyId, lifecycle: 'PAYABLE', description: 'box', amount: 5, dueDate: dia('2027-02-10'), supplierId: ids.box }, ctx))
      .rejects.toMatchObject({ campo: 'categoryId', message: expect.stringContaining('Falta a categoria de «box»') })
  })

  it('"aplicar às outras N" — só depois do clique; e DESFAZER devolve o nome que o RASTRO guarda', async () => {
    const outras = await outrasSemNomeDoFornecedor(prisma, companyId, ids.box, [ids.box1])
    expect(outras.sort()).toEqual([ids.box2, ids.box3].sort())
    await darNomeAsContas(prisma, ctx, { companyId, ids: outras, categoryId: ids.emb, via: 'contas-a-pagar' })
    expect(await prisma.transaction.count({ where: { supplierId: ids.box, categoryId: ids.emb } })).toBe(3)
    const d = await devolverNome(prisma, ctx, { companyId, ids: outras })
    expect(d.devolvidas).toHaveLength(2)
    expect(await prisma.transaction.count({ where: { supplierId: ids.box, categoryId: null } })).toBe(2)
    // a 1ª (dada antes) fica — desfazer não atropela outro gesto
    expect((await prisma.transaction.findUnique({ where: { id: ids.box1 } }))?.categoryId).toBe(ids.emb)
  })

  it('"lembrar" → a PRÓXIMA nasce com a categoria (porta de criação); declarada manda; desfazer a regra → volta a nascer sem', async () => {
    const r = await lembrarRegra(prisma, ctx, { companyId, supplierId: ids.box, categoryId: ids.emb })
    expect((await categoriaPelaRegra(prisma, ids.box)).categoryId).toBe(ids.emb)
    expect((await categoriaPelaRegra(prisma, ids.box, ids.mp)).categoryId).toBe(ids.mp)
    const a = await createContaPendente({ companyId, lifecycle: 'PAYABLE', description: 'box', amount: 5, dueDate: dia('2027-02-10'), supplierId: ids.box }, ctx)
    expect(a.categoryId).toBe(ids.emb)
    // ⛔ o passado não se reprocessa: as abertas sem nome do fornecedor continuam sem (só o "aplicar" as toca)
    expect(await prisma.transaction.count({ where: { supplierId: ids.box, categoryId: null } })).toBe(2)
    expect(await prisma.auditLog.count({ where: { companyId, metadata: { contains: '"LEMBRAR_REGRA_FORNECEDOR"' } } })).toBe(1)
    expect(await desfazerRegra(prisma, ctx, { companyId, regraId: r.regraId })).toEqual({ desfeita: true })
    // ⭐ R177 — desfeita a regra, a próxima sem categoria é RECUSADA com nome (antes: nascia sem)
    await expect(createContaPendente({ companyId, lifecycle: 'PAYABLE', description: 'box', amount: 6, dueDate: dia('2027-02-11'), supplierId: ids.box }, ctx))
      .rejects.toMatchObject({ campo: 'categoryId' })
    const rastro = await prisma.regraDoFornecedor.findUnique({ where: { id: r.regraId } })
    expect(rastro?.desfeitaEm).not.toBeNull()
    expect(rastro?.ativa).toBeNull()
    for (const x of [a.id]) { await prisma.auditLog.deleteMany({ where: { companyId, entityId: x } }); await prisma.transaction.delete({ where: { id: x } }) }
  })

  it('UMA regra viva por fornecedor: lembrar outra categoria troca (a anterior fica desfeita, com rastro)', async () => {
    const r1 = await lembrarRegra(prisma, ctx, { companyId, supplierId: ids.casper, categoryId: ids.mp })
    const r2b = await lembrarRegra(prisma, ctx, { companyId, supplierId: ids.casper, categoryId: ids.emb })
    expect(r2b.trocou).toBe(r1.regraId)
    expect(await prisma.regraDoFornecedor.count({ where: { supplierId: ids.casper, desfeitaEm: null } })).toBe(1)
    await desfazerRegra(prisma, ctx, { companyId, regraId: r2b.regraId })
  })
})

describe('⭐ R155 — a recorrência com prova e o desligar; a folha com número', () => {
  it('o candidato traz a PROVA (vezes + datas); ligar → aparece nas ligadas; desligar para (as geradas ficam)', async () => {
    const cands = await candidatosDeRecorrencia(prisma, companyId, NOW)
    const box = cands.find((c) => c.supplierId === ids.box)!
    expect(box.vezes).toBeGreaterThanOrEqual(3)
    expect(box.datas).toContain('2027-01-29')
    const l = await ligarRecorrencia(prisma, ctx, { companyId, supplierId: ids.casper, valor: 700, dia: 10, categoryId: ids.mp, aproximado: false, hoje: NOW })
    expect((await recorrenciasLigadas(prisma, companyId)).map((x) => x.id)).toEqual([l.scheduleId])
    expect(await desligarRecorrencia(prisma, ctx, { companyId, scheduleId: l.scheduleId })).toEqual({ desligada: true })
    expect(await recorrenciasLigadas(prisma, companyId)).toEqual([])
    expect(await prisma.transaction.count({ where: { recurringScheduleId: l.scheduleId } })).toBe(l.geradas)
  })

  it('folha: 0 folhas antes; 1 lote de 2 contas em dezembro conta 1 folha · 2 contas', async () => {
    expect(await usosDaFolha(prisma, companyId, ['2026-12', '2026-11'])).toEqual([{ mes: '2026-12', folhas: 0, contas: 0 }, { mes: '2026-11', folhas: 0, contas: 0 }])
    await lancarFolha(prisma, ctx, { companyId, categoryId: ids.mp, vencimento: dia('2026-12-05'), mes: '2026-12', itens: [{ nome: 'a', valor: 1 }, { nome: 'b', valor: 2 }] })
    expect(await usosDaFolha(prisma, companyId, ['2026-12', '2026-11'])).toEqual([{ mes: '2026-12', folhas: 1, contas: 2 }, { mes: '2026-11', folhas: 0, contas: 0 }])
  })
})

describe('⭐⭐ v1.4 PELE ④ — o card VENCIDAS lê o MOTOR (banco de verdade)', () => {
  it('as 2 MAIORES com o nome do cadastro (sem cadastro = a descrição, semDono), "desde" = a mais velha; n e Σ ≡ card VENCIDAS', async () => {
    const extra = await conta({ categoryId: null, amount: 250, description: 'manutenção', date: dia('2026-12-05'), dueDate: dia('2026-12-05'), bankAccountId: ids.stone })
    try {
      const r = await lerRadar(prisma, companyId, HOJE)
      // (os testes de cima deixam vencidas pequenas da folha; as 2 MAIORES são as daqui)
      expect(r.vencido.desde).toBe('2026-11-20')
      expect(r.vencido.maiores).toEqual([{ nome: 'manutenção', semDono: true, v: 250 }, { nome: 'CASPER ALIMENTOS', semDono: false, v: 200.22 }])
      expect(r.vencido.n).toBeGreaterThanOrEqual(3)
      // a régua do CARD (a dos cards: buildPayableListWhere + VENCIDA) lê o MESMO conjunto
      const card = await prisma.transaction.aggregate({ where: { AND: [whereDasAbertasDosCards(companyId), whereDoStatus('VENCIDA', NOW)] }, _count: true, _sum: { amount: true } })
      expect([card._count, r2(card._sum.amount ?? 0)]).toEqual([r.vencido.n, r.vencido.v])
    } finally {
      await prisma.transaction.delete({ where: { id: extra } })
    }
  })
})
