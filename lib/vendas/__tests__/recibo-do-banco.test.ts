/**
 * ⭐⭐⭐ O RECIBO DO "CAIU NO BANCO" + A LEI DO FATO (emendas v1.2/v1.3 — P-2, P-3, P-4 da Vendas 1.2).
 * Os números são os VIVOS da Caçula medidos em prod em 08/12 (a ponte de `lerTelaDeVendas`).
 */
import { describe, it, expect } from 'vitest'
import { montarRecibo } from '../recibo-do-banco'
import type { DegrauDaPonte } from '../tela-de-vendas'

const ponte = (venda: number, deAntes: number, praDepoisNegativo: number, banco: number): DegrauDaPonte[] => [
  { qual: 'venda', rotulo: 'venda', valor: venda, total: true },
  { qual: 'deAntes', rotulo: 'de antes', valor: deAntes, total: false },
  { qual: 'praDepois', rotulo: 'pra depois', valor: praDepoisNegativo, total: false },
  { qual: 'banco', rotulo: 'banco', valor: banco, total: true },
]
const texto = (r: ReturnType<typeof montarRecibo>) =>
  [...r!.linhas.map((l) => `${l.rotulo} | ${l.sinal}${l.valor}${l.nota ? ` (${l.nota})` : ''}`), `${r!.total.rotulo} | =${r!.total.valor}${r!.fecha ? ' ✓' : ''}`]

describe('P-2 — novembro (mês FECHADO): o recibo do formato da lei, fechando ao centavo', () => {
  const r = montarRecibo({
    ponte: ponte(522387.73, 59318.05, -16307.86, 565397.92), vendido: 522387.73, caiu: 565397.92,
    recorte: { de: '2026-11-01', ate: '2026-11-30', mes: '2026-11' }, hoje: '2026-12-08', comPdvEscrito: false,
  })
  it('⭐ 522.387,73 + 59.318,05 − 16.307,86 = 565.397,92 ✓', () => {
    expect(texto(r)).toEqual([
      'vendas de novembro (líquido de taxas) | 522387.73',
      'vendas de outubro que caíram em novembro | +59318.05 (o cartão paga com atraso)',
      'vendas de novembro que caíram em dezembro | −16307.86',
      'caiu no banco em novembro | =565397.92 ✓',
    ])
    expect(r!.fecha).toBe(true)
  })
})

describe('P-3 — dezembro (mês CORRENTE, hoje 08/12): o futuro não tem número', () => {
  const r = montarRecibo({
    ponte: ponte(153845.94, 16307.86, 0, 170153.8), vendido: 153845.94, caiu: 170153.8,
    recorte: { de: '2026-12-01', ate: '2026-12-31', mes: '2026-12' }, hoje: '2026-12-08', comPdvEscrito: false,
  })
  it('⭐ 153.845,94 + 16.307,86 = 170.153,80 ✓ — sem linha de "caíram em janeiro", total "até hoje · 08/12"', () => {
    expect(texto(r)).toEqual([
      'vendas de dezembro (líquido de taxas) | 153845.94',
      'vendas de novembro que caíram em dezembro | +16307.86 (o cartão paga com atraso)',
      'caiu no banco até hoje · 08/12 | =170153.8 ✓',
    ])
    expect(r!.linhas.some((l) => l.qual === 'praDepois'), 'nem zero, nem estimativa').toBe(false)
  })
})

describe('P-4 — mês sem deltas: o recibo ENCOLHE (nunca linha com 0,00)', () => {
  it('Profit nov (D+0): só a venda e o total', () => {
    const r = montarRecibo({
      ponte: ponte(130730.59, 0, 0, 130730.59), vendido: 130730.59, caiu: 130730.59,
      recorte: { de: '2026-11-01', ate: '2026-11-30', mes: '2026-11' }, hoje: '2026-12-08', comPdvEscrito: false,
    })
    expect(texto(r)).toEqual(['vendas de novembro (líquido de taxas) | 130730.59', 'caiu no banco em novembro | =130730.59 ✓'])
    expect(r!.linhas.every((l) => Math.round(l.valor * 100) !== 0)).toBe(true)
  })
  it('sem venda no período → sem recibo (nada a explicar)', () => {
    expect(montarRecibo({ ponte: [], vendido: null, caiu: 0, recorte: { de: '2026-12-01', ate: '2026-12-31', mes: '2026-12' }, hoje: '2026-12-08', comPdvEscrito: false })).toBeNull()
  })
})

describe('com PDV escrito no mês: entra o balcão e as taxas — e fecha', () => {
  it('o balcão registrou 1.000,00 · taxas e ajustes −24,50 · = 975,50 ✓', () => {
    const r = montarRecibo({
      ponte: ponte(1000, 0, 0, 975.5), vendido: 1000, caiu: 975.5,
      recorte: { de: '2026-12-01', ate: '2026-12-31', mes: '2026-12' }, hoje: '2026-12-20', comPdvEscrito: true,
    })
    expect(texto(r)).toEqual(['o balcão registrou em dezembro | 1000', 'taxas e ajustes | −24.5', 'caiu no banco até hoje · 20/12 | =975.5 ✓'])
  })
})
