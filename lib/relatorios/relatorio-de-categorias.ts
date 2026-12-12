/**
 * ⭐⭐⭐ R169 — A PORTA ÚNICA do relatório "Análise por categoria" (a tela E o export leem DAQUI).
 *
 *   - RECEITA  → régua do R146 (`whereDasReceitas` + `soReceitasDaDre`), "dar nome ⚠" fora da soma;
 *   - DESPESA  → o número da DRE por construção (`computeDreResult`, a função da rota da DRE) +
 *                a fila "a classificar ⚠" fora da soma;
 *   - TODOS    → morre como soma única: ENTRADAS × SAÍDAS, cada bloco com o seu total. Nunca um
 *                total combinado (3.546.799,61 de "movimentações" na Caçula de nov nunca mais).
 */
import { prisma } from '@/lib/db'
import { computeDreResult } from '@/app/api/empresas/[id]/dre/route'
import { computeTopCategorias, topDeBaldes, type CategoriaInputTx, type TopCategoriasResult } from '@/lib/relatorios/categorias'
import { whereDasReceitas, soReceitasDaDre, type DarNome } from '@/lib/relatorios/regua-da-receita'
import { whereDasDespesas, despesasDaDre, despesasAClassificar, totalDeDespesasDaDre } from '@/lib/relatorios/regua-da-despesa'
import { renovacoesDoPeriodo, idsDosPares } from '@/lib/fluxo-caixa/renovacao'

export type Regime = 'competencia' | 'caixa'
export interface Periodo { start: Date; end: Date }

export type BlocoDeReceitas = TopCategoriasResult & { darNome: DarNome }
export type BlocoDeDespesas = TopCategoriasResult & { aClassificar: DarNome }

export type RelatorioDeCategorias =
  | ({ tipo: 'RECEITA' } & BlocoDeReceitas)
  | ({ tipo: 'DESPESA'; darNome: null } & BlocoDeDespesas)
  | { tipo: 'TODOS'; entradas: BlocoDeReceitas; saidas: BlocoDeDespesas }

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100

export async function receitasDoPeriodo(empresaId: string, periodo: Periodo, regime: Regime, topN: number): Promise<BlocoDeReceitas> {
  const txs = await prisma.transaction.findMany({
    where: whereDasReceitas(empresaId, periodo, regime),
    select: {
      amount: true, type: true, date: true, competenceDate: true, paymentDate: true, categoryId: true,
      category: { select: { id: true, name: true, dreGroup: true } },
    },
    take: 50_000,
  })
  const inputTxs: CategoriaInputTx[] = txs.map((t) => ({
    date: regime === 'caixa' ? (t.paymentDate ?? t.date) : (t.competenceDate ?? t.date),
    amount: t.amount,
    type: t.type,
    categoryId: t.category?.id ?? null,
    categoryName: t.category?.name ?? null,
    dreGroup: t.category?.dreGroup ?? null,
  }))
  // ⭐ R146: sem categoria → "dar nome ⚠" (não soma em silêncio); fora da DRE → fora
  const receitas = soReceitasDaDre(inputTxs)
  const top = computeTopCategorias({ txs: receitas.txs, start: periodo.start, end: periodo.end, tipo: 'RECEITA', topN })
  return { ...top, darNome: receitas.darNome }
}

export async function despesasDoPeriodo(empresaId: string, periodo: Periodo, regime: Regime, topN: number): Promise<BlocoDeDespesas> {
  // a MESMA função que a rota da DRE chama — régua, juros da parcela e estorno de cartão iguais por construção
  const dre = await computeDreResult(empresaId, {
    startDate: periodo.start,
    endDate: periodo.end,
    regime: regime === 'caixa' ? 'cash' : 'competence',
    view: 'realizado',
    searchRange: periodo,
    comparison: undefined,
  })
  const top = topDeBaldes(despesasDaDre(dre.groups), topN)

  // a fila "a classificar ⚠": débitos sem nome dentro da régua, fora o par de renovação R67
  const [semNome, pares] = await Promise.all([
    prisma.transaction.findMany({
      where: whereDasDespesas(empresaId, periodo, regime),
      select: { id: true, amount: true, categoryId: true, category: { select: { dreGroup: true } } },
      take: 50_000,
    }),
    renovacoesDoPeriodo(prisma, empresaId, { de: periodo.start, ate: periodo.end }),
  ])
  const aClassificar = despesasAClassificar(
    semNome.map((t) => ({ id: t.id, amount: t.amount, categoryId: t.categoryId, dreGroup: t.category?.dreGroup ?? null })),
    new Set(idsDosPares(pares)),
  )
  // o total é o NÚMERO DA DRE (a soma das linhas é a mesma conta — o teste prova)
  return { ...top, totalAmount: r2(totalDeDespesasDaDre(dre.totals)), aClassificar }
}

export async function relatorioDeCategorias(
  empresaId: string,
  input: { tipo: 'DESPESA' | 'RECEITA' | 'TODOS'; periodo: Periodo; regime: Regime; topN: number },
): Promise<RelatorioDeCategorias> {
  const { tipo, periodo, regime, topN } = input
  if (tipo === 'RECEITA') return { tipo, ...(await receitasDoPeriodo(empresaId, periodo, regime, topN)) }
  if (tipo === 'DESPESA') return { tipo, darNome: null, ...(await despesasDoPeriodo(empresaId, periodo, regime, topN)) }
  const [entradas, saidas] = await Promise.all([
    receitasDoPeriodo(empresaId, periodo, regime, topN),
    despesasDoPeriodo(empresaId, periodo, regime, topN),
  ])
  return { tipo: 'TODOS', entradas, saidas }
}
