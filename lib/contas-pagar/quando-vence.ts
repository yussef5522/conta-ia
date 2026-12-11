/**
 * ⭐⭐⭐ R154 — QUANDO VENCE: AS SEMANAS DO MÊS (09/12/2026, lei `docs/cap-referencia-v1-3.html`, emenda v1.2).
 * ⭐⭐⭐ R160① (10/12/2026, lei `docs/cap-referencia-v1-7.html`) — A SEMANA É DO CALENDÁRIO: SEGUNDA → DOMINGO.
 *
 * O dono: *"semana sempre começa na primeira segunda do mês e vai até domingo; semana 2 segunda a domingo e
 * assim — não pode pegar terça ou quarta até outra quarta."* O mês se recorta NAS SEGUNDAS: a 1ª caixa vai do
 * dia 1 ao 1º domingo (parcial, rotulada pelas datas), as demais são seg→dom cheias, a última para no fim do
 * mês; depois o MÊS SEGUINTE em diante (JANEIRO →). Dez/2026: 01–06 · 07–13 · 14–20 · 21–27 · 28–31.
 * Cada caixa tem número (R152: semana passada sem resto = R$ 0,00 · 0 ✓) e é clicável (= filtro da mesa).
 *
 * ⛔⛔ Σ DAS CAIXAS ≡ TOTAL EM ABERTO, por CONSTRUÇÃO: o que venceu ANTES do mês e o que NÃO TEM data ganham
 * caixa própria quando existem (some quando é zero — como a coluna VENCIDO do radar). Nenhuma conta cai fora.
 *
 * ⚠️ A fonte é a régua dos CARDS (`buildPayableListWhere` + aberta = `status PENDING, paymentDate null`), não a
 * do radar: o teste prende Σ caixas ≡ VENCIDAS + HOJE + A VENCER ao centavo (R160④ — os cards são soberanos).
 *
 * ⭐ As faixas 0–7d · 8–14d · 15–30d · 31+d (o aging do dossiê) seguem vivas aqui como MEDIDA DE APOIO
 * (a rota as devolve; a tela as põe no ⓘ).
 */
import type { PrismaClient, Prisma } from '@prisma/client'
import { buildPayableListWhere, listPayableSchema } from './list-filters'

export type IdDaCaixa = 'ANTES' | 'S1' | 'S2' | 'S3' | 'S4' | 'S5' | 'S6' | 'PROXIMOS' | 'SEM_DATA'
export interface CaixaQuandoVence {
  id: IdDaCaixa
  rotulo: string
  /** recorte da mesa por vencimento (YYYY-MM-DD, inclusivo); null = aberto desse lado */
  de: string | null
  ate: string | null
  n: number
  v: number
  /** a semana inteira já passou (n>0 = vencida que ficou; n=0 = ✓) */
  passada: boolean
  temHoje: boolean
  /** a caixa só existe quando tem conta (ANTES e SEM_DATA) */
  condicional: boolean
}
export interface FaixaDeApoio { id: '0-7' | '8-14' | '15-30' | '31+'; n: number; v: number }
export interface QuandoVence { mes: string; caixas: CaixaQuandoVence[]; total: { n: number; v: number }; faixas: FaixaDeApoio[] }

const MESES = ['JANEIRO', 'FEVEREIRO', 'MARÇO', 'ABRIL', 'MAIO', 'JUNHO', 'JULHO', 'AGOSTO', 'SETEMBRO', 'OUTUBRO', 'NOVEMBRO', 'DEZEMBRO']
const ABREV = ['JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ']
const r2 = (n: number) => Math.round(n * 100) / 100
const dd = (n: number) => String(n).padStart(2, '0')
const diasAte = (de: string, ate: string) => Math.round((Date.parse(`${ate}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) / 86_400_000)

const DOW = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB']

/**
 * ⭐ R160① — as semanas CIVIS do mês (seg → dom), recortadas nas segundas. Pura; dia 1..último.
 * `[de, ate]` em dias do mês; a 1ª e a última podem ser parciais.
 */
export function semanasCivisDoMes(ano: number, mes: number): Array<[number, number]> {
  const ultimoDia = new Date(Date.UTC(ano, mes, 0)).getUTCDate()
  const fora: Array<[number, number]> = []
  let de = 1
  for (let d = 1; d <= ultimoDia; d++) {
    const domingo = new Date(Date.UTC(ano, mes - 1, d)).getUTCDay() === 0
    if (domingo || d === ultimoDia) { fora.push([de, d]); de = d + 1 }
  }
  return fora
}

/** ⭐ R160② — a semana civil (seg → dom) que contém `dia` (YYYY-MM-DD): a "esta semana" da tela inteira */
export function semanaCivilDe(dia: string): { de: string; ate: string } {
  const t = Date.parse(`${dia}T00:00:00Z`)
  const dow = new Date(t).getUTCDay()
  const seg = t - ((dow + 6) % 7) * 86_400_000
  return { de: new Date(seg).toISOString().slice(0, 10), ate: new Date(seg + 6 * 86_400_000).toISOString().slice(0, 10) }
}

/** pura: as caixas do mês de `hoje` a partir das abertas (dueDate na régua UTC do banco, como o radar) */
export function montarQuandoVence(abertas: ReadonlyArray<{ dueDate: Date | null; amount: number }>, hoje: string): QuandoVence {
  const [a, m] = hoje.split('-').map(Number)
  const mes = hoje.slice(0, 7)
  const iso = (d: number) => `${mes}-${dd(d)}`
  const dow = (d: number) => DOW[new Date(Date.UTC(a, m - 1, d)).getUTCDay()]
  const primeiroDoProximo = new Date(Date.UTC(a, m, 1)).toISOString().slice(0, 10)
  const semanas = semanasCivisDoMes(a, m).map(([de, ate], i): [IdDaCaixa, number, number] => [`S${i + 1}` as IdDaCaixa, de, ate])
  const caixas: CaixaQuandoVence[] = [
    { id: 'ANTES', rotulo: `ANTES DE ${ABREV[m - 1]}`, de: null, ate: new Date(Date.UTC(a, m - 1, 0)).toISOString().slice(0, 10), n: 0, v: 0, passada: true, temHoje: false, condicional: true },
    ...semanas.map(([id, de, ate]): CaixaQuandoVence => ({
      id, rotulo: `${dow(de)} ${dd(de)} – ${dow(ate)} ${dd(ate)}`,
      de: iso(de), ate: iso(ate), n: 0, v: 0, passada: iso(ate) < hoje, temHoje: iso(de) <= hoje && hoje <= iso(ate), condicional: false,
    })),
    { id: 'PROXIMOS', rotulo: `${MESES[m % 12]} →`, de: primeiroDoProximo, ate: null, n: 0, v: 0, passada: false, temHoje: false, condicional: false },
    { id: 'SEM_DATA', rotulo: 'SEM VENCIMENTO', de: null, ate: null, n: 0, v: 0, passada: false, temHoje: false, condicional: true },
  ]
  const por = new Map(caixas.map((c) => [c.id, c]))
  const faixas: FaixaDeApoio[] = [{ id: '0-7', n: 0, v: 0 }, { id: '8-14', n: 0, v: 0 }, { id: '15-30', n: 0, v: 0 }, { id: '31+', n: 0, v: 0 }]
  for (const c of abertas) {
    let alvo: CaixaQuandoVence
    if (!c.dueDate) alvo = por.get('SEM_DATA')!
    else {
      const k = c.dueDate.toISOString().slice(0, 10)
      if (k < `${mes}-01`) alvo = por.get('ANTES')!
      else if (k >= primeiroDoProximo) alvo = por.get('PROXIMOS')!
      else alvo = caixas.find((x) => x.de && x.ate && x.de <= k && k <= x.ate)!
      if (k >= hoje) {
        const d = diasAte(hoje, k)
        const f = faixas[d <= 7 ? 0 : d <= 14 ? 1 : d <= 30 ? 2 : 3]
        f.n++; f.v += c.amount
      }
    }
    alvo.n++; alvo.v += c.amount
  }
  for (const c of caixas) c.v = r2(c.v)
  for (const f of faixas) f.v = r2(f.v)
  const visiveis = caixas.filter((c) => !c.condicional || c.n > 0)
  return {
    mes, caixas: visiveis, faixas,
    total: { n: caixas.reduce((s, c) => s + c.n, 0), v: r2(caixas.reduce((s, c) => s + c.v, 0)) },
  }
}

/**
 * ⭐ a ABERTA da régua dos cards — VENCIDA ∪ VENCE_HOJE ∪ A_PAGAR é exatamente isto (a partição do
 * `whereDoStatus`: os três têm `status: 'PENDING', paymentDate: null` e cobrem toda dueDate + a nula).
 */
export function whereDasAbertasDosCards(empresaId: string): Prisma.TransactionWhereInput {
  const base = buildPayableListWhere(listPayableSchema.parse({ empresaId }))
  return { AND: [base as Prisma.TransactionWhereInput, { status: 'PENDING', paymentDate: null }] }
}

export async function lerQuandoVence(db: PrismaClient, empresaId: string, hoje: string): Promise<QuandoVence> {
  const abertas = await db.transaction.findMany({ where: whereDasAbertasDosCards(empresaId), select: { dueDate: true, amount: true } })
  return montarQuandoVence(abertas, hoje)
}
