// ⭐ v4 · parte 3 (24/12/2026) — R240 o preço na linha e R239 a sugestão que aparece, nas funções puras da tela.
import { describe, it, expect } from 'vitest'
import { sentinelaDeCusto } from '../sentinela'
import { precoDaLinha, pctDaVariacao } from '../preco-da-linha'
import { sugestaoQueAparece, fatosDaSugestao, fornecedorCurto } from '../sugestao-da-linha'
import type { Sugestao } from '../que-produto'

describe('R240 — o preço na linha usa o costume da SENTINELA (nenhum cálculo novo)', () => {
  it('o caso da lei: R$ 13,00/UN, costuma R$ 11,57 → ↑ 12,4% (dentro da faixa do item)', () => {
    const p = precoDaLinha(sentinelaDeCusto(6.5 / 0.5, [11.57, 13.2, 10.1]))
    expect(p).toEqual({ tipo: 'COSTUME', custo: 13, costume: 11.57, variacao: 12.4 })
    expect(pctDaVariacao(12.4)).toBe('12,4%')
  })
  it('REGRA 14 — o último preço ≠ o costume: a variação é contra o COSTUME (mediana), nunca contra a última compra', () => {
    // mais recente primeiro: última 12,50 · mediana 11,57 → contra o costume ↑ 12,4% (contra a última seria 4,0%)
    const s = sentinelaDeCusto(13, [12.5, 11.57, 10.1])
    expect(s.estado).toBe('CONFERE')
    expect(precoDaLinha(s)).toEqual({ tipo: 'COSTUME', custo: 13, costume: 11.57, variacao: 12.4 })
  })
  it('caiu: 1,10 contra 1,65 → −33,3% (sinal = direção)', () => {
    const p = precoDaLinha(sentinelaDeCusto(1.1, [1.65, 2.3, 1.2]))
    expect(p.tipo).toBe('COSTUME')
    expect(p.tipo === 'COSTUME' && p.variacao).toBe(-33.3)
    expect(pctDaVariacao(-33.3)).toBe('33,3%')
  })
  it('o costume É a mediana da sentinela (o mesmo número que ela compara)', () => {
    const s = sentinelaDeCusto(10, [9, 11, 10.5, 9.8])
    const p = precoDaLinha(s)
    expect(s.estado).not.toBe('SEM_REGUA')
    expect(p.tipo !== 'SO_PRECO' && p.costume).toBe(s.estado !== 'SEM_REGUA' && s.mediana)
  })
  it('fora da faixa segue a sentinela de hoje (FORA, com a razão) — o dobro e a metade', () => {
    expect(precoDaLinha(sentinelaDeCusto(10.99, [3, 3, 3]))).toMatchObject({ tipo: 'FORA', costume: 3 })
    expect(precoDaLinha(sentinelaDeCusto(1.5, [3, 3, 3]))).toMatchObject({ tipo: 'FORA' })
  })
  it('sem histórico (menos de 2 entradas): só o preço', () => {
    expect(precoDaLinha(sentinelaDeCusto(4.79, [4.5]))).toEqual({ tipo: 'SO_PRECO', custo: 4.79 })
    expect(precoDaLinha(sentinelaDeCusto(4.79, []))).toEqual({ tipo: 'SO_PRECO', custo: 4.79 })
  })
  it('igual ao costume: variação 0 (a tela não desenha seta)', () => {
    const p = precoDaLinha(sentinelaDeCusto(6.99, [6.99, 6.99]))
    expect(p).toEqual({ tipo: 'COSTUME', custo: 6.99, costume: 6.99, variacao: 0 })
  })
})

const S = (motivos: Sugestao['motivos'], itemId = 'x'): Sugestao => ({ itemId, nome: 'X', unidadeControle: 'UN', pontos: 10, motivos })
describe('R239 — a sugestão que aparece (a régua medida: só código de barras ou nome)', () => {
  it('EAN ou NOME na 1ª → aparece; só FORNECEDOR → não aparece (acertava 3 de 113)', () => {
    expect(sugestaoQueAparece([S(['EAN'])])?.itemId).toBe('x')
    expect(sugestaoQueAparece([S(['NOME', 'FORNECEDOR'])])?.itemId).toBe('x')
    expect(sugestaoQueAparece([S(['FORNECEDOR'], 'f'), S(['NOME'], 'n')])).toBeNull()
    expect(sugestaoQueAparece([])).toBeNull()
  })
  it('o porquê em até 2 fatos, na ordem da força', () => {
    expect(fatosDaSugestao(S(['EAN', 'NOME', 'FORNECEDOR']), 'A.S.D.S.')).toEqual(['mesmo código de barras', 'nome parecido'])
    expect(fatosDaSugestao(S(['NOME', 'FORNECEDOR']), 'A.S.D.S.')).toEqual(['nome parecido', 'A.S.D.S. já entrega'])
    expect(fornecedorCurto('OESA COMERCIO E REPRESENTACOES SA')).toBe('OESA')
  })
})
