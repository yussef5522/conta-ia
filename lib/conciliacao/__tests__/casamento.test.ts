/**
 * ⭐⭐ R112/R113 — as decisões puras do CASAMENTO (lei v5, 01/12/2026).
 * ⛔ O corpo do casamento é o da busca manual: mesma régua (`corpoDoGesto` + escolhas do quadro).
 */
import { describe, it, expect } from 'vitest'
import { motivoPalpitado, faltaNoCasamento, categoriasDoCasamento, corpoDoCasamento } from '../casamento'
import { quadroDaDiferenca } from '../quadro-da-diferenca'
import { corpoDoGesto } from '../prontos'

const DIVINE = { valorDaLinha: 1191.49, valorDaConta: 1123, dataDaLinha: '2026-11-30', vencimentoDaConta: '2026-11-27' }
const quadro = (motivo: Parameters<typeof quadroDaDiferenca>[0]['motivo'], atrasoOk = true) =>
  quadroDaDiferenca({ caminho: 'busca-manual', ...DIVINE, motivo, livre: '', atrasoOk })

describe('motivoPalpitado — SUGERE, nunca decide', () => {
  it('pagou a mais com a conta vencida antes → juros de atraso (o caso DIVINE +68,49)', () => {
    expect(motivoPalpitado(68.49, '2026-11-30', '2026-11-27')).toBe('JUROS')
  })
  it('pagou a mais SEM atraso → nenhuma sugestão (o dono escolhe)', () => {
    expect(motivoPalpitado(68.49, '2026-11-30', '2026-12-10')).toBeNull()
    expect(motivoPalpitado(68.49, '2026-11-30', null)).toBeNull()
  })
  it('pagou a menos → desconto (o caso OESA −13,43); ao centavo → nada', () => {
    expect(motivoPalpitado(-13.43, '2026-11-30', '2026-11-25')).toBe('DESCONTO')
    expect(motivoPalpitado(0.01, '2026-11-30', '2026-11-25')).toBeNull()
    expect(motivoPalpitado(0, '2026-11-30', '2026-11-25')).toBeNull()
  })
})

describe('faltaNoCasamento — o OK acende só com a coluna completa', () => {
  it('DIVINE: juros declarados + categoria dada → completa', () => {
    expect(faltaNoCasamento({ quadro: quadro('JUROS'), contaTemCategoria: false, categoria: 'mp' })).toEqual([])
  })
  it('sem a categoria que faltava → falta categoria; sem motivo → falta diferença', () => {
    expect(faltaNoCasamento({ quadro: quadro('JUROS'), contaTemCategoria: false, categoria: null })).toEqual(['categoria'])
    expect(faltaNoCasamento({ quadro: quadro(null), contaTemCategoria: true, categoria: null })).toEqual(['diferenca'])
  })
  it('⛔ sinal errado (desconto num pagamento A MAIS) não completa a coluna', () => {
    expect(quadro('DESCONTO').sinalOk).toBe(false)
    expect(faltaNoCasamento({ quadro: quadro('DESCONTO'), contaTemCategoria: true, categoria: null })).toEqual(['diferenca'])
  })
  it('R113 vale ao centavo: sem diferença e sem categoria → falta só a categoria', () => {
    const q = quadroDaDiferenca({ caminho: 'busca-manual', valorDaLinha: 100, valorDaConta: 100, dataDaLinha: '2026-11-30', vencimentoDaConta: '2026-11-30', motivo: null, livre: '', atrasoOk: false })
    expect(faltaNoCasamento({ quadro: q, contaTemCategoria: false, categoria: null })).toEqual(['categoria'])
    expect(faltaNoCasamento({ quadro: q, contaTemCategoria: true, categoria: null })).toEqual([])
  })
})

describe('categoriasDoCasamento — as frequentes DO CREDOR primeiro', () => {
  const V = ['mpA', 'mpB', 'fixa', 'sal'].map((id) => ({ id }))
  it('credor primeiro, depois o tipo, sem repetir, até 3', () => {
    expect(categoriasDoCasamento(V, ['mpA'], ['mpB', 'mpA', 'fixa', 'sal']).map((x) => `${x.cat.id}:${x.doCredor}`))
      .toEqual(['mpA:true', 'mpB:false', 'fixa:false'])
  })
  it('credor sem histórico → as do tipo; id que não é categoria válida some', () => {
    expect(categoriasDoCasamento(V, ['inativa'], ['sal']).map((x) => `${x.cat.id}:${x.doCredor}`)).toEqual(['sal:false'])
  })
})

describe('⛔ corpoDoCasamento = o corpo da busca manual com UMA conta (a mesma régua)', () => {
  it('DIVINE com juros + atraso + categoria: idêntico, campo a campo', () => {
    const q = quadro('JUROS')
    const novo = corpoDoCasamento({ empresaId: 'e', txId: 't', sentido: 'SAIDA', contaId: 'c', quadro: q, livre: '', categoryId: 'mp' })
    // o que a busca manual monta (linha-da-mesa, case 'CASAR' com `qm`)
    const velho = corpoDoGesto('e', 't', 'CASAR_PAGAR', { contaIds: ['c'] }, { categoryId: 'mp', diferenca: q.escolhas.diferenca ? { ...q.escolhas.diferenca, livre: '' } : null, distanciaAceita: q.escolhas.distanciaAceita })
    expect(novo).toEqual(velho)
    expect(novo).toMatchObject({ acao: 'CASAR_PAGAR', contaIds: ['c'], categoryId: 'mp', diferencaAceita: 68.49, motivoDaDiferenca: 'JUROS' })
  })
  it('a entrada casa conta a RECEBER', () => {
    expect(corpoDoCasamento({ empresaId: 'e', txId: 't', sentido: 'ENTRADA', contaId: 'c', quadro: null, livre: '', categoryId: null }).acao).toBe('CASAR_RECEBER')
  })
})
