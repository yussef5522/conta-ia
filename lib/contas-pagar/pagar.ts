/**
 * ⭐⭐⭐ R90 — PAGAR TEM UM EFEITO SÓ (30/11/2026, lei `docs/contas-referencia.html`).
 *
 * **O defeito (dossiê de 30/11):** três portas faziam "pagar" de três jeitos —
 *   · "Marcar como paga" (uma) gravava `paymentDate` e DEIXAVA `lifecycle = PAYABLE`: a conta sumia
 *     do DRE realizado (que só lê EFFECTED) — o 79º "sem vínculo" do card (651,00) é esse;
 *   · o LOTE virava EFFECTED (o certo) mas aceitava sem conta de saída (o DRE realizado lê por
 *     `bankAccount.companyId` → sem conta, a despesa também some);
 *   · "Efetivar com banco" marcava RECONCILED sem linha do extrato → TRANCADA: a mesa nunca mais
 *     oferecia o par quando o extrato chegasse, e não havia desfazer.
 *
 * ⭐ Agora é UMA porta (`pagarContas`): conta paga = EFFECTED + data + CONTA DE SAÍDA (obrigatória —
 * é ela que põe a despesa no DRE realizado e o dinheiro no saldo certo).
 *   · saída por BANCO → status PENDING = "paga — aguardando extrato": CASÁVEL (o reconcile ORPHAN
 *     já sabe casar EFFECTED MANUAL/ESTOQUE_NF/IMPORT_EXCEL com a linha que chegar) e com desfazer;
 *   · saída pelo CAIXA/cofre ("paguei por fora") → RECONCILED: dinheiro físico não tem extrato.
 * ⛔ O passado não se reprocessa: esta porta só muda o ESTADO da conta; nunca recria lançamento.
 */
import type { Prisma, PrismaClient } from '@prisma/client'
import type { AuthContext } from '@/lib/auth/rbac'
import { logAudit } from '@/lib/audit'
import { reAncorarContas } from '@/lib/balance/recalcular'

type Db = PrismaClient

export class PagarError extends Error {
  constructor(message: string, public code: string, public status = 422) { super(message); this.name = 'PagarError' }
}

/** as origens de conta que podem estar pagas SEM linha de banco (o órfão que o reconcile casa) */
export const ORIGENS_DE_CONTA = ['MANUAL', 'ESTOQUE_NF', 'IMPORT_EXCEL'] as const

export type Via = 'individual' | 'lote' | 'efetivar' | 'por-fora' | 'ja-paguei'

/** ⭐ o status de quem acabou de pagar: banco espera o extrato (casável); caixa/cofre está pronto */
export function statusAoPagar(accountType: string | null | undefined): 'PENDING' | 'RECONCILED' {
  return accountType === 'CASH' ? 'RECONCILED' : 'PENDING'
}

export type EstadoDoPagamento = 'ABERTA' | 'CONCILIADA' | 'AGUARDANDO_EXTRATO' | 'PAGA_NO_CAIXA' | 'SEM_CONTA_DE_SAIDA'

/** ⭐ o estado que a tela e o hero leem (um dono só) */
export function estadoDoPagamento(t: {
  lifecycle: string; status: string; paymentDate: Date | string | null; reconciledWithId: string | null
  bankAccountId: string | null; accountType?: string | null
}): EstadoDoPagamento {
  if (t.lifecycle === 'PAYABLE' && !t.paymentDate) return 'ABERTA'
  if (t.reconciledWithId) return 'CONCILIADA'
  if (!t.bankAccountId) return 'SEM_CONTA_DE_SAIDA'
  if (t.accountType === 'CASH') return 'PAGA_NO_CAIXA'
  return t.status === 'PENDING' ? 'AGUARDANDO_EXTRATO' : 'CONCILIADA'
}

/** ⭐ o WHERE da conta paga que a mesa ainda pode casar (a "aguardando extrato") */
export const WHERE_PAGA_CASAVEL: Prisma.TransactionWhereInput = {
  lifecycle: 'EFFECTED', status: 'PENDING', type: 'DEBIT',
  origin: { in: [...ORIGENS_DE_CONTA] }, dueDate: { not: null }, paymentDate: { not: null },
  reconciledWithId: null, reconciledFrom: { none: {} },
  bankAccount: { accountType: { not: 'CASH' } },
}

/** a empresa de uma conta (Transaction não tem companyId: resolve pelas relações) */
const DA_EMPRESA = (companyId: string): Prisma.TransactionWhereInput => ({
  OR: [{ supplier: { companyId } }, { employee: { companyId } }, { category: { companyId } }, { bankAccount: { companyId } }],
})

export interface PagarInput {
  companyId: string
  ids: readonly string[]
  paymentDate: Date
  /** ⛔ obrigatória: sem conta de saída a despesa não entra no DRE realizado */
  bankAccountId: string | null | undefined
  via: Via
}
export interface PagarResultado { pagas: string[]; casaveis: number; conta: { id: string; nome: string; tipo: string } }

export async function pagarContas(db: Db, ctx: AuthContext, input: PagarInput): Promise<PagarResultado> {
  return db.$transaction((trx) => pagarContasEm(trx, ctx, input))
}

/**
 * ⭐ R161 ③ — o NÚCLEO da porta única, dentro de uma transação que o chamador já abriu. Existe para o
 * "JÁ PAGUEI" da criação: a conta nasce e é paga no MESMO `$transaction` (nunca uma conta criada e
 * não paga por meia falha). A regra é a mesma de `pagarContas` — é a mesma função.
 */
export async function pagarContasEm(db: Prisma.TransactionClient, ctx: AuthContext, input: PagarInput): Promise<PagarResultado> {
  if (!input.ids.length) throw new PagarError('Nenhuma conta selecionada.', 'NADA')
  if (!input.bankAccountId) {
    throw new PagarError('Diga de qual conta o dinheiro saiu (banco ou caixa/cofre) — sem ela a conta não entra no DRE.', 'PEDE_CONTA_DE_SAIDA')
  }
  const conta = await db.bankAccount.findFirst({
    where: { id: input.bankAccountId, companyId: input.companyId },
    select: { id: true, name: true, accountType: true, balance: true, allowNegativeBalance: true, creditLimit: true },
  })
  if (!conta) throw new PagarError('Conta de saída não encontrada nesta empresa.', 'PAY_ACCOUNT_NOT_FOUND', 404)

  const contas = await db.transaction.findMany({
    where: { id: { in: [...input.ids] }, AND: [DA_EMPRESA(input.companyId)], type: 'DEBIT', dueDate: { not: null } },
    select: { id: true, lifecycle: true, status: true, paymentDate: true, bankAccountId: true, date: true, amount: true, reconciledWithId: true, description: true },
  })
  const faltam = input.ids.filter((id) => !contas.some((c) => c.id === id))
  if (faltam.length) throw new PagarError(`${faltam.length} conta(s) não encontrada(s) nesta empresa.`, 'BULK_MISSING_TXS', 404)
  // ⭐ paga de verdade (EFFECTED) não paga de novo; a torta (PAYABLE com data — o bug velho) PODE ser acertada
  const jaPagas = contas.filter((c) => c.lifecycle !== 'PAYABLE' || c.reconciledWithId)
  if (jaPagas.length) {
    throw new PagarError(
      jaPagas.length === contas.length ? 'Já estão pagas — use o desfazer da linha antes.' : `${jaPagas.length} de ${contas.length} já estão pagas — desmarque-as antes.`,
      'BULK_BLOCKED_BY_EFFECTED',
    )
  }
  const total = Math.round(contas.reduce((s, c) => s + c.amount, 0) * 100) / 100
  const piso = conta.allowNegativeBalance ? -conta.creditLimit : 0
  if (conta.accountType === 'CASH' && conta.balance - total < piso - 0.005) {
    throw new PagarError(`O caixa não tem esse dinheiro: saldo ${conta.balance.toFixed(2)} · a pagar ${total.toFixed(2)}.`, 'CASH_INSUFFICIENT')
  }
  const status = statusAoPagar(conta.accountType)

  {
    const trx = db
    for (const c of contas) {
      await trx.transaction.update({
        where: { id: c.id },
        data: { lifecycle: 'EFFECTED', paymentDate: input.paymentDate, date: input.paymentDate, bankAccountId: conta.id, status },
      })
      await logAudit(ctx, {
        action: 'UPDATE', entityType: 'Transaction', entityId: c.id,
        fieldsChanged: {
          lifecycle: { before: c.lifecycle, after: 'EFFECTED' },
          paymentDate: { before: c.paymentDate?.toISOString() ?? null, after: input.paymentDate.toISOString() },
          bankAccountId: { before: c.bankAccountId, after: conta.id },
          status: { before: c.status, after: status },
        },
        metadata: {
          gesto: 'CONTA_PAGA', via: input.via, casavel: status === 'PENDING', contaDeSaida: conta.accountType,
          antes: { lifecycle: c.lifecycle, status: c.status, paymentDate: c.paymentDate?.toISOString() ?? null, bankAccountId: c.bankAccountId, date: c.date.toISOString() },
        },
      }, trx)
    }
    await reAncorarContas(trx, [conta.id, ...contas.map((c) => c.bankAccountId)])
  }
  return { pagas: contas.map((c) => c.id), casaveis: status === 'PENDING' ? contas.length : 0, conta: { id: conta.id, nome: conta.name, tipo: conta.accountType } }
}

/**
 * ⭐ R90 — O DESFAZER NA CARA: a conta volta a ABERTA exatamente como estava antes do pagar
 * (o ANTES está no rastro do gesto). ⛔ Conta já casada com a linha do banco se desfaz pela
 * conciliação (a mesa), nunca por aqui — desfazer aqui deixaria a linha casada com o nada.
 */
export async function desfazerPagamento(db: Db, ctx: AuthContext, input: { companyId: string; id: string }): Promise<{ id: string }> {
  const t = await db.transaction.findFirst({
    where: { id: input.id, AND: [DA_EMPRESA(input.companyId)] },
    select: { id: true, lifecycle: true, status: true, paymentDate: true, bankAccountId: true, date: true, dueDate: true, origin: true, reconciledWithId: true, _count: { select: { reconciledFrom: true } } },
  })
  if (!t) throw new PagarError('Conta não encontrada.', 'NAO_ACHEI', 404)
  if (t.reconciledWithId || t._count.reconciledFrom) {
    throw new PagarError('Esta conta já está casada com a linha do banco — desfaça na conciliação.', 'CASADA_DESFAZ_NA_MESA')
  }
  if (!t.paymentDate) throw new PagarError('Esta conta não está paga.', 'NAO_PAGA')
  if (!(ORIGENS_DE_CONTA as readonly string[]).includes(t.origin)) throw new PagarError('Isto é linha do banco, não conta a pagar.', 'NAO_E_CONTA')

  const ultimo = await db.auditLog.findFirst({
    where: { companyId: input.companyId, entityType: 'Transaction', entityId: t.id, metadata: { contains: '"gesto":"CONTA_PAGA"' } },
    orderBy: { timestamp: 'desc' }, select: { metadata: true },
  })
  let antes: { lifecycle?: string; status?: string; paymentDate?: string | null; bankAccountId?: string | null; date?: string } = {}
  try { antes = (ultimo?.metadata ? JSON.parse(ultimo.metadata).antes : null) ?? {} } catch { antes = {} }
  const volta = {
    lifecycle: 'PAYABLE',
    status: antes.status === 'RECONCILED' && antes.paymentDate ? 'PENDING' : (antes.status ?? 'PENDING'),
    paymentDate: null,
    bankAccountId: antes.bankAccountId ?? null,
    date: antes.date ? new Date(antes.date) : (t.dueDate ?? t.date),
  }
  await db.$transaction(async (trx) => {
    await trx.transaction.update({ where: { id: t.id }, data: volta })
    await logAudit(ctx, {
      action: 'UPDATE', entityType: 'Transaction', entityId: t.id,
      fieldsChanged: { lifecycle: { before: t.lifecycle, after: 'PAYABLE' }, paymentDate: { before: t.paymentDate!.toISOString(), after: null }, bankAccountId: { before: t.bankAccountId, after: volta.bankAccountId } },
      metadata: { gesto: 'DESFAZER_PAGAMENTO', antesDoDesfazer: { status: t.status, bankAccountId: t.bankAccountId } },
    }, trx)
    await reAncorarContas(trx, [t.bankAccountId, volta.bankAccountId])
  })
  return { id: t.id }
}

/**
 * ⭐ R90 — DECLARAR A CONTA DE SAÍDA de quem já foi paga SEM conta (a "⚠ sem banco"): a despesa
 * passa a entrar no DRE realizado e o dinheiro sai do saldo certo. A torta (PAYABLE com data — o
 * bug velho) vai pela porta do pagar, com a data que ela já tinha.
 * ⛔ Conta EM ABERTO não recebe conta aqui: com conta e sem âncora o saldo a somaria antes de ser
 * paga (`recalcular.ts`). A conta de saída da aberta se declara no pagar.
 */
export async function declararContaDeSaida(
  db: Db, ctx: AuthContext, input: { companyId: string; ids: readonly string[]; bankAccountId: string },
): Promise<{ declaradas: number; puladas: number }> {
  const conta = await db.bankAccount.findFirst({ where: { id: input.bankAccountId, companyId: input.companyId }, select: { id: true, accountType: true } })
  if (!conta) throw new PagarError('Conta de saída não encontrada nesta empresa.', 'PAY_ACCOUNT_NOT_FOUND', 404)
  const ts = await db.transaction.findMany({
    where: { id: { in: [...input.ids] }, AND: [DA_EMPRESA(input.companyId)], type: 'DEBIT', paymentDate: { not: null }, bankAccountId: null, reconciledWithId: null },
    select: { id: true, lifecycle: true, paymentDate: true },
  })
  let declaradas = 0
  for (const t of ts.filter((x) => x.lifecycle === 'PAYABLE')) {
    await pagarContas(db, ctx, { companyId: input.companyId, ids: [t.id], paymentDate: t.paymentDate!, bankAccountId: conta.id, via: 'individual' })
    declaradas++
  }
  const efetivadas = ts.filter((x) => x.lifecycle === 'EFFECTED')
  if (efetivadas.length) {
    const status = statusAoPagar(conta.accountType)
    await db.$transaction(async (trx) => {
      for (const t of efetivadas) {
        await trx.transaction.update({ where: { id: t.id }, data: { bankAccountId: conta.id, status } })
        await logAudit(ctx, { action: 'UPDATE', entityType: 'Transaction', entityId: t.id, fieldsChanged: { bankAccountId: { before: null, after: conta.id } }, metadata: { gesto: 'DECLARAR_CONTA_DE_SAIDA', casavel: status === 'PENDING' } }, trx)
      }
      await reAncorarContas(trx, [conta.id])
    })
    declaradas += efetivadas.length
  }
  return { declaradas, puladas: input.ids.length - declaradas }
}

/**
 * ⭐ R90 — O RESGATE DAS TRANCADAS: a conta efetivada pelo BANCO sem linha do extrato (RECONCILED sem
 * vínculo) volta a CASÁVEL ("aguardando extrato"). ⛔ SÓ ESTADO: nada se recria, nada se reclassifica.
 * ⛔ Pagas pelo CAIXA/cofre ficam como estão — dinheiro físico não tem extrato pra casar (medido em
 * prod 30/11: as 78 de novembro "sem vínculo" são TODAS do caixa loja/cofre → o resgate é 0 lá).
 * Idempotente: regravar = 0 (a 2ª passada não acha candidata).
 */
export const WHERE_PAGA_TRANCADA: Prisma.TransactionWhereInput = {
  lifecycle: 'EFFECTED', status: 'RECONCILED', type: 'DEBIT',
  origin: { in: [...ORIGENS_DE_CONTA] }, dueDate: { not: null }, paymentDate: { not: null },
  reconciledWithId: null, reconciledFrom: { none: {} },
  bankAccount: { accountType: { not: 'CASH' } },
}

export async function resgatarPagasTrancadas(
  db: Db, companyId: string, opts: { gravar: boolean; autor?: { id?: string | null; name?: string | null; email?: string | null } },
): Promise<{ candidatas: number; valor: number; gravadas: number }> {
  const where: Prisma.TransactionWhereInput = { ...WHERE_PAGA_TRANCADA, AND: [DA_EMPRESA(companyId)] }
  const cs = await db.transaction.findMany({ where, select: { id: true, amount: true } })
  const valor = Math.round(cs.reduce((s, c) => s + c.amount, 0) * 100) / 100
  if (!opts.gravar || !cs.length) return { candidatas: cs.length, valor, gravadas: 0 }
  await db.$transaction(async (trx) => {
    await trx.transaction.updateMany({ where: { id: { in: cs.map((c) => c.id) }, status: 'RECONCILED' }, data: { status: 'PENDING' } })
    for (const c of cs) {
      await trx.auditLog.create({ data: {
        companyId, userId: opts.autor?.id ?? null, userName: opts.autor?.name ?? 'sistema', userEmail: opts.autor?.email ?? '',
        action: 'UPDATE', entityType: 'Transaction', entityId: c.id,
        fieldsChanged: JSON.stringify({ status: { before: 'RECONCILED', after: 'PENDING' } }),
        metadata: JSON.stringify({ gesto: 'RESGATE_CASAVEL', motivo: 'efetivada pelo banco sem linha — volta a aguardar o extrato' }),
      } })
    }
  })
  return { candidatas: cs.length, valor, gravadas: cs.length }
}
