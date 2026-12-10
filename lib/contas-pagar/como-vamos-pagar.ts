/**
 * ⭐⭐ R159③ — a faixa COMO VAMOS PAGAR · AS N ABERTAS (lei `docs/cap-referencia-v1-5.html`).
 *
 * As ABERTAS são as da régua dos CARDS (`whereDasAbertasDosCards`, a mesma do QUANDO VENCE): Σ caixas ≡ total em
 * aberto. O chip-fato "pagas no caixa <mês> = dinheiro ✓" é PAGA do mês ∩ `PAGA_NO_CAIXA` (a MESMA régua do `meioDaLinha`) — a
 * derivação é LEITURA, nada grava meio em conta paga.
 */
import type { PrismaClient, Prisma } from '@prisma/client'
import { listPayableSchema, baseDosKpisDePagas } from './list-filters'
import { whereDoStatus } from './escopo'
import { whereDasAbertasDosCards } from './quando-vence'
import { montarComoVamosPagar, PAGA_NO_CAIXA, type ComoVamosPagar } from './meio'

const r2 = (n: number) => Math.round(n * 100) / 100

/** o where das pagas no caixa do mês — exportado pra prova (a query mostrada no relatório é esta) */
export function whereDasPagasNoCaixa(empresaId: string, mes: string, now: Date): Prisma.TransactionWhereInput {
  const input = listPayableSchema.parse({ empresaId })
  return { AND: [baseDosKpisDePagas(input, now) as Prisma.TransactionWhereInput, whereDoStatus('PAGA', now, mes) as Prisma.TransactionWhereInput, PAGA_NO_CAIXA] }
}

export async function lerComoVamosPagar(db: PrismaClient, empresaId: string, mes: string, now: Date = new Date()): Promise<ComoVamosPagar> {
  const [abertas, caixa] = await Promise.all([
    db.transaction.findMany({ where: whereDasAbertasDosCards(empresaId), select: { amount: true, meioPlanejado: true } }),
    db.transaction.aggregate({ where: whereDasPagasNoCaixa(empresaId, mes, now), _count: true, _sum: { amount: true } }),
  ])
  return montarComoVamosPagar(abertas, { mes, n: caixa._count, v: r2(caixa._sum.amount ?? 0) })
}
