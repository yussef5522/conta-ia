/**
 * ⭐⭐ O RADAR DAS CONTAS + O "DAR NOME" (30/11/2026, lei `docs/contas-referencia.html` P4/P25;
 * ⭐⭐⭐ R153 — 09/12/2026, lei `docs/cap-referencia-v1-3.html` → hoje `docs/cap-referencia-v1-4.html`: O RADAR SOBE AO NÍVEL DO FLUXO).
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
export interface ContaDoCard { nome: string; semDono: boolean; v: number }
export interface Radar {
  dias: DiaDoRadar[]
  semana: { n: number; v: number }
  /**
   * R153② — venceu antes de hoje e segue aberta (a coluna rose só existe quando n > 0).
   * ⭐ v1.4 PELE ④ — o card VENCIDAS mostra as contas DENTRO: `maiores` (as 2 de maior valor, o favorecido
   * do cadastro; sem cadastro = a descrição, `semDono`) e `desde` (o vencimento da mais velha, YYYY-MM-DD).
   */
  vencido: { n: number; v: number; desde: string | null; maiores: ContaDoCard[] }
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
export interface AbertaDoRadar { dueDate: Date | null; amount: number; categoryId: string | null; nome?: string; semDono?: boolean }
export function montarRadar(abertas: ReadonlyArray<AbertaDoRadar>, hoje: string): Radar {
  const dias: DiaDoRadar[] = Array.from({ length: DIAS_DO_RADAR_DAS_CONTAS }, (_, i) => {
    const dia = mais(hoje, i)
    const d = new Date(`${dia}T00:00:00Z`)
    return { dia, rotulo: `${DIAS[d.getUTCDay()]} ${dia.slice(8, 10)}`, nome: `${NOMES[d.getUTCDay()]} ${dia.slice(8, 10)}/${dia.slice(5, 7)}`, hoje: i === 0, n: 0, v: 0 }
  })
  const porDia = new Map(dias.map((d) => [d.dia, d]))
  const vencido = { n: 0, v: 0 }
  const vencidas: Array<{ k: string; c: AbertaDoRadar }> = []
  const alem = { n: 0, v: 0 }
  const diasDoAlem = new Set<string>()
  const semVencimento = { n: 0, v: 0 }
  const semCategoria = { n: 0, v: 0 }
  for (const c of abertas) {
    if (!c.categoryId) { semCategoria.n++; semCategoria.v += c.amount }
    if (!c.dueDate) { semVencimento.n++; semVencimento.v += c.amount; continue }
    const k = c.dueDate.toISOString().slice(0, 10)
    const d = porDia.get(k)
    if (d) { d.n++; d.v += c.amount } else if (k < hoje) { vencido.n++; vencido.v += c.amount; vencidas.push({ k, c }) } else { alem.n++; alem.v += c.amount; diasDoAlem.add(k) }
  }
  for (const d of dias) d.v = r2(d.v)
  const resto = dias.slice(1, 7)
  const nDias = dias.reduce((s, d) => s + d.n, 0)
  const vDias = dias.reduce((s, d) => s + d.v, 0)
  return {
    dias,
    semana: { n: resto.reduce((s, d) => s + d.n, 0), v: r2(resto.reduce((s, d) => s + d.v, 0)) },
    vencido: {
      n: vencido.n, v: r2(vencido.v),
      desde: vencidas.reduce<string | null>((m, x) => (m === null || x.k < m ? x.k : m), null),
      maiores: [...vencidas].sort((a, b) => b.c.amount - a.c.amount || a.k.localeCompare(b.k)).slice(0, 2)
        .map(({ c }) => ({ nome: c.nome ?? '', semDono: c.semDono ?? false, v: r2(c.amount) })),
    },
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
/**
 * ⭐ v1.4 PELE ④ — as leituras dos cards, PURAS sobre o radar (o número é o do motor, nunca recalculado na tela):
 *   · `proximoDiaComConta` — o 1º dia DEPOIS de hoje com conta (o chip do VENCE HOJE). `amanha` só quando é
 *     literalmente o dia seguinte — rótulo nunca promete mais do que entrega.
 *   · `picoDosProximos` — o maior dia depois de hoje dentro dos 14 (o chip do A VENCER).
 */
export function proximoDiaComConta(r: Radar): { dia: DiaDoRadar; amanha: boolean } | null {
  const i = r.dias.findIndex((d, j) => j > 0 && d.n > 0)
  return i < 0 ? null : { dia: r.dias[i], amanha: i === 1 }
}
export function picoDosProximos(r: Radar): DiaDoRadar | null {
  return r.dias.slice(1).reduce<DiaDoRadar | null>((m, d) => (d.n > 0 && (m === null || d.v > m.v) ? d : m), null)
}

export const whereContaAbertaDoRadar = (companyId: string): Prisma.TransactionWhereInput =>
  ({ lifecycle: 'PAYABLE', status: 'PENDING', paymentDate: null, type: 'DEBIT', OR: ramosDaEmpresaEmContaAPagar(companyId) })

export async function lerRadar(db: PrismaClient, companyId: string, hoje: string): Promise<Radar> {
  const abertas = await db.transaction.findMany({
    where: whereContaAbertaDoRadar(companyId),
    select: { dueDate: true, amount: true, categoryId: true, description: true, supplier: { select: { razaoSocial: true } }, employee: { select: { nome: true } } },
  })
  return montarRadar(abertas.map((a) => {
    const dono = a.supplier?.razaoSocial?.trim() || a.employee?.nome?.trim() || ''
    return { dueDate: a.dueDate, amount: a.amount, categoryId: a.categoryId, nome: dono || a.description.trim(), semDono: !dono }
  }), hoje)
}
