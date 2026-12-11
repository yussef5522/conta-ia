// ⭐⭐ SALA 3 — A FICHA DA EMPRESA (Sprint Admin 2, 02/12/2026; lei docs/admin-referencia-v4.html R107 · R108 · R109).
// Uma leitura monta a ficha inteira: assinatura (com o contrato guardado — grandfathering do sprint 1),
// usuários e a LINHA DO TEMPO, lida do rastro REAL (gerenciador_audit_log + webhook_events + as datas de
// nascimento da empresa e da assinatura). Nada aqui é escrito à mão.

import type { Db } from './rastro'
import { ACAO } from './rastro'
import { lerEmpresas, type LinhaEmpresa } from './salas'
import { assinaturaDaEmpresa } from '@/lib/subscription/cortesia'
import { lerCatalogoVigente } from '@/lib/planos/catalogo'
import type { PrismaClient } from '@prisma/client'

export interface EventoDaTimeline {
  em: Date
  titulo: string
  detalhe: string | null
  quem: string | null
  tipo: 'empresa' | 'assinatura' | 'cobranca' | 'socorro' | 'admin' | 'sistema'
}

const ROTULO: Record<string, { titulo: string; tipo: EventoDaTimeline['tipo'] }> = {
  [ACAO.CORTESIA_GRANTED]: { titulo: 'GRANTED concedido (grátis pra sempre)', tipo: 'assinatura' },
  [ACAO.DESCONTO]: { titulo: 'desconto dado', tipo: 'assinatura' },
  [ACAO.MESES_GRATIS]: { titulo: 'meses grátis dados', tipo: 'assinatura' },
  [ACAO.TROCAR_PLANO]: { titulo: 'plano trocado', tipo: 'assinatura' },
  [ACAO.TRIAL_ENCERRADO]: { titulo: 'trial vencido encerrado', tipo: 'assinatura' },
  SUBSCRIPTION_TRIAL_EXPIRADO: { titulo: 'trial venceu → EXPIRED (cron)', tipo: 'sistema' },
  BACKFILL_SUBSCRIPTION_GRANTED: { titulo: 'GRANTED por backfill', tipo: 'sistema' },
  [ACAO.SUSPENDER]: { titulo: 'empresa SUSPENSA (só-leitura)', tipo: 'admin' },
  [ACAO.REATIVAR]: { titulo: 'empresa reativada', tipo: 'admin' },
  [ACAO.SEM_DONA_LIGADA]: { titulo: 'assinatura sem dona ligada a esta empresa', tipo: 'admin' },
  [ACAO.IMPERSONATE_INICIO]: { titulo: 'ENTRAR COMO aberto', tipo: 'socorro' },
  [ACAO.IMPERSONATE_FIM]: { titulo: 'ENTRAR COMO encerrado', tipo: 'socorro' },
  [ACAO.RESET_USO_UNICO]: { titulo: 'senha resetada (uso único)', tipo: 'socorro' },
  [ACAO.TROCAR_EMAIL]: { titulo: 'email trocado', tipo: 'socorro' },
  [ACAO.ENCERRAR_SESSOES]: { titulo: 'sessões encerradas', tipo: 'socorro' },
  [ACAO.ACESSO_NEGADO]: { titulo: 'acesso ao admin NEGADO', tipo: 'admin' },
  EMPRESA_SELECAO_RECUSADA: { titulo: 'seleção de empresa recusada (sem vínculo)', tipo: 'sistema' },
}

function detalheDe(acao: string, m: Record<string, unknown>): string | null {
  const partes: string[] = []
  if (acao === ACAO.IMPERSONATE_INICIO && m.alvo) partes.push(`como ${m.alvo} · ${m.duracaoMin} min`)
  if (acao === ACAO.IMPERSONATE_FIM && typeof m.duracaoSeg === 'number') partes.push(`durou ${Math.round(m.duracaoSeg / 60)} min · ${m.motivoFim}`)
  if (m.de !== undefined && m.para !== undefined) partes.push(`${m.de} → ${m.para}`)
  if (acao === ACAO.DESCONTO) partes.push(`${m.tipo === 'PERCENT' ? `${m.valor}%` : `R$ ${m.valor}/mês`} · ${m.meses === 'pra sempre' ? 'pra sempre' : `${m.meses} meses`}`)
  if (acao === ACAO.MESES_GRATIS) partes.push(`${m.meses} mês(es)`)
  if (m.motivo) partes.push(`motivo: "${m.motivo}"`)
  if (m.identidadeConferida) partes.push(`identidade: "${m.identidadeConferida}"`)
  return partes.length ? partes.join(' · ') : null
}

export async function lerTimeline(db: Db, companyId: string, subscriptionId: string | null, userIds: string[]): Promise<EventoDaTimeline[]> {
  const emp = await db.company.findUnique({ where: { id: companyId }, select: { createdAt: true } })
  if (!emp) return []
  const sub = subscriptionId
    ? await db.subscription.findUnique({ where: { id: subscriptionId }, select: { createdAt: true, planId: true, trialEndsAt: true } })
    : null
  const ou = [
    { entityType: 'Company', entityId: companyId },
    ...(subscriptionId ? [{ entityType: 'Subscription', entityId: subscriptionId }] : []),
    ...(userIds.length ? [{ entityType: 'User', entityId: { in: userIds } }] : []),
  ]
  const [rastro, eventos] = await Promise.all([
    db.gerenciadorAuditLog.findMany({
      where: { OR: ou },
      orderBy: { createdAt: 'desc' },
      take: 200,
      select: { action: true, metadata: true, createdAt: true, gerenciador: { select: { name: true } } },
    }),
    subscriptionId
      ? db.webhookEvent.findMany({ where: { subscriptionId }, orderBy: { createdAt: 'desc' }, take: 100, select: { eventType: true, status: true, createdAt: true } })
      : Promise.resolve([]),
  ])
  const out: EventoDaTimeline[] = [{ em: emp.createdAt, titulo: 'empresa criada', detalhe: null, quem: null, tipo: 'empresa' }]
  if (sub) {
    out.push({
      em: sub.createdAt, titulo: 'assinatura criada', tipo: 'assinatura', quem: null,
      detalhe: `plano ${sub.planId}${sub.trialEndsAt ? ` · trial até ${sub.trialEndsAt.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })}` : ''}`,
    })
  }
  for (const r of rastro) {
    let m: Record<string, unknown> = {}
    try { m = r.metadata ? JSON.parse(r.metadata) : {} } catch { m = {} }
    const rot = ROTULO[r.action] ?? { titulo: r.action, tipo: 'admin' as const }
    out.push({ em: r.createdAt, titulo: rot.titulo, detalhe: detalheDe(r.action, m), quem: r.gerenciador?.name ?? (typeof m.quem === 'string' ? `${m.quem} (fora do painel)` : 'sistema'), tipo: rot.tipo })
  }
  for (const w of eventos) out.push({ em: w.createdAt, titulo: `cobrança: ${w.eventType}`, detalhe: w.status, quem: 'Asaas (webhook)', tipo: 'cobranca' })
  return out.sort((a, b) => b.em.getTime() - a.em.getTime())
}

export interface UsuarioDaFicha {
  id: string
  nome: string
  email: string
  papel: string
  ehAparelho: boolean
  ultimoLogin: Date | null
  trocaDeSenhaPendente: boolean
  entrarComoAberto: { sessaoId: string; expiraEm: Date } | null
}

export interface Ficha {
  linha: LinhaEmpresa
  razaoSocial: string
  regime: string
  assinatura: null | {
    id: string; status: string; planId: string; trialEndsAt: Date | null
    precoContratado: number | null; cicloContratado: string | null; precoContratadoEm: Date | null
    descontoTipo: string | null; descontoValor: number | null; descontoAte: Date | null
    mesesGratisAte: Date | null; companyIdDireto: boolean
    /** R141 — o benefício que veio de cupom: carimbo, plano e duração ainda sem data */
    descontoOrigem: string | null; descontoPlano: string | null; descontoAncorar: string | null
  }
  cortesia: null | { quem: string; em: Date; motivo: string | null }
  usuarios: UsuarioDaFicha[]
  timeline: EventoDaTimeline[]
  planos: Array<{ codigo: string; nome: string; precoMensal: number }>
  suspensa: null | { em: Date; motivo: string | null }
}

export async function lerFicha(db: Db, companyId: string, agora: Date = new Date()): Promise<Ficha | null> {
  const emp = await db.company.findUnique({ where: { id: companyId }, select: { name: true, taxRegime: true, suspensaEm: true, suspensaMotivo: true } })
  if (!emp) return null
  const linha = (await lerEmpresas(db, agora)).find((l) => l.id === companyId)!
  const sub = await assinaturaDaEmpresa(db as PrismaClient, companyId)

  const [leg, pap] = await Promise.all([
    db.userCompany.findMany({ where: { companyId }, select: { role: true, user: { select: { id: true, name: true, email: true, mustChangePassword: true } } } }),
    db.userCompanyRole.findMany({ where: { companyId }, select: { ehAparelho: true, role: { select: { name: true } }, user: { select: { id: true, name: true, email: true, mustChangePassword: true } } } }),
  ])
  const porId = new Map<string, UsuarioDaFicha>()
  for (const p of pap) porId.set(p.user.id, { id: p.user.id, nome: p.user.name, email: p.user.email, papel: p.role.name, ehAparelho: p.ehAparelho, ultimoLogin: null, trocaDeSenhaPendente: p.user.mustChangePassword, entrarComoAberto: null })
  for (const l of leg) if (!porId.has(l.user.id)) porId.set(l.user.id, { id: l.user.id, nome: l.user.name, email: l.user.email, papel: l.role, ehAparelho: false, ultimoLogin: null, trocaDeSenhaPendente: l.user.mustChangePassword, entrarComoAberto: null })
  const ids = [...porId.keys()]
  if (ids.length) {
    const [logins, abertas] = await Promise.all([
      db.auditLog.groupBy({ by: ['userId'], where: { companyId, action: 'USER_LOGIN', userId: { in: ids } }, _max: { timestamp: true } }),
      db.sessaoEntrarComo.findMany({ where: { userId: { in: ids }, companyId, encerradaEm: null, expiraEm: { gt: agora } }, select: { id: true, userId: true, expiraEm: true } }),
    ])
    for (const l of logins) if (l.userId && porId.has(l.userId)) porId.get(l.userId)!.ultimoLogin = l._max.timestamp
    for (const a of abertas) porId.get(a.userId)!.entrarComoAberto = { sessaoId: a.id, expiraEm: a.expiraEm }
  }

  let cortesia: Ficha['cortesia'] = null
  if (sub?.status === 'GRANTED') {
    const r = await db.gerenciadorAuditLog.findFirst({
      where: { action: ACAO.CORTESIA_GRANTED, entityType: 'Subscription', entityId: sub.id },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true, metadata: true, gerenciador: { select: { name: true } } },
    })
    if (r) {
      let m: Record<string, unknown> = {}
      try { m = r.metadata ? JSON.parse(r.metadata) : {} } catch { m = {} }
      cortesia = { quem: r.gerenciador?.name ?? String(m.quem ?? 'sistema'), em: r.createdAt, motivo: typeof m.motivo === 'string' ? m.motivo : null }
    }
  }

  const n = (v: { toString(): string } | null) => (v === null ? null : Number(v.toString()))
  const catalogo = await lerCatalogoVigente(db as PrismaClient, agora)
  return {
    linha,
    razaoSocial: emp.name,
    regime: emp.taxRegime,
    assinatura: sub && {
      id: sub.id, status: sub.status, planId: sub.planId, trialEndsAt: sub.trialEndsAt,
      precoContratado: n(sub.precoContratado), cicloContratado: sub.cicloContratado, precoContratadoEm: sub.precoContratadoEm,
      descontoTipo: sub.descontoTipo, descontoValor: n(sub.descontoValor), descontoAte: sub.descontoAte,
      mesesGratisAte: sub.mesesGratisAte, companyIdDireto: sub.companyId === companyId,
      descontoOrigem: sub.descontoOrigem, descontoPlano: sub.descontoPlano, descontoAncorar: sub.descontoAncorar,
    },
    cortesia,
    usuarios: [...porId.values()].sort((a, b) => a.nome.localeCompare(b.nome)),
    timeline: await lerTimeline(db, companyId, sub?.id ?? null, ids),
    planos: catalogo.map((p) => ({ codigo: p.codigo, nome: p.nome, precoMensal: p.precoMensal })),
    suspensa: emp.suspensaEm ? { em: emp.suspensaEm, motivo: emp.suspensaMotivo } : null,
  }
}
