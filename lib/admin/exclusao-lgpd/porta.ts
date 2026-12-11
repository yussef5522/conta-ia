// ⭐⭐⭐ R163 — A PORTA ÚNICA DA EXCLUSÃO LGPD (Sprint Admin v4, 11/12/2026; lei docs/admin-referencia-v4.html).
//
// UMA porta pros dois caminhos: o machado do admin (Sala 2, só OWNER) e a autoexclusão (DELETE /api/auth/me).
// O mapa (./mapa.ts) diz o destino de CADA tabela; esta porta só EXECUTA o mapa. A ordem do ritual:
//   ① rastro de INTENÇÃO (fora da transação)
//   ② ASAAS PRIMEIRO — cancela a assinatura e apaga o customer remoto; falhou → rastro ABORTADA, nada local muda
//   ③ UMA transação: anonimiza → apaga as soltas (ordem topológica do schema) → empresas → perfis PF órfãos → usuário
//   ④ rastro de CONCLUSÃO (fora da transação — o log nunca mais morre junto com o que apaga)
// ⛔ Nenhum dado pessoal cru no rastro: iniciais + e-mail mascarado.
import { Prisma, type PrismaClient } from '@prisma/client'
import { gravarRastro, type Db, type OrigemDoPedido } from '../rastro'
import { removerClienteNoAsaas, type DepsAsaas, type ResultadoRemoto } from '@/lib/asaas/remover'
import { MAPA_DA_EXCLUSAO, SO_NO_SQL, type Destino } from './mapa'

export const ACAO_LGPD = {
  INICIADA: 'LGPD_EXCLUSAO_INICIADA',
  CONCLUIDA: 'LGPD_EXCLUSAO_CONCLUIDA',
  ABORTADA: 'LGPD_EXCLUSAO_ABORTADA',
} as const

export const ANONIMO_NOME = '[excluído — LGPD]'
export const ANONIMO_EMAIL = '[excluído]'

// ─────────────────────────────────────────────────────────── pequenos ofícios
export function iniciais(nome: string): string {
  return nome.trim().split(/\s+/).filter(Boolean).map((p) => `${p[0]!.toUpperCase()}.`).join(' ') || '—'
}
export function emailMascarado(email: string): string {
  const [u, d] = email.split('@')
  return d ? `${(u ?? '').slice(0, 1)}***@${d}` : '***'
}

/** tabela → nome do model no Prisma (o delegate é o nome com a 1ª letra minúscula) */
const MODEL_DA_TABELA: ReadonlyMap<string, Prisma.DMMF.Model> = new Map(
  Prisma.dmmf.datamodel.models.map((m) => [m.dbName ?? m.name, m]),
)
const TABELA_DO_MODEL: ReadonlyMap<string, string> = new Map(Prisma.dmmf.datamodel.models.map((m) => [m.name, m.dbName ?? m.name]))

function delegate(db: Db, tabela: string): { deleteMany(a: unknown): Promise<{ count: number }>; count(a: unknown): Promise<number> } {
  const m = MODEL_DA_TABELA.get(tabela)
  if (!m) throw new Error(`mapa LGPD: tabela ${tabela} sem model no Prisma`)
  const nome = m.name[0]!.toLowerCase() + m.name.slice(1)
  return (db as unknown as Record<string, never>)[nome]
}

/**
 * As tabelas DELETE (fora as 4 do fim) em ordem SEGURA: quem referencia outra tabela do conjunto com FK que
 * NÃO é Cascade/SetNull é apagada ANTES dela. Calculado do schema — tabela nova entra sozinha na ordem certa.
 */
export function ordemDasSoltas(): string[] {
  const FIM = new Set(['transactions', 'companies', 'personal_profiles', 'users'])
  const conjunto = Object.entries(MAPA_DA_EXCLUSAO)
    .filter(([t, d]) => d.destino === 'DELETE' && !FIM.has(t))
    .map(([t]) => t)
  const dentro = new Set(conjunto)
  // antes[t] = tabelas que precisam sair ANTES de t (as que apontam pra t com FK que trava)
  const antes = new Map<string, Set<string>>(conjunto.map((t) => [t, new Set()]))
  for (const t of conjunto) {
    const m = MODEL_DA_TABELA.get(t)
    if (!m) continue
    for (const f of m.fields) {
      if (f.kind !== 'object' || !f.relationFromFields?.length) continue
      const alvo = TABELA_DO_MODEL.get(f.type)
      if (!alvo || alvo === t || !dentro.has(alvo)) continue
      if (f.relationOnDelete === 'Cascade' || f.relationOnDelete === 'SetNull') continue
      antes.get(alvo)!.add(t)
    }
  }
  const saida: string[] = []
  const feito = new Set<string>()
  const visitar = (t: string, pilha: Set<string>) => {
    if (feito.has(t)) return
    if (pilha.has(t)) throw new Error(`mapa LGPD: ciclo de FK entre as tabelas soltas (${[...pilha, t].join(' → ')})`)
    pilha.add(t)
    for (const a of [...antes.get(t)!].sort()) visitar(a, pilha)
    pilha.delete(t)
    feito.add(t)
    saida.push(t)
  }
  for (const t of [...conjunto].sort()) visitar(t, new Set())
  return saida
}

// ─────────────────────────────────────────────────────────── o ALVO (quem morre, quem fica)
export interface Alvo {
  user: { id: string; name: string; email: string }
  empresasQueMorrem: { id: string; name: string }[]
  empresasQueFicam: { id: string; name: string }[]
  perfisOrfaos: string[]
  assinatura: { id: string; status: string; planId: string; gatewaySubscriptionId: string | null; gatewayCustomerId: string | null } | null
}

export async function resolverAlvo(db: Db, userId: string): Promise<Alvo | null> {
  const user = await db.user.findUnique({ where: { id: userId }, select: { id: true, name: true, email: true } })
  if (!user) return null
  const vinculos = await db.userCompany.findMany({
    where: { userId },
    select: { company: { select: { id: true, name: true, _count: { select: { users: true } } } } },
  })
  const empresasQueMorrem = vinculos.filter((v) => v.company._count.users === 1).map((v) => ({ id: v.company.id, name: v.company.name }))
  const empresasQueFicam = vinculos.filter((v) => v.company._count.users > 1).map((v) => ({ id: v.company.id, name: v.company.name }))
  const perfis = await db.userPersonalProfile.findMany({
    where: { userId },
    select: { profileId: true, profile: { select: { _count: { select: { users: true } } } } },
  })
  const perfisOrfaos = perfis.filter((p) => p.profile._count.users === 1).map((p) => p.profileId)
  const assinatura = await db.subscription.findUnique({
    where: { userId },
    select: { id: true, status: true, planId: true, gatewaySubscriptionId: true, gatewayCustomerId: true },
  })
  return { user, empresasQueMorrem, empresasQueFicam, perfisOrfaos, assinatura }
}

/** os where de cada chave declarada no mapa (OR entre as chaves da mesma tabela) */
function whereDaChave(chave: string, tabela: string, a: Alvo, ctx: { contasDasEmpresas: string[] }): Record<string, unknown> | null {
  const empresas = a.empresasQueMorrem.map((e) => e.id)
  switch (chave) {
    case 'companyId':
      return empresas.length ? { companyId: { in: empresas } } : null
    case 'userId':
    case 'createdById':
    case 'ownerUserId':
      return { [chave]: a.user.id }
    case 'profileId':
      return a.perfisOrfaos.length ? { profileId: { in: a.perfisOrfaos } } : null
    case 'email':
      return { email: a.user.email }
    case 'id':
      if (tabela === 'users') return { id: a.user.id }
      if (tabela === 'companies') return empresas.length ? { id: { in: empresas } } : null
      if (tabela === 'personal_profiles') return a.perfisOrfaos.length ? { id: { in: a.perfisOrfaos } } : null
      throw new Error(`mapa LGPD: chave id sem regra pra ${tabela}`)
    case 'empresaPorRelacao':
      if (!empresas.length) return null
      return {
        bankAccountId: null,
        OR: [
          { businessCreditCard: { companyId: { in: empresas } } },
          ...(ctx.contasDasEmpresas.length ? [{ contaPrevistaId: { in: ctx.contasDasEmpresas } }] : []),
          { category: { companyId: { in: empresas } } },
          { supplier: { companyId: { in: empresas } } },
          { customer: { companyId: { in: empresas } } },
          { employee: { companyId: { in: empresas } } },
          { costCenter: { companyId: { in: empresas } } },
        ],
      }
    default:
      throw new Error(`mapa LGPD: chave desconhecida "${chave}" em ${tabela}`)
  }
}

function whereDaTabela(tabela: string, d: Extract<Destino, { destino: 'DELETE' }>, a: Alvo, ctx: { contasDasEmpresas: string[] }) {
  const partes = d.chaves.map((c) => whereDaChave(c, tabela, a, ctx)).filter((w): w is Record<string, unknown> => w !== null)
  if (!partes.length) return null
  return partes.length === 1 ? partes[0]! : { OR: partes }
}

// ─────────────────────────────────────────────────────────── ① O ESPELHO (contagens vivas, antes do machado)
export interface Espelho {
  usuario: { id: string; iniciais: string; emailMascarado: string }
  morre: {
    empresas: { id: string; name: string }[]
    transacoes: number
    contasBancarias: number
    anexos: number
    perfisPF: number
    transacoesPF: number
    assinatura: { status: string; planId: string; noAsaas: boolean } | null
    sessoesEConvites: number
  }
  fica: {
    empresasCompartilhadas: { id: string; name: string }[]
    faturasDaPlataforma: number
    rastroDoUsuario: number
    webhooksAnonimizados: number
    auditLogAnonimizado: number
    resgatesDeCupomAnonimizados: number
  }
}

async function webhooksDoAlvo(db: Db, a: Alvo): Promise<string[]> {
  const empresas = a.empresasQueMorrem.map((e) => e.id)
  const pagamentos = empresas.length
    ? (await db.faturaPlataforma.findMany({ where: { companyId: { in: empresas }, gatewayPaymentId: { not: null } }, select: { gatewayPaymentId: true } }))
        .map((f) => f.gatewayPaymentId!)
    : []
  const ou: Prisma.WebhookEventWhereInput[] = []
  if (a.assinatura) ou.push({ subscriptionId: a.assinatura.id })
  if (a.assinatura?.gatewaySubscriptionId) ou.push({ payload: { contains: a.assinatura.gatewaySubscriptionId } })
  if (a.assinatura?.gatewayCustomerId) ou.push({ payload: { contains: a.assinatura.gatewayCustomerId } })
  if (pagamentos.length) ou.push({ paymentId: { in: pagamentos } })
  if (!ou.length) return []
  return (await db.webhookEvent.findMany({ where: { OR: ou, NOT: { payload: { startsWith: '{"anonimizado":true' } } }, select: { id: true } })).map((w) => w.id)
}

function whereAuditDasQueFicam(a: Alvo): Prisma.AuditLogWhereInput | null {
  const ficam = a.empresasQueFicam.map((e) => e.id)
  if (!ficam.length) return null
  return { companyId: { in: ficam }, OR: [{ userId: a.user.id }, { userEmail: a.user.email }] }
}

export async function espelhoDaExclusao(db: Db, userId: string): Promise<Espelho | null> {
  const a = await resolverAlvo(db, userId)
  if (!a) return null
  const empresas = a.empresasQueMorrem.map((e) => e.id)
  const contas = empresas.length ? (await db.bankAccount.findMany({ where: { companyId: { in: empresas } }, select: { id: true } })).map((c) => c.id) : []
  const semConta = whereDaChave('empresaPorRelacao', 'transactions', a, { contasDasEmpresas: contas })
  const [comConta, semContaN, anexos, transacoesPF, sessoes, convites, faturas, rastro, resgates] = await Promise.all([
    contas.length ? db.transaction.count({ where: { bankAccountId: { in: contas } } }) : 0,
    semConta ? db.transaction.count({ where: semConta }) : 0,
    empresas.length ? db.anexoDeConta.count({ where: { companyId: { in: empresas } } }) : 0,
    a.perfisOrfaos.length ? db.personalTransaction.count({ where: { profileId: { in: a.perfisOrfaos } } }) : 0,
    db.sessaoEntrarComo.count({ where: { userId } }),
    db.companyInvite.count({ where: { email: a.user.email } }),
    empresas.length ? db.faturaPlataforma.count({ where: { companyId: { in: empresas } } }) : 0,
    db.gerenciadorAuditLog.count({ where: { entityId: userId } }),
    db.couponRedemption.count({ where: { userId } }),
  ])
  const wAudit = whereAuditDasQueFicam(a)
  return {
    usuario: { id: a.user.id, iniciais: iniciais(a.user.name), emailMascarado: emailMascarado(a.user.email) },
    morre: {
      empresas: a.empresasQueMorrem,
      transacoes: comConta + semContaN,
      contasBancarias: contas.length,
      anexos,
      perfisPF: a.perfisOrfaos.length,
      transacoesPF,
      assinatura: a.assinatura
        ? { status: a.assinatura.status, planId: a.assinatura.planId, noAsaas: !!(a.assinatura.gatewayCustomerId || a.assinatura.gatewaySubscriptionId) }
        : null,
      sessoesEConvites: sessoes + convites,
    },
    fica: {
      empresasCompartilhadas: a.empresasQueFicam,
      faturasDaPlataforma: faturas,
      rastroDoUsuario: rastro,
      webhooksAnonimizados: (await webhooksDoAlvo(db, a)).length,
      auditLogAnonimizado: wAudit ? await db.auditLog.count({ where: wAudit }) : 0,
      resgatesDeCupomAnonimizados: resgates,
    },
  }
}

// ─────────────────────────────────────────────────────────── ② + ③ + ④ O RITUAL
export interface QuemExclui {
  tipo: 'ADMIN' | 'AUTOEXCLUSAO'
  gerenciadorId: string | null
  origem?: OrigemDoPedido
}

export type ResultadoDaExclusao =
  | { ok: true; contagens: Record<string, number>; asaas: ResultadoRemoto }
  | { ok: false; status: number; erro: string }

/** o resumo que substitui o payload do webhook: evento · status · valor — nenhum nome, CPF, e-mail */
export function resumoAnonimoDoWebhook(eventType: string, payload: string, agora: Date): string {
  let status: string | null = null
  let valor: number | null = null
  try {
    const p = JSON.parse(payload) as { payment?: { status?: unknown; value?: unknown }; subscription?: { status?: unknown; value?: unknown } }
    const o = p.payment ?? p.subscription
    status = typeof o?.status === 'string' ? o.status : null
    valor = typeof o?.value === 'number' ? o.value : null
  } catch { /* payload ilegível: fica só o evento */ }
  return JSON.stringify({ anonimizado: true, em: agora.toISOString(), evento: eventType, status, valor })
}

async function tabelaExiste(db: Db, tabela: string, sqlite: boolean): Promise<boolean> {
  const r = sqlite
    ? await db.$queryRaw<{ n: number }[]>`SELECT count(*) AS n FROM sqlite_master WHERE type = 'table' AND name = ${tabela}`
    : await db.$queryRaw<{ n: number }[]>`SELECT count(*)::int AS n FROM information_schema.tables WHERE table_schema = current_schema() AND table_name = ${tabela}`
  return Number(r[0]?.n ?? 0) > 0
}

async function apagarConformeOMapa(tx: Db, a: Alvo, sqlite: boolean, agora: Date): Promise<Record<string, number>> {
  const c: Record<string, number> = {}
  const empresas = a.empresasQueMorrem.map((e) => e.id)
  const contas = empresas.length ? (await tx.bankAccount.findMany({ where: { companyId: { in: empresas } }, select: { id: true } })).map((x) => x.id) : []
  const ctx = { contasDasEmpresas: contas }

  // ANONIMIZA (antes de qualquer delete: o webhook perde o elo com a assinatura quando ela morre)
  const webhooks = await webhooksDoAlvo(tx, a)
  for (const id of webhooks) {
    const w = await tx.webhookEvent.findUniqueOrThrow({ where: { id }, select: { eventType: true, payload: true } })
    await tx.webhookEvent.update({ where: { id }, data: { payload: resumoAnonimoDoWebhook(w.eventType, w.payload, agora), errorMessage: null } })
  }
  c.webhook_events_anonimizados = webhooks.length
  const wAudit = whereAuditDasQueFicam(a)
  c.audit_log_anonimizado = wAudit
    ? (await tx.auditLog.updateMany({ where: wAudit, data: { userName: ANONIMO_NOME, userEmail: ANONIMO_EMAIL, ipAddress: null, userAgent: null } })).count
    : 0
  c.coupon_redemptions_anonimizados = (await tx.couponRedemption.updateMany({ where: { userId: a.user.id }, data: { ipAddress: null, userAgent: null } })).count

  // DELETE das soltas, na ordem topológica do schema
  for (const t of ordemDasSoltas()) {
    const d = MAPA_DA_EXCLUSAO[t] as Extract<Destino, { destino: 'DELETE' }>
    if ((SO_NO_SQL as readonly string[]).includes(t)) {
      if (!empresas.length || !(await tabelaExiste(tx, t, sqlite))) continue
      if (d.chaves.length !== 1 || d.chaves[0] !== 'companyId') throw new Error(`mapa LGPD: tabela SQL ${t} só aceita a chave companyId`)
      c[t] = await tx.$executeRaw`DELETE FROM ${Prisma.raw(`"${t}"`)} WHERE "companyId" IN (${Prisma.join(empresas)})`
      continue
    }
    const where = whereDaTabela(t, d, a, ctx)
    if (!where) continue
    const n = (await delegate(tx, t).deleteMany({ where })).count
    if (n) c[t] = n
  }

  // o fim, nesta ordem: transações sem conta → empresas (cascata) → perfis PF órfãos (cascata) → o usuário
  for (const t of ['transactions', 'companies', 'personal_profiles', 'users']) {
    const where = whereDaTabela(t, MAPA_DA_EXCLUSAO[t] as Extract<Destino, { destino: 'DELETE' }>, a, ctx)
    if (!where) continue
    c[t] = (await delegate(tx, t).deleteMany({ where })).count
  }
  return c
}

export async function excluirUsuarioLGPD(
  db: PrismaClient,
  e: { userId: string; quem: QuemExclui; motivo: string; agora?: Date },
  deps: { asaas?: DepsAsaas; removerRemoto?: typeof removerClienteNoAsaas } = {},
): Promise<ResultadoDaExclusao> {
  const agora = e.agora ?? new Date()
  const a = await resolverAlvo(db, e.userId)
  if (!a) return { ok: false, status: 404, erro: 'Usuário não encontrado' }
  const quem = { quem: e.quem.tipo, iniciais: iniciais(a.user.name), email: emailMascarado(a.user.email), motivo: e.motivo.trim() }
  const base = { gerenciadorId: e.quem.gerenciadorId, entidade: { tipo: 'User', id: a.user.id }, origem: e.quem.origem }

  // ① intenção
  await gravarRastro(db, {
    ...base,
    acao: ACAO_LGPD.INICIADA,
    metadata: { ...quem, empresasQueMorrem: a.empresasQueMorrem.length, empresasQueFicam: a.empresasQueFicam.length, perfisPFOrfaos: a.perfisOrfaos.length },
  })

  // ② Asaas primeiro
  const remover = deps.removerRemoto ?? removerClienteNoAsaas
  const remoto = await remover(
    { gatewaySubscriptionId: a.assinatura?.gatewaySubscriptionId ?? null, gatewayCustomerId: a.assinatura?.gatewayCustomerId ?? null },
    deps.asaas,
  )
  if (!remoto.ok) {
    await gravarRastro(db, { ...base, acao: ACAO_LGPD.ABORTADA, metadata: { ...quem, passo: `ASAAS_${remoto.passo}`, erro: remoto.erro } })
    return { ok: false, status: 502, erro: `Exclusão abortada no Asaas (${remoto.passo === 'ASSINATURA' ? 'cancelar a assinatura' : 'apagar o customer'}): ${remoto.erro}. Nada foi apagado aqui.` }
  }

  // ③ a transação
  const sqlite = await db.$queryRawUnsafe('SELECT sqlite_version()').then(() => true, () => false)
  let contagens: Record<string, number>
  try {
    contagens = await db.$transaction((tx) => apagarConformeOMapa(tx, a, sqlite, agora), { timeout: 120_000, maxWait: 10_000 })
  } catch {
    await gravarRastro(db, { ...base, acao: ACAO_LGPD.ABORTADA, metadata: { ...quem, passo: 'BANCO', asaas: remoto } })
    const jaRemoto = remoto.assinatura === 'REMOVIDA' || remoto.customer === 'REMOVIDO'
    return {
      ok: false,
      status: 500,
      erro: `Exclusão abortada no banco — nada local foi apagado.${jaRemoto ? ' O Asaas JÁ foi limpo; repetir é seguro (lá vira "já não existia").' : ''}`,
    }
  }

  // ④ conclusão — FORA da transação
  await gravarRastro(db, { ...base, acao: ACAO_LGPD.CONCLUIDA, metadata: { ...quem, contagens, asaas: remoto } })
  return { ok: true, contagens, asaas: remoto }
}
