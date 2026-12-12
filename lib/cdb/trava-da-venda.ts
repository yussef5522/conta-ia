// ⛔⛔ R170 ② (11/12/2026) — A TRAVA DA VENDA EM SWEEP, UMA PORTA.
//
// R125 diz: aplicação/resgate automático do CDB NUNCA é venda sem a dupla confirmação
// (`vendaEmSweep: true`, que só a mesa e o PATCH da transação sabem pedir). A decisão em si é
// `sweepComVenda` (lib/cdb/detect.ts); ESTE arquivo é o que as rotas de gravação chamam pra
// aplicar a decisão com o tipo da categoria lido do banco — o PATCH /api/transacoes/[id], o POST
// /api/transacoes e o PATCH /api/transacoes/lote usam a MESMA função (antes, só o PATCH tinha a
// trava, inline; as outras duas portas gravavam venda em sweep sem perguntar).
//
// A 3ª porta (a categorização automática do import OFX) não tem dono pra confirmar nada: lá a
// linha de sweep só se classifica sozinha quando o tipo da categoria é CONHECIDO e não é receita
// — ver `sweepVetaAutoClassificacao` (classify-shared.ts).

import type { PrismaClient } from '@prisma/client'
import { sweepComVenda, sweepDaLinha, TRAVA_DA_VENDA_EM_SWEEP, CODIGO_DA_VENDA_EM_SWEEP } from './detect'

type Db = Pick<PrismaClient, 'category'>

export interface LinhaDoSweep {
  description: string | null | undefined
  type: string | null | undefined
}

export interface ResultadoDaTrava {
  /** alguma linha é sweep e a categoria é de RECEITA (venda em sweep) */
  vendaEmSweep: boolean
  /** corpo do 422 quando a dupla confirmação não veio; null = pode gravar */
  recusa: { erro: string; code: string } | null
}

/** O corpo cru pediu a dupla confirmação? (o schema Zod não carrega o campo — lê do body). */
export function confirmouVendaEmSweep(body: unknown): boolean {
  return (body as { vendaEmSweep?: unknown } | null)?.vendaEmSweep === true
}

/**
 * ⭐ A porta: dada a categoria nova e as linhas que vão recebê-la, diz se é venda em sweep e,
 * sem a confirmação, devolve a recusa (mesmo `erro`/`code` da mesa e do PATCH).
 */
export async function conferirVendaEmSweep(
  db: Db,
  args: { companyId: string; categoryId: string | null | undefined; linhas: LinhaDoSweep[]; confirmado: boolean },
): Promise<ResultadoDaTrava> {
  if (!args.categoryId) return { vendaEmSweep: false, recusa: null }
  // nenhuma linha é sweep → nem consulta o banco
  if (!args.linhas.some((l) => sweepDaLinha(l.description, l.type))) return { vendaEmSweep: false, recusa: null }
  const cat = await db.category.findFirst({ where: { id: args.categoryId, companyId: args.companyId }, select: { type: true } })
  const vendaEmSweep = args.linhas.some((l) => sweepComVenda(l.description, l.type, cat?.type))
  if (vendaEmSweep && !args.confirmado) {
    return { vendaEmSweep, recusa: { erro: TRAVA_DA_VENDA_EM_SWEEP, code: CODIGO_DA_VENDA_EM_SWEEP } }
  }
  return { vendaEmSweep, recusa: null }
}

/**
 * ⛔ A versão SÍNCRONA pra categorização automática (sem dono pra confirmar): a linha de sweep
 * só recebe categoria sozinha quando o tipo é CONHECIDO e não é receita. Tipo desconhecido
 * (resolver ausente ou categoria fora do mapa) → veta: esquecer de passar o resolver deixa a
 * trava MAIS dura, nunca mais frouxa.
 */
export function sweepVetaAutoClassificacao(
  linha: LinhaDoSweep,
  categoryId: string,
  tipoDaCategoria: ((categoryId: string) => string | null | undefined) | undefined,
): boolean {
  if (!sweepDaLinha(linha.description, linha.type)) return false
  const tipo = tipoDaCategoria?.(categoryId)
  if (!tipo) return true
  return sweepComVenda(linha.description, linha.type, tipo)
}

/**
 * O mapa categoryId → type da empresa (TODAS as categorias, ativas ou não — uma regra antiga pode
 * apontar pra categoria desativada). Preview e confirm do import carregam por AQUI, pra o que a
 * prévia mostra ser o que o confirm grava.
 */
export async function carregarTipoPorCategoria(db: Db, companyId: string): Promise<Map<string, string>> {
  const cats = await db.category.findMany({ where: { companyId }, select: { id: true, type: true } })
  return new Map(cats.map((c) => [c.id, c.type as string]))
}
