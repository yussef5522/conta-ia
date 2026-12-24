// ⭐⭐ R234 — O PAINEL DA FILA (lei docs/recebimentos-referencia-v4.html · v4 parte 2, 24/12/2026). PURO.
//
// As 3 zonas do painel e a coluna BOLETO da linha decidem AQUI; a tela só desenha.
//   ① CHEGOU × RECEBIDA por dia     → `diasDoMes` (o servidor conta; aqui a régua das barras)
//   ② ESPERA NA FILA                → `faixasDeEspera` — a MESMA régua da coluna ESPERA (`esperandoDias`, dias cheios)
//   ③ OS BOLETOS DA FILA            → `boletosDaFila` — semana de SEGUNDA a DOMINGO; as parcelas que valem (XML ou
//                                     ajustadas, `combinadosDasNotas`), das COMPRAS da fila. NÃO soma no Contas a Pagar
//                                     (R200 ⑤): entra ao receber.
// ⛔ O relógio só EXIBE: `hoje` chega como dia do Brasil (`YYYY-MM-DD`) e nada aqui decide estado por data.
import { segundaDaSemana } from '@/lib/vendas/dia-a-dia'

const r2 = (n: number) => Math.round(n * 100) / 100
const DIA = 86_400_000
const dt = (d: string) => Date.parse(`${d}T00:00:00Z`)
const str = (t: number) => new Date(t).toISOString().slice(0, 10)
const somaDias = (d: string, n: number) => str(dt(d) + n * DIA)
const DOW = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
export const diaDaSemana = (d: string) => DOW[new Date(dt(d)).getUTCDay()]
const ddmm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`

/* ── ② ESPERA ─────────────────────────────────────────────────────────────────────────────────────────── */
export type IdDaFaixa = 'ate2' | 'ate7' | 'ate30' | 'mais30'
export const FAIXAS_DE_ESPERA: ReadonlyArray<{ id: IdDaFaixa; rotulo: string; de: number; ate: number; tom: '' | 'w-a' | 'w-r' }> = [
  { id: 'ate2', rotulo: 'até 2 dias', de: 0, ate: 2, tom: '' },
  { id: 'ate7', rotulo: '3 a 7 dias', de: 3, ate: 7, tom: '' },
  { id: 'ate30', rotulo: '8 a 30 dias', de: 8, ate: 30, tom: 'w-a' },
  { id: 'mais30', rotulo: 'mais de 30 dias', de: 31, ate: Number.POSITIVE_INFINITY, tom: 'w-r' },
]
/** a faixa de uma linha pela régua da coluna (nota sem emissão = "até 2 dias": 0 dia cheio medido) */
export const faixaDaEspera = (dias: number | null): IdDaFaixa => {
  const d = Math.max(0, dias ?? 0)
  return FAIXAS_DE_ESPERA.find((f) => d >= f.de && d <= f.ate)!.id
}
/** a cor da coluna ESPERA da linha (mais de 7 âmbar, mais de 30 rose) — a mesma régua da zona */
export const tomDaEspera = (dias: number | null): '' | 'w-amb' | 'w-ros' => ((dias ?? 0) > 30 ? 'w-ros' : (dias ?? 0) > 7 ? 'w-amb' : '')

export function faixasDeEspera<T extends { esperandoDias: number | null; vNF: number | null }>(linhas: readonly T[]) {
  return FAIXAS_DE_ESPERA.map((f) => {
    const xs = linhas.filter((l) => faixaDaEspera(l.esperandoDias) === f.id)
    return { ...f, n: xs.length, v: r2(xs.reduce((t, l) => t + (l.vNF ?? 0), 0)) }
  })
}

/* ── ③ OS BOLETOS DA FILA ─────────────────────────────────────────────────────────────────────────────── */
export interface Parcela { dVenc: string; valor: number }
export type IdDoBalde = 'vencido' | 'esta' | 'prox1' | 'prox2' | 'depois'

/** o balde de um vencimento: antes de hoje · até o domingo desta semana · as 2 semanas seguintes (seg→dom) · depois */
export function baldeDoVencimento(dVenc: string, hoje: string): IdDoBalde {
  if (dVenc < hoje) return 'vencido'
  const seg = segundaDaSemana(hoje)
  if (dVenc <= somaDias(seg, 6)) return 'esta'
  if (dVenc <= somaDias(seg, 13)) return 'prox1'
  if (dVenc <= somaDias(seg, 20)) return 'prox2'
  return 'depois'
}

/** os rótulos dos baldes no dia de hoje: "até dom 27 · esta semana" · "seg 28/12 – dom 03/01" · … */
export function rotulosDosBaldes(hoje: string): Record<IdDoBalde, string> {
  const seg = segundaDaSemana(hoje)
  const dom = somaDias(seg, 6)
  const s1 = somaDias(seg, 7), d1 = somaDias(seg, 13), s2 = somaDias(seg, 14), d2 = somaDias(seg, 20)
  // o mês só aparece no 1º dia do intervalo quando os dois caem no mesmo mês ("seg 04 – dom 10/01")
  const faixa = (a: string, b: string) => `seg ${a.slice(5, 7) === b.slice(5, 7) ? a.slice(8, 10) : ddmm(a)} – dom ${ddmm(b)}`
  return { vencido: 'vencido', esta: `até dom ${dom.slice(8, 10)}`, prox1: faixa(s1, d1), prox2: faixa(s2, d2), depois: 'depois' }
}

export function boletosDaFila<T extends { parcelas: readonly Parcela[] }>(linhas: readonly T[], hoje: string) {
  const ordem: IdDoBalde[] = ['vencido', 'esta', 'prox1', 'prox2', 'depois']
  const rot = rotulosDosBaldes(hoje)
  const acc = new Map<IdDoBalde, { n: number; v: number }>(ordem.map((b) => [b, { n: 0, v: 0 }]))
  for (const l of linhas) for (const p of l.parcelas) { const a = acc.get(baldeDoVencimento(p.dVenc, hoje))!; a.n++; a.v += p.valor }
  const baldes = ordem.map((id) => ({ id, rotulo: rot[id], n: acc.get(id)!.n, v: r2(acc.get(id)!.v), tom: id === 'vencido' ? 'w-r' : id === 'esta' ? 'w-a' : '' }))
  return { baldes, total: { n: baldes.reduce((t, b) => t + b.n, 0), v: r2(baldes.reduce((t, b) => t + b.v, 0)) } }
}

/** R236 ② — a coluna BOLETO: o 1º vencimento + quantas; vencido em rose, até domingo em âmbar; sem parcela = null ("—") */
export function boletoDaLinha(parcelas: readonly Parcela[], hoje: string): null | { dVenc: string; rotulo: string; dica: string; balde: IdDoBalde; tom: '' | 'r-venc' | 'r-hoje' } {
  if (!parcelas.length) return null
  const p = [...parcelas].sort((a, b) => a.dVenc.localeCompare(b.dVenc))[0]
  const balde = baldeDoVencimento(p.dVenc, hoje)
  const dias = Math.round((dt(p.dVenc) - dt(hoje)) / DIA)
  const dica = balde === 'vencido' ? 'vencido'
    : parcelas.length > 1 ? `${parcelas.length} boletos`
    : dias === 0 ? 'hoje' : dias === 1 ? 'amanhã' : `em ${dias} dias`
  return { dVenc: p.dVenc, rotulo: `${diaDaSemana(p.dVenc)} ${ddmm(p.dVenc)}`, dica, balde, tom: balde === 'vencido' ? 'r-venc' : balde === 'esta' ? 'r-hoje' : '' }
}

/* ── ① CHEGOU × RECEBIDA ──────────────────────────────────────────────────────────────────────────────── */
export interface DiaDoMes { dia: string; chegaram: number; chegou: number; recebidas: number; recebida: number; semDownload: boolean }

/** os dias do mês que JÁ EXISTEM (dia futuro não se desenha): o mês inteiro no passado, até hoje no mês corrente */
export function diasQueExistem(mes: string, hoje: string): string[] {
  const [a, m] = mes.split('-').map(Number)
  const ultimo = new Date(Date.UTC(a, m, 0)).getUTCDate()
  const out: string[] = []
  for (let d = 1; d <= ultimo; d++) {
    const dia = `${mes}-${String(d).padStart(2, '0')}`
    if (dia > hoje) break
    out.push(dia)
  }
  return out
}

/** a régua das barras: MESMA escala nas duas séries — a maior barra do mês = 100%; zero = sem barra; > 0 nunca some (≥ 1,2%) */
export function alturasDoGrafico(dias: readonly DiaDoMes[]) {
  const teto = Math.max(0, ...dias.map((d) => Math.max(d.chegou, d.recebida)))
  const alt = (v: number) => (v <= 0 || teto <= 0 ? 0 : Math.max(1.2, (v / teto) * 100))
  return { teto, barras: dias.map((d) => ({ dia: d.dia, c: alt(d.chegou), r: alt(d.recebida) })) }
}

/** o eixo: 2 marcas redondas (metade e topo) — "25 mil" · "50 mil" */
export function eixoDoGrafico(teto: number): Array<{ valor: number; rotulo: string; pct: number }> {
  if (teto <= 0) return []
  // a marca redonda nunca passa do topo (a régua das barras é o teto): o maior passo "bonito" com 2 × passo ≤ teto
  const passos = [1, 2.5, 5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10_000, 25_000, 50_000, 100_000, 250_000, 500_000, 1_000_000]
  const passo = [...passos].reverse().find((p) => p * 2 <= teto) ?? teto / 2
  const rot = (v: number) => (v >= 1000 ? `${(v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil` : v.toLocaleString('pt-BR', { maximumFractionDigits: 2 }))
  return [passo, passo * 2].map((v) => ({ valor: v, rotulo: rot(v), pct: (v / teto) * 100 }))
}
