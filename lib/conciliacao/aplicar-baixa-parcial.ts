// ⭐⭐⭐ A BAIXA PARCIAL GRAVADA (10/09/2026) — e o "em aberto" DERIVADO.
//
// **O dono:** *"payable aceita pagamento parcial hoje? Se não, é parte do sprint (valor
// pago acumulado + restante derivado — **nunca status na mão**)."*
//
// **Medido antes de construir: NÃO aceitava.** O `Transaction` do contas a pagar não tem
// campo de valor pago; o vínculo é tudo-ou-nada (`reconciledWithId` + `EFFECTED` +
// `RECONCILED`). Então a peça nova é a tabela `conciliacao_baixa_parcial`, e o valor pago
// de uma conta passa a ser a **soma** das baixas dela.
//
// ⛔ POR QUE TABELA E NÃO COLUNA: coluna de "valor pago" é um número gravado, e número
// gravado envelhece — foi assim que a `CreditCardInvoice.status` ficou eternamente `OPEN`
// depois de vencer. Somando as baixas, o em aberto é sempre o que as linhas dizem, e
// desfazer uma baixa devolve o saldo sozinho. É o desenho do `LoanInstallmentPayment`.

import type { PrismaClient, Prisma } from '@prisma/client'
import { prisma as defaultPrisma } from '@/lib/db'
import { TOLERANCIA } from './escolher-na-mao'

type Db = PrismaClient | Prisma.TransactionClient
const round2 = (n: number) => Math.round((n + 1e-9) * 100) / 100

/**
 * ⭐ QUANTO CADA CONTA JÁ RECEBEU em baixas parciais — uma query pra N contas.
 *
 * ⚠️ `groupBy` e não N buscas: esta função alimenta a fila inteira, e uma ida ao banco por
 * conta é o padrão que já custou 9,6 s nesta tela.
 */
export async function jaPagoPorConta(
  payableIds: string[], db: Db = defaultPrisma,
): Promise<Map<string, number>> {
  if (!payableIds.length) return new Map()
  const rows = await (db as PrismaClient).conciliacaoBaixaParcial.groupBy({
    by: ['payableId'],
    where: { payableId: { in: payableIds } },
    _sum: { valor: true },
  })
  return new Map(rows.map((r) => [r.payableId, round2(r._sum.valor ?? 0)]))
}

// ⛔ O CRIADOR SAIU (faxina fase 1, 07/12/2026). `aplicarBaixaParcial` era chamado SÓ pela rota
// `/api/conciliacao/find-and-match/reconcile` — a da tela antiga, morta com ela (0 chamador vivo,
// 0 acesso no nginx de 01–07/12). A mesa não cria baixa parcial. O que FICA é o que lê e desfaz as
// baixas que já existem em prod: `jaPagoPorConta` (a fila soma o pago) e `desfazerBaixasDoGrupo`
// (o desfazer da vista). O texto do criador mora no histórico do git.

/**
 * ⭐ DESFAZER — apaga as baixas de um grupo e devolve a conta pro estado aberto.
 *
 * ⚠️ Se a baixa tinha QUITADO a conta, desfazer precisa reabri-la: senão fica uma conta
 * "paga" com o dinheiro de volta em aberto — a dupla contagem ao contrário.
 */
export async function desfazerBaixasDoGrupo(
  reconcileGroupId: string, db: Db = defaultPrisma,
): Promise<number> {
  const baixas = await (db as PrismaClient).conciliacaoBaixaParcial.findMany({
    where: { reconcileGroupId }, select: { id: true, payableId: true },
  })
  if (!baixas.length) return 0
  await (db as PrismaClient).conciliacaoBaixaParcial.deleteMany({ where: { reconcileGroupId } })
  for (const b of baixas) {
    const conta = await (db as PrismaClient).transaction.findUnique({
      where: { id: b.payableId }, select: { amount: true, lifecycle: true },
    })
    if (!conta) continue
    const pago = (await jaPagoPorConta([b.payableId], db)).get(b.payableId) ?? 0
    if (pago < round2(Math.abs(conta.amount)) - TOLERANCIA && conta.lifecycle === 'EFFECTED') {
      await (db as PrismaClient).transaction.update({
        where: { id: b.payableId },
        data: {
          lifecycle: 'PAYABLE', status: 'PENDING', paymentDate: null,
          reconciledWithId: null, reconcileGroupId: null,
        },
      })
    }
  }
  return baixas.length
}
