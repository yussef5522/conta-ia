/**
 * ⭐ R71/R75 — RESOLVER UM ITEM DA FILA DO FLUXO (28/11/2026). Só escreve o que o dono clicou.
 * Cada ação vai pela porta dona dela (ver a rota `fluxo-caixa/fila`).
 */
import type { NextRequest } from 'next/server'
import type { PrismaClient } from '@prisma/client'
import type { AuthContext } from '@/lib/auth/rbac'
import { classifyWithLearning } from '@/lib/ai-categorizer/apply'
import { isCategoryLearnable } from '@/lib/ai-categorizer/is-learnable'
import { marcarAguardandoPar } from '@/lib/transfers/aguardando-par'
import { TIPO_CONTA_DESCRICAO, padraoContaDescricao } from './fila'
import { sweepComVenda, TRAVA_DA_VENDA_EM_SWEEP, CODIGO_DA_VENDA_EM_SWEEP } from '@/lib/cdb/detect'

export type RespostaDaFila =
  | { acao: 'CATEGORIA'; txIds: string[]; categoryId: string }
  | { acao: 'TRANSFERENCIA_MINHA'; txIds: string[] }
  | { acao: 'RENOVACAO'; creditoId: string; debitoId: string; destino: 'DIVIDA_NOVA' | 'JUROS_TARIFA' | 'OUTRA'; texto?: string }

export class FilaDoFluxoError extends Error {
  status = 422
  constructor(public code: string, msg: string) { super(msg) }
}

export async function resolverDaFila(
  db: PrismaClient,
  ctx: AuthContext,
  r: RespostaDaFila,
  request?: NextRequest,
): Promise<{ ok: true; resolvidas: number; regrasAprendidas: number }> {
  const companyId = ctx.company?.id
  if (!companyId) throw new FilaDoFluxoError('SEM_EMPRESA', 'Contexto de empresa requerido')

  if (r.acao === 'RENOVACAO') {
    const [c, d] = await Promise.all([
      db.transaction.findFirst({ where: { id: r.creditoId, bankAccount: { companyId } }, select: { amount: true } }),
      db.transaction.findFirst({ where: { id: r.debitoId, bankAccount: { companyId } }, select: { amount: true } }),
    ])
    if (!c || !d) throw new FilaDoFluxoError('PAR_NAO_ACHADO', 'As duas pontas da renovação não estão nesta empresa')
    const diferenca = Math.round((Math.abs(c.amount) - Math.abs(d.amount)) * 100) / 100
    await db.fluxoRenovacaoDestino.upsert({
      where: { companyId_creditoId_debitoId: { companyId, creditoId: r.creditoId, debitoId: r.debitoId } },
      create: { companyId, creditoId: r.creditoId, debitoId: r.debitoId, diferenca, destino: r.destino, texto: r.texto ?? null, decididoPorId: ctx.user.id },
      update: { destino: r.destino, texto: r.texto ?? null, decididoPorId: ctx.user.id, decididoEm: new Date() },
    })
    return { ok: true, resolvidas: 1, regrasAprendidas: 0 }
  }

  const txs = await db.transaction.findMany({
    where: { id: { in: r.txIds }, bankAccount: { companyId } },
    select: { id: true, type: true, description: true, bankAccountId: true, transferGroupId: true },
  })
  if (txs.length !== r.txIds.length) throw new FilaDoFluxoError('TX_FORA_DA_EMPRESA', 'Lançamento não encontrado nesta empresa')

  if (r.acao === 'TRANSFERENCIA_MINHA') {
    let n = 0
    for (const t of txs) if ((await marcarAguardandoPar(db, t)) === 'applied') n++
    return { ok: true, resolvidas: n, regrasAprendidas: 0 }
  }

  // CATEGORIA — a porta do "classificar com aprendizado", uma linha por vez
  /**
   * ⛔⛔ R125 (v11) — O SWEEP NUNCA É VENDA, em NENHUMA porta. A fila não tem a dupla confirmação da mesa,
   * então aqui a venda em linha de CDB automático é RECUSADA (a mesa é onde o dono pode dizer "sim, é venda").
   */
  const tipoDoGesto = (await db.category.findFirst({ where: { id: r.categoryId, companyId }, select: { type: true } }))?.type ?? null
  if (txs.some((t) => sweepComVenda(t.description, t.type, tipoDoGesto))) {
    throw new FilaDoFluxoError(CODIGO_DA_VENDA_EM_SWEEP, `${TRAVA_DA_VENDA_EM_SWEEP} Esta linha é aplicação/resgate automático do CDB — confirme na Conciliação.`)
  }
  for (const t of txs) {
    await classifyWithLearning({ transactionId: t.id, categoryId: r.categoryId, learnPattern: true, applyToSimilar: false }, ctx, request)
  }
  // ⭐ confirmada vira regra: banco + descrição (o palpite da próxima vez, nesta conta)
  let regras = 0
  if (await isCategoryLearnable(db, r.categoryId)) {
    // ⛔⛔ R125 ② (v11) — o sweep do CDB confirmado como venda NUNCA vira regra (a mesma pergunta da mesa)
    const padroes = new Set(txs.filter((t) => t.bankAccountId && !sweepComVenda(t.description, t.type, tipoDoGesto)).map((t) => padraoContaDescricao(t.bankAccountId!, t.description)))
    for (const padrao of padroes) {
      await db.aiLearningRule.upsert({
        where: { companyId_tipoMatch_padrao: { companyId, tipoMatch: TIPO_CONTA_DESCRICAO, padrao } },
        create: { companyId, tipoMatch: TIPO_CONTA_DESCRICAO, padrao, categoryId: r.categoryId, fonte: 'FLUXO_FILA', confianca: 1.0 },
        update: { categoryId: r.categoryId, isActive: true, vezesAplicada: { increment: 1 } },
      })
      regras++
    }
  }
  return { ok: true, resolvidas: txs.length, regrasAprendidas: regras }
}
