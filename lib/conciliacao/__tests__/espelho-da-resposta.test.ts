/** ⭐⭐⭐ R133 — o espelho da resposta (P49: caso Cristian, 291,04 de 300,00 · falta 8,96) */
import { describe, it, expect } from 'vitest'
import { espelhoDaResposta } from '../espelho-da-resposta'

const ABERTAS = [
  { id: 'nf1', descricao: 'NF 51340', fornecedor: 'CRISTIAN ALIMENTOS', valor: 183.5, categoria: 'Matéria-Prima - Alimentos' },
  { id: 'nf2', descricao: 'boleto avulso', fornecedor: null, valor: 107.54, categoria: null },
  { id: 'nf3', descricao: 'NF 51400', fornecedor: 'CRISTIAN ALIMENTOS', valor: 8.96, categoria: 'Matéria-Prima - Alimentos' },
]

describe('⭐⭐⭐ R133 — o lado esquerdo trabalha', () => {
  it('o caso Cristian: 2 marcadas → o espelho mostra as 2, uma com pílula e uma pedindo nome, e a soma da lei', () => {
    const e = espelhoDaResposta(['nf1', 'nf2'], ABERTAS, -300)!
    expect(e.titulo).toBe('A RESPOSTA ATÉ AQUI · 2 CONTAS')
    expect(e.linhas.map((l) => [l.nome, l.valor, l.semNome])).toEqual([['CRISTIAN ALIMENTOS', 183.5, false], ['boleto avulso', 107.54, true]])
    expect(e).toMatchObject({ soma: 291.04, falta: 8.96, fecha: false, deQuanto: '291,04 de 300,00' })
  })
  it('a 3ª marcada fecha a soma', () => {
    expect(espelhoDaResposta(['nf1', 'nf2', 'nf3'], ABERTAS, -300)).toMatchObject({ soma: 300, fecha: true })
  })
  it('✕ tira da resposta: o espelho segue a lista de marcadas (a ordem é a do clique)', () => {
    expect(espelhoDaResposta(['nf2'], ABERTAS, -300)!.linhas.map((l) => l.id)).toEqual(['nf2'])
    expect(espelhoDaResposta(['nf3', 'nf1'], ABERTAS, -300)!.linhas.map((l) => l.id)).toEqual(['nf3', 'nf1'])
  })
  it('nada marcado: sem espelho (o card do banco fica como sempre)', () => {
    expect(espelhoDaResposta([], ABERTAS, -300)).toBeNull()
    expect(espelhoDaResposta(['some'], ABERTAS, -300)).toBeNull()
  })
})
