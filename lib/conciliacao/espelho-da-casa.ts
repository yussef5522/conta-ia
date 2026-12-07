/**
 * ⭐⭐⭐ R131 ① (v12, 07/12/2026) — VENDA NO NOME DA CASA: emenda da trava de ouro R120.
 * Lei: `docs/conciliacao-referencia-v12.html`.
 *
 * ⛔ O caso real (dossiê 07/12, profit · Banrisul): 226 entradas "PIX RECEBIDO" cujo pagador é
 * "PRO FIT ITAQUI LTDA" — o nome da casa, compactado. A R120 lia "a casa pagando a si mesma" e
 * (a) palpitava TRANSFERÊNCIA, (b) o lote de 03/12 20h34 marcou 37 "aguardando o par" — que tirou
 * R$ 2.692,20 de receita da DRE e do fluxo — e (c) recusava ensinar a regra. Medido: **0 pernas
 * espelho em 226** — era PIX-cobrança liquidando no nome da casa: VENDA.
 *
 * ⭐ A lei: o NOME sugere, o DINHEIRO decide. Pagador = a casa SÓ é transferência quando EXISTE a
 * perna espelho — uma SAÍDA em OUTRA conta da casa, mesmo valor (±1 centavo), D±3 (a régua do par,
 * R76). Sem espelho é venda, e a regra pode nascer. UM dono: as três portas da R120 (palpite,
 * aprender, aprender a família) perguntam AQUI.
 */
import type { PrismaClient } from '@prisma/client'
import { pagadorEhAPropriaEmpresa } from '@/lib/fluxo-caixa/fila'
import { CENT_TOLERANCE, MAX_DELTA_DAYS } from '@/lib/transfers/score-pair'

const DIA = 86_400_000

export interface LinhaDoEspelho {
  id: string
  type: string
  bankAccountId: string | null
  amount: number
  date: Date
  description: string | null
  counterpartyName: string | null
}

export interface PernaCandidata { type: string; bankAccountId: string | null; amount: number; date: Date }

/** puro: esta linha tem perna espelho? (sentido OPOSTO · OUTRA conta · ±1 centavo · D±3) */
export function temPernaEspelho(l: Pick<LinhaDoEspelho, 'type' | 'bankAccountId' | 'amount' | 'date'>, pernas: readonly PernaCandidata[]): boolean {
  const v = Math.abs(l.amount)
  return pernas.some((s) => s.type !== l.type && (s.type === 'DEBIT' || s.type === 'CREDIT') && s.bankAccountId !== l.bankAccountId
    && Math.abs(Math.abs(s.amount) - v) <= CENT_TOLERANCE
    && Math.abs(s.date.getTime() - l.date.getTime()) <= MAX_DELTA_DAYS * DIA + DIA / 2)
}

/** puro: o nome do pagador é o da casa? (a régua de sempre — só o NOME, nunca decide sozinha) */
export function nomeDaCasa(l: Pick<LinhaDoEspelho, 'type' | 'description' | 'counterpartyName'>, empresa: { cnpj: string | null; name: string } | null): boolean {
  return !!empresa && pagadorEhAPropriaEmpresa(`${l.description ?? ''} ${l.counterpartyName ?? ''}`, empresa)
}

/**
 * ⭐ As linhas (dentre as dadas) que SÃO a casa movendo o próprio dinheiro: nome da casa E perna
 * espelho. Uma consulta só pra janela inteira (as candidatas de todas as linhas juntas).
 */
export async function transferenciasDaCasa(
  db: PrismaClient, companyId: string, linhas: readonly LinhaDoEspelho[], empresa: { cnpj: string | null; name: string } | null,
): Promise<Set<string>> {
  const comNome = linhas.filter((l) => nomeDaCasa(l, empresa))
  if (comNome.length === 0) return new Set()
  const t = comNome.map((l) => l.date.getTime())
  const de = new Date(Math.min(...t) - (MAX_DELTA_DAYS + 1) * DIA)
  const ate = new Date(Math.max(...t) + (MAX_DELTA_DAYS + 1) * DIA)
  const pernas = await db.transaction.findMany({
    where: { bankAccount: { companyId }, type: { in: ['DEBIT', 'CREDIT'] }, lifecycle: 'EFFECTED', date: { gte: de, lte: ate }, id: { notIn: comNome.map((l) => l.id) } },
    select: { type: true, bankAccountId: true, amount: true, date: true },
  })
  return new Set(comNome.filter((l) => temPernaEspelho(l, pernas)).map((l) => l.id))
}

/** ⭐ a pergunta de UMA linha (as portas do aprender) */
export async function ehTransferenciaDaCasa(
  db: PrismaClient, companyId: string, l: LinhaDoEspelho, empresa: { cnpj: string | null; name: string } | null,
): Promise<boolean> {
  return (await transferenciasDaCasa(db, companyId, [l], empresa)).has(l.id)
}

/**
 * ⭐ a pergunta por ID (as portas do aprender): a linha é carregada AQUI — o valor serve só ao espelho,
 * e o corpo do aprender segue sem valor nenhum (R123: a chave nunca é o valor).
 */
export async function ehTransferenciaDaCasaPorId(
  db: PrismaClient, companyId: string, txId: string, empresa: { cnpj: string | null; name: string } | null,
): Promise<boolean> {
  const l = await db.transaction.findFirst({
    where: { id: txId, bankAccount: { companyId } },
    select: { id: true, type: true, bankAccountId: true, amount: true, date: true, description: true, counterpartyName: true },
  })
  return l ? ehTransferenciaDaCasa(db, companyId, l, empresa) : false
}
