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

/**
 * ⭐⭐ v7 R118 (01/12) — o que a VISTA viu na linha. Ela manda o que espera achar; se a linha mudou
 * (desfeita noutra aba, casada de outro jeito), a porta RECUSA antes de tocar em nada.
 * ⛔ Sem isto, uma linha já desfeita cairia no ramo "categoria" e perderia a categoria em silêncio.
 */
export type EsperadoDoDesfazer = 'CASAMENTO' | 'AVULSA' | 'PARCELA' | 'FATURA' | 'APORTE' | 'CATEGORIA'
export const ESPERADOS_DO_DESFAZER: readonly EsperadoDoDesfazer[] = ['CASAMENTO', 'AVULSA', 'PARCELA', 'FATURA', 'APORTE', 'CATEGORIA']

/**
 * ⭐ R118 — a categoria de ANTES de um gesto de categoria, lida do rastro que a rota do resolver
 * grava (`ANTES_DO_GESTO`, v7). ⚠️ Só conta o que veio DEPOIS do último desfazer da linha.
 * `undefined` = não guardada à época (o passado não se reprocessa: a linha volta sem categoria).
 */
/** ⭐ a leitura PURA do rastro (mais novo primeiro) — a vista lê em lote, o desfazer lê uma linha */
export function anteriorDoRastro(metadatas: readonly (string | null)[]): string | null | undefined {
  for (const raw of metadatas) {
    let m: Record<string, unknown> = {}
    try { m = raw ? JSON.parse(raw) : {} } catch { m = {} }
    if (m.gesto === 'DESFAZER' || m.gesto === 'DESFAZER_PAR') return undefined
    if (m.gesto === 'ANTES_DO_GESTO' && 'categoriaAnterior' in m) return (m.categoriaAnterior as string | null) ?? null
  }
  return undefined
}

export async function categoriaAntesDoGesto(db: PrismaClient, companyId: string, txId: string): Promise<string | null | undefined> {
  const logs = await db.auditLog.findMany({
    where: { companyId, entityType: 'Transaction', entityId: txId }, orderBy: { timestamp: 'desc' }, take: 30,
    select: { metadata: true },
  })
  return anteriorDoRastro(logs.map((l) => l.metadata))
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
    esperado?: EsperadoDoDesfazer
  },
): Promise<{ efeito: string }> {
  const tx = await db.transaction.findFirst({
    where: { id: input.txId, bankAccount: { companyId: input.companyId } },
    select: {
      id: true, date: true, amount: true, categoryId: true, ignoredAt: true, isCardPayment: true, businessCreditCardId: true, transferGroupId: true,
      reconciledFrom: { select: { id: true, origin: true, reconcileGroupId: true } },
      loanInstallmentPayments: { select: { installment: { select: { number: true, loanId: true } } } },
      investmentContribution: { select: { id: true } },
      bankAccountId: true, status: true,
    },
  })
  if (!tx) throw new DesfazerDaMesaError('Linha do extrato não encontrada.')
  if (tx.transferGroupId) throw new DesfazerDaMesaError('Transferência se desfaz pelo par (⇄ desfazer).')

  let efeito = ''
  const devolvido: string[] = []
  const naoDevolvido: string[] = []
  let categoriaDevolvida: string | null | undefined = undefined
  if (input.esperado) {
    const temCasamento = tx.reconciledFrom.some((r) => !ehFilhoDaDiferenca(r))
    const temAvulsa = !temCasamento && !!(await db.conciliacaoAvulsaConfirmada.findUnique({ where: { transactionId: tx.id }, select: { id: true } }))
    const temParcela = !temCasamento && tx.loanInstallmentPayments.length > 0
    const temFatura = !temCasamento && !temParcela && tx.isCardPayment && !!tx.businessCreditCardId
    const temAporte = !temCasamento && !temParcela && !temFatura && !!tx.investmentContribution
    const soCategoria = !temCasamento && !temAvulsa && !temParcela && !temFatura && !temAporte && !!tx.categoryId && tx.status === 'RECONCILED'
    const bate = { CASAMENTO: temCasamento, AVULSA: temAvulsa, PARCELA: temParcela, FATURA: temFatura, APORTE: temAporte, CATEGORIA: soCategoria }[input.esperado]
    if (!bate) throw new DesfazerDaMesaError('Esta linha já não está conciliada assim — recarregue a lista. Nada foi alterado.')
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
    /**
     * ⭐⭐ v7 R117 — O GESTO INTEIRO: os pedaços do MESMO dia e da MESMA conta que pagaram a MESMA
     * parcela (a conta garantida: AMORTIZACAO + LIQUIDACAO…) nasceram de UM OK e voltam juntos.
     * Pedaço de outro dia (parcial legítimo) fica — ele é outro gesto.
     */
    const vistas = new Set<string>()
    const linhas = new Set<string>([tx.id])
    for (const p of tx.loanInstallmentPayments) {
      const k = `${p.installment.loanId}|${p.installment.number}`
      if (vistas.has(k)) continue
      vistas.add(k)
      const irmas = await db.loanInstallmentPayment.findMany({
        where: { installment: { loanId: p.installment.loanId, number: p.installment.number }, transaction: { bankAccountId: tx.bankAccountId, date: tx.date } },
        select: { transactionId: true },
      })
      const ids = [...new Set([tx.id, ...irmas.map((i) => i.transactionId)])]
      for (const id of ids) linhas.add(id)
      await db.$transaction((t) => desfazerVinculoDeParcela({
        db: t as never, companyId: input.companyId, loanId: p.installment.loanId,
        installmentNumber: p.installment.number, transactionIds: ids,
      }))
      devolvido.push(`parcela nº ${p.installment.number} reaberta`)
    }
    if (linhas.size > 1) devolvido.push(`${linhas.size} pedaços do dia voltaram juntos`)
    efeito = linhas.size > 1 ? `pagamento de parcela desfeito (${linhas.size} pedaços)` : 'pagamento de parcela desfeito'
  } else if (tx.isCardPayment && tx.businessCreditCardId) {
    const r = await desfazerCasamentoDeCartao({ companyId: input.companyId, cardId: tx.businessCreditCardId, txId: tx.id }, db as never)
    devolvido.push(`fatura ${r.paidInvoiceMonthAnterior ?? ''} reaberta`.trim())
    categoriaDevolvida = r.categoriaDevolvida
    efeito = 'pagamento de fatura desfeito'
  } else if (tx.investmentContribution) {
    await desfazerAporte(db, input.companyId, tx.id)
    devolvido.push('aporte saiu do contrato')
    efeito = 'aporte desfeito'
  } else if (await db.conciliacaoAvulsaConfirmada.findUnique({ where: { transactionId: tx.id }, select: { id: true } })) {
    // ⭐ avulsa: a PRÓPRIA porta do "↩ trazer de volta" (`DESFAZER_AVULSA` no `resolverLinha`) — a categoria fica
    efeito = (await resolverLinha({ companyId: input.companyId, txId: tx.id, acao: 'DESFAZER_AVULSA', userId: ctx.user?.id, authCtx: ctx }, db)).efeito
  } else {
    // ⭐ categoria / ignorar — não tinham volta: a linha volta ao que era um segundo atrás
    // ⭐⭐ v7 R118 — pela VISTA, a anterior vem do RASTRO (nunca do cliente); sem rastro, declara
    let antes = input.categoriaAnterior
    if (input.esperado === 'CATEGORIA') {
      const doRastro = await categoriaAntesDoGesto(db, input.companyId, tx.id)
      antes = doRastro ?? null
      if (doRastro === undefined) naoDevolvido.push('categoria anterior não guardada à época — a linha volta sem categoria')
      else devolvido.push(doRastro ? 'categoria anterior devolvida' : 'a linha estava sem categoria antes')
    }
    categoriaDevolvida = antes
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

  // ⭐ R115 — o rastro diz o que voltou e o que não voltou (padrão do desfazer que devolve tudo)
  await logAudit(ctx, {
    action: 'UPDATE', entityType: 'Transaction', entityId: tx.id,
    metadata: {
      gesto: 'DESFAZER', efeito, origem: 'mesa', ...(input.esperado ? { tipo: input.esperado } : {}),
      ...(categoriaDevolvida !== undefined ? { categoriaAnterior: tx.categoryId, categoriaDevolvida } : {}),
      ...(devolvido.length ? { devolvido } : {}), ...(naoDevolvido.length ? { naoDevolvido } : {}),
    },
  }).catch(() => {})
  return { efeito: naoDevolvido.length ? `${efeito} · ${naoDevolvido.join(' · ')}` : efeito }
}
