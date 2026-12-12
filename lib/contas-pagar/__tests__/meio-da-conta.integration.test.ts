/**
 * ⭐⭐⭐ R159 — O MEIO DA CONTA contra um banco DE VERDADE (lei `docs/cap-referencia-v1-7.html`).
 *
 * As portas de ENTRADA perguntam (avulsa · folha · recorrência · import pela porta `meioPelaRegra`); a regra de meio
 * só nasce no gesto do dono; a conta nova do fornecedor herda COM RASTRO; desfazer limpa; sugestão só com história;
 * paga no caixa = dinheiro DERIVADO (nenhum UPDATE); o filtro da mesa conta o MESMO que a faixa.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { prisma } from '@/lib/db'
import { buildPayableListWhere, listPayableSchema } from '../list-filters'
import { whereDasAbertasDosCards } from '../quando-vence'
import { lerComoVamosPagar, whereDasPagasNoCaixa } from '../como-vamos-pagar'
import { meioDaLinha, whereDoMeio, FILTROS_DE_MEIO, meioPelaRegra } from '../meio'
import { darMeio, devolverMeio, DarMeioError } from '../dar-meio'
import { lembrarRegra, desfazerRegra, outrasSemMeioDoFornecedor, sugestoesDeMeioPorHistoria, lerVarrer } from '../regra-do-fornecedor'
import { lancarFolha } from '../folha'
import { createContaPendente } from '@/lib/contas-ap-ar/create'
import { generateRecurringTransactions } from '@/lib/recurrence/generator'

/** ⚠️ CNPJ e e-mail exclusivos deste arquivo */
const CNPJ = '10120615000159'
const EMAIL = 'cap-v15-meio@teste.local'
const NOW = new Date('2026-12-09T15:00:00Z')
const MES = '2026-12'
const dia = (s: string) => new Date(`${s}T00:00:00.000Z`)
const r2 = (n: number) => Math.round(n * 100) / 100

let companyId = ''
let ctx: never
// ⭐ R177 (lei `docs/mesa-emenda-referencia-v4.html`) — toda conta a pagar NASCE com categoria: as provas do MEIO declaram
// `categoryId: ids.mp` (o meio é o que se mede aqui; a categoria obrigatória tem a prova dela em `categoria-na-origem`)
const ids: Record<string, string> = {}

async function limpar() {
  const co = await prisma.company.findFirst({ where: { cnpj: CNPJ }, select: { id: true } })
  if (co) {
    await prisma.auditLog.deleteMany({ where: { companyId: co.id } })
    await prisma.transaction.deleteMany({ where: { OR: [{ category: { companyId: co.id } }, { supplier: { companyId: co.id } }, { employee: { companyId: co.id } }, { bankAccount: { companyId: co.id } }] } })
    await prisma.recurringSchedule.deleteMany({ where: { companyId: co.id } })
    await prisma.regraDoFornecedor.deleteMany({ where: { companyId: co.id } })
    await prisma.employee.deleteMany({ where: { companyId: co.id } })
    await prisma.company.delete({ where: { id: co.id } }).catch(() => {})
  }
  await prisma.user.deleteMany({ where: { email: EMAIL } })
}

async function conta(data: Record<string, unknown>) {
  return (await prisma.transaction.create({ data: { type: 'DEBIT', status: 'PENDING', origin: 'MANUAL', lifecycle: 'PAYABLE', description: 'conta', ...data } as never, select: { id: true } })).id
}
const meioDe = async (id: string) => prisma.transaction.findUniqueOrThrow({ where: { id }, select: { meioPlanejado: true, meioRegraId: true } })

beforeAll(async () => {
  await limpar()
  companyId = (await prisma.company.create({ data: { name: 'cap v1.5 meio', cnpj: CNPJ }, select: { id: true } })).id
  const user = await prisma.user.create({ data: { email: EMAIL, name: 'dono', password: 'x' }, select: { id: true } })
  ctx = { user: { id: user.id, name: 'dono', email: EMAIL }, company: { id: companyId }, role: { id: 'r', name: 'OWNER', isSystemDefault: true }, permissions: ['*'], requirePermission: () => {} } as never
  ids.mp = (await prisma.category.create({ data: { companyId, name: 'MP', type: 'EXPENSE' }, select: { id: true } })).id
  ids.sal = (await prisma.category.create({ data: { companyId, name: 'Salários', type: 'EXPENSE' }, select: { id: true } })).id
  ids.box = (await prisma.supplier.create({ data: { companyId, razaoSocial: 'BOX PAPER EMBALAGENS LTDA' }, select: { id: true } })).id
  ids.casper = (await prisma.supplier.create({ data: { companyId, razaoSocial: 'CASPER ALIMENTOS' }, select: { id: true } })).id
  ids.frigo = (await prisma.supplier.create({ data: { companyId, razaoSocial: 'FRIGORIFICO' }, select: { id: true } })).id
  ids.stone = (await prisma.bankAccount.create({ data: { companyId, name: 'stone', bankName: 'stone', accountType: 'CHECKING' }, select: { id: true } })).id
  ids.cofre = (await prisma.bankAccount.create({ data: { companyId, name: 'caixa loja/cofre', bankName: 'cofre', accountType: 'CASH' }, select: { id: true } })).id
  // as ABERTAS de hoje: NENHUMA tem meio (o estado inicial honesto)
  ids.box1 = await conta({ supplierId: ids.box, amount: 5975.71, date: dia('2026-12-15'), dueDate: dia('2026-12-15') })
  ids.box2 = await conta({ supplierId: ids.box, amount: 5975.71, date: dia('2026-12-30'), dueDate: dia('2026-12-30') })
  ids.box3 = await conta({ supplierId: ids.box, amount: 5975.72, date: dia('2027-01-29'), dueDate: dia('2027-01-29') })
  ids.casper1 = await conta({ supplierId: ids.casper, categoryId: ids.mp, amount: 1002.98, date: dia('2026-12-09'), dueDate: dia('2026-12-09') })
  ids.fgts = await conta({ categoryId: null, amount: 10156.55, description: 'fgts', date: dia('2026-12-18'), dueDate: dia('2026-12-18') })
  // PAGA no CAIXA em dezembro (o FATO: dinheiro) e paga por BANCO (sem meio)
  ids.pagaCofre = (await prisma.transaction.create({ data: { supplierId: ids.frigo, categoryId: ids.mp, bankAccountId: ids.cofre, type: 'DEBIT', amount: 532, date: dia('2026-12-01'), dueDate: dia('2026-11-30'), paymentDate: dia('2026-12-01'), description: 'frigo cofre', lifecycle: 'EFFECTED', status: 'RECONCILED', origin: 'MANUAL' }, select: { id: true } })).id
  ids.pagaBanco = (await prisma.transaction.create({ data: { supplierId: ids.casper, categoryId: ids.mp, bankAccountId: ids.stone, type: 'DEBIT', amount: 90.5, date: dia('2026-12-08'), dueDate: dia('2026-12-08'), paymentDate: dia('2026-12-08'), description: 'casper boleto', lifecycle: 'EFFECTED', status: 'PENDING', origin: 'MANUAL' }, select: { id: true } })).id
})
afterAll(async () => { await limpar() })

describe('⭐ R159⑤ — ESTADO INICIAL HONESTO e o FATO do caixa (só leitura)', () => {
  it('a faixa nasce "sem meio" = TODAS as abertas; os 4 meios em 0 · R$ 0,00; Σ ≡ total em aberto', async () => {
    const f = await lerComoVamosPagar(prisma, companyId, MES, NOW)
    const abertas = await prisma.transaction.aggregate({ where: whereDasAbertasDosCards(companyId), _count: true, _sum: { amount: true } })
    expect(f.caixas.map((c) => c.id)).toEqual(['sem', 'boleto', 'pix', 'dinheiro', 'cartao'])
    expect(f.caixas[0]).toEqual({ id: 'sem', n: abertas._count, v: r2(abertas._sum.amount ?? 0) })
    for (const c of f.caixas.slice(1)) expect([c.n, c.v], c.id).toEqual([0, 0])
    expect(f.total).toEqual({ n: abertas._count, v: r2(abertas._sum.amount ?? 0) })
  })

  it('paga no CAIXA = dinheiro ✓ por LEITURA: o chip-fato conta 1 · 532; a linha diz dinheiro (fato); o banco segue sem meio; NADA gravado', async () => {
    const f = await lerComoVamosPagar(prisma, companyId, MES, NOW)
    expect(f.pagasNoCaixa).toEqual({ mes: MES, n: 1, v: 532 })
    const cofre = await prisma.transaction.findUniqueOrThrow({ where: { id: ids.pagaCofre }, select: { meioPlanejado: true, paymentDate: true, bankAccount: { select: { accountType: true } } } })
    expect(meioDaLinha(cofre)).toEqual({ meio: 'dinheiro', fato: true })
    expect(cofre.meioPlanejado).toBeNull() // derivado, nunca gravado
    const banco = await prisma.transaction.findUniqueOrThrow({ where: { id: ids.pagaBanco }, select: { meioPlanejado: true, paymentDate: true, bankAccount: { select: { accountType: true } } } })
    expect(meioDaLinha(banco)).toEqual({ meio: null, fato: false })
    // o filtro "dinheiro" nas PAGAS do mês acha a do cofre pela MESMA régua
    const w = buildPayableListWhere(listPayableSchema.parse({ empresaId: companyId, escopo: 'PAGA', mes: MES, meio: 'dinheiro' }), NOW)
    expect((await prisma.transaction.findMany({ where: w as never, select: { id: true } })).map((x) => x.id)).toEqual([ids.pagaCofre])
    expect(await prisma.transaction.count({ where: whereDasPagasNoCaixa(companyId, MES, NOW) })).toBe(1)
  })

  it('conta paga no caixa NÃO recebe meio (o meio dela é fato) — recusa sem gravar', async () => {
    await expect(darMeio(prisma, ctx, { companyId, ids: [ids.pagaCofre], meio: 'pix' })).rejects.toBeInstanceOf(DarMeioError)
    expect((await meioDe(ids.pagaCofre)).meioPlanejado).toBeNull()
  })
})

describe('⭐⭐ R159① — a ENTRADA pergunta (avulsa · folha · recorrência)', () => {
  it('nova avulsa: declarado grava; vazio sem regra = null (nunca default)', async () => {
    const a = await createContaPendente({ companyId, lifecycle: 'PAYABLE', categoryId: ids.mp, description: 'avulsa pix', amount: 10, dueDate: dia('2026-12-20'), supplierId: ids.casper, meioPlanejado: 'pix' }, ctx)
    const b = await createContaPendente({ companyId, lifecycle: 'PAYABLE', categoryId: ids.mp, description: 'avulsa vazia', amount: 11, dueDate: dia('2026-12-21'), supplierId: ids.casper }, ctx)
    expect(await meioDe(a.id)).toEqual({ meioPlanejado: 'pix', meioRegraId: null })
    expect(await meioDe(b.id)).toEqual({ meioPlanejado: null, meioRegraId: null })
  })

  it('folha: UMA pergunta pro lote — todas as contas do lote nascem com o meio', async () => {
    const r = await lancarFolha(prisma, ctx, { companyId, categoryId: ids.sal, vencimento: dia('2026-12-05'), mes: MES, itens: [{ nome: 'A. B.', valor: 100 }, { nome: 'C. D.', valor: 200 }], meio: 'pix' })
    expect(r.criadas).toBe(2)
    const lote = await prisma.transaction.findMany({ where: { notes: `folha em lote ${MES}`, employee: { companyId } }, select: { meioPlanejado: true } })
    expect(lote.map((x) => x.meioPlanejado)).toEqual(['pix', 'pix'])
  })

  it('recorrência: a série HERDA o meio que o dono já pôs numa conta dela', async () => {
    const s = await prisma.recurringSchedule.create({ data: { companyId, description: 'aluguel', type: 'PAYABLE', amount: 5234, frequency: 'MONTHLY', dayOfMonth: 10, startDate: dia('2026-11-10'), supplierId: ids.frigo, categoryId: ids.mp, createdById: (ctx as { user: { id: string } }).user.id }, select: { id: true } })
    await conta({ supplierId: ids.frigo, amount: 5234, date: dia('2026-11-10'), dueDate: dia('2026-11-10'), recurringScheduleId: s.id, meioPlanejado: 'boleto' })
    await generateRecurringTransactions({ referenceDate: NOW, scheduleId: s.id, windowDays: 40 })
    const geradas = await prisma.transaction.findMany({ where: { recurringScheduleId: s.id, dueDate: { gt: dia('2026-11-10') } }, select: { meioPlanejado: true, meioRegraId: true } })
    expect(geradas.length).toBeGreaterThan(0)
    for (const g of geradas) expect(g).toEqual({ meioPlanejado: 'boleto', meioRegraId: null })
    await prisma.transaction.deleteMany({ where: { recurringScheduleId: s.id } })
    await prisma.recurringSchedule.delete({ where: { id: s.id } })
  })
})

describe('⭐⭐⭐ R159② — o meio pelo GESTO; a regra só depois do 1º clique; herda com RASTRO; desfazer limpa', () => {
  it('sugestão: SÓ com história — a Box Paper (nenhum meio no passado) não tem; o Frigorífico (pago no cofre) sugere dinheiro', async () => {
    const s = await sugestoesDeMeioPorHistoria(prisma, companyId, [ids.box, ids.frigo])
    expect(s.has(ids.box)).toBe(false)
    expect(s.get(ids.frigo)?.meio).toBe('dinheiro')
    const v = await lerVarrer(prisma, companyId)
    const box1 = v.linhas.find((l) => l.id === ids.box1)!
    expect(box1).toMatchObject({ meio: null, sugestaoMeio: null, outrasSemMeio: 2 })
  })

  it('1º clique grava SÓ aquela conta; a regra NÃO nasce; a próxima da Box Paper nasce SEM meio', async () => {
    const r = await darMeio(prisma, ctx, { companyId, ids: [ids.box1], meio: 'boleto' })
    expect(r.gravadas).toEqual([{ contaId: ids.box1, antes: null }])
    expect((await meioDe(ids.box1)).meioPlanejado).toBe('boleto')
    expect((await meioDe(ids.box2)).meioPlanejado).toBeNull()
    expect(await prisma.regraDoFornecedor.count({ where: { companyId } })).toBe(0)
    const nova = await createContaPendente({ companyId, lifecycle: 'PAYABLE', categoryId: ids.mp, description: 'box nova', amount: 1, dueDate: dia('2027-02-01'), supplierId: ids.box }, ctx)
    expect(await meioDe(nova.id)).toEqual({ meioPlanejado: null, meioRegraId: null })
    await prisma.transaction.delete({ where: { id: nova.id } })
    // o rastro é POR CONTA
    const rastro = await prisma.auditLog.findFirst({ where: { companyId, entityId: ids.box1, fieldsChanged: { contains: '"meioPlanejado"' } }, select: { fieldsChanged: true } })
    expect(JSON.parse(rastro!.fieldsChanged!)).toEqual({ meioPlanejado: { before: null, after: 'boleto' } })
  })

  it('"aplicar às outras N" (só depois do clique) e "lembrar" → a PRÓXIMA nasce com o meio + o RASTRO da regra; declarado manda', async () => {
    const outras = await outrasSemMeioDoFornecedor(prisma, companyId, ids.box, [ids.box1])
    expect(outras.sort()).toEqual([ids.box2, ids.box3].sort())
    await darMeio(prisma, ctx, { companyId, ids: outras, meio: 'boleto' })
    const { regraId } = await lembrarRegra(prisma, ctx, { companyId, supplierId: ids.box, meio: 'boleto' })
    const regra = await prisma.regraDoFornecedor.findUniqueOrThrow({ where: { id: regraId } })
    expect([regra.categoryId, regra.meio, regra.ativa]).toEqual([null, 'boleto', ids.box])
    const herda = await createContaPendente({ companyId, lifecycle: 'PAYABLE', categoryId: ids.mp, description: 'box herda', amount: 2, dueDate: dia('2027-02-02'), supplierId: ids.box }, ctx)
    expect(await meioDe(herda.id)).toEqual({ meioPlanejado: 'boleto', meioRegraId: regraId })
    const declara = await createContaPendente({ companyId, lifecycle: 'PAYABLE', categoryId: ids.mp, description: 'box pix', amount: 3, dueDate: dia('2027-02-03'), supplierId: ids.box, meioPlanejado: 'pix' }, ctx)
    expect(await meioDe(declara.id)).toEqual({ meioPlanejado: 'pix', meioRegraId: null })
    expect(await meioPelaRegra(prisma, ids.box, null)).toEqual({ meioPlanejado: 'boleto', meioRegraId: regraId })
    await prisma.transaction.deleteMany({ where: { id: { in: [herda.id, declara.id] } } })
  })

  it('lembrar a CATEGORIA depois não apaga o MEIO (a regra mescla); desfazer a regra → a próxima volta a nascer sem', async () => {
    const { regraId } = await lembrarRegra(prisma, ctx, { companyId, supplierId: ids.box, categoryId: ids.mp })
    const r = await prisma.regraDoFornecedor.findUniqueOrThrow({ where: { id: regraId } })
    expect([r.categoryId, r.meio]).toEqual([ids.mp, 'boleto'])
    expect(await prisma.regraDoFornecedor.count({ where: { companyId, desfeitaEm: null } })).toBe(1)
    await desfazerRegra(prisma, ctx, { companyId, regraId })
    const sem = await createContaPendente({ companyId, lifecycle: 'PAYABLE', categoryId: ids.mp, description: 'box sem', amount: 4, dueDate: dia('2027-02-04'), supplierId: ids.box }, ctx)
    expect(await meioDe(sem.id)).toEqual({ meioPlanejado: null, meioRegraId: null })
    await prisma.transaction.delete({ where: { id: sem.id } })
  })

  it('DESFAZER devolve o "antes" que o RASTRO guarda (e só se ninguém mexeu depois)', async () => {
    const d = await devolverMeio(prisma, ctx, { companyId, ids: [ids.box2, ids.box3] })
    expect(d.devolvidas.map((x) => x.contaId).sort()).toEqual([ids.box2, ids.box3].sort())
    expect((await meioDe(ids.box2)).meioPlanejado).toBeNull()
    expect((await meioDe(ids.box3)).meioPlanejado).toBeNull()
    // mexido depois do gesto → o desfazer NÃO passa por cima
    await darMeio(prisma, ctx, { companyId, ids: [ids.box2], meio: 'pix' })
    await prisma.transaction.update({ where: { id: ids.box2 }, data: { meioPlanejado: 'cartao' } })
    const d2 = await devolverMeio(prisma, ctx, { companyId, ids: [ids.box2] })
    expect(d2.ficaram).toEqual([ids.box2])
    expect((await meioDe(ids.box2)).meioPlanejado).toBe('cartao')
  })

  it('com história, a sugestão aparece (marcada) — a Box Paper agora tem meio no passado', async () => {
    const s = await sugestoesDeMeioPorHistoria(prisma, companyId, [ids.box])
    expect(s.get(ids.box)).toBeTruthy()
  })
})

describe('⭐ R159③ — o FILTRO da mesa conta o MESMO que a faixa (e o export usa o mesmo where)', () => {
  it('para sem + os 4: abertas ∧ whereDoMeio(m) = a caixa da faixa, ao centavo', async () => {
    const f = await lerComoVamosPagar(prisma, companyId, MES, NOW)
    for (const m of FILTROS_DE_MEIO) {
      const a = await prisma.transaction.aggregate({ where: { AND: [whereDasAbertasDosCards(companyId), whereDoMeio(m)] }, _count: true, _sum: { amount: true } })
      const c = f.caixas.find((x) => x.id === m)!
      expect([a._count, r2(a._sum.amount ?? 0)], m).toEqual([c.n, c.v])
    }
    expect(f.caixas.some((c) => c.id !== 'sem' && c.n > 0)).toBe(true)
    // a rota do export parseia o MESMO schema → o `meio` entra no where dela
    const w = buildPayableListWhere(listPayableSchema.parse({ empresaId: companyId, meio: 'boleto', status: 'PENDING' }), NOW)
    const rows = await prisma.transaction.findMany({ where: w as never, select: { meioPlanejado: true } })
    expect(rows.length).toBe(f.caixas.find((c) => c.id === 'boleto')!.n)
    expect(rows.every((r) => r.meioPlanejado === 'boleto')).toBe(true)
  })
})
