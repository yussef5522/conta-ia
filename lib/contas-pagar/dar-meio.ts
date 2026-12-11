/**
 * ⭐⭐ R159 — DAR MEIO: o GESTO do dono que grava o meio planejado (lei `docs/cap-referencia-v1-7.html`).
 *
 * A mesma mecânica do "dar nome" (R85/R157): grava SÓ as contas pedidas, rastro POR CONTA no audit
 * (`fieldsChanged.meioPlanejado {before, after}`), e o DESFAZER devolve o "antes" que o rastro guarda — só se a
 * conta ainda está com o valor que o gesto pôs (ninguém mexeu depois).
 *
 * ⛔ Única porta de ESCRITA do meio fora da criação (o guard prova: `meioPlanejado:` em update só mora aqui).
 * ⛔ Conta paga no CAIXA não recebe meio: lá o meio é FATO (dinheiro ✓, derivado na leitura) — recusa.
 */
import type { Prisma, PrismaClient } from '@prisma/client'
import type { AuthContext } from '@/lib/auth/rbac'
import { logAudit } from '@/lib/audit'
import { ramosDaEmpresaEmContaAPagar } from './list-filters'
import { ehMeio, PAGA_NO_CAIXA, type Meio } from './meio'

export class DarMeioError extends Error {
  constructor(message: string, public code: 'MEIO' | 'CONTA_FORA' | 'FATO', public status: number) { super(message); this.name = 'DarMeioError' }
}

/** as contas a pagar da empresa (abertas ou pagas — a paga por banco segue editável, R159④) */
export function whereContaQueGanhaMeio(companyId: string, ids: string[]): Prisma.TransactionWhereInput {
  return {
    id: { in: ids },
    type: 'DEBIT',
    AND: [
      { OR: ramosDaEmpresaEmContaAPagar(companyId) },
      { OR: [{ lifecycle: 'PAYABLE' }, { lifecycle: 'EFFECTED', dueDate: { not: null } }] },
    ],
  }
}

export interface MeioDado { contaId: string; antes: string | null }

export async function darMeio(
  db: PrismaClient,
  ctx: AuthContext,
  input: { companyId: string; ids: string[]; meio: Meio; request?: Request },
): Promise<{ gravadas: MeioDado[] }> {
  if (!ehMeio(input.meio)) throw new DarMeioError('Meio inválido (boleto, pix, dinheiro ou cartão).', 'MEIO', 422)
  const ids = [...new Set(input.ids)]
  const velhas = await db.transaction.findMany({ where: whereContaQueGanhaMeio(input.companyId, ids), select: { id: true, meioPlanejado: true } })
  if (velhas.length !== ids.length) {
    throw new DarMeioError(`${ids.length - velhas.length} conta(s) não encontrada(s) nesta empresa — nada foi gravado.`, 'CONTA_FORA', 404)
  }
  const noCaixa = await db.transaction.count({ where: { AND: [{ id: { in: ids } }, PAGA_NO_CAIXA] } })
  if (noCaixa > 0) throw new DarMeioError(`${noCaixa} conta(s) paga(s) no caixa: o meio delas é dinheiro (fato) — nada foi gravado.`, 'FATO', 422)
  const mudam = velhas.filter((v) => v.meioPlanejado !== input.meio)
  await db.$transaction(async (tx) => {
    if (mudam.length) await tx.transaction.updateMany({ where: { id: { in: mudam.map((v) => v.id) } }, data: { meioPlanejado: input.meio, meioRegraId: null } })
    for (const v of mudam) {
      await logAudit(ctx, {
        action: 'UPDATE', entityType: 'Transaction', entityId: v.id,
        fieldsChanged: { meioPlanejado: { before: v.meioPlanejado, after: input.meio } },
        metadata: { gesto: 'DAR_MEIO' }, request: input.request as never,
      }, tx)
    }
  })
  return { gravadas: mudam.map((v) => ({ contaId: v.id, antes: v.meioPlanejado })) }
}

export async function devolverMeio(
  db: PrismaClient,
  ctx: AuthContext,
  input: { companyId: string; ids: string[]; request?: Request },
): Promise<{ devolvidas: MeioDado[]; ficaram: string[] }> {
  const ids = [...new Set(input.ids)]
  const atuais = await db.transaction.findMany({ where: whereContaQueGanhaMeio(input.companyId, ids), select: { id: true, meioPlanejado: true } })
  const rastros = await db.auditLog.findMany({
    where: { companyId: input.companyId, entityType: 'Transaction', entityId: { in: atuais.map((a) => a.id) }, action: 'UPDATE', fieldsChanged: { contains: '"meioPlanejado"' } },
    orderBy: { timestamp: 'desc' }, select: { entityId: true, fieldsChanged: true },
  })
  const ultimo = new Map<string, { before: string | null; after: string | null }>()
  for (const r of rastros) {
    if (ultimo.has(r.entityId)) continue
    try {
      const f = JSON.parse(r.fieldsChanged ?? '{}') as { meioPlanejado?: { before: string | null; after: string | null } }
      if (f.meioPlanejado) ultimo.set(r.entityId, f.meioPlanejado)
    } catch { /* rastro torto não devolve nada */ }
  }
  const devolvidas: MeioDado[] = []
  const ficaram: string[] = []
  await db.$transaction(async (tx) => {
    for (const a of atuais) {
      const u = ultimo.get(a.id)
      if (!u || u.after !== a.meioPlanejado) { ficaram.push(a.id); continue }
      await tx.transaction.update({ where: { id: a.id }, data: { meioPlanejado: u.before } })
      await logAudit(ctx, {
        action: 'UPDATE', entityType: 'Transaction', entityId: a.id,
        fieldsChanged: { meioPlanejado: { before: a.meioPlanejado, after: u.before } },
        metadata: { gesto: 'DESFAZER_MEIO' }, request: input.request as never,
      }, tx)
      devolvidas.push({ contaId: a.id, antes: a.meioPlanejado })
    }
  })
  for (const id of ids) if (!atuais.some((a) => a.id === id)) ficaram.push(id)
  return { devolvidas, ficaram }
}
