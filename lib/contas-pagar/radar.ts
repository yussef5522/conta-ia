/**
 * ⭐⭐ O RADAR DAS CONTAS + O "DAR NOME" (30/11/2026, lei `docs/contas-referencia.html` P4/P25;
 * ⭐⭐⭐ R153 — 09/12/2026, lei `docs/cap-referencia-v1-3.html`: O RADAR SOBE AO NÍVEL DO FLUXO).
 *
 * Os **14 dias** a partir de HOJE (dia de Brasília — R92): quantas contas vencem e quanto; a coluna
 * VENCIDO (o que venceu antes de hoje e segue aberto — só aparece quando há); o ALÉM (tudo depois do
 * 14º dia, AGREGADO, com número e com quantos dias ele soma); e as abertas SEM CATEGORIA (o banner).
 * Leitura pura; a régua do "em aberto" é a PORTA ÚNICA `whereContaAbertaDoRadar`, a MESMA do radar de
 * tudo do fluxo de caixa (teste perene: as duas telas leem o mesmo número).
 *
 * ⚠️ `semana` segue a régua de antes (R153②): os 6 dias DEPOIS de hoje — hoje tem pílula própria.
 * ⛔ Σ (vencido + 14 dias + além + sem vencimento) ≡ total em aberto — `total` existe pra isso ser provado.
 */
import type { Prisma, PrismaClient } from '@prisma/client'
import { ramosDaEmpresaEmContaAPagar } from './list-filters'

/** R153① — 14 dias (eram 7). ⚠️ O fluxo usa o mesmo número (`DIAS_DO_RADAR` do radar de tudo; o teste prende os dois). */
export const DIAS_DO_RADAR_DAS_CONTAS = 14

export interface DiaDoRadar { dia: string; rotulo: string; nome: string; hoje: boolean; n: number; v: number }
export interface Radar {
  dias: DiaDoRadar[]
  semana: { n: number; v: number }
  /** R153② — venceu antes de hoje e segue aberta (a coluna rose só existe quando n > 0) */
  vencido: { n: number; v: number }
  /** R153③④ — depois do 14º dia, AGREGADO: `dias` = quantos dias distintos ele soma (o ⓘ declara) */
  alem: { n: number; v: number; dias: number; de: string }
  /** aberta sem vencimento: não cabe em dia nenhum, mas é dívida (entra no total) */
  semVencimento: { n: number; v: number }
  semCategoria: { n: number; v: number }
  /** Σ de tudo acima (menos semCategoria, que é outro corte) — o total em aberto do radar */
  total: { n: number; v: number }
}

const DIAS = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB']
const NOMES = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']
const r2 = (n: number) => Math.round(n * 100) / 100
const mais = (iso: string, d: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + d * 86_400_000).toISOString().slice(0, 10)

/** pura: monta o radar a partir das contas em aberto (o guard roda os pinos da lei aqui) */
export function montarRadar(abertas: ReadonlyArray<{ dueDate: Date | null; amount: number; categoryId: string | null }>, hoje: string): Radar {
  const dias: DiaDoRadar[] = Array.from({ length: DIAS_DO_RADAR_DAS_CONTAS }, (_, i) => {
    const dia = mais(hoje, i)
    const d = new Date(`${dia}T00:00:00Z`)
    return { dia, rotulo: `${DIAS[d.getUTCDay()]} ${dia.slice(8, 10)}`, nome: `${NOMES[d.getUTCDay()]} ${dia.slice(8, 10)}/${dia.slice(5, 7)}`, hoje: i === 0, n: 0, v: 0 }
  })
  const porDia = new Map(dias.map((d) => [d.dia, d]))
  const vencido = { n: 0, v: 0 }
  const alem = { n: 0, v: 0 }
  const diasDoAlem = new Set<string>()
  const semVencimento = { n: 0, v: 0 }
  const semCategoria = { n: 0, v: 0 }
  for (const c of abertas) {
    if (!c.categoryId) { semCategoria.n++; semCategoria.v += c.amount }
    if (!c.dueDate) { semVencimento.n++; semVencimento.v += c.amount; continue }
    const k = c.dueDate.toISOString().slice(0, 10)
    const d = porDia.get(k)
    if (d) { d.n++; d.v += c.amount } else if (k < hoje) { vencido.n++; vencido.v += c.amount } else { alem.n++; alem.v += c.amount; diasDoAlem.add(k) }
  }
  for (const d of dias) d.v = r2(d.v)
  const resto = dias.slice(1, 7)
  const nDias = dias.reduce((s, d) => s + d.n, 0)
  const vDias = dias.reduce((s, d) => s + d.v, 0)
  return {
    dias,
    semana: { n: resto.reduce((s, d) => s + d.n, 0), v: r2(resto.reduce((s, d) => s + d.v, 0)) },
    vencido: { n: vencido.n, v: r2(vencido.v) },
    alem: { n: alem.n, v: r2(alem.v), dias: diasDoAlem.size, de: mais(hoje, DIAS_DO_RADAR_DAS_CONTAS) },
    semVencimento: { n: semVencimento.n, v: r2(semVencimento.v) },
    semCategoria: { n: semCategoria.n, v: r2(semCategoria.v) },
    total: { n: vencido.n + nDias + alem.n + semVencimento.n, v: r2(vencido.v + vDias + alem.v + semVencimento.v) },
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
