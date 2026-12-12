/**
 * ⭐⭐⭐ R91 — A RECORRÊNCIA VIVA, OFERECIDA, NUNCA SOZINHA (30/11/2026, lei P22).
 *
 * **O caso:** o motor (`RecurringSchedule` + `lib/recurrence/generator.ts` + cron diário) existe desde
 * a Sprint 4.0.1.b e tinha **0 uso** — e o raio-X achou 33 fornecedores que repetem todo mês (9
 * certeiros, ≥5 meses). O sistema DETECTA e OFERECE; o dono LIGA (nunca sozinho). Ligar gera as
 * próximas 3, editáveis (são contas a pagar comuns), com rastro; valor que varia vai com "~".
 * ⛔ Heurística sugere, nunca decide: detectar não grava nada.
 */
import type { PrismaClient } from '@prisma/client'
import type { AuthContext } from '@/lib/auth/rbac'
import { logAudit } from '@/lib/audit'
import { generateRecurringTransactions } from '@/lib/recurrence/generator'
import { categoriaPelaRegra } from '@/lib/contas-pagar/regra-do-fornecedor'
import { fraseDaCategoriaObrigatoria } from '@/lib/contas-pagar/categoria-na-origem'

export const MESES_PRA_OFERECER = 2
export const MESES_CERTEIRO = 5
export const JANELA_MESES = 6
export const GERA_PROXIMAS = 3
/** variação acima disto = valor aproximado ("~") */
export const VARIACAO_APROXIMADA = 0.02

export interface CandidatoDeRecorrencia {
  supplierId: string
  fornecedor: string
  meses: number
  certeiro: boolean
  valor: number
  aproximado: boolean
  dia: number
  categoryId: string | null
  /** ⭐ R155① — a PROVA: quantas contas o dado viu e as datas (as 4 últimas), nunca só a palavra "detectado" */
  vezes: number
  datas: string[]
}

const r2 = (n: number) => Math.round(n * 100) / 100

/** pura: dado o histórico de um fornecedor, ele é candidato? (a régua que o guard prende) */
export function avaliarRepeticao(hist: ReadonlyArray<{ dueDate: Date; amount: number }>): { meses: number; certeiro: boolean; oferece: boolean; valor: number; aproximado: boolean; dia: number } {
  const meses = new Set(hist.map((h) => h.dueDate.toISOString().slice(0, 7))).size
  const valores = hist.map((h) => h.amount)
  const media = valores.length ? valores.reduce((s, v) => s + v, 0) / valores.length : 0
  const desvio = valores.length ? Math.max(...valores.map((v) => Math.abs(v - media))) : 0
  const dias = hist.map((h) => h.dueDate.getUTCDate())
  const freq = new Map<number, number>()
  for (const d of dias) freq.set(d, (freq.get(d) ?? 0) + 1)
  const dia = [...freq.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0] ?? 10
  return { meses, certeiro: meses >= MESES_CERTEIRO, oferece: meses >= MESES_PRA_OFERECER, valor: r2(media), aproximado: media > 0 && desvio / media > VARIACAO_APROXIMADA, dia: Math.min(dia, 28) }
}

export async function candidatosDeRecorrencia(db: PrismaClient, companyId: string, hoje: Date): Promise<CandidatoDeRecorrencia[]> {
  const desde = new Date(Date.UTC(hoje.getUTCFullYear(), hoje.getUTCMonth() - JANELA_MESES, 1))
  const [contas, ligados] = await Promise.all([
    db.transaction.findMany({
      where: { supplier: { companyId }, type: 'DEBIT', dueDate: { gte: desde }, lifecycle: { in: ['PAYABLE', 'EFFECTED'] } },
      select: { supplierId: true, dueDate: true, amount: true, categoryId: true, supplier: { select: { razaoSocial: true, nomeFantasia: true } } },
    }),
    db.recurringSchedule.findMany({ where: { companyId, active: true, supplierId: { not: null } }, select: { supplierId: true } }),
  ])
  const jaLigado = new Set(ligados.map((l) => l.supplierId))
  const porFornecedor = new Map<string, typeof contas>()
  for (const c of contas) {
    if (!c.supplierId || !c.dueDate || jaLigado.has(c.supplierId)) continue
    const l = porFornecedor.get(c.supplierId) ?? []
    l.push(c); porFornecedor.set(c.supplierId, l)
  }
  const out: CandidatoDeRecorrencia[] = []
  for (const [supplierId, hist] of porFornecedor) {
    const a = avaliarRepeticao(hist.map((h) => ({ dueDate: h.dueDate!, amount: h.amount })))
    if (!a.oferece) continue
    const cats = new Map<string, number>()
    for (const h of hist) if (h.categoryId) cats.set(h.categoryId, (cats.get(h.categoryId) ?? 0) + 1)
    out.push({
      supplierId, fornecedor: hist[0].supplier?.nomeFantasia ?? hist[0].supplier?.razaoSocial ?? '(fornecedor)',
      meses: a.meses, certeiro: a.certeiro, valor: a.valor, aproximado: a.aproximado, dia: a.dia,
      categoryId: [...cats.entries()].sort((x, y) => y[1] - x[1])[0]?.[0] ?? null,
      vezes: hist.length,
      datas: hist.map((h) => h.dueDate!.toISOString().slice(0, 10)).sort().slice(-4),
    })
  }
  return out.sort((x, y) => y.meses - x.meses || y.valor - x.valor)
}

export class RecorrenciaError extends Error {
  constructor(message: string, public code: string) { super(message); this.name = 'RecorrenciaError' }
}

/** ⭐ o DONO liga: cria o agendamento e gera as próximas 3 (contas comuns, editáveis) */
export async function ligarRecorrencia(
  db: PrismaClient, ctx: AuthContext,
  input: { companyId: string; supplierId: string; valor: number; dia: number; categoryId: string | null; aproximado: boolean; hoje: Date },
): Promise<{ scheduleId: string; geradas: number }> {
  const sup = await db.supplier.findFirst({ where: { id: input.supplierId, companyId: input.companyId }, select: { id: true, razaoSocial: true, nomeFantasia: true } })
  if (!sup) throw new RecorrenciaError('Fornecedor não encontrado nesta empresa.', 'FORNECEDOR')
  const ja = await db.recurringSchedule.findFirst({ where: { companyId: input.companyId, supplierId: sup.id, active: true }, select: { id: true } })
  if (ja) throw new RecorrenciaError('Este fornecedor já tem repetição ligada.', 'JA_LIGADA')
  if (!(input.valor > 0) || input.dia < 1 || input.dia > 28) throw new RecorrenciaError('Valor e dia (1–28) da repetição.', 'VALOR')
  // ⭐⭐ R177 — a SÉRIE nasce com categoria (a declarada, ou a da regra do fornecedor): toda conta que ela gerar herda
  const categoriaDaSerie = (await categoriaPelaRegra(db, sup.id, input.categoryId)).categoryId
  if (!categoriaDaSerie) throw new RecorrenciaError(fraseDaCategoriaObrigatoria(sup.nomeFantasia ?? sup.razaoSocial), 'CATEGORIA')
  const inicio = new Date(Date.UTC(input.hoje.getUTCFullYear(), input.hoje.getUTCMonth(), input.hoje.getUTCDate()))
  const s = await db.recurringSchedule.create({
    data: {
      companyId: input.companyId, description: `${sup.nomeFantasia ?? sup.razaoSocial}${input.aproximado ? ' (~)' : ''}`,
      type: 'PAYABLE', amount: input.valor, frequency: 'MONTHLY', dayOfMonth: input.dia, startDate: inicio, active: true,
      supplierId: sup.id, categoryId: categoriaDaSerie, createdById: ctx.user.id,
      notes: input.aproximado ? 'valor aproximado (~) — confira quando a conta chegar' : null,
    },
    select: { id: true },
  })
  await logAudit(ctx, { action: 'CREATE', entityType: 'RecurringSchedule', entityId: s.id, metadata: { gesto: 'LIGAR_RECORRENCIA', supplierId: sup.id, valor: input.valor, dia: input.dia, aproximado: input.aproximado } })
  // ⭐ as próximas 3: a janela cobre 3 vencimentos mensais a partir de hoje
  const janela = Math.ceil((Date.UTC(input.hoje.getUTCFullYear(), input.hoje.getUTCMonth() + GERA_PROXIMAS, input.dia) - inicio.getTime()) / 86_400_000)
  const r = await generateRecurringTransactions({ referenceDate: inicio, windowDays: Math.max(1, janela), companyId: input.companyId, scheduleId: s.id })
  void r
  const geradas = await db.transaction.count({ where: { recurringScheduleId: s.id } })
  return { scheduleId: s.id, geradas }
}

/** ⭐ R155② — as LIGADAS (o dono vê o que está ligado e pode desligar) */
export interface RecorrenciaLigada { id: string; fornecedor: string; valor: number; dia: number | null; geradas: number }
export async function recorrenciasLigadas(db: PrismaClient, companyId: string): Promise<RecorrenciaLigada[]> {
  const rs = await db.recurringSchedule.findMany({
    where: { companyId, active: true, type: 'PAYABLE' },
    select: { id: true, description: true, amount: true, dayOfMonth: true, _count: { select: { transactions: true } } },
    orderBy: { createdAt: 'asc' },
  })
  return rs.map((r) => ({ id: r.id, fornecedor: r.description, valor: r.amount, dia: r.dayOfMonth, geradas: r._count.transactions }))
}

/**
 * ⭐ R155② — DESLIGAR existe. Para de gerar as próximas; as que já nasceram FICAM (são contas comuns,
 * editáveis — o passado não se reprocessa). Rastro no AuditLog.
 */
export async function desligarRecorrencia(db: PrismaClient, ctx: AuthContext, input: { companyId: string; scheduleId: string }): Promise<{ desligada: boolean }> {
  const s = await db.recurringSchedule.findFirst({ where: { id: input.scheduleId, companyId: input.companyId }, select: { id: true, active: true, supplierId: true } })
  if (!s) throw new RecorrenciaError('Repetição não encontrada nesta empresa.', 'NAO_ACHOU')
  if (!s.active) return { desligada: false }
  await db.recurringSchedule.update({ where: { id: s.id }, data: { active: false } })
  await logAudit(ctx, { action: 'UPDATE', entityType: 'RecurringSchedule', entityId: s.id, metadata: { gesto: 'DESLIGAR_RECORRENCIA', supplierId: s.supplierId } })
  return { desligada: true }
}
