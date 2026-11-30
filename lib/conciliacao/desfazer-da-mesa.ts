/**
 * ⭐⭐ R79 — O "U" DA MESA: desfazer a última decisão, NA CARA (29/11/2026).
 *
 * ⛔ NENHUMA VOLTA NOVA NASCE AQUI (R87): cada vínculo volta pela porta de volta que JÁ existe e
 * que o botão velho usa —
 *   casar conta ............ `undoReconciliation` (o "Desfazer" de Já conciliadas)
 *   parcela de empréstimo .. `desfazerVinculoDeParcela` (o DELETE da parcela)
 *   fatura de cartão ....... `desfazerCasamentoDeCartao` (o DELETE do casar-pagamento)
 *   aporte ................. `desfazerAporte`
 *   avulsa ................. `resolverLinha` DESFAZER_AVULSA (o "↩ trazer de volta")
 * Só a CATEGORIA direta e o IGNORAR não tinham volta: elas devolvem o campo ao que a linha
 * tinha antes do gesto (a mesa sabe, porque a linha estava na caixa um segundo atrás).
 * ⭐ Todo desfazer LOGA (R79). O par de transferência volta pelo `/unpair` (porta própria).
 */
import type { PrismaClient } from '@prisma/client'
import type { AuthContext } from '@/lib/auth/rbac'
import { logAudit } from '@/lib/audit'
import { undoReconciliation } from './reconcile'
import { resolverLinha } from './resolver-linha'
import { desfazerVinculoDeParcela } from '@/lib/loans/desfazer-vinculo'
import { desfazerCasamentoDeCartao } from '@/lib/credit-card-pj/casar-pagamento'
import { desfazerAporte } from '@/lib/investimentos/registrar-aporte'
import { ehFilhoDaDiferenca } from './diferenca-financeira'
import { statusFromCategoryId } from '@/lib/transacoes/needs-review'
import { recomputeVendasSeVenda } from '@/lib/vendas/recompute-hook'

export class DesfazerDaMesaError extends Error {
  constructor(message: string) { super(message); this.name = 'DesfazerDaMesaError' }
}

export async function desfazerNaMesa(
  db: PrismaClient, ctx: AuthContext,
  input: { companyId: string; txId: string; categoriaAnterior: string | null },
): Promise<{ efeito: string }> {
  const tx = await db.transaction.findFirst({
    where: { id: input.txId, bankAccount: { companyId: input.companyId } },
    select: {
      id: true, date: true, amount: true, categoryId: true, ignoredAt: true, isCardPayment: true, businessCreditCardId: true, transferGroupId: true,
      reconciledFrom: { select: { id: true, origin: true, reconcileGroupId: true } },
      loanInstallmentPayments: { select: { installment: { select: { number: true, loanId: true } } } },
      investmentContribution: { select: { id: true } },
    },
  })
  if (!tx) throw new DesfazerDaMesaError('Linha do extrato não encontrada.')
  if (tx.transferGroupId) throw new DesfazerDaMesaError('Transferência se desfaz pelo par (⇄ desfazer).')

  let efeito = ''
  // ⭐ R88 — o filho de juros/multa não é conta casada: sai junto com a conta dele (undoReconciliation)
  const casadas = tx.reconciledFrom.filter((r) => !ehFilhoDaDiferenca(r))
  if (casadas.length) {
    if (casadas.some((r) => r.origin === 'ADJUSTMENT')) {
      throw new DesfazerDaMesaError('Esta conciliação tem ajuste — desfaça em "Já conciliadas" (desfazer grupo), que apaga o ajuste junto.')
    }
    for (const c of casadas) await undoReconciliation(c.id, ctx)
    efeito = `conciliação desfeita (${casadas.length} conta${casadas.length === 1 ? '' : 's'} de volta em aberto)`
  } else if (tx.loanInstallmentPayments.length) {
    const vistas = new Set<string>()
    for (const p of tx.loanInstallmentPayments) {
      const k = `${p.installment.loanId}|${p.installment.number}`
      if (vistas.has(k)) continue
      vistas.add(k)
      await db.$transaction((t) => desfazerVinculoDeParcela({
        db: t as never, companyId: input.companyId, loanId: p.installment.loanId,
        installmentNumber: p.installment.number, transactionIds: [tx.id],
      }))
    }
    efeito = 'pagamento de parcela desfeito'
  } else if (tx.isCardPayment && tx.businessCreditCardId) {
    await desfazerCasamentoDeCartao({ companyId: input.companyId, cardId: tx.businessCreditCardId, txId: tx.id }, db as never)
    efeito = 'pagamento de fatura desfeito'
  } else if (tx.investmentContribution) {
    await desfazerAporte(db, input.companyId, tx.id)
    efeito = 'aporte desfeito'
  } else if (await db.conciliacaoAvulsaConfirmada.findUnique({ where: { transactionId: tx.id }, select: { id: true } })) {
    // ⭐ avulsa: a PRÓPRIA porta do "↩ trazer de volta" (`DESFAZER_AVULSA` no `resolverLinha`) — a categoria fica
    efeito = (await resolverLinha({ companyId: input.companyId, txId: tx.id, acao: 'DESFAZER_AVULSA', userId: ctx.user?.id, authCtx: ctx }, db)).efeito
  } else {
    // ⭐ categoria / ignorar — não tinham volta: a linha volta ao que era um segundo atrás
    const antes = input.categoriaAnterior
    await db.transaction.update({
      where: { id: tx.id },
      data: {
        ignoredAt: null, ignoredReason: null, ignoredByUserId: null,
        categoryId: antes, status: statusFromCategoryId(antes),
      },
    })
    // ⭐ o estorno deixou uma marca na SAÍDA original (`resolverLinha` ESTORNO) — ela sai junto
    const marca = `estornada pela entrada de ${tx.date.toISOString().slice(0, 10)} (R$ ${tx.amount.toFixed(2)})`
    const marcadas = await db.transaction.findMany({
      where: { bankAccount: { companyId: input.companyId }, notes: { contains: marca } }, select: { id: true, notes: true },
    })
    for (const o of marcadas) {
      const resto = (o.notes ?? '').split(' · ').filter((p) => p !== marca).join(' · ')
      await db.transaction.update({ where: { id: o.id }, data: { notes: resto || null } })
    }
    const cats = [tx.categoryId, antes].filter((c): c is string => !!c)
    if (cats.length) await recomputeVendasSeVenda(db, input.companyId, cats, 'balcao').catch(() => {})
    efeito = tx.ignoredAt ? 'linha de volta às filas' : 'categoria devolvida — a linha voltou pra caixa'
  }

  await logAudit(ctx, {
    action: 'UPDATE', entityType: 'Transaction', entityId: tx.id,
    metadata: { gesto: 'DESFAZER', efeito, origem: 'mesa' },
  }).catch(() => {})
  return { efeito }
}
