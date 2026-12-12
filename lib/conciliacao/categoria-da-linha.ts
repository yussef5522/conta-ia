/**
 * ⭐⭐⭐ R173 — A CATEGORIA MORA NA MESA (11/12/2026, lei `docs/mesa-emenda-referencia-v1.html`).
 *
 * ① O cartão esquerdo mostra a categoria DA LINHA: chip verde quando tem; sem ela, chip âmbar
 *    "sem categoria" + o palpite da REGRA DO FORNECEDOR (R157/R159) + o combobox de 1 clique.
 *    ⛔ Antes o DTO já trazia `categoryId` e só o desfazer o lia — a linha chegava muda.
 * ④ O SENTINELA: "conciliadas sem categoria · N" — SÓ linha real do banco. Os gestos legítimos
 *    (transferência · parcela de empréstimo · fatura · aporte · ignorar) ficam FORA, declarados.
 *
 * ⚠️ A regra SUGERE, nunca grava sozinha ("heurística sugere, nunca decide em silêncio"): o
 * "aplicar" é o gesto CATEGORIA de sempre, pela porta única do resolver (rastro incluso).
 */
import type { Prisma, PrismaClient } from '@prisma/client'
import { WHERE_ORIGEM_DO_EXTRATO } from './origem-do-extrato'

export type CategoriaDaLinha =
  | { estado: 'TEM'; categoryId: string; nome: string }
  | { estado: 'SUGERE'; categoryId: string; nome: string; fonte: 'REGRA_DO_FORNECEDOR' }
  | { estado: 'SEM' }

/**
 * ⭐ R173 ① — o chip, puro. O fornecedor da linha vem dela (quando o import o reconheceu) ou da
 * conta do palpite de casar; a regra viva DESTE fornecedor é a sugestão. Sem fornecedor ou sem
 * regra: só "sem categoria" (nunca inventa).
 */
export function categoriaDaLinha(e: {
  categoryId: string | null
  supplierDaLinha: string | null
  supplierDoPalpite: string | null
  /** supplierId → categoryId da regra viva */
  regras: ReadonlyMap<string, string>
  nomeDaCategoria: ReadonlyMap<string, string>
}): CategoriaDaLinha {
  if (e.categoryId) return { estado: 'TEM', categoryId: e.categoryId, nome: e.nomeDaCategoria.get(e.categoryId) ?? 'categoria' }
  for (const s of [e.supplierDaLinha, e.supplierDoPalpite]) {
    const cat = s ? e.regras.get(s) : undefined
    const nome = cat ? e.nomeDaCategoria.get(cat) : undefined
    if (cat && nome) return { estado: 'SUGERE', categoryId: cat, nome, fonte: 'REGRA_DO_FORNECEDOR' }
  }
  return { estado: 'SEM' }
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
