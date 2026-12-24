// RECEBIMENTOS v4 · parte 1 (23/12/2026) — B3 · R233 ①: "pra depois" não soma no cartão NA FILA · COMPRAS.
// A aba "pra depois" segue com a conta dela. PURO.
import { describe, it, expect } from 'vitest'
import { numerosDosCartoes } from '../numeros-dos-cartoes'
import { contadores, filtrarPorAba } from '../fila-da-tela'

const linha = (id: string, vNF: number, p: { adiada?: boolean; trilho?: 'COMPRA' | 'NAO_E_COMPRA' } = {}) => ({
  id, vNF, emitNome: id, emitCnpj: null as string | null, dataEmissao: '2026-12-15T12:00:00Z', nItens: 2, mapeados: 2, adiada: p.adiada ?? false,
  natureza: { trilho: p.trilho ?? 'COMPRA', par: null, selos: [] as Array<{ tipo: string }> },
})

describe('B3 — o herói NA FILA · COMPRAS não conta "pra depois"', () => {
  const fila = [linha('pronta', 100), linha('adiada', 1000.5, { adiada: true }), linha('nao', 7, { trilho: 'NAO_E_COMPRA' })]
  it('herói = só a compra que está na aba fila (100,00 · 1 nota); a adiada (1.000,50) fica fora', () => {
    expect(numerosDosCartoes({ fila, arquivadas: [], recebidas: [] }).compras).toEqual({ valor: 100, notas: 1 })
  })
  it('a aba "pra depois" segue com a conta dela (1 nota, a adiada)', () => {
    expect(contadores(fila).depois).toBe(1)
    expect(filtrarPorAba(fila, 'depois').map((l) => l.id)).toEqual(['adiada'])
  })
  it('lado são: sem adiada, o herói soma todas as compras (100 + 50)', () => {
    expect(numerosDosCartoes({ fila: [linha('a', 100), linha('b', 50)], arquivadas: [], recebidas: [] }).compras).toEqual({ valor: 150, notas: 2 })
  })
})
