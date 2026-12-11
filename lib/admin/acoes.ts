// ⭐⭐ AS AÇÕES DA FICHA E DA LISTA-MÃE (Sprint Admin 2, 02/12/2026; lei docs/admin-referencia-v5.html R107 · R110 · R111).
//
// Uma função por ação, todas com o MESMO contrato:
//   - motivo obrigatório (≥ 5 caracteres) — cortesia/suspensão sem motivo é recusada AQUI, não na tela;
//   - a mudança e o rastro na MESMA transação (`gravarRastro(tx, …)`): ou os dois, ou nenhum — o rastro
//     nasce ANTES de a rota responder (R109);
//   - o WHERE repete o estado lido (ninguém mexeu entre a leitura e a escrita);
//   - ⛔ NENHUMA cobrança: nada aqui chama o Asaas. Desconto e meses grátis ficam GUARDADOS na assinatura;
//     quem os aplica numa fatura é a régua (lib/cobranca/ciclo.ts, na emissão).
//   - quando o acesso muda (cortesia, meses grátis, encerrar trial), o cache do relógio é esquecido: o
//     cliente sente na hora, sem re-login (R111).

import type { Db, OrigemDoPedido } from './rastro'
import { ACAO, gravarRastro } from './rastro'
import { lerCatalogoVigente } from '@/lib/planos/catalogo'
import { valorDoCiclo, type CicloDeCobranca } from '@/lib/planos/vitrine'
import { esquecerCacheDoRelogio } from '@/lib/subscription/relogio'
import { lerEmpresas } from './salas'
import type { PrismaClient } from '@prisma/client'

export interface Autor {
  gerenciadorId: string
  nome: string
  origem: OrigemDoPedido
}

export type Resultado<T = Record<string, unknown>> =
  | ({ ok: true } & T)
  | { ok: false; status: number; erro: string }

const recusa = (status: number, erro: string) => ({ ok: false as const, status, erro })
const motivoValido = (m: string | undefined | null) => (m ?? '').trim().length >= 5
const SEM_MOTIVO = recusa(400, 'Motivo obrigatório (mínimo 5 caracteres) — fica gravado no rastro.')
const MUDOU = 'MUDOU_NO_MEIO'

function somarMeses(d: Date, n: number): Date {
  const r = new Date(d.getTime())
  const dia = r.getUTCDate()
  r.setUTCDate(1)
  r.setUTCMonth(r.getUTCMonth() + n)
  const ultimo = new Date(Date.UTC(r.getUTCFullYear(), r.getUTCMonth() + 1, 0)).getUTCDate()
  r.setUTCDate(Math.min(dia, ultimo))
  return r
}

async function naTransacao<T>(db: Db, fn: (tx: Db) => Promise<T>): Promise<T> {
  // o chamador pode já estar numa transação (teste) — nesse caso usa ela
  const cliente = db as PrismaClient
  if (typeof cliente.$transaction === 'function') return cliente.$transaction((tx) => fn(tx))
  return fn(db)
}

async function lerAssinatura(db: Db, id: string) {
  return db.subscription.findUnique({
    where: { id },
    select: {
      id: true, status: true, planId: true, companyId: true, trialEndsAt: true, mesesGratisAte: true,
      precoContratado: true, cicloContratado: true, gatewaySubscriptionId: true, gatewayCustomerId: true,
      userId: true, createdAt: true,
    },
  })
}

// ─────────────────────────────────────────────── R107 — desconto · meses grátis · trocar plano · encerrar trial

export async function darDesconto(
  db: Db, autor: Autor,
  e: { subscriptionId: string; tipo: 'PERCENT' | 'FIXO'; valor: number; meses: number | null; motivo: string },
  agora: Date = new Date(),
): Promise<Resultado<{ descontoAte: Date | null }>> {
  if (!motivoValido(e.motivo)) return SEM_MOTIVO
  if (!(e.valor > 0) || (e.tipo === 'PERCENT' && e.valor > 100)) return recusa(400, 'Desconto inválido: % entre 0 e 100, ou R$ maior que zero.')
  if (e.meses !== null && !(Number.isInteger(e.meses) && e.meses >= 1 && e.meses <= 36)) return recusa(400, 'Prazo do desconto: de 1 a 36 meses, ou pra sempre.')
  const sub = await lerAssinatura(db, e.subscriptionId)
  if (!sub) return recusa(404, 'Assinatura não encontrada.')
  if (sub.status === 'GRANTED') return recusa(409, 'Cortesia GRANTED já é grátis — desconto não se aplica.')
  const descontoAte = e.meses === null ? null : somarMeses(agora, e.meses)
  await naTransacao(db, async (tx) => {
    await tx.subscription.update({
      where: { id: sub.id },
      // R141 — a cortesia da ficha TOMA o benefício: sai o carimbo/plano/duração pendente de um cupom anterior
      data: { descontoTipo: e.tipo, descontoValor: e.valor, descontoAte, descontoOrigem: null, descontoPlano: null, descontoAncorar: null },
    })
    await gravarRastro(tx, {
      gerenciadorId: autor.gerenciadorId, acao: ACAO.DESCONTO, entidade: { tipo: 'Subscription', id: sub.id },
      metadata: { companyId: sub.companyId, tipo: e.tipo, valor: e.valor, meses: e.meses ?? 'pra sempre', ate: descontoAte?.toISOString() ?? null, motivo: e.motivo.trim(), aplicaNaFatura: 'na próxima emissão' },
      origem: autor.origem,
    })
  })
  return { ok: true, descontoAte }
}

export async function darMesesGratis(
  db: Db, autor: Autor,
  e: { subscriptionId: string; meses: number; motivo: string },
  agora: Date = new Date(),
): Promise<Resultado<{ ate: Date; de: string; para: string }>> {
  if (!motivoValido(e.motivo)) return SEM_MOTIVO
  if (!(Number.isInteger(e.meses) && e.meses >= 1 && e.meses <= 24)) return recusa(400, 'Meses grátis: de 1 a 24.')
  const sub = await lerAssinatura(db, e.subscriptionId)
  if (!sub) return recusa(404, 'Assinatura não encontrada.')
  if (sub.status === 'GRANTED') return recusa(409, 'Já é cortesia GRANTED (grátis pra sempre).')
  if (sub.status === 'CANCELED') return recusa(409, 'Assinatura cancelada — reative por trocar plano/cortesia.')
  // trial (vivo ou vencido): os meses grátis SÃO o acesso — o trial vai até lá; pago: a cobrança pula até lá
  const emTrial = sub.status === 'TRIAL' || sub.status === 'EXPIRED'
  const base = [agora, sub.mesesGratisAte, emTrial ? sub.trialEndsAt : null]
    .filter((d): d is Date => !!d)
    .reduce((a, b) => (b > a ? b : a))
  const ate = somarMeses(base, e.meses)
  const para = emTrial ? 'TRIAL' : sub.status
  await naTransacao(db, async (tx) => {
    const r = await tx.subscription.updateMany({
      where: { id: sub.id, status: sub.status },
      // R141 — meses grátis da ficha valem em QUALQUER plano: o vínculo de plano de um cupom anterior sai junto
      data: { mesesGratisAte: ate, descontoOrigem: null, descontoPlano: null, ...(emTrial ? { status: 'TRIAL', trialEndsAt: ate } : {}) },
    })
    if (r.count !== 1) throw new Error(MUDOU)
    await gravarRastro(tx, {
      gerenciadorId: autor.gerenciadorId, acao: ACAO.MESES_GRATIS, entidade: { tipo: 'Subscription', id: sub.id },
      metadata: { companyId: sub.companyId, meses: e.meses, ate: ate.toISOString(), de: sub.status, para, motivo: e.motivo.trim() },
      origem: autor.origem,
    })
  })
  esquecerCacheDoRelogio()
  return { ok: true, ate, de: sub.status, para }
}

export async function trocarPlano(
  db: Db, autor: Autor,
  e: { subscriptionId: string; planoCodigo: string; motivo: string },
  agora: Date = new Date(),
): Promise<Resultado<{ de: string; para: string; precoNovo: number | null }>> {
  if (!motivoValido(e.motivo)) return SEM_MOTIVO
  const sub = await lerAssinatura(db, e.subscriptionId)
  if (!sub) return recusa(404, 'Assinatura não encontrada.')
  const catalogo = await lerCatalogoVigente(db as PrismaClient, agora)
  const plano = catalogo.find((p) => p.codigo === e.planoCodigo)
  if (!plano) return recusa(400, 'Plano fora do catálogo vigente.')
  if (plano.codigo === sub.planId) return recusa(409, 'A empresa já está neste plano.')
  // contrato pago: o preço novo é o do catálogo DE HOJE no mesmo ciclo (troca = contrato novo; R105).
  // sem contrato (trial/cortesia): só o plano muda — preço continua ausente, não vira zero.
  const ciclo = sub.cicloContratado as CicloDeCobranca | null
  const precoNovo = sub.precoContratado !== null && ciclo ? valorDoCiclo(plano, ciclo) : null
  await naTransacao(db, async (tx) => {
    const r = await tx.subscription.updateMany({
      where: { id: sub.id, planId: sub.planId },
      data: {
        planId: plano.codigo,
        ...(precoNovo !== null ? { precoContratado: precoNovo, planoCatalogoId: plano.versaoId, precoContratadoEm: agora } : {}),
      },
    })
    if (r.count !== 1) throw new Error(MUDOU)
    await gravarRastro(tx, {
      gerenciadorId: autor.gerenciadorId, acao: ACAO.TROCAR_PLANO, entidade: { tipo: 'Subscription', id: sub.id },
      metadata: {
        companyId: sub.companyId, de: sub.planId, para: plano.codigo,
        precoAntes: sub.precoContratado === null ? null : Number(sub.precoContratado.toString()), precoNovo, ciclo,
        motivo: e.motivo.trim(), cobrancaNoGateway: 'não tocada (sprint 3)',
      },
      origem: autor.origem,
    })
  })
  return { ok: true, de: sub.planId, para: plano.codigo, precoNovo }
}

/** "cobrar ou encerrar ⌄" — o ENCERRAR: trial vencido vira CANCELED (decisão do dono, com motivo). */
export async function encerrarTrial(
  db: Db, autor: Autor, e: { subscriptionId: string; motivo: string }, agora: Date = new Date(),
): Promise<Resultado> {
  if (!motivoValido(e.motivo)) return SEM_MOTIVO
  const sub = await lerAssinatura(db, e.subscriptionId)
  if (!sub) return recusa(404, 'Assinatura não encontrada.')
  const vencido = sub.status === 'EXPIRED' || (sub.status === 'TRIAL' && !!sub.trialEndsAt && sub.trialEndsAt <= agora)
  if (!vencido) return recusa(409, 'Só trial VENCIDO se encerra por aqui.')
  await naTransacao(db, async (tx) => {
    const r = await tx.subscription.updateMany({ where: { id: sub.id, status: sub.status }, data: { status: 'CANCELED', canceledAt: agora } })
    if (r.count !== 1) throw new Error(MUDOU)
    await gravarRastro(tx, {
      gerenciadorId: autor.gerenciadorId, acao: ACAO.TRIAL_ENCERRADO, entidade: { tipo: 'Subscription', id: sub.id },
      metadata: { companyId: sub.companyId, de: sub.status, para: 'CANCELED', motivo: e.motivo.trim() },
      origem: autor.origem,
    })
  })
  esquecerCacheDoRelogio()
  return { ok: true }
}

// ─────────────────────────────────────────────── R110 — suspender / reativar (só-leitura, nada se apaga)

export async function suspenderEmpresa(
  db: Db, autor: Autor, e: { companyId: string; motivo: string }, agora: Date = new Date(),
): Promise<Resultado> {
  if (!motivoValido(e.motivo)) return SEM_MOTIVO
  const emp = await db.company.findUnique({ where: { id: e.companyId }, select: { id: true, suspensaEm: true } })
  if (!emp) return recusa(404, 'Empresa não encontrada.')
  if (emp.suspensaEm) return recusa(409, 'Empresa já está suspensa.')
  await naTransacao(db, async (tx) => {
    const r = await tx.company.updateMany({
      where: { id: emp.id, suspensaEm: null },
      data: { suspensaEm: agora, suspensaMotivo: e.motivo.trim(), suspensaPor: autor.gerenciadorId },
    })
    if (r.count !== 1) throw new Error(MUDOU)
    await gravarRastro(tx, {
      gerenciadorId: autor.gerenciadorId, acao: ACAO.SUSPENDER, entidade: { tipo: 'Company', id: emp.id },
      metadata: { modo: 'só-leitura', motivo: e.motivo.trim(), dadosApagados: false },
      origem: autor.origem,
    })
  })
  esquecerCacheDaSuspensao()
  return { ok: true }
}

export async function reativarEmpresa(db: Db, autor: Autor, e: { companyId: string; motivo: string }): Promise<Resultado> {
  if (!motivoValido(e.motivo)) return SEM_MOTIVO
  const emp = await db.company.findUnique({ where: { id: e.companyId }, select: { id: true, suspensaEm: true, suspensaMotivo: true } })
  if (!emp) return recusa(404, 'Empresa não encontrada.')
  if (!emp.suspensaEm) return recusa(409, 'Empresa não está suspensa.')
  await naTransacao(db, async (tx) => {
    const r = await tx.company.updateMany({
      where: { id: emp.id, suspensaEm: { not: null } },
      data: { suspensaEm: null, suspensaMotivo: null, suspensaPor: null },
    })
    if (r.count !== 1) throw new Error(MUDOU)
    await gravarRastro(tx, {
      gerenciadorId: autor.gerenciadorId, acao: ACAO.REATIVAR, entidade: { tipo: 'Company', id: emp.id },
      metadata: { suspensaDesde: emp.suspensaEm!.toISOString(), motivoDaSuspensao: emp.suspensaMotivo, motivo: e.motivo.trim() },
      origem: autor.origem,
    })
  })
  esquecerCacheDaSuspensao()
  return { ok: true }
}

// o proxy guarda "empresa suspensa?" por 30s; a ação do admin esquece na hora (mesmo processo)
import { esquecerCacheDaSuspensao } from './suspensao'

// ─────────────────────────────────────────────── EXCLUIR órfã (dupla confirmação + re-auth; nada de cascata em viva)

/**
 * As conferências BARATAS da exclusão (nome digitado + a trava do dado), sem re-auth. A rota roda isto
 * ANTES de pedir a senha: nome errado ou empresa viva não queimam tentativa do limite de re-auth (3/15min).
 */
export async function conferirExclusao(
  db: Db, e: { companyId: string; nomeDigitado: string; motivo: string },
): Promise<Resultado<{ linha: Awaited<ReturnType<typeof lerEmpresas>>[number] }>> {
  if (!motivoValido(e.motivo)) return SEM_MOTIVO
  const todas = await lerEmpresas(db)
  const linha = todas.find((x) => x.id === e.companyId)
  if (!linha) return recusa(404, 'Empresa não encontrada.')
  const nomeReal = (await db.company.findUnique({ where: { id: e.companyId }, select: { name: true } }))!.name
  // 2ª confirmação: digitar o NOME (o da linha ou a razão social), sem caixa/espaço de diferença
  const norm = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase()
  if (norm(e.nomeDigitado) !== norm(linha.nome) && norm(e.nomeDigitado) !== norm(nomeReal)) {
    return recusa(400, 'O nome digitado não confere — nada foi excluído.')
  }
  // ⛔ a trava é o DADO, não o botão: só sai empresa com 0 usuários, 0 transações e nenhuma assinatura dela
  if (!linha.podeExcluir) {
    return recusa(409, `Empresa VIVA não se exclui por aqui: ${linha.usuarios} usuário(s), ${linha.transacoes} transação(ões)${linha.subscriptionId && linha.assinaturaDireta ? ', 1 assinatura' : ''}.`)
  }
  return { ok: true, linha }
}

export async function excluirEmpresaOrfa(
  db: Db, autor: Autor, e: { companyId: string; nomeDigitado: string; motivo: string },
): Promise<Resultado<{ nome: string }>> {
  const c = await conferirExclusao(db, e)
  if (!c.ok) return c
  const linha = c.linha
  await naTransacao(db, async (tx) => {
    // re-confere DENTRO da transação (alguém pode ter entrado na empresa entre a leitura e aqui)
    const [u1, u2, s] = await Promise.all([
      tx.userCompany.count({ where: { companyId: e.companyId } }),
      tx.userCompanyRole.count({ where: { companyId: e.companyId } }),
      tx.subscription.count({ where: { companyId: e.companyId } }),
    ])
    if (u1 + u2 + s > 0) throw new Error(MUDOU)
    await gravarRastro(tx, {
      gerenciadorId: autor.gerenciadorId, acao: ACAO.EXCLUIR_ORFA, entidade: { tipo: 'Company', id: e.companyId },
      metadata: { nome: linha.nome, cnpj: linha.cnpj, criadaEm: linha.criadaEm.toISOString(), usuarios: 0, transacoes: 0, motivo: e.motivo.trim(), duplaConfirmacao: true, reAuth: true },
      origem: autor.origem,
    })
    await tx.company.delete({ where: { id: e.companyId } })
  })
  return { ok: true, nome: linha.nome }
}

// ─────────────────────────────────────────────── R111 — as assinaturas SEM DONA (ligar ou excluir)

export async function ligarAssinaturaSemDona(
  db: Db, autor: Autor, e: { subscriptionId: string; companyId: string; motivo: string },
): Promise<Resultado> {
  if (!motivoValido(e.motivo)) return SEM_MOTIVO
  const sub = await lerAssinatura(db, e.subscriptionId)
  if (!sub) return recusa(404, 'Assinatura não encontrada.')
  if (sub.companyId) return recusa(409, 'Esta assinatura já tem empresa.')
  const emp = await db.company.findUnique({ where: { id: e.companyId }, select: { id: true, name: true } })
  if (!emp) return recusa(404, 'Empresa não encontrada.')
  const jaTem = await db.subscription.findFirst({ where: { companyId: emp.id }, select: { id: true } })
  if (jaTem) return recusa(409, `A empresa ${emp.name} já tem assinatura (${jaTem.id}) — uma empresa, uma assinatura.`)
  await naTransacao(db, async (tx) => {
    const r = await tx.subscription.updateMany({ where: { id: sub.id, companyId: null }, data: { companyId: emp.id } })
    if (r.count !== 1) throw new Error(MUDOU)
    await gravarRastro(tx, {
      gerenciadorId: autor.gerenciadorId, acao: ACAO.SEM_DONA_LIGADA, entidade: { tipo: 'Subscription', id: sub.id },
      metadata: { companyId: emp.id, empresa: emp.name, status: sub.status, planId: sub.planId, titular: sub.userId, motivo: e.motivo.trim() },
      origem: autor.origem,
    })
  })
  esquecerCacheDoRelogio()
  return { ok: true }
}

export async function excluirAssinaturaSemDona(
  db: Db, autor: Autor, e: { subscriptionId: string; motivo: string },
): Promise<Resultado> {
  if (!motivoValido(e.motivo)) return SEM_MOTIVO
  const sub = await lerAssinatura(db, e.subscriptionId)
  if (!sub) return recusa(404, 'Assinatura não encontrada.')
  if (sub.companyId) return recusa(409, 'Esta assinatura tem empresa — não é sobra.')
  // ⛔ assinatura com contrato no gateway ou pagante NÃO é sobra: excluir apagaria dinheiro de verdade
  if (sub.gatewaySubscriptionId || sub.status === 'ACTIVE' || sub.status === 'PAST_DUE') {
    return recusa(409, 'Assinatura com cobrança viva no gateway (ou pagante) — ligue a uma empresa, não exclua.')
  }
  await naTransacao(db, async (tx) => {
    await gravarRastro(tx, {
      gerenciadorId: autor.gerenciadorId, acao: ACAO.SEM_DONA_EXCLUIDA, entidade: { tipo: 'Subscription', id: sub.id },
      // a FOTO do que saiu fica no rastro (o registro some; a história não)
      metadata: { titular: sub.userId, status: sub.status, planId: sub.planId, trialEndsAt: sub.trialEndsAt?.toISOString() ?? null, criadaEm: sub.createdAt.toISOString(), motivo: e.motivo.trim() },
      origem: autor.origem,
    })
    await tx.webhookEvent.updateMany({ where: { subscriptionId: sub.id }, data: { subscriptionId: null } })
    await tx.subscription.delete({ where: { id: sub.id } })
  })
  esquecerCacheDoRelogio()
  return { ok: true }
}

export const ERRO_MUDOU_NO_MEIO = MUDOU
export { somarMeses }
