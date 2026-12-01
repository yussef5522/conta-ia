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
import { desfazerGrupo } from './desfazer-grupo'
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
  input: {
    companyId: string; txId: string; categoriaAnterior: string | null
    /**
     * ⭐ R114 — a vista das conciliadas diz O QUE espera desfazer. Se a linha já não está assim
     * (desfeita em outra aba, na tela velha), recusa — ⛔ nunca cai no ramo "categoria", que
     * devolveria `categoriaAnterior: null` e APAGARIA a categoria de uma linha viva.
     */
    esperado?: 'CASAMENTO' | 'AVULSA'
  },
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
  if (input.esperado) {
    const temCasamento = tx.reconciledFrom.some((r) => !ehFilhoDaDiferenca(r))
    const temAvulsa = !temCasamento && !!(await db.conciliacaoAvulsaConfirmada.findUnique({ where: { transactionId: tx.id }, select: { id: true } }))
    if ((input.esperado === 'CASAMENTO' && !temCasamento) || (input.esperado === 'AVULSA' && !temAvulsa)) {
      throw new DesfazerDaMesaError('Esta linha já não está conciliada assim — recarregue a lista. Nada foi alterado.')
    }
  }
  // ⭐ R88 — o filho de juros/multa não é conta casada: sai junto com a conta dele (undoReconciliation)
  const casadas = tx.reconciledFrom.filter((r) => !ehFilhoDaDiferenca(r))
  if (casadas.length) {
    /**
     * ⭐⭐ R115 · 2.5 (01/12) — o ajuste de grupo antigo (B.4.1) desfaz AQUI, pela MESMA porta do
     * "desfazer grupo" da tela velha (`desfazerGrupo`, que apaga o ajuste junto). Antes a mesa
     * recusava e mandava o dono pra tela antiga.
     */
    // ⚠️ o ajuste B.4.1 nasce com `reconciledWithId = NULL` (só o grupo o liga) — e há os que
    // apontam pra linha. O grupo COM ajuste se acha pelos dois caminhos.
    const gruposDasCasadas = [...new Set(casadas.map((r) => r.reconcileGroupId).filter((g): g is string => !!g))]
    const comAjuste = gruposDasCasadas.length
      ? await db.transaction.findMany({ where: { reconcileGroupId: { in: gruposDasCasadas }, origin: 'ADJUSTMENT' }, select: { reconcileGroupId: true } })
      : []
    const grupos = [...new Set(comAjuste.map((a) => a.reconcileGroupId!))]
    let contas = 0
    for (const g of grupos) {
      const members = await db.transaction.findMany({
        where: { reconcileGroupId: g, OR: [{ bankAccount: { companyId: input.companyId } }, { supplier: { companyId: input.companyId } }, { customer: { companyId: input.companyId } }] },
        select: { id: true, origin: true, amount: true, description: true, categoryId: true, type: true },
      })
      const r = await desfazerGrupo(db, ctx, g, members)
      if (r.failed) throw new DesfazerDaMesaError(`O grupo não voltou inteiro: ${r.errors.map((e) => e.error).join(' · ')}`)
      contas += r.undone
    }
    const resto = grupos.length
      ? await db.transaction.findMany({ where: { reconciledWithId: tx.id }, select: { id: true, origin: true, reconcileGroupId: true } })
      : casadas
    for (const c of resto.filter((r) => !ehFilhoDaDiferenca(r))) {
      if (c.origin === 'ADJUSTMENT') throw new DesfazerDaMesaError('Ajuste sem grupo nesta linha — nada foi desfeito além do grupo.')
      await undoReconciliation(c.id, ctx)
      contas += 1
    }
    efeito = `conciliação desfeita (${contas} conta${contas === 1 ? '' : 's'} de volta em aberto${grupos.length ? ' · ajuste apagado' : ''})`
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
