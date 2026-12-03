/**
 * ⭐⭐⭐ R127 — O BOLSO VISÍVEL (03/12/2026, lei v11 TELA 1G).
 *
 * O CDB automático do banco é dinheiro da empresa MUDANDO DE BOLSO: a conta corrente aplica e
 * resgata sozinha. O bolso é uma conta `INVESTMENT` (o tipo que já existia) — SEM extrato, fora do
 * caixa (`ehContaDeCaixa`) — que nasce no primeiro uso, uma por empresa + banco.
 *
 * ⭐ O VÍNCULO (aditivo, sem migration): a perna confirmada (a linha da conta corrente) ganha
 * `relatedPartyType = 'BOLSO_CDB'` + `relatedPartyId = <conta-bolso>` — campos nullable que já
 * existiam e que todos os leitores de hoje só comparam com `SOCIO_PF`/`GRUPO_PJ`.
 *
 * ⭐ O SALDO É DERIVADO, nunca gravado (`saldo/variância nunca é dado primário`):
 *   posição inicial INFORMADA PELO DONO (a âncora de abertura, com evento — `definirAncoraDeAbertura`)
 *   + Σ das pernas DEPOIS do dia da posição (aplicação soma, resgate subtrai).
 * Sem posição informada o saldo é "a apurar" (`null`), nunca 0 — o dossiê provou saldo pré-julho.
 */
import type { PrismaClient, Prisma } from '@prisma/client'
import { definirAncoraDeAbertura, depoisDaAncora } from '@/lib/balance/ancora-abertura'
import { logAudit } from '@/lib/audit'
import type { AuthContext } from '@/lib/auth/rbac'
import { RELACAO_DO_BOLSO, nomeDoBolso, CDB_TARGET_CATEGORY, sweepDaLinha, bancoDaConta } from './detect'

type Db = PrismaClient | Prisma.TransactionClient
const r2 = (n: number) => Math.round(n * 100) / 100

/** as categorias que levam a perna ao bolso (as de TRANSFERÊNCIA que já existem — usar, nunca criar) */
export const CATEGORIAS_DO_BOLSO: readonly string[] = [CDB_TARGET_CATEGORY.APLICACAO, CDB_TARGET_CATEGORY.RESGATE]

export async function acharBolso(db: Db, companyId: string, banco: string) {
  return db.bankAccount.findFirst({ where: { companyId, accountType: 'INVESTMENT', name: nomeDoBolso(banco) }, select: { id: true, name: true, openingBalance: true, openingDate: true, openingSource: true } })
}

/** ⭐ nasce no PRIMEIRO USO (a primeira perna confirmada, ou a posição inicial informada) */
export async function acharOuCriarBolso(db: Db, companyId: string, banco: string) {
  const ja = await acharBolso(db, companyId, banco)
  if (ja) return ja
  return db.bankAccount.create({
    data: { companyId, name: nomeDoBolso(banco), bankName: banco, accountType: 'INVESTMENT', balance: 0, allowNegativeBalance: false },
    select: { id: true, name: true, openingBalance: true, openingDate: true, openingSource: true },
  })
}

/**
 * ⭐ R127 — os dados que a perna ganha NO MESMO update do gesto (o resolver chama). Só quando a linha
 * é sweep E a categoria escolhida é uma das do bolso; senão `{}` (linha comum, nada muda).
 * `classificationSource: 'MANUAL'` = o que o /cdb-reclass antigo gravava (equivalência campo a campo).
 */
export async function dadosDaPernaDoBolso(
  db: Db, companyId: string,
  tx: { description: string | null; type: string; bankAccountId: string | null },
  categoria: { name: string } | null,
): Promise<Prisma.TransactionUncheckedUpdateInput> {
  if (!categoria || !CATEGORIAS_DO_BOLSO.includes(categoria.name) || !tx.bankAccountId) return {}
  if (!sweepDaLinha(tx.description, tx.type)) return {}
  const conta = await db.bankAccount.findUnique({ where: { id: tx.bankAccountId }, select: { name: true, bankName: true } })
  if (!conta) return {}
  const bolso = await acharOuCriarBolso(db, companyId, bancoDaConta(conta))
  return {
    relatedPartyType: RELACAO_DO_BOLSO, relatedPartyId: bolso.id,
    // a perna é do bolso: se ela estava "aguardando o par" (R70), o par nunca chegaria — o bolso é o par
    pendingTransfer: false, pendingTransferDirection: null, pendingTransferSince: null,
  }
}

export interface SaldoDoBolso {
  bolsoId: string
  nome: string
  /** a posição informada pelo dono (null = ainda não informou) */
  inicial: number | null
  inicialEm: string | null
  origem: string | null
  aplicado: number
  resgatado: number
  pernas: number
  /** inicial + Σ pernas depois do dia dela — `null` quando a posição não foi informada ("a apurar") */
  saldo: number | null
}

export async function saldoDoBolso(db: Db, bolsoId: string): Promise<SaldoDoBolso | null> {
  const b = await db.bankAccount.findUnique({ where: { id: bolsoId }, select: { id: true, name: true, openingBalance: true, openingDate: true, openingSource: true } })
  if (!b) return null
  const pernas = await db.transaction.findMany({
    where: {
      relatedPartyType: RELACAO_DO_BOLSO, relatedPartyId: b.id, lifecycle: 'EFFECTED', status: { not: 'IGNORED' },
      // ⛔ a perna desfeita (categoria devolvida) sai do saldo sozinha — o vínculo só conta com a categoria do bolso
      category: { name: { in: [...CATEGORIAS_DO_BOLSO] } },
      ...(b.openingDate ? { date: { gte: depoisDaAncora(b.openingDate) } } : {}),
    },
    select: { amount: true, type: true },
  })
  let aplicado = 0, resgatado = 0
  for (const p of pernas) { if (p.type === 'DEBIT') aplicado += Math.abs(p.amount); else resgatado += Math.abs(p.amount) }
  return {
    bolsoId: b.id, nome: b.name,
    inicial: b.openingBalance ?? null, inicialEm: b.openingDate ? b.openingDate.toISOString().slice(0, 10) : null, origem: b.openingSource ?? null,
    aplicado: r2(aplicado), resgatado: r2(resgatado), pernas: pernas.length,
    saldo: b.openingBalance == null ? null : r2(b.openingBalance + aplicado - resgatado),
  }
}

/** os bolsos da empresa com o saldo (a tela de contas e a mesa leem daqui) */
export async function bolsosDaEmpresa(db: Db, companyId: string): Promise<Map<string, SaldoDoBolso>> {
  const bs = await db.bankAccount.findMany({ where: { companyId, accountType: 'INVESTMENT', name: { startsWith: nomeDoBolso('') } }, select: { id: true, bankName: true, name: true } })
  const out = new Map<string, SaldoDoBolso>()
  for (const b of bs) { const s = await saldoDoBolso(db, b.id); if (s) out.set(b.bankName ?? b.name.replace(nomeDoBolso(''), ''), s) }
  return out
}

/**
 * ⭐ R127 — A POSIÇÃO INICIAL INFORMADA PELO DONO ("informar posição inicial →"). Passa pela âncora de
 * abertura que já existe: ela grava o EVENTO (valor anterior, novo, quem, quando, origem) na mesma
 * transação — mudar a posição nunca é edição silenciosa. A rota acrescenta o rastro de auditoria.
 */
export async function informarPosicaoInicial(
  db: PrismaClient,
  ctx: AuthContext,
  input: { companyId: string; banco: string; valor: number; data: Date },
) {
  if (!Number.isFinite(input.valor) || input.valor < 0) throw new Error('A posição do CDB é um valor maior ou igual a zero.')
  const bolso = await acharOuCriarBolso(db, input.companyId, input.banco)
  // ⭐ rastro 1: o EVENTO da âncora (valor anterior → novo, quem, quando, origem), na MESMA transação
  const a = await definirAncoraDeAbertura(db, {
    bankAccountId: bolso.id, valor: r2(input.valor), data: input.data,
    origem: `posição do CDB informada pelo dono (app do ${input.banco}) em ${input.data.toISOString().slice(0, 10)}`,
    userId: ctx.user?.id ?? null,
  })
  // ⭐ rastro 2: o log de auditoria da empresa ("quem mexeu no bolso?") — await, nunca fire-and-forget
  await logAudit(ctx, {
    action: 'UPDATE', entityType: 'BankAccount', entityId: bolso.id,
    metadata: { gesto: GESTO_DA_POSICAO_INICIAL, banco: input.banco, valor: a.novo.valor, data: input.data.toISOString().slice(0, 10), anterior: a.anterior.valor, eventoId: a.eventoId },
  })
  return { bolsoId: bolso.id, ...a }
}

export const GESTO_DA_POSICAO_INICIAL = 'POSICAO_INICIAL_DO_BOLSO'
