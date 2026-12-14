/**
 * ⭐⭐ A TRAVA DA CONTAGEM — PORTA ÚNICA (25/11 + 27/11/2026).
 *
 * "Este item foi CONTADO depois que o dia da venda começou?" Se sim, a contagem já viu a prateleira
 * com aquela venda dentro — tirar de novo seria tirar duas vezes. Quem pergunta:
 *   · a pergunta de acerto da ficha tardia (`ficha-tardia.ts`) — o item contado fica FORA do acerto;
 *   · o REPROCESSO de um dia já fechado (`baixa-venda.ts`) — o item contado não é estornado nem
 *     rebaixado: a baixa original fica de pé, a contagem já fixou a verdade dele.
 * ⛔ Uma régua só: contagem CANCELADA não trava; a janela começa na virada do dia operacional.
 */
import type { Prisma, PrismaClient } from '@prisma/client'
import { HORA_VIRADA_DIA } from '@/lib/suit/regua-sombra'

type Db = PrismaClient | Prisma.TransactionClient

/** o instante em que o dia operacional da venda COMEÇA (relógio da API, UTC) — contagem daí em diante já viu a venda */
export const inicioDoDiaDaVenda = (dia: string) => new Date(`${dia}T${HORA_VIRADA_DIA}Z`)

/** itemId → a contagem VIVA mais recente desde o início do dia `dia` (só os contados aparecem) */
export async function contadosDesdeODia(db: Db, companyId: string, dia: string, itemIds: string[]): Promise<Map<string, Date>> {
  return contadosDesde(db, companyId, inicioDoDiaDaVenda(dia), itemIds)
}

/**
 * ⭐ A MESMA régua, por INSTANTE (13/12 — R179 ④ "corrigir esta nota" respeita a âncora): a última
 * contagem VIVA (não cancelada) de cada item feita a partir de `desde`. Porta única: o "por dia"
 * acima chama esta.
 */
export async function contadosDesde(db: Db, companyId: string, desde: Date, itemIds: string[]): Promise<Map<string, Date>> {
  const out = new Map<string, Date>()
  if (!itemIds.length) return out
  const contados = await db.stockContagemItem.findMany({
    where: { companyId, itemId: { in: itemIds }, contadoEm: { gte: desde } },
    select: { itemId: true, contadoEm: true, contagemId: true },
    orderBy: { contadoEm: 'desc' },
  })
  if (!contados.length) return out
  const vivas = new Set((await db.stockContagem.findMany({
    where: { companyId, id: { in: [...new Set(contados.map((c) => c.contagemId))] }, NOT: { status: 'CANCELADA' } },
    select: { id: true },
  })).map((c) => c.id))
  for (const c of contados) if (vivas.has(c.contagemId) && !out.has(c.itemId) && c.contadoEm) out.set(c.itemId, c.contadoEm)
  return out
}

/**
 * ⭐ A PRIMEIRA contagem VIVA do item a partir de `desde` — a que ABSORVEU o que veio antes (R179 ④:
 * o "corrigir esta nota" anterior à contagem desfaz a parte fantasma do ajuste dela, ao MESMO custo
 * que ela usou). Mesma régua de "viva" (não CANCELADA) do `contadosDesde`.
 */
export async function primeiraContagemDesde(db: Db, companyId: string, desde: Date, itemId: string): Promise<{ contadoEm: Date; custoUnitario: number } | null> {
  const linhas = await db.stockContagemItem.findMany({
    where: { companyId, itemId, contadoEm: { gte: desde } },
    select: { contadoEm: true, contagemId: true, custoUnitario: true },
    orderBy: { contadoEm: 'asc' },
  })
  if (!linhas.length) return null
  const vivas = new Set((await db.stockContagem.findMany({
    where: { companyId, id: { in: [...new Set(linhas.map((c) => c.contagemId))] }, NOT: { status: 'CANCELADA' } },
    select: { id: true },
  })).map((c) => c.id))
  const l = linhas.find((c) => vivas.has(c.contagemId) && c.contadoEm)
  return l ? { contadoEm: l.contadoEm, custoUnitario: l.custoUnitario } : null
}
