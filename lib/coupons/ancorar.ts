// ⭐ R141 — a duração do cupom ganha DATA no 1º ciclo PAGO (Sprint Admin v3, 08/12/2026).
// Porta única: a ativação pelo checkout, a ativação sem gateway (cortesia) e a emissão da régua chamam esta.
// Idempotente: só age com `descontoAncorar` preenchido, e o apaga na MESMA escrita (WHERE repete o lido).
import type { Prisma } from '@prisma/client'
import type { Ciclo } from '@/lib/cobranca/regua'
import { descontoAteAncorado } from './efeito'

type Tx = Prisma.TransactionClient

export async function ancorarDuracaoSePendente(tx: Tx, subscriptionId: string, inicio: Date, ciclo: Ciclo): Promise<Date | null> {
  const s = await tx.subscription.findUnique({ where: { id: subscriptionId }, select: { descontoAncorar: true } })
  if (!s?.descontoAncorar) return null
  const ate = descontoAteAncorado(s.descontoAncorar, inicio, ciclo)
  const r = await tx.subscription.updateMany({
    where: { id: subscriptionId, descontoAncorar: s.descontoAncorar },
    data: { descontoAte: ate, descontoAncorar: null },
  })
  return r.count === 1 ? ate : null
}
