import { describe, it, expect } from 'vitest'
import { contarDirecoes, naDirecao, CHIPS_DE_DIRECAO } from '../filtro-de-direcao'

const L = (n: number, sentido: 'ENTRADA' | 'SAIDA') => Array.from({ length: n }, (_, i) => ({ id: `${sentido}${i}`, sentido }))

describe('⭐⭐ R130 — o filtro de direção (P46: todas = entradas + saídas)', () => {
  it('a base da lei: 112 entradas + 136 saídas = 248', () => {
    const ls = [...L(112, 'ENTRADA'), ...L(136, 'SAIDA')]
    const c = contarDirecoes(ls)
    expect(c).toEqual({ TODAS: 248, ENTRADAS: 112, SAIDAS: 136 })
    expect(c.TODAS).toBe(c.ENTRADAS + c.SAIDAS)
  })
  it('filtrar devolve só o sentido pedido, na mesma ordem; todas devolve tudo', () => {
    const ls = [{ id: 'a', sentido: 'SAIDA' as const }, { id: 'b', sentido: 'ENTRADA' as const }, { id: 'c', sentido: 'SAIDA' as const }]
    expect(naDirecao(ls, 'SAIDAS').map((l) => l.id)).toEqual(['a', 'c'])
    expect(naDirecao(ls, 'ENTRADAS').map((l) => l.id)).toEqual(['b'])
    expect(naDirecao(ls, 'TODAS').map((l) => l.id)).toEqual(['a', 'b', 'c'])
  })
  it('para toda lista, a soma das direções filtradas é a lista inteira (nada some, nada duplica)', () => {
    for (const [e, s] of [[0, 0], [3, 0], [0, 5], [7, 9]]) {
      const ls = [...L(e, 'ENTRADA'), ...L(s, 'SAIDA')]
      expect(naDirecao(ls, 'ENTRADAS').length + naDirecao(ls, 'SAIDAS').length).toBe(naDirecao(ls, 'TODAS').length)
    }
  })
  it('os 3 chips, na ordem da lei', () => {
    expect(CHIPS_DE_DIRECAO.map((c) => c.rotulo)).toEqual(['todas', 'entradas', 'saídas'])
  })
})
