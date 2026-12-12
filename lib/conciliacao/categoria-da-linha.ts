/**
 * ⭐⭐⭐ R173 — A CATEGORIA MORA NA MESA (11/12/2026, lei `docs/mesa-emenda-referencia-v4.html`).
 *
 * ① (REVOGADO pelo R177 ⑤ — v4) o chip TEM/SUGERE/SEM no cartão esquerdo virou o SELO-REFLEXO (abaixo).
 * ④ O SENTINELA: "conciliadas sem categoria · N" — SÓ linha real do banco. Os gestos legítimos
 *    (transferência · parcela de empréstimo · fatura · aporte · ignorar) ficam FORA, declarados.
 *
 */
import type { Prisma, PrismaClient } from '@prisma/client'
import { WHERE_ORIGEM_DO_EXTRATO } from './origem-do-extrato'

/**
 * ⭐⭐⭐ R177 ⑤ (12/12, lei `docs/mesa-emenda-referencia-v4.html`, pente do dono 01:34) — O SELO-REFLEXO.
 * "No cartão esquerdo a categoria é um REFLEXO PEQUENO E MUDO — nunca um bloco, nunca texto, nunca controle."
 * Aparece SÓ quando o sistema JÁ SABE o par (o MESMO gatilho do palpite "casar com conta" com candidato) e mostra a
 * categoria DA CONTA casada (que nasce obrigatória na origem — R177 ①). Sem par: NADA (nem "sem categoria").
 * ⛔ REVOGA o chip TEM/SUGERE/SEM do R173 ① (o âmbar "sem categoria · escolher" + o "aplicar" da regra + o combobox):
 * a categoria chega PELA RESPOSTA — casar herda da conta · despesa direta escolhe no gesto. A sugestão da regra do
 * fornecedor ganhou casa melhor: a ✨ SUGESTÃO do Escolhedor (fonte "da regra do fornecedor", no criar conta).
 */
export type SeloReflexo = { nome: string; categoryId: string | null; dreGroup: string | null }

export function seloReflexo(e: { casar: boolean; categoria: string | null; categoryId: string | null; dreGroup: string | null }): SeloReflexo | null {
  if (!e.casar || !e.categoria) return null
  return { nome: e.categoria, categoryId: e.categoryId, dreGroup: e.dreGroup }
}

/** ⭐ R173 ④ — os gestos que resolvem a linha SEM categoria, por natureza (o ⓘ do sentinela lê daqui) */
export const FORA_DO_SENTINELA = ['transferência', 'parcela de empréstimo', 'fatura de cartão', 'aporte', 'ignorada'] as const

/**
 * ⭐⭐ R173 ④ — a régua do sentinela: linha REAL do banco, já resolvida (RECONCILED), sem categoria e
 * sem filhas (quem tem filhas leva a categoria nelas), fora dos gestos legítimos.
 *
 * ⚠️ As filhas ESTOQUE_NF sem categoria NÃO entram aqui: são filhas, não linha do banco — e a decisão
 * sobre elas é do dono (o relatório do sprint de 11/12 traz o número; a DRE não muda neste sprint).
 */
export function whereDoSentinela(companyId: string): Prisma.TransactionWhereInput {
  return {
    bankAccount: { companyId },
    ...WHERE_ORIGEM_DO_EXTRATO,
    lifecycle: 'EFFECTED',
    status: 'RECONCILED',
    categoryId: null,
    ignoredAt: null,
    type: { not: 'TRANSFER' },
    transferGroupId: null,
    isInternalTransfer: false,
    pendingTransfer: false,
    isCardPayment: false,
    businessCreditCardId: null,
    paidInvoiceMonth: null,
    reconciledFrom: { none: {} },
    loanInstallmentPaid: { is: null },
    loanInstallmentPayments: { none: {} },
    investmentContribution: { is: null },
  }
}

export async function contarSentinela(db: Pick<PrismaClient, 'transaction'>, companyId: string) {
  const [n, soma] = await Promise.all([
    db.transaction.count({ where: whereDoSentinela(companyId) }),
    db.transaction.aggregate({ where: whereDoSentinela(companyId), _sum: { amount: true } }),
  ])
  return { n, soma: Math.round((soma._sum.amount ?? 0) * 100) / 100, fora: FORA_DO_SENTINELA }
}
