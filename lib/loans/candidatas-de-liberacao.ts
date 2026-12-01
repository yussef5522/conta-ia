// ⭐ PORTA ÚNICA — quais créditos do extrato podem ser a LIBERAÇÃO de um contrato.
//
// Extraída de `linkar-liberacao/route.ts` (R103, 01/12/2026) porque a CONFERÊNCIA do contrato lido
// do PDF precisa mostrar a entrada ANTES do contrato existir (faixa roxa da TELA 4). Duas cópias da
// mesma consulta divergiriam no primeiro ajuste de janela — a doença "N caminhos, 1 esquecido".
//
// ⭐ R103 (1.6): a entrada pode já estar CONCILIADA (par da renovação) — o vínculo só aponta
// `Loan.disbursementTransactionId` pra ela; nunca cria lançamento (dinheiro não duplica).

import type { PrismaClient } from '@prisma/client'

export const JANELA_DIAS_LIBERACAO = 15
export const TOLERANCIA_VALOR_LIBERACAO = 0.05

export interface CandidataDeLiberacao {
  id: string
  date: string
  amount: number
  description: string
  deltaDays: number
  /** true = a entrada já está conciliada (ex.: par da renovação) — vincular não muda isso */
  conciliada: boolean
}

export async function candidatasDeLiberacao(
  db: Pick<PrismaClient, 'transaction'>,
  q: { bankAccountId: string; principal: number; disbursementDate: Date },
): Promise<CandidataDeLiberacao[]> {
  const ms = JANELA_DIAS_LIBERACAO * 86400000
  const candidates = await db.transaction.findMany({
    where: {
      bankAccountId: q.bankAccountId,
      type: 'CREDIT',
      origin: 'OFX',
      amount: { gte: q.principal * (1 - TOLERANCIA_VALOR_LIBERACAO), lte: q.principal * (1 + TOLERANCIA_VALOR_LIBERACAO) },
      date: { gte: new Date(q.disbursementDate.getTime() - ms), lte: new Date(q.disbursementDate.getTime() + ms) },
      loanDisbursement: null,
    },
    select: { id: true, date: true, amount: true, description: true, status: true },
    orderBy: [{ date: 'asc' }, { amount: 'desc' }],
    take: 20,
  })
  return candidates
    .map((c) => {
      const dDays = Math.abs((c.date.getTime() - q.disbursementDate.getTime()) / 86400000)
      const score = dDays * 100 + Math.abs(c.amount - q.principal)
      return {
        c,
        score,
        out: {
          id: c.id,
          date: c.date.toISOString(),
          amount: c.amount,
          description: c.description,
          deltaDays: Math.round(dDays),
          conciliada: c.status === 'RECONCILED',
        },
      }
    })
    .sort((a, b) => a.score - b.score)
    .slice(0, 5)
    .map((x) => x.out)
}
