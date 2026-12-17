/**
 * ⭐⭐⭐ R157 — CATEGORIA SEM SAIR DA MESA: O VARRER + A REGRA POR FORNECEDOR (10/12/2026, lei
 * `docs/cap-referencia-v1-3.html`).
 *
 *   ② o banner é PORTA: as N abertas sem categoria, cada uma com o seletor (1 clique) — a gravação é a porta
 *      de sempre (`darNomeAsContas`), nunca um UPDATE novo;
 *   ③ ao dar nome, a tela OFERECE "aplicar às outras N deste fornecedor" e "lembrar para as próximas":
 *      a regra vive em `regras_do_fornecedor` (UMA viva por fornecedor, desfazer carimba `desfeitaEm`) e só
 *      nasce pelo GESTO do dono — ⛔ NUNCA sozinha;
 *   ④ SUGESTÃO SÓ COM HISTÓRIA: o seletor vem posicionado (marcado "sugestão") só quando o fornecedor tem
 *      passado categorizado; sem história, neutro. A sugestão não grava nada.
 *
 * ⭐ A PORTA DAS PRÓXIMAS: `categoriaPelaRegra` — toda criação de conta a pagar com fornecedor e SEM
 * categoria passa por ela (o guard estrutural lista os 6 caminhos de criação e reprova o que não chamar).
 * ⚠️ A conciliação CONTINUA categorizando (R157①: dois balcões, a mesma régua da DRE) — nada aqui a toca.
 */
import type { Prisma, PrismaClient } from '@prisma/client'
import type { AuthContext } from '@/lib/auth/rbac'
import { logAudit } from '@/lib/audit'
import { whereDasAbertasDosCards } from './quando-vence'
import { ehMeio, MEIOS, PAGA_NO_CAIXA, type Meio } from './meio'
import { origemDaConta } from './pele-das-contas'
import { origemCurta } from './linha-calma'
import { notasDeOrigem, type NotaDeOrigem } from '@/lib/stock/ponte/nota-de-origem'

type Db = PrismaClient | Prisma.TransactionClient

export class RegraError extends Error {
  constructor(message: string, public code: 'FORNECEDOR' | 'CATEGORIA' | 'MEIO' | 'REGRA', public status = 422) { super(message); this.name = 'RegraError' }
}

/**
 * ⭐ A PORTA DAS PRÓXIMAS: a categoria que a regra viva do fornecedor dá à conta que nasce sem categoria.
 * Devolve a categoria DECLARADA quando há uma (quem declarou manda), e null quando não há regra.
 */
export interface CategoriaDeNascimento { categoryId: string | null; categoriaRegraId: string | null }
/** ⭐ R161 ⑨ — devolve TAMBÉM o rastro (`categoriaRegraId`), simétrico ao `meioRegraId`: auditável dos dois lados */
export async function categoriaPelaRegra(db: Db, supplierId: string | null | undefined, categoryIdDeclarada?: string | null): Promise<CategoriaDeNascimento> {
  if (categoryIdDeclarada) return { categoryId: categoryIdDeclarada, categoriaRegraId: null }
  if (!supplierId) return { categoryId: null, categoriaRegraId: null }
  const r = await db.regraDoFornecedor.findUnique({ where: { ativa: supplierId }, select: { id: true, categoryId: true } })
  return r?.categoryId ? { categoryId: r.categoryId, categoriaRegraId: r.id } : { categoryId: null, categoriaRegraId: null }
}

/** ⭐ R159 — a regra guarda categoria, meio, ou os dois */
export interface RegraViva { id: string; supplierId: string; categoryId: string | null; meio: string | null; criadaEm: Date }

export async function regrasVivas(db: Db, companyId: string): Promise<RegraViva[]> {
  return db.regraDoFornecedor.findMany({ where: { companyId, desfeitaEm: null }, select: { id: true, supplierId: true, categoryId: true, meio: true, criadaEm: true } })
}

/** ⭐ ③ "lembrar para as próximas" — o GESTO do dono. Troca a viva (a anterior é desfeita com rastro). */
export async function lembrarRegra(db: PrismaClient, ctx: AuthContext, input: { companyId: string; supplierId: string; categoryId?: string | null; meio?: Meio | null }): Promise<{ regraId: string; trocou: string | null }> {
  if (!input.categoryId && !input.meio) throw new RegraError('A regra precisa de categoria, meio, ou os dois.', 'REGRA', 422)
  if (input.meio != null && !ehMeio(input.meio)) throw new RegraError('Meio inválido (boleto, pix, dinheiro ou cartão).', 'MEIO', 422)
  const [sup, cat] = await Promise.all([
    db.supplier.findFirst({ where: { id: input.supplierId, companyId: input.companyId }, select: { id: true, razaoSocial: true } }),
    input.categoryId ? db.category.findFirst({ where: { id: input.categoryId, companyId: input.companyId }, select: { id: true, name: true } }) : Promise.resolve(null),
  ])
  if (!sup) throw new RegraError('Fornecedor não encontrado nesta empresa.', 'FORNECEDOR', 404)
  if (input.categoryId && !cat) throw new RegraError('Categoria não encontrada nesta empresa.', 'CATEGORIA', 404)
  return db.$transaction(async (tx) => {
    const viva = await tx.regraDoFornecedor.findUnique({ where: { ativa: sup.id }, select: { id: true, categoryId: true, meio: true } })
    // ⭐ R159 — lembrar UM campo não apaga o OUTRO: a regra nova herda o que a viva já sabia
    const categoryId = cat?.id ?? viva?.categoryId ?? null
    const meio = input.meio ?? (ehMeio(viva?.meio) ? viva.meio : null)
    if (viva && viva.categoryId === categoryId && viva.meio === meio) return { regraId: viva.id, trocou: null }
    if (viva) await tx.regraDoFornecedor.update({ where: { id: viva.id }, data: { desfeitaEm: new Date(), desfeitaPor: ctx.user.id, ativa: null } })
    const nova = await tx.regraDoFornecedor.create({ data: { companyId: input.companyId, supplierId: sup.id, categoryId, meio, porUserId: ctx.user.id, ativa: sup.id }, select: { id: true } })
    await logAudit(ctx, {
      action: 'CREATE', entityType: 'RegraDoFornecedor', entityId: nova.id,
      metadata: { gesto: 'LEMBRAR_REGRA_FORNECEDOR', supplierId: sup.id, categoryId, categoria: cat?.name ?? null, meio, trocou: viva?.id ?? null, antes: viva ? { categoryId: viva.categoryId, meio: viva.meio } : null },
    }, tx)
    return { regraId: nova.id, trocou: viva?.id ?? null }
  })
}

export async function desfazerRegra(db: PrismaClient, ctx: AuthContext, input: { companyId: string; regraId: string }): Promise<{ desfeita: boolean }> {
  return db.$transaction(async (tx) => {
    const r = await tx.regraDoFornecedor.findFirst({ where: { id: input.regraId, companyId: input.companyId }, select: { id: true, desfeitaEm: true, supplierId: true, categoryId: true, meio: true } })
    if (!r) throw new RegraError('Regra não encontrada nesta empresa.', 'REGRA', 404)
    if (r.desfeitaEm) return { desfeita: false }
    await tx.regraDoFornecedor.update({ where: { id: r.id }, data: { desfeitaEm: new Date(), desfeitaPor: ctx.user.id, ativa: null } })
    await logAudit(ctx, { action: 'UPDATE', entityType: 'RegraDoFornecedor', entityId: r.id, metadata: { gesto: 'DESFAZER_REGRA_FORNECEDOR', supplierId: r.supplierId, categoryId: r.categoryId, meio: r.meio } }, tx)
    return { desfeita: true }
  })
}

/** as OUTRAS abertas sem categoria do mesmo fornecedor (o "aplicar às outras N") — régua dos cards */
export async function outrasSemNomeDoFornecedor(db: Db, companyId: string, supplierId: string, exceto: string[] = []): Promise<string[]> {
  const rows = await db.transaction.findMany({
    where: { AND: [whereDasAbertasDosCards(companyId), { supplierId, categoryId: null, id: { notIn: exceto } }] },
    select: { id: true },
  })
  return rows.map((r) => r.id)
}

/** ⭐ R159 — as OUTRAS abertas do fornecedor SEM meio (o "aplicar às outras N" do meio) */
export async function outrasSemMeioDoFornecedor(db: Db, companyId: string, supplierId: string, exceto: string[] = []): Promise<string[]> {
  const rows = await db.transaction.findMany({
    where: { AND: [whereDasAbertasDosCards(companyId), { supplierId, meioPlanejado: null, id: { notIn: exceto } }] },
    select: { id: true },
  })
  return rows.map((r) => r.id)
}

export interface Sugestao { categoryId: string; vezes: number }
export interface SugestaoDeMeio { meio: Meio; vezes: number }

/**
 * ⭐ R159② — sugestão de meio SÓ com HISTÓRIA do fornecedor (lei do fato): o meio planejado que ele já teve +
 * as pagas no CAIXA (fato = dinheiro). O mais frequente vence; empate → a ordem da lei. Sem história → nada.
 */
export async function sugestoesDeMeioPorHistoria(db: Db, companyId: string, supplierIds: string[]): Promise<Map<string, SugestaoDeMeio>> {
  const out = new Map<string, SugestaoDeMeio>()
  if (!supplierIds.length) return out
  const [planejados, noCaixa] = await Promise.all([
    db.transaction.groupBy({ by: ['supplierId', 'meioPlanejado'], where: { supplierId: { in: supplierIds }, supplier: { companyId }, meioPlanejado: { not: null }, NOT: PAGA_NO_CAIXA }, _count: { _all: true } }),
    db.transaction.groupBy({ by: ['supplierId'], where: { AND: [{ supplierId: { in: supplierIds }, supplier: { companyId }, type: 'DEBIT' }, PAGA_NO_CAIXA] }, _count: { _all: true } }),
  ])
  const conta = new Map<string, Map<Meio, number>>()
  const soma = (sid: string, m: Meio, n: number) => { const x = conta.get(sid) ?? new Map<Meio, number>(); x.set(m, (x.get(m) ?? 0) + n); conta.set(sid, x) }
  for (const g of planejados) if (g.supplierId && ehMeio(g.meioPlanejado)) soma(g.supplierId, g.meioPlanejado, g._count._all)
  for (const g of noCaixa) if (g.supplierId) soma(g.supplierId, 'dinheiro', g._count._all)
  for (const [sid, x] of conta) {
    let melhor: SugestaoDeMeio | null = null
    for (const m of MEIOS) { const v = x.get(m) ?? 0; if (v > 0 && (!melhor || v > melhor.vezes)) melhor = { meio: m, vezes: v } }
    if (melhor) out.set(sid, melhor)
  }
  return out
}

/**
 * ⭐ ④ SUGESTÃO SÓ COM HISTÓRIA — a categoria mais dada a este fornecedor no passado (qualquer conta dele com
 * categoria). Sem história → nada (o seletor fica neutro). ⛔ Nunca grava.
 */
export async function sugestoesPorHistoria(db: Db, companyId: string, supplierIds: string[]): Promise<Map<string, Sugestao>> {
  const out = new Map<string, Sugestao>()
  if (!supplierIds.length) return out
  const g = await db.transaction.groupBy({
    by: ['supplierId', 'categoryId'],
    where: { supplierId: { in: supplierIds }, supplier: { companyId }, categoryId: { not: null } },
    _count: { _all: true },
  })
  for (const x of g) {
    if (!x.supplierId || !x.categoryId) continue
    const atual = out.get(x.supplierId)
    if (!atual || x._count._all > atual.vezes) out.set(x.supplierId, { categoryId: x.categoryId, vezes: x._count._all })
  }
  return out
}

export interface LinhaDoVarrer {
  id: string
  nome: string
  /** ⭐ E6 (v2.1) — SÓ LEITURA: "NF nnn" e "parcela nnn" pela MESMA porta da mesa (`origemCurta`). Não entra em regra,
   *  ordem, sugestão nem total — distingue duas contas do mesmo fornecedor e valor. */
  origem: { nf: string | null; resto: string | null }
  semDono: boolean
  supplierId: string | null
  vencimento: string | null
  valor: number
  /** quantas OUTRAS abertas sem nome do mesmo fornecedor (o "aplicar às N") */
  outras: number
  sugestao: Sugestao | null
  /** ⭐ R159 — categoria + meio na MESMA passada */
  semCategoria: boolean
  categoryId: string | null
  meio: Meio | null
  /** quantas OUTRAS abertas sem meio do mesmo fornecedor */
  outrasSemMeio: number
  sugestaoMeio: SugestaoDeMeio | null
}
/** `total` = sem CATEGORIA (o banner); `semMeio` = sem MEIO (a caixa "definir →" da faixa) */
export interface Varrer { linhas: LinhaDoVarrer[]; total: { n: number; v: number }; semMeio: { n: number; v: number }; regras: RegraViva[] }

const r2 = (n: number) => Math.round(n * 100) / 100

/** ⭐ ② o painel VARRER: as abertas sem categoria (régua dos cards — o mesmo número do banner) */
export async function lerVarrer(db: PrismaClient, companyId: string): Promise<Varrer> {
  // ⭐ R159 — as linhas do VARRER: abertas SEM categoria OU SEM meio (a tela filtra pelo foco: nome / meio)
  const rows = await db.transaction.findMany({
    where: { AND: [whereDasAbertasDosCards(companyId), { OR: [{ categoryId: null }, { meioPlanejado: null }] }] },
    select: { id: true, amount: true, dueDate: true, description: true, supplierId: true, employeeId: true, categoryId: true, meioPlanejado: true, supplier: { select: { razaoSocial: true } }, employee: { select: { nome: true } },
      // E6 — campos de LEITURA da origem (a mesma régua da mesa)
      origin: true, notes: true, recurringScheduleId: true, numeroNota: true, installmentNumber: true, installmentTotal: true },
    orderBy: [{ amount: 'desc' }, { id: 'asc' }],
  })
  // a NF do vínculo do estoque — FAIL-SOFT como na lista: estoque fora do ar não derruba o varrer (sai sem o número)
  let notas = new Map<string, NotaDeOrigem>()
  try {
    const doEstoque = rows.filter((r) => r.origin === 'ESTOQUE_NF').map((r) => r.id)
    if (doEstoque.length) notas = await notasDeOrigem(companyId, doEstoque, db)
  } catch { /* sem o número da nota; o resto do varrer segue igual */ }
  const semNome = new Map<string, number>()
  const semMeio = new Map<string, number>()
  for (const r of rows) {
    if (!r.supplierId) continue
    if (!r.categoryId) semNome.set(r.supplierId, (semNome.get(r.supplierId) ?? 0) + 1)
    if (!r.meioPlanejado) semMeio.set(r.supplierId, (semMeio.get(r.supplierId) ?? 0) + 1)
  }
  const fornecedores = [...new Set(rows.map((r) => r.supplierId).filter((x): x is string => !!x))]
  const [sug, sugMeio, regras] = await Promise.all([
    sugestoesPorHistoria(db, companyId, [...semNome.keys()]),
    sugestoesDeMeioPorHistoria(db, companyId, [...semMeio.keys()].filter((x) => fornecedores.includes(x))),
    regrasVivas(db, companyId),
  ])
  const somar = (xs: typeof rows) => ({ n: xs.length, v: r2(xs.reduce((s, r) => s + r.amount, 0)) })
  return {
    linhas: rows.map((r) => ({
      id: r.id, nome: r.supplier?.razaoSocial?.trim() || r.employee?.nome?.trim() || r.description.trim(),
      origem: origemCurta({ origem: origemDaConta(r), nNF: notas.get(r.id)?.nNF ?? null, numeroNota: r.numeroNota, description: r.description, installmentNumber: r.installmentNumber, installmentTotal: r.installmentTotal }),
      semDono: !r.supplierId && !r.employeeId, supplierId: r.supplierId,
      vencimento: r.dueDate ? r.dueDate.toISOString().slice(0, 10) : null, valor: r2(r.amount),
      outras: r.supplierId && !r.categoryId ? (semNome.get(r.supplierId) ?? 1) - 1 : 0,
      sugestao: r.supplierId && !r.categoryId ? sug.get(r.supplierId) ?? null : null,
      semCategoria: !r.categoryId, categoryId: r.categoryId, meio: ehMeio(r.meioPlanejado) ? r.meioPlanejado : null,
      outrasSemMeio: r.supplierId && !r.meioPlanejado ? (semMeio.get(r.supplierId) ?? 1) - 1 : 0,
      sugestaoMeio: r.supplierId && !r.meioPlanejado ? sugMeio.get(r.supplierId) ?? null : null,
    })),
    total: somar(rows.filter((r) => !r.categoryId)),
    semMeio: somar(rows.filter((r) => !r.meioPlanejado)),
    regras,
  }
}
