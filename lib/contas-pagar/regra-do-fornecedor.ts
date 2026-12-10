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

type Db = PrismaClient | Prisma.TransactionClient

export class RegraError extends Error {
  constructor(message: string, public code: 'FORNECEDOR' | 'CATEGORIA' | 'REGRA', public status = 422) { super(message); this.name = 'RegraError' }
}

/**
 * ⭐ A PORTA DAS PRÓXIMAS: a categoria que a regra viva do fornecedor dá à conta que nasce sem categoria.
 * Devolve a categoria DECLARADA quando há uma (quem declarou manda), e null quando não há regra.
 */
export async function categoriaPelaRegra(db: Db, supplierId: string | null | undefined, categoryIdDeclarada?: string | null): Promise<string | null> {
  if (categoryIdDeclarada) return categoryIdDeclarada
  if (!supplierId) return null
  const r = await db.regraDoFornecedor.findUnique({ where: { ativa: supplierId }, select: { categoryId: true } })
  return r?.categoryId ?? null
}

export interface RegraViva { id: string; supplierId: string; categoryId: string; criadaEm: Date }

export async function regrasVivas(db: Db, companyId: string): Promise<RegraViva[]> {
  return db.regraDoFornecedor.findMany({ where: { companyId, desfeitaEm: null }, select: { id: true, supplierId: true, categoryId: true, criadaEm: true } })
}

/** ⭐ ③ "lembrar para as próximas" — o GESTO do dono. Troca a viva (a anterior é desfeita com rastro). */
export async function lembrarRegra(db: PrismaClient, ctx: AuthContext, input: { companyId: string; supplierId: string; categoryId: string }): Promise<{ regraId: string; trocou: string | null }> {
  const [sup, cat] = await Promise.all([
    db.supplier.findFirst({ where: { id: input.supplierId, companyId: input.companyId }, select: { id: true, razaoSocial: true } }),
    db.category.findFirst({ where: { id: input.categoryId, companyId: input.companyId }, select: { id: true, name: true } }),
  ])
  if (!sup) throw new RegraError('Fornecedor não encontrado nesta empresa.', 'FORNECEDOR', 404)
  if (!cat) throw new RegraError('Categoria não encontrada nesta empresa.', 'CATEGORIA', 404)
  return db.$transaction(async (tx) => {
    const viva = await tx.regraDoFornecedor.findUnique({ where: { ativa: sup.id }, select: { id: true, categoryId: true } })
    if (viva && viva.categoryId === cat.id) return { regraId: viva.id, trocou: null }
    if (viva) await tx.regraDoFornecedor.update({ where: { id: viva.id }, data: { desfeitaEm: new Date(), desfeitaPor: ctx.user.id, ativa: null } })
    const nova = await tx.regraDoFornecedor.create({ data: { companyId: input.companyId, supplierId: sup.id, categoryId: cat.id, porUserId: ctx.user.id, ativa: sup.id }, select: { id: true } })
    await logAudit(ctx, {
      action: 'CREATE', entityType: 'RegraDoFornecedor', entityId: nova.id,
      metadata: { gesto: 'LEMBRAR_REGRA_FORNECEDOR', supplierId: sup.id, categoryId: cat.id, categoria: cat.name, trocou: viva?.id ?? null, antes: viva?.categoryId ?? null },
    }, tx)
    return { regraId: nova.id, trocou: viva?.id ?? null }
  })
}

/** ⭐ ③ desfazer a regra — carimba `desfeitaEm`; as contas que ela já categorizou FICAM (o passado não se reprocessa). */
export async function desfazerRegra(db: PrismaClient, ctx: AuthContext, input: { companyId: string; regraId: string }): Promise<{ desfeita: boolean }> {
  return db.$transaction(async (tx) => {
    const r = await tx.regraDoFornecedor.findFirst({ where: { id: input.regraId, companyId: input.companyId }, select: { id: true, desfeitaEm: true, supplierId: true, categoryId: true } })
    if (!r) throw new RegraError('Regra não encontrada nesta empresa.', 'REGRA', 404)
    if (r.desfeitaEm) return { desfeita: false }
    await tx.regraDoFornecedor.update({ where: { id: r.id }, data: { desfeitaEm: new Date(), desfeitaPor: ctx.user.id, ativa: null } })
    await logAudit(ctx, { action: 'UPDATE', entityType: 'RegraDoFornecedor', entityId: r.id, metadata: { gesto: 'DESFAZER_REGRA_FORNECEDOR', supplierId: r.supplierId, categoryId: r.categoryId } }, tx)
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

export interface Sugestao { categoryId: string; vezes: number }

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
  semDono: boolean
  supplierId: string | null
  vencimento: string | null
  valor: number
  /** quantas OUTRAS abertas sem nome do mesmo fornecedor (o "aplicar às N") */
  outras: number
  sugestao: Sugestao | null
}
export interface Varrer { linhas: LinhaDoVarrer[]; total: { n: number; v: number }; regras: RegraViva[] }

const r2 = (n: number) => Math.round(n * 100) / 100

/** ⭐ ② o painel VARRER: as abertas sem categoria (régua dos cards — o mesmo número do banner) */
export async function lerVarrer(db: PrismaClient, companyId: string): Promise<Varrer> {
  const rows = await db.transaction.findMany({
    where: { AND: [whereDasAbertasDosCards(companyId), { categoryId: null }] },
    select: { id: true, amount: true, dueDate: true, description: true, supplierId: true, employeeId: true, supplier: { select: { razaoSocial: true } }, employee: { select: { nome: true } } },
    orderBy: [{ amount: 'desc' }, { id: 'asc' }],
  })
  const porFornecedor = new Map<string, number>()
  for (const r of rows) if (r.supplierId) porFornecedor.set(r.supplierId, (porFornecedor.get(r.supplierId) ?? 0) + 1)
  const [sug, regras] = await Promise.all([sugestoesPorHistoria(db, companyId, [...porFornecedor.keys()]), regrasVivas(db, companyId)])
  return {
    linhas: rows.map((r) => ({
      id: r.id, nome: r.supplier?.razaoSocial?.trim() || r.employee?.nome?.trim() || r.description.trim(),
      semDono: !r.supplierId && !r.employeeId, supplierId: r.supplierId,
      vencimento: r.dueDate ? r.dueDate.toISOString().slice(0, 10) : null, valor: r2(r.amount),
      outras: r.supplierId ? (porFornecedor.get(r.supplierId) ?? 1) - 1 : 0,
      sugestao: r.supplierId ? sug.get(r.supplierId) ?? null : null,
    })),
    total: { n: rows.length, v: r2(rows.reduce((s, r) => s + r.amount, 0)) },
    regras,
  }
}
