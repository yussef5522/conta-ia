/**
 * ⭐⭐⭐ R142 — UM NÚMERO SÓ: O PDV ESCREVE NA DONA ÚNICA (lei `docs/vendas-referencia-v1.html`).
 *
 * `VendaDiaria` responde "quanto vendi por dia" para TODAS as telas. Até 08/12 só o extrato
 * escrevia nela (via perfil, origem EXTRATO_INFERIDO) e o PDV morava à parte em `stock_*` — a
 * tela de Vendas escolhia entre os dois por fora, e a margem lia um terceiro número.
 *
 * Esta é a ÚNICA porta pela qual o PDV grava. Quem chama: `gravarVenda` (a esteira comum do
 * XLS, da SuitAPI, do reprocesso e do lançamento de produto) — no MESMO `$transaction` que
 * grava as `stock_venda_linha` do dia, então o total desta linha é, por construção, o Σ das
 * linhas do PDV daquele dia (o mesmo "vendeu" que a central mostra).
 *
 * O MEIO (R144):
 *  - SuitAPI: o meio vem do PAGAMENTO real de cada pedido (`suit_pedido_pagamento.tipo`). O
 *    valor de cada pedido (Σ itens não cancelados — a régua do materializado) é repartido
 *    entre os meios na PROPORÇÃO dos pagamentos DAQUELE pedido. ⚠️ Não se usa o valor do
 *    pagamento como soma: medido em prod (05/12), 142 pedidos têm pagamento MAIOR que o
 *    pedido (um pagamento cobrindo mais de um pedido) — o tipo é confiável, o valor não.
 *    Pedido sem pagamento → OUTRO.
 *  - XLS: o arquivo não traz meio → a linha inteira é OUTRO. ⛔ NUNCA se inventa meio.
 *
 * Idempotente: apaga as linhas PDV do dia e recria (o dia do PDV é sempre inteiro).
 */
import type { Prisma, PrismaClient } from '@prisma/client'
import { STATUS_FORA_DA_REGUA } from '@/lib/suit/regua-sombra'
import { meioDoPagamentoSuit, type Meio } from './meio'

type Db = PrismaClient | Prisma.TransactionClient

export const ORIGEM_PDV = 'PDV'
export const ORIGEM_EXTRATO = 'EXTRATO_INFERIDO'
export const ORIGEM_MANUAL = 'MANUAL'

export type FonteDoPdv = 'API' | 'XLS'

/**
 * ⭐ O EVENTO MANDA (25/11): quem entregou o dia é o REGISTRO do fechamento da Suit
 * (`suit_dia_materializado`), nunca um palpite. Sem registro, ou com o XLS por cima → XLS (sem meio).
 * Porta única: `gravarVenda` (quem grava) e `pesosDaSuitPorDia` (quem lê o passado, R166).
 */
export function fonteDoMaterializado(status: string | null | undefined): FonteDoPdv {
  return status != null && status !== 'XLS_POR_CIMA' ? 'API' : 'XLS'
}

const diaUtc = (dia: string) => new Date(`${dia}T00:00:00.000Z`)

/**
 * Reparte `totalCent` inteiro pelos pesos, com o MAIOR RESTO (Σ das partes = total, ao
 * centavo, sempre). Pesos zerados/vazios → tudo em OUTRO.
 */
export function repartirCentavos(totalCent: number, pesos: ReadonlyMap<Meio, number>): Map<Meio, number> {
  const out = new Map<Meio, number>()
  const entradas = [...pesos].filter(([, p]) => p > 0)
  const somaPesos = entradas.reduce((s, [, p]) => s + p, 0)
  if (totalCent === 0) return out
  if (somaPesos <= 0) { out.set('OUTRO', totalCent); return out }
  let usado = 0
  const restos: { meio: Meio; resto: number }[] = []
  for (const [meio, p] of entradas) {
    const exato = (totalCent * p) / somaPesos
    const piso = Math.floor(exato)
    out.set(meio, piso)
    usado += piso
    restos.push({ meio, resto: exato - piso })
  }
  restos.sort((a, b) => b.resto - a.resto || a.meio.localeCompare(b.meio))
  for (let i = 0; i < totalCent - usado; i++) {
    const m = restos[i % restos.length].meio
    out.set(m, (out.get(m) ?? 0) + 1)
  }
  for (const [m, v] of [...out]) if (v === 0) out.delete(m)
  return out
}

interface PedidoDaRegua {
  status: string
  sumidoEm: Date | null
  itens: { precoCent: number; canceladoEm: Date | null }[]
  pagamentos: { tipo: string | null; valorCent: number }[]
}

/**
 * PURA — os centavos por meio de um conjunto de pedidos, na régua do materializado (pula pedido
 * sumido/abandonado e item cancelado). ⭐ É a ÚNICA conta de "meio do PDV": quem GRAVA
 * (`centavosPorMeioDaSuit`) e quem LÊ o passado (`pesosDaSuitPorDia`, R166) passam por aqui.
 */
export function centavosPorMeioDosPedidos(pedidos: readonly PedidoDaRegua[]): Map<Meio, number> {
  const total = new Map<Meio, number>()
  for (const p of pedidos) {
    if (p.sumidoEm || p.status === STATUS_FORA_DA_REGUA) continue
    const cent = p.itens.filter((i) => !i.canceladoEm).reduce((s, i) => s + i.precoCent, 0)
    if (cent === 0) continue
    const pesos = new Map<Meio, number>()
    for (const pg of p.pagamentos) {
      const m = meioDoPagamentoSuit(pg.tipo)
      pesos.set(m, (pesos.get(m) ?? 0) + Math.max(0, pg.valorCent))
    }
    for (const [m, c] of repartirCentavos(cent, pesos)) total.set(m, (total.get(m) ?? 0) + c)
  }
  return total
}

const SELECT_DA_REGUA = {
  dia: true, status: true, sumidoEm: true,
  itens: { select: { precoCent: true, canceladoEm: true } },
  pagamentos: { select: { tipo: true, valorCent: true } },
} as const

/**
 * Os centavos do dia por meio, pela SuitAPI — mesma régua do `linhasDaRegua` (pula pedido
 * sumido/abandonado e item cancelado). Devolve `null` quando a Suit não tem pedido no dia.
 */
export async function centavosPorMeioDaSuit(db: Db, companyId: string, dia: string): Promise<Map<Meio, number> | null> {
  const pedidos = await db.suitPedido.findMany({ where: { companyId, dia }, select: SELECT_DA_REGUA })
  if (pedidos.length === 0) return null
  return centavosPorMeioDosPedidos(pedidos)
}

/**
 * ⭐⭐⭐ R166 (lei `docs/vendas-referencia-v2.html`) — os PESOS por meio de cada dia de uma janela,
 * pela mesma conta do `centavosPorMeioDaSuit` (em lote: uma consulta, não uma por dia). Dia sem
 * pedido na Suit, ou que a Suit não entregou (`fonteDoMaterializado` = XLS), não entra no mapa (o XLS não traz meio → OUTRO, nunca meio inventado).
 * `de`/`ate` são `YYYY-MM-DD` INCLUSIVOS (o `dia` da Suit é o dia de venda 06h→06h).
 */
export async function pesosDaSuitPorDia(db: Db, companyId: string, de: string, ate: string): Promise<Map<string, Map<Meio, number>>> {
  const [pedidos, materializados] = await Promise.all([
    db.suitPedido.findMany({ where: { companyId, dia: { gte: de, lte: ate } }, select: SELECT_DA_REGUA }),
    db.suitDiaMaterializado.findMany({ where: { companyId, dia: { gte: de, lte: ate } }, select: { dia: true, status: true } }),
  ])
  // ⛔ só o dia que a SuitAPI ENTREGOU tem meio (o mesmo critério de quem grava): o dia do XLS fica OUTRO
  const daApi = new Set(materializados.filter((m) => fonteDoMaterializado(m.status) === 'API').map((m) => m.dia))
  const porDia = new Map<string, PedidoDaRegua[]>()
  for (const p of pedidos) {
    if (!daApi.has(p.dia)) continue
    const l = porDia.get(p.dia) ?? []
    l.push(p)
    porDia.set(p.dia, l)
  }
  const out = new Map<string, Map<Meio, number>>()
  for (const [dia, ps] of porDia) out.set(dia, centavosPorMeioDosPedidos(ps))
  return out
}

/**
 * ⭐ R166 — a PARTIÇÃO do vendido do PDV de um dia pelos meios: o total (Σ das linhas do estoque)
 * repartido na proporção dos pesos da Suit (sem pesos → OUTRO). Σ das partes = total, ao centavo.
 * ⛔ PORTA ÚNICA: `gravarVendaDoPdv` (quem grava) e `montarLeitura` (o dia do PDV sem linha
 * gravada — o passado que não se reprocessa, só se EXIBE) chamam esta, nunca `repartirCentavos` direto.
 */
export function partesDoPdv(totalCent: number, pesos: ReadonlyMap<Meio, number> | null | undefined): Map<Meio, number> {
  return repartirCentavos(totalCent, pesos ?? new Map())
}

/**
 * Grava (substitui) as linhas PDV do dia. `totalCent` = Σ das `stock_venda_linha` do dia;
 * `pesos` = os centavos por meio da Suit (ou `null` → OUTRO).
 */
export async function gravarVendaDoPdv(db: Db, companyId: string, dia: string, totalCent: number, pesos: ReadonlyMap<Meio, number> | null): Promise<{ linhas: number; totalCent: number }> {
  const d = diaUtc(dia)
  await db.vendaDiaria.deleteMany({ where: { companyId, origem: ORIGEM_PDV, dataCompetencia: d } })
  const partes = partesDoPdv(totalCent, pesos)
  for (const [meio, cent] of partes) {
    await db.vendaDiaria.create({
      data: {
        companyId, dataCompetencia: d, dataCompetenciaFim: d, meio, tipo: 'VENDA',
        valorLiquido: cent / 100, origem: ORIGEM_PDV, status: 'CONFIRMADO',
        isBloco: false, confirmadoPerfil: true,
      },
    })
  }
  return { linhas: partes.size, totalCent: [...partes.values()].reduce((s, v) => s + v, 0) }
}
