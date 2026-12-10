/**
 * ⭐⭐⭐ R85/R94 + R119 — A PORTA DO "DAR NOME" NA CONTA ABERTA (uma só, 02/12/2026).
 *
 * Grava a categoria NA CONTA (a pagar, a receber, ou paga "aguardando extrato") com rastro POR
 * CONTA (`fieldsChanged.categoryId` before → after). É o `set_category` que a tela de Contas a
 * Pagar já usava (R94) — agora com dono: a pílula da coluna da resposta (R119, mesa v8) é uma
 * nova CARA desta mesma porta, nunca uma segunda.
 *
 * ⛔ SÓ a categoria muda. Nada de status, vínculo, data ou valor: trocar o NOME nunca mexe no
 * casamento. (⚠️ Por isso NÃO é o `PUT /api/transacoes/[id]`: ele passa pela escada de status, e
 * numa conta ABERTA (`PENDING`) categoria ⇒ `RECONCILED` — a conta sumiria da lista de abertas.)
 * ⛔ Tudo ou nada: conta fora do escopo (outra empresa, já casada, efetivada sem vencimento) recusa
 * o pedido inteiro.
 */
import type { Prisma, PrismaClient } from '@prisma/client'
import type { AuthContext } from '@/lib/auth/rbac'
import { logAudit } from '@/lib/audit'

export class DarNomeError extends Error {
  constructor(message: string, public code: 'CATEGORIA' | 'CONTA_FORA', public status: number) { super(message) }
}

/** de onde veio o gesto (vai pro rastro; o histórico da conta lê `bulkAction`) */
export type ViaDoDarNome = 'contas-a-pagar' | 'mesa'

/** ⭐ o escopo da porta: conta da empresa, aberta (a pagar/a receber) ou paga esperando o extrato */
export function whereContaQueGanhaNome(companyId: string, ids: string[]): Prisma.TransactionWhereInput {
  return {
    id: { in: ids },
    OR: [
      { supplier: { companyId } }, { employee: { companyId } }, { customer: { companyId } },
      { category: { companyId } }, { bankAccount: { companyId } },
    ],
    AND: {
      OR: [
        { lifecycle: { in: ['PAYABLE', 'RECEIVABLE'] } },
        { lifecycle: 'EFFECTED', dueDate: { not: null }, reconciledWithId: null },
      ],
    },
  }
}

export interface NomeDado { contaId: string; antes: string | null }

export async function darNomeAsContas(
  db: PrismaClient,
  ctx: AuthContext,
  input: { companyId: string; ids: string[]; categoryId: string; via: ViaDoDarNome; request?: Request },
): Promise<{ gravadas: NomeDado[]; categoria: { id: string; nome: string } }> {
  const ids = [...new Set(input.ids)]
  const cat = await db.category.findFirst({ where: { id: input.categoryId, companyId: input.companyId }, select: { id: true, name: true } })
  if (!cat) throw new DarNomeError('Categoria não encontrada nesta empresa', 'CATEGORIA', 404)
  const velhas = await db.transaction.findMany({ where: whereContaQueGanhaNome(input.companyId, ids), select: { id: true, categoryId: true } })
  if (velhas.length !== ids.length) {
    throw new DarNomeError(`${ids.length - velhas.length} conta(s) não encontrada(s) nesta empresa ou já fora da lista de abertas — nada foi gravado.`, 'CONTA_FORA', 404)
  }
  await db.$transaction(async (tx) => {
    await tx.transaction.updateMany({ where: { id: { in: velhas.map((v) => v.id) } }, data: { categoryId: cat.id } })
    // ⭐ R94 — rastro POR CONTA (o histórico da linha lê "categoria dada/trocada"); a anterior fica nele
    for (const v of velhas) {
      await logAudit(ctx, {
        action: 'UPDATE', entityType: 'Transaction', entityId: v.id,
        fieldsChanged: { categoryId: { before: v.categoryId, after: cat.id } },
        metadata: input.via === 'mesa' ? { bulkAction: 'set_category', via: 'mesa' } : { bulkAction: 'set_category' },
        request: input.request as never,
      }, tx)
    }
  })
  return { gravadas: velhas.map((v) => ({ contaId: v.id, antes: v.categoryId })), categoria: { id: cat.id, nome: cat.name } }
}

/**
 * ⭐⭐ R157③ (10/12/2026) — DESFAZER o "dar nome" (o VARRER oferece desfazer na cara).
 *
 * ⛔ O "antes" vem do RASTRO (o último `UPDATE` de categoria daquela conta no AuditLog), NUNCA do cliente: o
 * cliente pede "desfaz estas contas", o servidor sabe o que elas eram. E só devolve quem AINDA está com a
 * categoria que aquele gesto deu — se alguém mexeu depois, a conta fica (desfazer não atropela gesto novo).
 * A devolução também deixa rastro (o histórico da linha conta as duas idas).
 */
export async function devolverNome(
  db: PrismaClient,
  ctx: AuthContext,
  input: { companyId: string; ids: string[]; request?: Request },
): Promise<{ devolvidas: NomeDado[]; ficaram: string[] }> {
  const ids = [...new Set(input.ids)]
  const atuais = await db.transaction.findMany({ where: whereContaQueGanhaNome(input.companyId, ids), select: { id: true, categoryId: true } })
  const rastros = await db.auditLog.findMany({
    where: { companyId: input.companyId, entityType: 'Transaction', entityId: { in: atuais.map((a) => a.id) }, action: 'UPDATE', fieldsChanged: { contains: '"categoryId"' } },
    orderBy: { timestamp: 'desc' }, select: { entityId: true, fieldsChanged: true },
  })
  const ultimo = new Map<string, { before: string | null; after: string | null }>()
  for (const r of rastros) {
    if (ultimo.has(r.entityId)) continue
    try {
      const f = JSON.parse(r.fieldsChanged ?? '{}') as { categoryId?: { before: string | null; after: string | null } }
      if (f.categoryId) ultimo.set(r.entityId, f.categoryId)
    } catch { /* rastro torto não devolve nada */ }
  }
  const devolvidas: NomeDado[] = []
  const ficaram: string[] = []
  await db.$transaction(async (tx) => {
    for (const a of atuais) {
      const u = ultimo.get(a.id)
      if (!u || u.after !== a.categoryId) { ficaram.push(a.id); continue }
      await tx.transaction.update({ where: { id: a.id }, data: { categoryId: u.before } })
      await logAudit(ctx, {
        action: 'UPDATE', entityType: 'Transaction', entityId: a.id,
        fieldsChanged: { categoryId: { before: a.categoryId, after: u.before } },
        metadata: { bulkAction: 'set_category', gesto: 'DESFAZER_NOME' }, request: input.request as never,
      }, tx)
      devolvidas.push({ contaId: a.id, antes: a.categoryId })
    }
  })
  for (const id of ids) if (!atuais.some((a) => a.id === id)) ficaram.push(id)
  return { devolvidas, ficaram }
}
