/**
 * ⭐⭐⭐ R161 — A PORTA RÁPIDA contra um banco DE VERDADE (lei `docs/criar-referencia-v1-2.html`).
 *
 * ① fornecedor vivo (só ativos) + a regra MORDE na avulsa com rastro (categoriaRegraId + meioRegraId)
 * ③ já paguei: nasce EFFECTED pela porta única do pagar (cofre → RECONCILED + dinheiro DERIVADO; banco → aguardando extrato)
 * ④ trava honesta: conta órfã impossível; a prevista GRAVA (contaPrevistaId) e NÃO mexe no saldo
 * ⑤ parcelada (installmentGroupId) e repete (série + generator existente, sem duplicar a 1ª)
 * ⑥ nº da nota gravado onde a BUSCA lê · ⑬ rateio: Σ ao centavo passa, torta recusa, irmãs agrupadas, campos de DRE ≡ conta comum
 * ⑭ parecida avisa (BOX PAPER 15/12 e 30/12) e NÃO bloqueia · ② do costume: frequência real, PF iniciais, nada grava
 * ⑪ a nota: sobe, lista nas irmãs, abre, recusa > 10 MB e tipo errado
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { prisma } from '@/lib/db'
import { criarPelaPorta, PortaError, dividirEmParcelas } from '../porta-rapida'
import { fornecedoresAtivos, doCostume, parecidasNaMesa } from '../porta-leituras'
import { lembrarRegra } from '../regra-do-fornecedor'
import { meioDaLinha } from '../meio'
import { buildPayableListWhere, listPayableSchema } from '../list-filters'
import { orDaBusca } from '../busca'
import { salvarAnexo, anexosDaConta, lerAnexo, contaDoAnexo, AnexoError, TETO_DO_ANEXO } from '../anexo'
import { PagarError } from '../pagar'
import { vencimentoPeloPrazo } from '../porta-form'

/** ⚠️ CNPJ e e-mail exclusivos deste arquivo (teardown escopado neles) */
const CNPJ = '61161000000191'
const EMAIL = 'porta-rapida-r161@teste.local'
const dia = (s: string) => new Date(`${s}T00:00:00.000Z`)

let companyId = ''
let ctx: never
const ids: Record<string, string> = {}

const DA_EMPRESA = () => ({ OR: [{ category: { companyId } }, { supplier: { companyId } }, { employee: { companyId } }, { bankAccount: { companyId } }] })
const contarContas = () => prisma.transaction.count({ where: DA_EMPRESA() })

async function limpar() {
  const co = await prisma.company.findFirst({ where: { cnpj: CNPJ }, select: { id: true } })
  if (co) {
    await prisma.auditLog.deleteMany({ where: { companyId: co.id } })
    await prisma.anexoDeConta.deleteMany({ where: { companyId: co.id } })
    await prisma.transaction.deleteMany({ where: { OR: [{ category: { companyId: co.id } }, { supplier: { companyId: co.id } }, { employee: { companyId: co.id } }, { bankAccount: { companyId: co.id } }] } })
    await prisma.recurringSchedule.deleteMany({ where: { companyId: co.id } })
    await prisma.regraDoFornecedor.deleteMany({ where: { companyId: co.id } })
    await prisma.employee.deleteMany({ where: { companyId: co.id } })
    await prisma.company.delete({ where: { id: co.id } }).catch(() => {})
  }
  await prisma.user.deleteMany({ where: { email: EMAIL } })
}

beforeAll(async () => {
  await limpar()
  companyId = (await prisma.company.create({ data: { name: 'porta rapida r161', cnpj: CNPJ }, select: { id: true } })).id
  const user = await prisma.user.create({ data: { email: EMAIL, name: 'dono', password: 'x' }, select: { id: true } })
  ctx = { user: { id: user.id, name: 'dono', email: EMAIL }, company: { id: companyId }, role: { id: 'r', name: 'OWNER', isSystemDefault: true }, permissions: ['*'], requirePermission: () => {} } as never
  ids.emb = (await prisma.category.create({ data: { companyId, name: 'Embalagens', type: 'EXPENSE', dreGroup: 'CUSTO_PRODUTO_VENDIDO' }, select: { id: true } })).id
  ids.limp = (await prisma.category.create({ data: { companyId, name: 'Limpeza', type: 'EXPENSE', dreGroup: 'DESPESAS_OPERACIONAIS' }, select: { id: true } })).id
  ids.sal = (await prisma.category.create({ data: { companyId, name: 'Salários', type: 'EXPENSE', dreGroup: 'DESPESAS_PESSOAL' }, select: { id: true } })).id
  ids.frete = (await prisma.category.create({ data: { companyId, name: 'Frete', type: 'EXPENSE', dreGroup: 'OUTRAS_DESPESAS' }, select: { id: true } })).id
  ids.box = (await prisma.supplier.create({ data: { companyId, razaoSocial: 'BOX PAPER EMBALAGENS LTDA', nomeFantasia: 'BOX PAPER' }, select: { id: true } })).id
  ids.casper = (await prisma.supplier.create({ data: { companyId, razaoSocial: 'CASPER ALIMENTOS' }, select: { id: true } })).id
  ids.velho = (await prisma.supplier.create({ data: { companyId, razaoSocial: 'AAA INATIVO', isActive: false }, select: { id: true } })).id
  ids.stone = (await prisma.bankAccount.create({ data: { companyId, name: 'stone', bankName: 'stone', accountType: 'CHECKING' }, select: { id: true } })).id
  ids.cofre = (await prisma.bankAccount.create({ data: { companyId, name: 'caixa loja/cofre', bankName: 'cofre', accountType: 'CASH' }, select: { id: true } })).id
  // o cofre tem dinheiro (SUM_TODAS: o saldo é a soma das linhas dele)
  await prisma.transaction.create({ data: { bankAccountId: ids.cofre, type: 'CREDIT', amount: 20000, date: dia('2026-12-01'), description: 'suprimento', lifecycle: 'EFFECTED', status: 'RECONCILED', origin: 'MANUAL' } })
  await prisma.bankAccount.update({ where: { id: ids.cofre }, data: { balance: 20000 } })
  // ⑭ o caso REAL: BOX PAPER 5.975,71 em aberto em 15/12 E 30/12
  for (const d of ['2026-12-15', '2026-12-30']) {
    await prisma.transaction.create({ data: { supplierId: ids.box, categoryId: ids.emb, type: 'DEBIT', amount: 5975.71, date: dia(d), dueDate: dia(d), description: 'BOX PAPER', lifecycle: 'PAYABLE', status: 'PENDING', origin: 'MANUAL' } })
  }
})
afterAll(async () => { await limpar() })

const base = () => ({ companyId, description: 'conta', amount: 100, dueDate: dia('2027-01-07') })

describe('⭐ R161 ① — o fornecedor VIVO e a regra que MORDE na avulsa', () => {
  it('o combobox recebe os ATIVOS (o inativo fica fora), sem paginar', async () => {
    const r = await fornecedoresAtivos(prisma, companyId)
    expect(r.itens.map((i) => i.id).sort()).toEqual([ids.box, ids.casper].sort())
    expect(r.total).toBe(2)
  })

  it('regra viva (categoria + meio) → a conta da avulsa nasce preenchida COM RASTRO dos dois lados', async () => {
    const { regraId } = await lembrarRegra(prisma, ctx, { companyId, supplierId: ids.casper, categoryId: ids.limp, meio: 'pix' })
    const r = await criarPelaPorta(prisma, ctx, { ...base(), description: 'casper avulsa', supplierId: ids.casper })
    const t = await prisma.transaction.findUniqueOrThrow({ where: { id: r.criadas[0]!.id } })
    expect([t.supplierId, t.categoryId, t.categoriaRegraId, t.meioPlanejado, t.meioRegraId]).toEqual([ids.casper, ids.limp, regraId, 'pix', regraId])
    // R95 — a auditoria CREATE atravessa (e carrega o rastro da regra)
    const aud = await prisma.auditLog.findFirst({ where: { companyId, entityId: t.id, action: 'CREATE', entityType: 'AccountPayable' }, select: { metadata: true } })
    expect(JSON.parse(aud!.metadata!)).toMatchObject({ description: 'casper avulsa', amount: 100, categoriaRegraId: regraId })
    // declarada manda: sem rastro
    const d = await criarPelaPorta(prisma, ctx, { ...base(), description: 'casper declarada', supplierId: ids.casper, categoryId: ids.emb, meioPlanejado: 'boleto' })
    const td = await prisma.transaction.findUniqueOrThrow({ where: { id: d.criadas[0]!.id } })
    expect([td.categoryId, td.categoriaRegraId, td.meioPlanejado, td.meioRegraId]).toEqual([ids.emb, null, 'boleto', null])
  })
})

describe('⭐ R161 ③ — JÁ PAGUEI num passo (pela porta única do pagar)', () => {
  it('cofre → EFFECTED · RECONCILED · meio DINHEIRO derivado (nada gravado à parte do fato)', async () => {
    const r = await criarPelaPorta(prisma, ctx, { ...base(), description: 'paguei no cofre', categoryId: ids.limp, amount: 80, jaPaguei: { paymentDate: dia('2026-12-10'), bankAccountId: ids.cofre } })
    const t = await prisma.transaction.findUniqueOrThrow({ where: { id: r.criadas[0]!.id }, include: { bankAccount: { select: { accountType: true } } } })
    expect([t.lifecycle, t.status, t.bankAccountId, t.paymentDate?.toISOString().slice(0, 10), t.meioPlanejado]).toEqual(['EFFECTED', 'RECONCILED', ids.cofre, '2026-12-10', null])
    expect(meioDaLinha(t)).toEqual({ meio: 'dinheiro', fato: true })
    const rastro = await prisma.auditLog.findFirst({ where: { companyId, entityId: t.id, action: 'UPDATE' }, select: { metadata: true } })
    expect(JSON.parse(rastro!.metadata!)).toMatchObject({ gesto: 'CONTA_PAGA', via: 'ja-paguei' })
    expect((await prisma.bankAccount.findUniqueOrThrow({ where: { id: ids.cofre } })).balance).toBe(20000 - 80)
  })

  it('banco → EFFECTED · PENDING ("paga — aguardando extrato", casável)', async () => {
    const r = await criarPelaPorta(prisma, ctx, { ...base(), description: 'paguei no pix', supplierId: ids.casper, jaPaguei: { paymentDate: dia('2026-12-10'), bankAccountId: ids.stone } })
    const t = await prisma.transaction.findUniqueOrThrow({ where: { id: r.criadas[0]!.id } })
    expect([t.lifecycle, t.status, t.bankAccountId]).toEqual(['EFFECTED', 'PENDING', ids.stone])
  })

  it('caixa sem o dinheiro → recusa e NADA nasce (tudo ou nada)', async () => {
    const antes = await contarContas()
    await expect(criarPelaPorta(prisma, ctx, { ...base(), categoryId: ids.limp, amount: 999999, jaPaguei: { paymentDate: dia('2026-12-10'), bankAccountId: ids.cofre } })).rejects.toBeInstanceOf(PagarError)
    expect(await contarContas()).toBe(antes)
  })
})

describe('⭐ R161 ④ — a TRAVA honesta e a conta PREVISTA', () => {
  it('sem categoria e sem fornecedor → recusa, MESMO com a conta prevista; nada nasce', async () => {
    const antes = await contarContas()
    const e = await criarPelaPorta(prisma, ctx, { ...base(), contaPrevistaId: ids.stone }).catch((x) => x)
    expect(e).toBeInstanceOf(PortaError)
    // ⭐ R177 (lei `docs/mesa-emenda-referencia-v4.html`) — a trava é a CATEGORIA (com nome), não mais "categoria OU fornecedor"
    expect((e as PortaError).campo).toBe('categoryId')
    expect((e as PortaError).message).toContain('Falta a categoria')
    expect(await contarContas()).toBe(antes)
  })

  it('a prevista GRAVA (contaPrevistaId), a conta segue aberta SEM bankAccountId, e o saldo do cofre NÃO mexe', async () => {
    const saldo = (await prisma.bankAccount.findUniqueOrThrow({ where: { id: ids.cofre } })).balance
    const r = await criarPelaPorta(prisma, ctx, { ...base(), categoryId: ids.limp, amount: 300, contaPrevistaId: ids.cofre })
    const t = await prisma.transaction.findUniqueOrThrow({ where: { id: r.criadas[0]!.id } })
    expect([t.lifecycle, t.status, t.contaPrevistaId, t.bankAccountId]).toEqual(['PAYABLE', 'PENDING', ids.cofre, null])
    expect((await prisma.bankAccount.findUniqueOrThrow({ where: { id: ids.cofre } })).balance).toBe(saldo)
  })
})

describe('⭐ R161 ⑫ ⑥ — o prazo calcula e o nº da nota mora onde a busca lê', () => {
  it('10/12/2026 + 28dd = 07/01/2027; à vista = a própria data', () => {
    expect(vencimentoPeloPrazo('2026-12-10', 28)).toBe('2027-01-07')
    expect(vencimentoPeloPrazo('2026-12-10', 0)).toBe('2026-12-10')
  })

  it('"048.213" grava "48213" e a BUSCA da mesa acha por "48213" e por "nf 48.213"', async () => {
    const r = await criarPelaPorta(prisma, ctx, { ...base(), description: 'nota numerada', categoryId: ids.limp, numeroNota: '048.213' })
    const t = await prisma.transaction.findUniqueOrThrow({ where: { id: r.criadas[0]!.id } })
    expect(t.numeroNota).toBe('48213')
    // ⚠️ banco de teste é SQLite (sem `mode: insensitive`): o FRAGMENTO da busca roda contra o banco, e o where da
    // lista prova à parte que o carrega (molde de relogio-busca-historia)
    const agora = new Date('2026-12-10T15:00:00Z')
    const busca = async (q: string) => {
      const or = orDaBusca(q, [], agora)
      if (!or.length) return []
      return (await prisma.transaction.findMany({ where: { AND: [DA_EMPRESA()], OR: or } as never, select: { id: true } })).map((a) => a.id)
    }
    for (const q of ['48213', 'nf 48.213', '048213']) expect(await busca(q), q).toContain(t.id)
    // ⛔ o NEGATIVO: outro número não acha (a busca filtra de verdade)
    expect(await busca('99999')).not.toContain(t.id)
    expect(JSON.stringify(buildPayableListWhere(listPayableSchema.parse({ empresaId: companyId, q: '48213' }), agora))).toContain(JSON.stringify({ numeroNota: '48213' }))
  })
})

describe('⭐ R161 ⑬ — RATEIO = N contas irmãs; a DRE não muda (cada irmã é conta comum)', () => {
  it('3.000,00 + 2.975,71 = 5.975,71 → 2 irmãs com o mesmo grupo, nota, fornecedor e vencimento', async () => {
    const r = await criarPelaPorta(prisma, ctx, {
      ...base(), description: 'BOX PAPER', supplierId: ids.box, amount: 5975.71, numeroNota: '7781', dueDate: dia('2027-01-14'),
      modo: { tipo: 'rateio', linhas: [{ categoryId: ids.emb, descricao: 'caixas', valor: 3000 }, { categoryId: ids.limp, valor: 2975.71 }] },
    })
    expect(r.criadas).toHaveLength(2)
    const irmas = await prisma.transaction.findMany({ where: { grupoDaNota: r.grupoDaNota! }, orderBy: { amount: 'desc' } })
    expect(irmas.map((i) => [i.description, i.amount, i.categoryId])).toEqual([['BOX PAPER — caixas', 3000, ids.emb], ['BOX PAPER', 2975.71, ids.limp]])
    expect(new Set(irmas.map((i) => `${i.supplierId}|${i.numeroNota}|${i.dueDate?.toISOString()}|${i.lifecycle}|${i.type}`)).size).toBe(1)
    // ⛔ DRE: as colunas que a DRE lê são as de uma conta COMUM (tipo, lifecycle, categoria, competência = vencimento)
    for (const i of irmas) expect([i.type, i.lifecycle, i.competenceDate?.toISOString(), i.bankAccountId]).toEqual(['DEBIT', 'PAYABLE', dia('2027-01-14').toISOString(), null])
  })

  it('torta (3.000,00 + 2.975,70 ≠ 5.975,71) → recusa e NADA nasce', async () => {
    const antes = await contarContas()
    const e = await criarPelaPorta(prisma, ctx, {
      ...base(), supplierId: ids.box, amount: 5975.71,
      modo: { tipo: 'rateio', linhas: [{ categoryId: ids.emb, valor: 3000 }, { categoryId: ids.limp, valor: 2975.7 }] },
    }).catch((x) => x)
    expect((e as PortaError).code).toBe('RATEIO_NAO_FECHA')
    expect(await contarContas()).toBe(antes)
  })
})

describe('⭐ R161 ⑤ — parcelada e repete na porta (motores EXISTENTES)', () => {
  it('3× de 100,01 → 33,35 + 33,33 + 33,33, mês a mês, mesmo installmentGroupId', async () => {
    expect(dividirEmParcelas(100.01, 3)).toEqual([33.35, 33.33, 33.33])
    const r = await criarPelaPorta(prisma, ctx, { ...base(), description: 'fogão', categoryId: ids.limp, amount: 100.01, dueDate: dia('2027-01-31'), modo: { tipo: 'parcelada', n: 3 } })
    const ps = await prisma.transaction.findMany({ where: { installmentGroupId: r.installmentGroupId! }, orderBy: { installmentNumber: 'asc' } })
    expect(ps.map((p) => [p.installmentNumber, p.installmentTotal, p.amount, p.dueDate?.toISOString().slice(0, 10), p.description])).toEqual([
      [1, 3, 33.35, '2027-01-31', 'fogão (1/3)'], [2, 3, 33.33, '2027-02-28', 'fogão (2/3)'], [3, 3, 33.33, '2027-03-31', 'fogão (3/3)'],
    ])
  })

  it('repete todo mês → a série nasce, a 1ª conta é dela, e o GENERATOR gera as próximas sem duplicar a 1ª', async () => {
    const r = await criarPelaPorta(prisma, ctx, { ...base(), description: 'aluguel', categoryId: ids.limp, amount: 2500, dueDate: dia('2027-01-05'), modo: { tipo: 'repete' } })
    const serie = await prisma.transaction.findMany({ where: { recurringScheduleId: r.scheduleId! }, orderBy: { dueDate: 'asc' }, select: { id: true, dueDate: true } })
    expect(serie[0]!.id).toBe(r.criadas[0]!.id)
    expect(serie.map((s) => s.dueDate?.toISOString().slice(0, 10))).toEqual(['2027-01-05', '2027-02-05', '2027-03-05', '2027-04-05'])
    expect(r.geradasPelaSerie).toBe(3)
  })
})

describe('⭐ R161 ⑭ — PARECIDA avisa e NUNCA bloqueia (caso real BOX PAPER)', () => {
  it('mesmo fornecedor + mesmo valor em aberto → as 2 de 15/12 e 30/12; e a 3ª nasce assim mesmo', async () => {
    const p = await parecidasNaMesa(prisma, companyId, ids.box, 5975.71)
    expect(p.map((x) => x.dueDate?.slice(0, 10))).toEqual(['2026-12-15', '2026-12-30'])
    // ⭐ R177 — a 3ª nasce assim mesmo (a parecida NUNCA bloqueia) — e nasce com categoria, como toda conta agora
    const r = await criarPelaPorta(prisma, ctx, { ...base(), description: 'BOX PAPER', supplierId: ids.box, categoryId: ids.limp, amount: 5975.71, dueDate: dia('2027-01-29') })
    expect(r.criadas).toHaveLength(1)
    expect(await parecidasNaMesa(prisma, companyId, ids.casper, 5975.71)).toEqual([])
  })
})

describe('⭐ R161 ② — DO COSTUME: frequência real, PF iniciais, NADA grava', () => {
  it('os favorecidos mais frequentes; "frete" e "frete " são o MESMO; pessoa vira iniciais; o atalho de categoria', async () => {
    const mk = (description: string, categoryId: string) => prisma.transaction.create({ data: { categoryId, type: 'DEBIT', amount: 50, date: dia('2026-12-02'), dueDate: dia('2026-12-02'), description, lifecycle: 'PAYABLE', status: 'PENDING', origin: 'MANUAL', meioPlanejado: 'pix' } })
    for (let i = 0; i < 7; i++) await mk('entregadores delivery', ids.frete)
    for (const d of ['frete', 'frete ', 'Frete', 'frete']) await mk(d, ids.frete)
    for (let i = 0; i < 5; i++) await mk('jessica abreu', ids.sal)
    await prisma.employee.create({ data: { companyId, nome: 'Marcyelle Souza' } })
    for (let i = 0; i < 6; i++) await mk('marcyelle', ids.frete)
    const antes = await contarContas()
    const a = await doCostume(prisma, companyId, new Date('2026-12-10T15:00:00Z'))
    expect(await contarContas()).toBe(antes)
    const fav = a.filter((x) => x.tipo === 'favorecido')
    const rotulos = fav.map((x) => `${x.rotulo}·${x.vezes}`)
    expect(rotulos[0]).toBe('entregadores delivery·7')
    // pessoa: J. A. pela categoria de PESSOAL que o dono deu; M. pelo cadastro de funcionário; frete + 'frete ' + 'Frete' = 1 favorecido
    for (const r of ['J. A.·5', 'M.·6', 'frete·4']) expect(rotulos, r).toContain(r)
    expect(fav).toHaveLength(6)
    const ent = fav[0]!
    expect(ent.preenche).toEqual({ supplierId: null, description: 'entregadores delivery', categoryId: ids.frete, meio: 'pix' })
    expect(fav.find((x) => x.rotulo === 'J. A.')!.preenche.description).toBe('jessica abreu')
    const cat = a.find((x) => x.tipo === 'categoria')!
    expect(cat.preenche.categoryId).toBeTruthy()
    expect(a.every((x) => !/jessica|marcyelle/i.test(x.rotulo))).toBe(true)
  })
})

describe('⭐ R161 ⑪ — a nota MORA na conta (bytes no banco)', () => {
  const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a])
  it('sobe, lista nas IRMÃS do rateio, abre os mesmos bytes; recusa > 10 MB e tipo errado', async () => {
    const r = await criarPelaPorta(prisma, ctx, {
      ...base(), supplierId: ids.box, amount: 30, modo: { tipo: 'rateio', linhas: [{ categoryId: ids.emb, valor: 10 }, { categoryId: ids.limp, valor: 20 }] },
    })
    const c1 = (await contaDoAnexo(prisma, r.criadas[0]!.id))!
    const c2 = (await contaDoAnexo(prisma, r.criadas[1]!.id))!
    const a = await salvarAnexo(prisma, ctx, c1, { nome: 'nota 7781.pdf', bytes: PDF })
    expect(a).toMatchObject({ mime: 'application/pdf', tamanho: PDF.length })
    expect((await anexosDaConta(prisma, c2)).map((x) => x.id)).toEqual([a.id])
    const lido = await lerAnexo(prisma, c2, a.id)
    expect(Buffer.from(lido!.bytes).equals(Buffer.from(PDF))).toBe(true)
    const grande = new Uint8Array(TETO_DO_ANEXO + 1); grande.set(PDF)
    await expect(salvarAnexo(prisma, ctx, c1, { nome: 'g.pdf', bytes: grande })).rejects.toMatchObject({ code: 'GRANDE_DEMAIS' })
    await expect(salvarAnexo(prisma, ctx, c1, { nome: 'x.pdf', bytes: new Uint8Array([0x4d, 0x5a, 0, 0]) })).rejects.toBeInstanceOf(AnexoError)
    expect(await prisma.anexoDeConta.count({ where: { companyId } })).toBe(1)
  })
})
