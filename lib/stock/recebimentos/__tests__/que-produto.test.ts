// R179 ⑤ (lei docs/recebimentos-referencia-v3.html) — "Que produto é este?": ranking por EAN + nome +
// histórico do fornecedor, sempre SUGESTÃO (a porta só ordena e diz o motivo).
import { describe, it, expect } from 'vitest'
import { rankear, type Candidato } from '../que-produto'

const c = (p: Partial<Candidato> & { itemId: string; nome: string }): Candidato => ({ unidadeControle: 'UN', eans: [], nomesVistos: [], comprasDoFornecedor: 0, ...p })
const CANDS = [
  c({ itemId: 'coca', nome: 'Coca-Cola lata 350ml', eans: ['7894900011517'], nomesVistos: ['coca cola lt 350ml'] }),
  c({ itemId: 'fanta', nome: 'Fanta uva lata 350ml', comprasDoFornecedor: 4 }),
  c({ itemId: 'molho', nome: 'Molho de tomate', unidadeControle: 'KG', nomesVistos: ['molho tomate pizza 1,01kg'] }),
]

describe('R179 ⑤ — o ranking', () => {
  it('código NOVO com o mesmo EAN: o item do EAN vem primeiro, com o motivo EAN (mesmo de outro fornecedor)', () => {
    const r = rankear({ cEAN: '7894900011517', xProd: 'REFRI LT 350 CX12 NOVO COD' }, CANDS)
    expect(r[0]).toMatchObject({ itemId: 'coca', motivos: ['EAN'] })
  })

  it('sem EAN: o nome aproximado (do item OU de um nome de nota já mapeado) ranqueia; o histórico do fornecedor soma', () => {
    const r = rankear({ cEAN: 'SEM GTIN', xProd: 'MOLHO TOMATE PIZZA 1,01KG' }, CANDS)
    expect(r[0]).toMatchObject({ itemId: 'molho', motivos: ['NOME'] })
    expect(r.find((s) => s.itemId === 'fanta')).toMatchObject({ motivos: ['FORNECEDOR'] })
  })

  it('a busca da pessoa por nome filtra; por EAN digitado casa o EAN; nada vira mapa sozinho (só ordena)', () => {
    expect(rankear({ cEAN: null, xProd: 'X' }, CANDS, 'fanta').map((s) => s.itemId)).toEqual(['fanta'])
    expect(rankear({ cEAN: null, xProd: 'X' }, CANDS, '7894900011517')[0]).toMatchObject({ itemId: 'coca', motivos: ['EAN'] })
  })

  it('EAN inválido ("SEM GTIN", tamanho errado) não pontua', () => {
    const r = rankear({ cEAN: '123', xProd: 'ZZZ' }, [c({ itemId: 'a', nome: 'Abc', eans: ['123'] })])
    expect(r).toEqual([])
  })
})
