/**
 * ⭐⭐ R168 — O QUE SOBROU DO DIA (lei `docs/vendas-referencia-v2.html`, 12/12/2026). Prova 6 (fixture).
 *
 * vendeu − custo (ficha/revenda, custo médio VIGENTE) = sobrou ~. O custo do dia é Σ custo × unidades dos
 * produtos DENTRO da obra + o custo dos complementos do dia; produto sem ficha fica FORA, contado (nunca zero).
 * E a soma dos dias fecha com o CMV medido do período (a mesma conta da cascata/casa) — UM custo, nunca dois.
 */
import { describe, it, expect } from 'vitest'
import { cmvPorDia } from '../por-dia'
import { cmvMedido, sobraDaVenda } from '../cascata'
import type { ProdutoComSobra, Sobras } from '../sobra'

const prod = (chave: string, preco: number, custo: number, unidades: number): ProdutoComSobra => ({
  chave, nome: chave, unidades, preco, precoOrigem: 'praticado', custo, sobraUn: preco - custo, sobraTotal: (preco - custo) * unidades, margemPct: (preco - custo) / preco,
})

describe('R168 — sobrou ~ = vendeu − custo do que saiu, por dia', () => {
  const xis = prod('XIS', 30, 11.5, 5) // 3 no dia 05 + 2 no dia 06
  const coca = prod('COCA', 8, 3.2, 4)
  const nomes = new Map([['XIS', ['XIS SALADA']], ['COCA', ['COCA LATA']]])
  const linhas = [
    { dia: '2026-12-05', nomeSuitable: 'XIS SALADA', quantidade: 3 },
    { dia: '2026-12-05', nomeSuitable: 'COCA LATA', quantidade: 4 },
    { dia: '2026-12-05', nomeSuitable: 'PRODUTO SEM FICHA', quantidade: 7 },
    { dia: '2026-12-06', nomeSuitable: 'XIS SALADA', quantidade: 2 },
  ]
  const comp = new Map([['2026-12-05', { custo: 1.5 }]])
  const r = cmvPorDia(linhas, [xis, coca], nomes, comp)

  it('o custo do dia: 3×11,50 + 4×3,20 + 1,50 de complemento = 48,80; o sem ficha fica FORA, contado', () => {
    expect(r).toEqual([
      { dia: '2026-12-05', cmv: 48.8, unidadesFora: 7 },
      { dia: '2026-12-06', cmv: 23, unidadesFora: 0 },
    ])
  })
  it('com a venda real do dia: vendeu 122,00 − 48,80 = sobrou 73,20 (60,0%)', () => {
    const vendeu = 3 * 30 + 4 * 8
    const sobrou = sobraDaVenda(vendeu, r[0].cmv)
    expect(sobrou).toBe(73.2)
    expect(Math.round((sobrou / vendeu) * 1000) / 10).toBe(60)
  })
  it('⭐ Σ dos dias === o CMV medido do período (a mesma conta da cascata) — UM custo só', () => {
    const sobras: Sobras = { dentro: [xis, coca], fora: [], sobraTotal: xis.sobraTotal + coca.sobraTotal, cobertura: { unidadesDentro: 9, unidadesFora: 7, pct: null, produtosDentro: 2, produtosFora: 1 } }
    const soma = Math.round(r.reduce((a, d) => a + d.cmv * 100, 0)) / 100
    expect(soma).toBe(cmvMedido(sobras, 1.5))
  })
})
