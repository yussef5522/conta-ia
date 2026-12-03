/**
 * ⭐⭐ v11 R127 · 3.4 — O /cdb-reclass PELA PORTA ÚNICA (03/12/2026).
 *
 * Cada linha vai pela MESMA sequência da rota `/api/conciliacao/resolver`: `comAntesDoGesto` (a categoria de
 * ANTES no rastro — o desfazer da vista devolve a ela) → `resolverLinha` (gesto CATEGORIA). ⛔ Nada aqui
 * escreve em `transaction` direto: o que muda na linha é o que o resolver muda.
 *
 * Mora na lib (e não na rota) pra prova de equivalência rodar contra o banco de teste sem JWT.
 */
import type { PrismaClient } from '@prisma/client'
import type { AuthContext } from '@/lib/auth/rbac'
import { comAntesDoGesto } from '@/lib/conciliacao/antes-do-gesto'
import { resolverLinha, ResolverError } from '@/lib/conciliacao/resolver-linha'

export async function reclassificarCdb(
  db: PrismaClient, ctx: AuthContext, empresaId: string,
  assignments: ReadonlyArray<{ txId: string; categoryId: string }>,
  categoriasValidas: ReadonlySet<string>,
): Promise<{ written: number; skipped: number; recusas: { txId: string; erro: string }[] }> {
  const ids = assignments.map((a) => a.txId)
  // Só tx EFFECTED desta empresa (multi-tenant) — a mesma régua do antigo
  const existentes = new Set((await db.transaction.findMany({
    where: { id: { in: ids }, bankAccount: { companyId: empresaId }, lifecycle: 'EFFECTED' },
    select: { id: true },
  })).map((e) => e.id))

  let written = 0, skipped = 0
  const recusas: { txId: string; erro: string }[] = []
  for (const a of assignments) {
    if (!existentes.has(a.txId) || !categoriasValidas.has(a.categoryId)) { skipped++; continue }
    try {
      await comAntesDoGesto(db, ctx, { companyId: empresaId, txId: a.txId, acao: 'CATEGORIA' },
        () => resolverLinha({ companyId: empresaId, txId: a.txId, acao: 'CATEGORIA', categoryId: a.categoryId, userId: ctx.user?.id, authCtx: ctx }, db))
      written++
    } catch (e) {
      // a recusa do resolver (ex.: a trava da venda em sweep) NÃO derruba as outras — vira contagem com motivo
      if (e instanceof ResolverError) { skipped++; recusas.push({ txId: a.txId, erro: e.message }); continue }
      throw e
    }
  }
  return { written, skipped, recusas }
}
