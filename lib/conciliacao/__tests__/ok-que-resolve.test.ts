import { describe, it, expect } from 'vitest'
import { okQueResolve } from '../ok-que-resolve'

const base = { acao: 'CATEGORIA', sentido: 'SAIDA' as const, temContaCandidata: false }

describe('⭐⭐⭐ R128 — o OK do palpite de categoria é o gesto que RESOLVE', () => {
  it('⛔ a armadilha real (DESPESAS_ADMINISTRATIVAS): nunca OK=CATEGORIA — avulsa marcada (o cheiro)', () => {
    expect(okQueResolve({ ...base, dreGroupDaCategoria: 'DESPESAS_ADMINISTRATIVAS' })).toEqual({ opcoes: ['AVULSA', 'CASAR'], marcada: 'AVULSA' })
  })
  it('⭐ com conta aberta que cheira: nenhuma marcada — o dono decide entre nota e avulsa', () => {
    expect(okQueResolve({ ...base, dreGroupDaCategoria: 'CUSTO_PRODUTO_VENDIDO', temContaCandidata: true })).toEqual({ opcoes: ['AVULSA', 'CASAR'], marcada: null })
  })
  it('⛔ categoria sem grupo também não resolve (default que resolve é default que esconde)', () => {
    expect(okQueResolve({ ...base, dreGroupDaCategoria: null })?.opcoes).toEqual(['AVULSA', 'CASAR'])
  })
  it('⭐ categoria que resolve sozinha: o OK de sempre (null = nada muda)', () => {
    expect(okQueResolve({ ...base, dreGroupDaCategoria: 'DESPESAS_FINANCEIRAS' })).toBeNull()
  })
  it('⭐ entrada: avulsa é despesa — só "casar"', () => {
    expect(okQueResolve({ ...base, sentido: 'ENTRADA', dreGroupDaCategoria: 'OUTRAS_DESPESAS' })).toEqual({ opcoes: ['CASAR'], marcada: null })
  })
  it('⭐ outros gestos (venda, casar, fatura) não passam por aqui', () => {
    expect(okQueResolve({ ...base, acao: 'RECEBIMENTO_VENDA', dreGroupDaCategoria: 'DESPESAS_ADMINISTRATIVAS' })).toBeNull()
    expect(okQueResolve({ ...base, acao: 'CASAR_PAGAR', dreGroupDaCategoria: 'DESPESAS_ADMINISTRATIVAS' })).toBeNull()
  })
})
