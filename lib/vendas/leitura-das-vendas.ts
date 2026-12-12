/**
 * ⭐⭐⭐ R142 — A PORTA DE LEITURA DA DONA ÚNICA (lei `docs/vendas-referencia-v1.html`).
 *
 * "Quanto vendi por dia" sai DAQUI para a tela de Vendas, a Mesa e a margem ("Vendeu"). Tudo
 * vem da `VendaDiaria`:
 *   - origem PDV      → o VENDIDO do dia (quando existe, manda); ⭐ R166: o dia com PDV no estoque e
 *                       sem linha gravada é EXIBIDO pelo PDV também (mesma partição — `partesDoPdv`);
 *   - origem EXTRATO_INFERIDO → o vendido do dia SEM PDV (o `~`) e, sempre, o RECEBIDO;
 *   - origem MANUAL   → venda lançada à mão: soma no vendido do dia.
 * O `stock_venda_*` entra só pelo que a VendaDiaria não guarda: unidades e "o dia tem import"
 * (o passado não se reprocessa — um dia antigo com import e sem linha PDV não acende "importar ⚠").
 *
 * ⚠️ E o "caiu no banco" é a régua do FLUXO (crédito RECEITA_BRUTA pela data do banco, dentro do
 * dinheiro real R67) — um número só também entre as duas telas.
 */
import type { PrismaClient } from '@prisma/client'
import { whereCruzaOMes } from './janela-mes'
import { montarDias, vendidoDoPeriodo, type DiaDeVenda, type EntradaDoExtrato } from './dia-a-dia'
import { totaisDoPdvPorDia } from '@/lib/stock/vendas/total-do-pdv'
import { whereFluxoCaixa } from '@/lib/fluxo-caixa/motor'
import { ORIGEM_EXTRATO, ORIGEM_MANUAL, ORIGEM_PDV, partesDoPdv, pesosDaSuitPorDia } from './venda-do-pdv'
import type { Meio } from './meio'

const DIA_MS = 86_400_000
const dia = (d: Date) => d.toISOString().slice(0, 10)
const dt = (s: string) => new Date(`${s}T00:00:00.000Z`)
const round2 = (n: number) => Math.round((n + 1e-9) * 100) / 100

export interface LinhaDaDona {
  dataCompetencia: Date
  dataCompetenciaFim: Date
  meio: string
  valorLiquido: number
  origem: string
}

export interface LeituraDasVendas {
  dias: DiaDeVenda[]
  /** as linhas EXTRATO_INFERIDO que cruzam o recorte — o RECEBIDO (faixa) lê só elas */
  linhasDoExtrato: LinhaDaDona[]
  moduleInicio: string | null
  /** dias com import no PDV (stock) — para estados e conferência */
  temImport: Set<string>
}

export async function lerDiasDeVenda(
  db: PrismaClient,
  companyId: string,
  de: string,
  ate: string,
  hoje: string,
): Promise<LeituraDasVendas> {
  const ateEx = new Date(dt(ate).getTime() + DIA_MS)
  const [primeira, linhas, pdvStock, importsDaEmpresa, pesosSuit] = await Promise.all([
    db.regraRecebimento.findFirst({ where: { companyId }, orderBy: { vigenteDe: 'asc' }, select: { vigenteDe: true } }),
    db.vendaDiaria.findMany({
      where: { companyId, ...whereCruzaOMes(dt(de), ateEx) },
      orderBy: { dataCompetencia: 'asc' },
      select: { dataCompetencia: true, dataCompetenciaFim: true, meio: true, valorLiquido: true, origem: true },
    }),
    totaisDoPdvPorDia(companyId, dt(de), ateEx, db),
    db.stockVendaImport.count({ where: { companyId } }),
    pesosDaSuitPorDia(db, companyId, de, ate),
  ])
  return montarLeitura(linhas, pdvStock, primeira ? dia(primeira.vigenteDe) : null, de, ate, hoje, importsDaEmpresa > 0, pesosSuit)
}

/** PURA — separa as origens e monta os dias (testável sem banco) */
export function montarLeitura(
  linhas: LinhaDaDona[],
  pdvStock: Map<string, { vendeu: number; unidades: number; produtos?: number; complementos?: number }>,
  moduleInicio: string | null,
  de: string,
  ate: string,
  hoje: string,
  /** a empresa tem PDV (algum import, em qualquer data)? sem PDV, nenhum dia "pede import" */
  empresaTemPdv = true,
  /** R166 — os pesos por meio da Suit nos dias que ELA entregou (`pesosDaSuitPorDia`); ausente = OUTRO */
  pesosSuit: ReadonlyMap<string, ReadonlyMap<Meio, number>> = new Map(),
): LeituraDasVendas {
  const pdv = new Map<string, { vendeu: number; unidades: number; produtos?: number; complementos?: number; porMeio: Record<string, number> }>()
  const manual = new Map<string, Record<string, number>>()
  const extrato: EntradaDoExtrato[] = []
  const linhasDoExtrato: LinhaDaDona[] = []
  for (const l of linhas) {
    const d = dia(l.dataCompetencia)
    if (l.origem === ORIGEM_PDV) {
      const st = pdvStock.get(d)
      const cur = pdv.get(d) ?? { vendeu: 0, unidades: st?.unidades ?? 0, produtos: st?.produtos, complementos: st?.complementos, porMeio: {} }
      cur.vendeu = round2(cur.vendeu + l.valorLiquido)
      cur.porMeio[l.meio] = round2((cur.porMeio[l.meio] ?? 0) + l.valorLiquido)
      pdv.set(d, cur)
    } else if (l.origem === ORIGEM_MANUAL) {
      const cur = manual.get(d) ?? {}
      cur[l.meio] = round2((cur[l.meio] ?? 0) + l.valorLiquido)
      manual.set(d, cur)
    } else if (l.origem === ORIGEM_EXTRATO) {
      extrato.push({ dia: d, fim: dia(l.dataCompetenciaFim), total: l.valorLiquido, meio: l.meio })
      linhasDoExtrato.push(l)
    }
  }
  /**
   * ⭐⭐⭐ R166 — A VENDA REAL MANDA (lei `docs/vendas-referencia-v2.html`). O dia que TEM o PDV no
   * estoque (`stock_venda_linha`) e NÃO tem linha PDV gravada (o passado anterior a 09/12, que não
   * se reprocessa) é EXIBIDO pelo PDV: o mesmo total que o gravador escreveria (Σ das linhas do
   * dia) e a mesma partição por meio (`partesDoPdv` com os pesos da Suit; dia do XLS → OUTRO).
   * ⛔ Nada é gravado: é régua de EXIBIÇÃO. O extrato desse dia vira só "recebido" (sem `~`).
   */
  for (const [d, st] of pdvStock) {
    if (pdv.has(d) || st.vendeu <= 0) continue
    const porMeio: Record<string, number> = {}
    for (const [m, c] of partesDoPdv(Math.round(st.vendeu * 100), pesosSuit.get(d))) porMeio[m] = c / 100
    pdv.set(d, { vendeu: st.vendeu, unidades: st.unidades, produtos: st.produtos, complementos: st.complementos, porMeio })
  }
  const temImport = new Set(pdvStock.keys())
  const dias = montarDias({ de, ate, pdv, extrato, manual, temImport, empresaTemPdv, hoje, moduleInicio })
  return { dias, linhasDoExtrato, moduleInicio, temImport }
}

/**
 * ⭐ O VENDIDO DO RECORTE — o número que a margem mostra em "Vendeu". É, por construção, o
 * mesmo do cartão do período da tela de Vendas (P-3: ao centavo).
 */
export async function vendidoDoRecorte(db: PrismaClient, companyId: string, de: string, ate: string, hoje: string): Promise<number | null> {
  return vendidoDoPeriodo((await lerDiasDeVenda(db, companyId, de, ate, hoje)).dias)
}

/**
 * ⭐ CAIU NO BANCO — a régua do fluxo de caixa ("venda R$" do card ENTROU): crédito com
 * categoria RECEITA_BRUTA, pela DATA em que o dinheiro entrou, dentro do dinheiro real (R67).
 * Devolve o total e o dia a dia (a conferência banco × PDV).
 */
export async function caiuNoBanco(db: PrismaClient, companyId: string, de: string, ate: string): Promise<{ total: number; porDia: Map<string, number> }> {
  const periodo = { de: dt(de), ate: new Date(`${ate}T23:59:59.999Z`) }
  const where = await whereFluxoCaixa(companyId, periodo, db)
  const txs = await db.transaction.findMany({
    where: { AND: [where, { type: 'CREDIT', category: { dreGroup: 'RECEITA_BRUTA' } }] },
    select: { date: true, amount: true },
  })
  const porDia = new Map<string, number>()
  let total = 0
  for (const t of txs) {
    const v = Math.abs(t.amount)
    total += v
    porDia.set(dia(t.date), round2((porDia.get(dia(t.date)) ?? 0) + v))
  }
  return { total: round2(total), porDia }
}
