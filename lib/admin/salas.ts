// ⭐⭐ SALAS 1 E 2 — OS NÚMEROS VERDADEIROS E A LISTA-MÃE (Sprint Admin 2, 02/12/2026; lei docs/admin-referencia-v5.html
// P1–P3 · R104). Tudo é CALCULADO DO BANCO nesta leitura — zero número decorativo — e cada número carrega a
// RÉGUA que o produziu (o ⓘ da tela lê `regua`, nunca um texto escrito à parte).
//
// ⛔ ausência ≠ zero: pagante ACTIVE sem preço guardado NÃO entra no MRR como R$ 0 — ele é contado à
// parte (`pagantesSemPreco`) e a tela diz isso. Churn sem base é `null` ("—"), nunca 0%.

import type { Db } from './rastro'
import { computeEffectiveStatus } from '@/lib/subscription/access'
import { PAPEIS_DE_DONO, ehPapelDeDono } from './vinculo' // R164②: a régua do dono mora numa porta só

const DIA = 86_400_000
const r2 = (x: number) => Math.round(x * 100) / 100
const num = (v: { toString(): string } | number | null | undefined) => (v == null ? null : Number(v.toString()))

/** o preço mensal equivalente de um contrato guardado — `null` se não há contrato (ausência ≠ zero) */
export function mensalDoContrato(s: { precoContratado: unknown; cicloContratado: string | null }): number | null {
  const p = num(s.precoContratado as never)
  if (p == null || !s.cicloContratado) return null
  return r2(s.cicloContratado === 'YEARLY' ? p / 12 : p)
}

// ─────────────────────────────────────────────────────────── estado de uma empresa (a régua da lista)

export type EstadoDaEmpresa =
  | 'SUSPENSA'
  | 'GRANTED'
  | 'PAGANTE'
  | 'INADIMPLENTE'
  | 'TRIAL'
  | 'TRIAL_VENCIDO'
  | 'CANCELADA'
  | 'SEM_ASSINATURA'

export function estadoDaAssinatura(
  sub: { status: string; planId: string; trialEndsAt: Date | null } | null,
  suspensaEm: Date | null,
  agora: Date,
): EstadoDaEmpresa {
  if (suspensaEm) return 'SUSPENSA'
  if (!sub) return 'SEM_ASSINATURA'
  const ef = computeEffectiveStatus({ status: sub.status, planId: sub.planId, trialEndsAt: sub.trialEndsAt }, agora)
  switch (ef) {
    case 'GRANTED': return 'GRANTED'
    case 'ACTIVE': return 'PAGANTE'
    case 'PAST_DUE': return 'INADIMPLENTE'
    case 'TRIAL': return 'TRIAL'
    case 'EXPIRED': return 'TRIAL_VENCIDO'
    case 'CANCELED': return 'CANCELADA'
    default: return 'SEM_ASSINATURA'
  }
}

export const REGUA_ESTADO: Record<EstadoDaEmpresa, string> = {
  SUSPENSA: 'suspensa pelo admin — só-leitura (R110)',
  GRANTED: 'cortesia (GRANTED) — sem cobrança',
  PAGANTE: 'assinatura ACTIVE',
  INADIMPLENTE: 'assinatura PAST_DUE — cobrança falhou',
  TRIAL: 'TRIAL com prazo no futuro (ou sem prazo)',
  TRIAL_VENCIDO: 'TRIAL com prazo vencido, ou EXPIRED',
  CANCELADA: 'assinatura CANCELED',
  SEM_ASSINATURA: 'nenhuma assinatura (nem da empresa, nem do dono)',
}

// ─────────────────────────────────────────────────────────── a base (uma leitura, várias salas)

export interface LinhaEmpresa {
  id: string
  nome: string
  cnpj: string
  criadaEm: Date
  estado: EstadoDaEmpresa
  subscriptionId: string | null
  /** a assinatura é dela por `companyId` (true) ou achada pelo dono, histórico (false) */
  assinaturaDireta: boolean
  planId: string | null
  trialEndsAt: Date | null
  usuarios: number
  transacoes: number
  logins30d: number
  ultimaAtividade: Date | null
  /** MRR desta conta: mensal do contrato se PAGANTE; 0 declarado nos demais com assinatura; null se pagante sem preço */
  mrr: number | null
  orfa: boolean
  parada: boolean
  /** pode EXCLUIR: órfã de verdade — 0 usuários, 0 transações, nenhuma assinatura apontando pra ela */
  podeExcluir: boolean
  suspensaMotivo: string | null
}

export interface AssinaturaSemDona {
  id: string
  userId: string
  userNome: string
  userEmail: string
  planId: string
  status: string
  criadaEm: Date
  /** empresas onde o titular é dono/admin — a sugestão de "ligar a" (o admin escolhe; nada liga sozinho) */
  empresasDoTitular: Array<{ id: string; nome: string }>
}

const contaPor = <T extends { companyId: string }>(xs: T[]) => {
  const m = new Map<string, Set<string>>()
  for (const x of xs) {
    const s = m.get(x.companyId) ?? new Set<string>()
    s.add((x as unknown as { userId: string }).userId)
    m.set(x.companyId, s)
  }
  return m
}

export async function lerEmpresas(db: Db, agora: Date = new Date()): Promise<LinhaEmpresa[]> {
  const desde30 = new Date(agora.getTime() - 30 * DIA)
  const [empresas, subs, legado, porPapel, ativ, logins, porConta, porCategoria] = await Promise.all([
    db.company.findMany({
      select: { id: true, name: true, tradeName: true, cnpj: true, createdAt: true, suspensaEm: true, suspensaMotivo: true },
      orderBy: { createdAt: 'asc' },
    }),
    db.subscription.findMany({
      select: {
        id: true, userId: true, companyId: true, planId: true, status: true, trialEndsAt: true,
        precoContratado: true, cicloContratado: true, createdAt: true,
      },
    }),
    db.userCompany.findMany({ select: { userId: true, companyId: true, role: true } }),
    db.userCompanyRole.findMany({ select: { userId: true, companyId: true, role: { select: { name: true } } } }),
    db.auditLog.groupBy({ by: ['companyId'], _max: { timestamp: true } }),
    db.auditLog.groupBy({ by: ['companyId'], where: { action: 'USER_LOGIN', timestamp: { gte: desde30 } }, _count: { _all: true } }),
    db.transaction.groupBy({ by: ['bankAccountId'], _count: { _all: true }, where: { bankAccountId: { not: null } } }),
    db.transaction.groupBy({ by: ['categoryId'], _count: { _all: true }, where: { bankAccountId: null, categoryId: { not: null } } }),
  ])

  // transações por empresa: pela conta bancária (a maioria) ou, sem conta, pela categoria
  const contas = await db.bankAccount.findMany({ select: { id: true, companyId: true } })
  const cats = await db.category.findMany({ select: { id: true, companyId: true } })
  const contaDa = new Map(contas.map((c) => [c.id, c.companyId]))
  const catDa = new Map(cats.map((c) => [c.id, c.companyId]))
  const txPor = new Map<string, number>()
  for (const g of porConta) {
    const c = g.bankAccountId ? contaDa.get(g.bankAccountId) : undefined
    if (c) txPor.set(c, (txPor.get(c) ?? 0) + g._count._all)
  }
  for (const g of porCategoria) {
    const c = g.categoryId ? catDa.get(g.categoryId) : undefined
    if (c) txPor.set(c, (txPor.get(c) ?? 0) + g._count._all)
  }

  const usuariosPor = contaPor([...legado, ...porPapel])
  const donosPor = new Map<string, Set<string>>()
  for (const v of legado) if (ehPapelDeDono(v.role)) donosPor.set(v.companyId, (donosPor.get(v.companyId) ?? new Set()).add(v.userId))
  for (const v of porPapel) if (ehPapelDeDono(v.role.name)) donosPor.set(v.companyId, (donosPor.get(v.companyId) ?? new Set()).add(v.userId))
  const ultimaPor = new Map(ativ.map((a) => [a.companyId, a._max.timestamp]))
  const loginsPor = new Map(logins.map((l) => [l.companyId, l._count._all]))
  const subDaEmpresa = new Map<string, (typeof subs)[number]>()
  for (const s of subs) if (s.companyId && !subDaEmpresa.has(s.companyId)) subDaEmpresa.set(s.companyId, s)
  const subDoUsuario = new Map(subs.map((s) => [s.userId, s]))

  return empresas.map((e) => {
    // a mesma cascata de `assinaturaEfetiva`: a DA EMPRESA; senão a do dono (histórico, companyId vazio)
    let sub = subDaEmpresa.get(e.id) ?? null
    const direta = !!sub
    if (!sub) {
      const donos = [...(donosPor.get(e.id) ?? [])]
      const cand = donos.map((u) => subDoUsuario.get(u)).filter((s): s is NonNullable<typeof s> => !!s && s.companyId === null)
      cand.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
      sub = cand[0] ?? null
    }
    const estado = estadoDaAssinatura(sub, e.suspensaEm, agora)
    const usuarios = usuariosPor.get(e.id)?.size ?? 0
    const transacoes = txPor.get(e.id) ?? 0
    const ultima = ultimaPor.get(e.id) ?? null
    const orfa = usuarios === 0
    const mrr = !sub ? null : estado === 'PAGANTE' ? mensalDoContrato(sub) : 0
    return {
      id: e.id,
      nome: e.tradeName?.trim() || e.name,
      cnpj: e.cnpj,
      criadaEm: e.createdAt,
      estado,
      subscriptionId: sub?.id ?? null,
      assinaturaDireta: direta,
      planId: sub?.planId ?? null,
      trialEndsAt: sub?.trialEndsAt ?? null,
      usuarios,
      transacoes,
      logins30d: loginsPor.get(e.id) ?? 0,
      ultimaAtividade: ultima,
      mrr,
      orfa,
      parada: !orfa && (!ultima || ultima < desde30),
      podeExcluir: orfa && transacoes === 0 && !subs.some((s) => s.companyId === e.id),
      suspensaMotivo: e.suspensaMotivo,
    }
  })
}

export async function lerSemDona(db: Db): Promise<AssinaturaSemDona[]> {
  const subs = await db.subscription.findMany({
    where: { companyId: null },
    select: { id: true, userId: true, planId: true, status: true, createdAt: true, user: { select: { name: true, email: true } } },
    orderBy: { createdAt: 'asc' },
  })
  if (subs.length === 0) return []
  const ids = subs.map((s) => s.userId)
  const [leg, pap] = await Promise.all([
    db.userCompany.findMany({ where: { userId: { in: ids }, role: { in: [...PAPEIS_DE_DONO] } }, select: { userId: true, company: { select: { id: true, name: true } } } }),
    db.userCompanyRole.findMany({ where: { userId: { in: ids }, role: { name: { in: [...PAPEIS_DE_DONO] } } }, select: { userId: true, company: { select: { id: true, name: true } } } }),
  ])
  return subs.map((s) => {
    const emp = new Map<string, string>()
    for (const v of [...leg, ...pap]) if (v.userId === s.userId) emp.set(v.company.id, v.company.name)
    return {
      id: s.id, userId: s.userId, userNome: s.user.name, userEmail: s.user.email, planId: s.planId,
      status: s.status, criadaEm: s.createdAt,
      empresasDoTitular: [...emp].map(([id, nome]) => ({ id, nome })),
    }
  })
}

// ─────────────────────────────────────────────────────────── SALA 1 — VISÃO

export interface Numero<T = number> {
  valor: T
  regua: string
}

export interface Visao {
  mrr: Numero<number>
  pagantes: Numero
  pagantesSemPreco: Numero
  cortesias: Numero
  trialsVivos: Numero
  trialsVencidos: Numero
  inadimplencia: Numero<number>
  inadimplentes: Numero
  churn: Numero<number | null>
  cancelados30d: Numero
  empresas: Numero
  ativas30d: Numero
  paradas: Numero
  orfas: Numero
  semDona: Numero
  webhook: Numero & { porStatus: Record<string, number>; ultimoEm: Date | null }
}

export async function lerVisao(db: Db, agora: Date = new Date()): Promise<Visao> {
  const desde30 = new Date(agora.getTime() - 30 * DIA)
  const [subs, empresas, eventos, ultimoEvento] = await Promise.all([
    db.subscription.findMany({
      select: { status: true, planId: true, trialEndsAt: true, precoContratado: true, cicloContratado: true, canceledAt: true, companyId: true },
    }),
    lerEmpresas(db, agora),
    db.webhookEvent.groupBy({ by: ['status'], _count: { _all: true } }),
    db.webhookEvent.findFirst({ orderBy: { createdAt: 'desc' }, select: { createdAt: true } }),
  ])
  const ef = (s: (typeof subs)[number]) => computeEffectiveStatus({ status: s.status, planId: s.planId, trialEndsAt: s.trialEndsAt }, agora)
  const ativas = subs.filter((s) => ef(s) === 'ACTIVE')
  const comPreco = ativas.map(mensalDoContrato)
  const atraso = subs.filter((s) => ef(s) === 'PAST_DUE')
  const cancel30 = subs.filter((s) => s.status === 'CANCELED' && s.canceledAt && s.canceledAt >= desde30)
  const baseChurn = ativas.length + cancel30.length
  const porStatus = Object.fromEntries(eventos.map((e) => [e.status, e._count._all]))
  const totalEventos = eventos.reduce((a, e) => a + e._count._all, 0)

  return {
    mrr: {
      valor: r2(comPreco.reduce<number>((a, v) => a + (v ?? 0), 0)),
      regua: 'Σ do preço CONTRATADO (anual ÷ 12) das assinaturas ACTIVE. Cortesia, trial e vencida não somam. Desconto registrado entra na FATURA emitida (Sala Cobrança), não aqui. ACTIVE sem preço guardado fica FORA (o aviso ao lado conta quantas).',
    },
    pagantes: { valor: ativas.length, regua: 'assinaturas com status efetivo ACTIVE' },
    pagantesSemPreco: { valor: comPreco.filter((v) => v === null).length, regua: 'ACTIVE sem preço guardado — fora do MRR (ausência ≠ zero)' },
    cortesias: { valor: subs.filter((s) => ef(s) === 'GRANTED').length, regua: 'assinaturas GRANTED (cortesia, sem cobrança)' },
    trialsVivos: { valor: subs.filter((s) => ef(s) === 'TRIAL').length, regua: 'TRIAL com prazo no futuro (ou sem prazo)' },
    trialsVencidos: { valor: subs.filter((s) => ef(s) === 'EXPIRED').length, regua: 'TRIAL com prazo vencido + EXPIRED (o cron grava EXPIRED às 03:15)' },
    inadimplencia: {
      valor: r2(atraso.reduce((a, s) => a + (mensalDoContrato(s) ?? 0), 0)),
      regua: 'Σ do preço contratado mensal das assinaturas PAST_DUE (cobrança falhou)',
    },
    inadimplentes: { valor: atraso.length, regua: 'assinaturas PAST_DUE' },
    churn: {
      valor: baseChurn === 0 ? null : r2((cancel30.length / baseChurn) * 100),
      regua: 'canceladas nos últimos 30 dias ÷ (pagantes de hoje + essas canceladas). Sem base = "—" — nasce com o 1º pagante (nunca 0%).',
    },
    cancelados30d: { valor: cancel30.length, regua: 'CANCELED com canceledAt nos últimos 30 dias' },
    empresas: { valor: empresas.length, regua: 'todas as linhas de empresa no banco' },
    ativas30d: { valor: empresas.filter((e) => !e.orfa && !e.parada).length, regua: 'com usuário e com evento no audit_log da empresa nos últimos 30 dias' },
    paradas: { valor: empresas.filter((e) => e.parada).length, regua: 'com usuário, sem evento no audit_log da empresa há 30 dias' },
    orfas: { valor: empresas.filter((e) => e.orfa).length, regua: 'nenhum usuário vinculado (nem user_companies, nem papel)' },
    semDona: { valor: subs.filter((s) => s.companyId === null).length, regua: 'assinaturas sem companyId (R111: a assinatura é DA EMPRESA)' },
    webhook: {
      valor: totalEventos,
      regua: 'linhas em webhook_events (todo aviso do Asaas que passou pelo token), qualquer status',
      porStatus,
      ultimoEm: ultimoEvento?.createdAt ?? null,
    },
  }
}
