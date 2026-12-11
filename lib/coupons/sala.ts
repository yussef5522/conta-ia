// ⭐⭐ SALA 8 — CUPONS (Sprint Admin v3, 08/12/2026; lei docs/admin-referencia-v4.html v3, R141).
//
// A leitura e as ações da sala. R95: tudo da tela velha atravessa (lista · busca · filtros · criar · pausar ·
// reativar · desativar · detalhe com resgates) + o que ela não tinha (duração · plano · EDITAR · expirado
// CALCULADO · confirmação inline). Toda ação grava o rastro COUPON_* pela porta `gravarRastro`, com o
// gerenciador, na MESMA transação da mudança (R109). O status mostrado é `statusLido`; o gravado acompanha
// quando o cupom é TOCADO.

import { z } from 'zod'
import type { Db } from '@/lib/admin/rastro'
import { gravarRastro } from '@/lib/admin/rastro'
import { ERRO_MUDOU_NO_MEIO, type Autor, type Resultado } from '@/lib/admin/acoes'
import { COUPON_CODE_REGEX } from './types'
import { statusLido, rotuloDaDuracao, MAX_MESES_DE_DURACAO, carimboDoCupom } from './efeito'
import { formatCouponValue } from './format'

export const ACAO_CUPOM = {
  CRIADO: 'COUPON_CREATED',
  EDITADO: 'COUPON_UPDATED',
  PAUSADO: 'COUPON_PAUSED',
  REATIVADO: 'COUPON_RESUMED',
  DESATIVADO: 'COUPON_DEACTIVATED',
} as const

const recusa = (status: number, erro: string) => ({ ok: false as const, status, erro })
const num = (d: { toString(): string } | number | null) => (d === null ? null : Math.round(Number(d.toString()) * 100) / 100)

/** "n***@gmail.com" — o e-mail inteiro vive na ficha da empresa */
export function mascararEmail(e: string | null | undefined): string {
  if (!e) return '—'
  const [u, d] = e.split('@')
  if (!u || !d) return '***'
  return `${u[0]}***@${d}`
}

/** "189.···" — o 1º bloco do IP basta pra reconhecer; o resto não sai da sala */
export function mascararIp(ip: string | null | undefined): string {
  if (!ip) return '—'
  const p = ip.split(/[.:]/)[0]
  return p ? `${p}.···` : '—'
}

// ─────────────────────────────────────────────────────────────── leitura

export interface ResgateNaSala {
  quando: string
  email: string
  snapshot: string
  ip: string
  usuarioSumiu: boolean
}

export interface EfeitoNaSala {
  assinatura: string
  origemOk: boolean
  fatura: string | null
}

export interface CupomNaSala {
  id: string
  code: string
  description: string | null
  type: string
  valor: string
  value: number
  freeMonths: number | null
  duracao: string
  duracaoMeses: number | null
  rotuloDuracao: string
  planoCodigo: string | null
  plano: string
  uso: string
  currentUses: number
  maxUses: number | null
  maxUsesPerUser: number
  validUntil: string | null
  validFrom: string
  status: string
  statusGravado: string
  criadoEm: string
  resgates: ResgateNaSala[]
  efeitos: EfeitoNaSala[]
}

export interface SalaDeCupons {
  cupons: CupomNaSala[]
  porStatus: Record<string, number>
  porTipo: Record<string, number>
  planos: Array<{ codigo: string; nome: string }>
}

const DIA = (d: Date) => d.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: '2-digit' })
const DIA_HORA = (d: Date) => `${DIA(d)} ${d.toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' })}`

export async function lerSalaDeCupons(db: Db, agora: Date = new Date()): Promise<SalaDeCupons> {
  const [cupons, catalogo] = await Promise.all([
    db.coupon.findMany({
      orderBy: { createdAt: 'desc' },
      take: 500,
      include: {
        redemptions: { orderBy: { redeemedAt: 'desc' }, take: 50, include: { user: { select: { email: true } } } },
      },
    }),
    db.planoCatalogo.findMany({ orderBy: { validFrom: 'desc' }, select: { codigo: true, nome: true } }),
  ])
  const planos: Array<{ codigo: string; nome: string }> = []
  for (const p of catalogo) if (!planos.some((x) => x.codigo === p.codigo)) planos.push(p)
  const nomeDoPlano = (c: string | null) => (c ? planos.find((p) => p.codigo === c)?.nome ?? c : 'todos')

  // o EFEITO de cada resgate: a assinatura que recebeu (e a última fatura dela)
  const subIds = [...new Set(cupons.flatMap((c) => c.redemptions.map((r) => r.subscriptionId)).filter((x): x is string => !!x))]
  const userIdsSemSub = [...new Set(cupons.flatMap((c) => c.redemptions.filter((r) => !r.subscriptionId && r.userId).map((r) => r.userId!)))]
  const subs = await db.subscription.findMany({
    where: { OR: [{ id: { in: subIds } }, { userId: { in: userIdsSemSub } }] },
    select: { id: true, userId: true, status: true, descontoTipo: true, descontoValor: true, descontoAte: true, descontoAncorar: true, mesesGratisAte: true, descontoOrigem: true, descontoPlano: true },
  })
  const faturas = subs.length
    ? await db.faturaPlataforma.findMany({ where: { subscriptionId: { in: subs.map((s) => s.id) } }, orderBy: { periodoInicio: 'desc' }, select: { subscriptionId: true, status: true, valor: true, descontoDescricao: true } })
    : []

  const lidos: CupomNaSala[] = cupons.map((c) => {
    const status = statusLido(c, agora)
    const efeitos: EfeitoNaSala[] = c.redemptions.map((r) => {
      const s = subs.find((x) => (r.subscriptionId ? x.id === r.subscriptionId : x.userId === r.userId))
      if (!s) return { assinatura: 'sem assinatura', origemOk: false, fatura: null }
      const origemOk = s.descontoOrigem === carimboDoCupom(c.code)
      let ben = 'sem desconto do cupom'
      if (origemOk && s.descontoTipo) {
        const v = s.descontoTipo === 'PERCENT' ? `${num(s.descontoValor)}%` : `R$ ${num(s.descontoValor)?.toFixed(2).replace('.', ',')}/mês`
        const ate = s.descontoAncorar ? (s.descontoAncorar === 'PRIMEIRO_CICLO' ? '1º ciclo (conta do 1º pago)' : `${s.descontoAncorar.slice(6)} meses (contam do 1º pago)`) : s.descontoAte ? `até ${DIA(s.descontoAte)}` : 'pra sempre'
        ben = `desconto ${v} · ${ate}`
      } else if (origemOk && s.mesesGratisAte) {
        ben = `meses grátis até ${DIA(s.mesesGratisAte)}`
      }
      const f = faturas.find((x) => x.subscriptionId === s.id)
      const fatura = f ? `${f.status === 'CORTESIA' ? 'CORTESIA ✓' : f.status} · R$ ${num(f.valor)?.toFixed(2).replace('.', ',')}` : null
      return { assinatura: `${s.status} · ${ben}`, origemOk, fatura }
    })
    return {
      id: c.id, code: c.code, description: c.description, type: c.type,
      valor: formatCouponValue(c.type, Number(c.value), c.freeMonths), value: Number(c.value), freeMonths: c.freeMonths,
      duracao: c.duracao, duracaoMeses: c.duracaoMeses, rotuloDuracao: rotuloDaDuracao(c),
      planoCodigo: c.planoCodigo, plano: nomeDoPlano(c.planoCodigo),
      uso: `${c.currentUses}/${c.maxUses ?? '∞'}`, currentUses: c.currentUses, maxUses: c.maxUses, maxUsesPerUser: c.maxUsesPerUser,
      validUntil: c.validUntil ? c.validUntil.toISOString() : null, validFrom: c.validFrom.toISOString(),
      status, statusGravado: c.status, criadoEm: c.createdAt.toISOString(),
      resgates: c.redemptions.map((r) => ({
        quando: DIA_HORA(r.redeemedAt), email: r.user ? mascararEmail(r.user.email) : 'usuário removido',
        snapshot: `${r.codeSnapshot} · ${formatCouponValue(r.typeSnapshot, Number(r.valueSnapshot), null)}`, ip: mascararIp(r.ipAddress), usuarioSumiu: !r.userId,
      })),
      efeitos,
    }
  })
  const porStatus: Record<string, number> = { TODOS: lidos.length, ACTIVE: 0, PAUSED: 0, EXPIRED: 0, EXHAUSTED: 0, DEACTIVATED: 0 }
  const porTipo: Record<string, number> = { TODOS: lidos.length, PERCENTAGE: 0, FIXED_AMOUNT: 0, FREE_MONTHS: 0 }
  for (const c of lidos) {
    porStatus[c.status] = (porStatus[c.status] ?? 0) + 1
    porTipo[c.type] = (porTipo[c.type] ?? 0) + 1
  }
  return { cupons: lidos, porStatus, porTipo, planos }
}

// ─────────────────────────────────────────────────────────────── criar

const codigo = z.string().trim().transform((s) => s.toUpperCase()).refine((s) => COUPON_CODE_REGEX.test(s), { message: 'Código: 4 a 20 letras maiúsculas ou números.' })

export const esquemaCriar = z
  .object({
    code: codigo,
    description: z.string().trim().max(500, 'Descrição: até 500 caracteres.').nullable().optional(),
    type: z.enum(['PERCENTAGE', 'FIXED_AMOUNT', 'FREE_MONTHS']),
    value: z.coerce.number().min(0, 'Valor não pode ser negativo.').default(0),
    freeMonths: z.coerce.number().int().min(1).max(120).nullable().optional(),
    duracao: z.enum(['PRIMEIRO_CICLO', 'MESES', 'PRA_SEMPRE']).default('PRA_SEMPRE'),
    duracaoMeses: z.coerce.number().int().min(1).max(MAX_MESES_DE_DURACAO).nullable().optional(),
    planoCodigo: z.string().trim().min(2).max(40).nullable().optional(),
    validUntil: z.coerce.date().nullable().optional(),
    maxUses: z.coerce.number().int().positive().nullable().optional(),
    maxUsesPerUser: z.coerce.number().int().positive().default(1),
  })
  .superRefine((d, ctx) => {
    if (d.type === 'PERCENTAGE' && !(d.value > 0 && d.value <= 100)) ctx.addIssue({ code: 'custom', path: ['value'], message: 'Porcentagem: maior que 0 e até 100.' })
    if (d.type === 'FIXED_AMOUNT' && !(d.value > 0)) ctx.addIssue({ code: 'custom', path: ['value'], message: 'Valor fixo: maior que zero.' })
    if (d.type === 'FREE_MONTHS' && !d.freeMonths) ctx.addIssue({ code: 'custom', path: ['freeMonths'], message: 'Meses grátis: informe quantos.' })
    if (d.type !== 'FREE_MONTHS' && d.duracao === 'MESES' && !d.duracaoMeses) ctx.addIssue({ code: 'custom', path: ['duracaoMeses'], message: 'Duração em meses: informe quantos (1 a 36).' })
  })
export type CriarCupom = z.infer<typeof esquemaCriar>

async function planoExiste(db: Db, codigo: string): Promise<boolean> {
  return (await db.planoCatalogo.count({ where: { codigo } })) > 0
}

export async function criarCupom(db: Db, autor: Autor, d: CriarCupom, agora: Date = new Date()): Promise<Resultado<{ id: string }>> {
  if (d.validUntil && d.validUntil.getTime() <= agora.getTime()) return recusa(400, 'Válido até: tem de ser uma data futura.')
  if (d.planoCodigo && !(await planoExiste(db, d.planoCodigo))) return recusa(400, 'Plano fora do catálogo.')
  if (await db.coupon.findUnique({ where: { code: d.code }, select: { id: true } })) return recusa(409, `Já existe um cupom ${d.code}.`)
  const meses = d.type === 'FREE_MONTHS'
  const dados = {
    code: d.code, description: d.description || null, type: d.type,
    value: meses ? 0 : d.value, freeMonths: meses ? d.freeMonths! : null,
    // meses grátis já é a própria duração: o desconto em % / R$ é que escolhe 1º ciclo · N meses · pra sempre
    duracao: meses ? 'PRA_SEMPRE' : d.duracao, duracaoMeses: !meses && d.duracao === 'MESES' ? d.duracaoMeses! : null,
    planoCodigo: d.planoCodigo || null,
    validUntil: d.validUntil ?? null, maxUses: d.maxUses ?? null, maxUsesPerUser: d.maxUsesPerUser,
    status: 'ACTIVE', createdById: autor.gerenciadorId,
  }
  const c = await txOuDb(db, async (tx) => {
    const novo = await tx.coupon.create({ data: dados, select: { id: true } })
    await gravarRastro(tx, {
      gerenciadorId: autor.gerenciadorId, acao: ACAO_CUPOM.CRIADO, entidade: { tipo: 'Coupon', id: novo.id },
      metadata: { ...dados, value: dados.value, validUntil: dados.validUntil?.toISOString() ?? null, createdById: undefined, gerenciador: autor.nome },
      origem: autor.origem,
    })
    return novo
  })
  return { ok: true, id: c.id }
}

// ─────────────────────────────────────────────────────────────── editar (o PATCH que existia, agora com botão)

export const esquemaEditar = z
  .object({
    description: z.string().trim().max(500).nullable().optional(),
    validUntil: z.coerce.date().nullable().optional(),
    maxUses: z.coerce.number().int().positive().nullable().optional(),
    maxUsesPerUser: z.coerce.number().int().positive().optional(),
  })
  .strict()
export type EditarCupom = z.infer<typeof esquemaEditar>

export async function editarCupom(db: Db, autor: Autor, id: string, d: EditarCupom, agora: Date = new Date()): Promise<Resultado> {
  const c = await db.coupon.findUnique({ where: { id } })
  if (!c) return recusa(404, 'Cupom não encontrado.')
  if (c.status === 'DEACTIVATED') return recusa(409, 'Cupom desativado não se edita.')
  const muda: Record<string, unknown> = {}
  const de: Record<string, unknown> = {}
  const iso = (x: Date | null) => (x ? x.toISOString() : null)
  if (d.description !== undefined && (d.description || null) !== c.description) { muda.description = d.description || null; de.description = c.description }
  if (d.validUntil !== undefined && iso(d.validUntil) !== iso(c.validUntil)) { muda.validUntil = d.validUntil; de.validUntil = iso(c.validUntil) }
  if (d.maxUses !== undefined && d.maxUses !== c.maxUses) { muda.maxUses = d.maxUses; de.maxUses = c.maxUses }
  if (d.maxUsesPerUser !== undefined && d.maxUsesPerUser !== c.maxUsesPerUser) { muda.maxUsesPerUser = d.maxUsesPerUser; de.maxUsesPerUser = c.maxUsesPerUser }
  if (Object.keys(muda).length === 0) return recusa(400, 'Nada mudou.')
  // o status gravado acompanha o calculado com os valores NOVOS (R141② — "gravado quando tocado")
  const depois = { ...c, ...muda } as typeof c
  const novoStatus = c.status === 'PAUSED' ? 'PAUSED' : statusLido(depois, agora)
  await txOuDb(db, async (tx) => {
    const r = await tx.coupon.updateMany({ where: { id, updatedAt: c.updatedAt }, data: { ...muda, status: novoStatus } })
    if (r.count !== 1) throw new Error(ERRO_MUDOU_NO_MEIO)
    await gravarRastro(tx, {
      gerenciadorId: autor.gerenciadorId, acao: ACAO_CUPOM.EDITADO, entidade: { tipo: 'Coupon', id },
      metadata: { code: c.code, de, para: Object.fromEntries(Object.entries(muda).map(([k, v]) => [k, v instanceof Date ? v.toISOString() : v])), status: { de: c.status, para: novoStatus } },
      origem: autor.origem,
    })
  })
  return { ok: true }
}

// ─────────────────────────────────────────────────────────────── pausar · reativar · desativar

export async function mudarStatusDoCupom(db: Db, autor: Autor, id: string, gesto: 'PAUSAR' | 'REATIVAR' | 'DESATIVAR', agora: Date = new Date()): Promise<Resultado<{ status: string }>> {
  const c = await db.coupon.findUnique({ where: { id } })
  if (!c) return recusa(404, 'Cupom não encontrado.')
  const lido = statusLido(c, agora)
  let para: string
  if (gesto === 'PAUSAR') {
    if (lido !== 'ACTIVE') return recusa(409, `Só cupom ativo pausa (este está ${lido}).`)
    para = 'PAUSED'
  } else if (gesto === 'REATIVAR') {
    if (c.status !== 'PAUSED') return recusa(409, `Só cupom pausado reativa (este está ${lido}).`)
    para = statusLido({ ...c, status: 'ACTIVE' }, agora)
  } else {
    if (c.status === 'DEACTIVATED') return recusa(409, 'Cupom já está desativado.')
    para = 'DEACTIVATED'
  }
  const acao = gesto === 'PAUSAR' ? ACAO_CUPOM.PAUSADO : gesto === 'REATIVAR' ? ACAO_CUPOM.REATIVADO : ACAO_CUPOM.DESATIVADO
  await txOuDb(db, async (tx) => {
    const r = await tx.coupon.updateMany({
      where: { id, status: c.status },
      data: { status: para, ...(para === 'DEACTIVATED' ? { deactivatedAt: agora, deactivatedById: autor.gerenciadorId } : {}) },
    })
    if (r.count !== 1) throw new Error(ERRO_MUDOU_NO_MEIO)
    await gravarRastro(tx, {
      gerenciadorId: autor.gerenciadorId, acao, entidade: { tipo: 'Coupon', id },
      metadata: { code: c.code, de: c.status, lido, para, ...(para === 'DEACTIVATED' ? { resgatesPreservados: c.currentUses } : {}) },
      origem: autor.origem,
    })
  })
  return { ok: true, status: para }
}

async function txOuDb<T>(db: Db, fn: (tx: Db) => Promise<T>): Promise<T> {
  const c = db as { $transaction?: (f: (tx: Db) => Promise<T>) => Promise<T> }
  if (typeof c.$transaction === 'function') return c.$transaction((tx) => fn(tx))
  return fn(db)
}
