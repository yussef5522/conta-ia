/**
 * ⭐⭐ O RADAR DA SEMANA + O "DAR NOME" (30/11/2026, lei `docs/contas-referencia.html` P4/P25).
 *
 * Os 7 dias a partir de HOJE (dia de Brasília — R92): quantas contas vencem e quanto; o que fica
 * além da semana; e as abertas SEM CATEGORIA (o banner "dar nome"). Leitura pura, a régua do
 * "em aberto" é a da lista (PAYABLE pendente, sem pagamento) e a empresa é o OR de sempre.
 */
import type { Prisma, PrismaClient } from '@prisma/client'
import { ramosDaEmpresaEmContaAPagar } from './list-filters'

export interface DiaDoRadar { dia: string; rotulo: string; hoje: boolean; n: number; v: number }
export interface Radar { dias: DiaDoRadar[]; semana: { n: number; v: number }; alem: { n: number; v: number }; semCategoria: { n: number; v: number } }

const DIAS = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB']
const r2 = (n: number) => Math.round(n * 100) / 100
const mais = (iso: string, d: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + d * 86_400_000).toISOString().slice(0, 10)

/** pura: monta o radar a partir das contas em aberto (o guard roda os pinos da lei aqui) */
export function montarRadar(abertas: ReadonlyArray<{ dueDate: Date | null; amount: number; categoryId: string | null }>, hoje: string): Radar {
  const dias: DiaDoRadar[] = Array.from({ length: 7 }, (_, i) => {
    const dia = mais(hoje, i)
    const d = new Date(`${dia}T00:00:00Z`)
    return { dia, rotulo: `${DIAS[d.getUTCDay()]} ${dia.slice(8, 10)}`, hoje: i === 0, n: 0, v: 0 }
  })
  const porDia = new Map(dias.map((d) => [d.dia, d]))
  const fimDaSemana = mais(hoje, 6)
  const alem = { n: 0, v: 0 }
  const semCategoria = { n: 0, v: 0 }
  for (const c of abertas) {
    if (!c.categoryId) { semCategoria.n++; semCategoria.v += c.amount }
    if (!c.dueDate) continue
    const k = c.dueDate.toISOString().slice(0, 10)
    const d = porDia.get(k)
    if (d) { d.n++; d.v += c.amount } else if (k > fimDaSemana) { alem.n++; alem.v += c.amount }
  }
  for (const d of dias) d.v = r2(d.v)
  const resto = dias.slice(1)
  return {
    dias,
    semana: { n: resto.reduce((s, d) => s + d.n, 0), v: r2(resto.reduce((s, d) => s + d.v, 0)) },
    alem: { n: alem.n, v: r2(alem.v) },
    semCategoria: { n: semCategoria.n, v: r2(semCategoria.v) },
  }
}

/**
 * ⭐ A régua do "em aberto" do radar — PORTA ÚNICA (08/12, R147 ⓐ): o radar desta tela e o RADAR DE TUDO
 * do fluxo de caixa (`lib/fluxo-caixa/radar-de-tudo.ts`) leem as contas por AQUI; uma 2ª cópia divergiria.
 */
export const whereContaAbertaDoRadar = (companyId: string): Prisma.TransactionWhereInput =>
  ({ lifecycle: 'PAYABLE', status: 'PENDING', paymentDate: null, type: 'DEBIT', OR: ramosDaEmpresaEmContaAPagar(companyId) })

export async function lerRadar(db: PrismaClient, companyId: string, hoje: string): Promise<Radar> {
  const abertas = await db.transaction.findMany({
    where: whereContaAbertaDoRadar(companyId),
    select: { dueDate: true, amount: true, categoryId: true },
  })
  return montarRadar(abertas, hoje)
}
