// R186 ③ + R178 ① (lei docs/recebimentos-referencia-v3.html) — a ordem declarada da fila, os contadores vivos,
// o par colado e a próxima da esteira. Fixture: um recorte da fila real de 13/12.
import { describe, it, expect } from 'vitest'
import { ordenarFila, contadores, filtrarPorAba, proximaDaEsteira, estadoDaLinha, type LinhaMinima } from '../fila-da-tela'

const l = (id: string, dia: string, p: Partial<LinhaMinima> = {}): LinhaMinima => ({
  id, emitNome: id, emitCnpj: null, vNF: 10, dataEmissao: `2026-${dia}T12:00:00Z`, nItens: 2, mapeados: 2, adiada: false,
  natureza: { trilho: 'COMPRA', par: null }, ...p,
})
const FILA = [
  l('WS', '11-23'),
  l('PLAST', '10-02', { mapeados: 0 }),
  l('ODERICH', '10-23', { natureza: { trilho: 'NAO_E_COMPRA', par: null } }),
  l('FRIG-DEV', '11-30', { natureza: { trilho: 'NAO_E_COMPRA', par: { outraId: 'FRIG-VENDA' } } }),
  l('OESA', '10-24', { nItens: 1, mapeados: 1 }),
  l('SALVADOR', '11-24', { mapeados: 1 }),
  l('FRIG-VENDA', '11-19', { natureza: { trilho: 'NAO_E_COMPRA', par: { outraId: 'FRIG-DEV' } } }),
  l('BBBAG', '12-11', { adiada: true }),
]

describe('R186 ③ — a ordem declarada', () => {
  it('prontas primeiro, depois item novo, depois não é compra, depois pra depois — mais velhas antes em cada grupo; o par colado', () => {
    expect(ordenarFila(FILA).map((x) => x.id)).toEqual(['OESA', 'WS', 'PLAST', 'SALVADOR', 'ODERICH', 'FRIG-VENDA', 'FRIG-DEV', 'BBBAG'])
  })
  it('o cabeçalho que ordena: valor desc', () => {
    const v = FILA.map((x, i) => ({ ...x, vNF: i }))
    expect(ordenarFila(v, 'valor', 'desc')[0].id).toBe('BBBAG')
  })
})

describe('contadores vivos e abas', () => {
  it('cada aba conta o que vai mostrar', () => {
    // v4 · parte 2 (R235 ①) — a aba "a caminho" conta também (zero é número)
    expect(contadores(FILA)).toEqual({ fila: 7, prontas: 2, novo: 2, caminho: 0, nao: 3, depois: 1 })
    expect(filtrarPorAba(FILA, 'depois').map((x) => x.id)).toEqual(['BBBAG'])
    expect(estadoDaLinha(l('X', '12-01', { nItens: 0, mapeados: 0 }))).toBe('ITEM_NOVO') // nota sem itens não é "pronta"
    // R235 ③ — só resumo + Ciência aceita + sem itens = A CAMINHO (estado próprio; a esteira pula)
    expect(estadoDaLinha({ ...l('Y', '12-01', { nItens: 0, mapeados: 0 }), aCaminho: true })).toBe('A_CAMINHO')
  })
})

describe('R186 ① — a esteira', () => {
  it('confirmou a OESA → a próxima é a WS (a pronta seguinte); a não-compra nunca é "próxima"', () => {
    expect(proximaDaEsteira(FILA, 'OESA')?.id).toBe('WS')
    expect(proximaDaEsteira(FILA, 'SALVADOR')?.id).toBe('OESA') // dá a volta, pulando ODERICH/FRIG
  })
})
