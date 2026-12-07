// ⭐⭐ O DEEP-LINK LEVA O ALVO — E A BUSCA CHEGA SEMEADA (17/09/2026)
//
// Duas réguas puras que fecham as bordas do conserto da caixa de entrada:
//  · `pernaDoDeepLink` — o `/parear` passou a CONSUMIR o `?abrir=`;

import { describe, it, expect } from 'vitest'
import { pernaDoDeepLink } from '@/lib/transfers/perna-do-deep-link'

const DEB = [{ id: 'tx-saida' }, { id: 'tx-outra' }]
const CRE = [{ id: 'tx-entrada' }]

describe('⭐ a perna que o dono tocou já vem marcada, do lado certo', () => {
  it('⭐ saída → marca o DÉBITO e deixa o crédito em branco', () => {
    expect(pernaDoDeepLink('tx-saida', DEB, CRE)).toEqual({ debitId: 'tx-saida', creditId: '', achou: 'DEBITO' })
  })

  it('⭐ entrada → marca o CRÉDITO', () => {
    expect(pernaDoDeepLink('tx-entrada', DEB, CRE)).toEqual({ debitId: '', creditId: 'tx-entrada', achou: 'CREDITO' })
  })

  it('⛔⛔ NUNCA chuta a outra perna — casar transferência errada move dinheiro na conta errada', () => {
    const r = pernaDoDeepLink('tx-saida', DEB, CRE)
    expect(r.creditId, 'pré-marcou um par que ninguém avaliou').toBe('')
  })

  it('⛔ linha que não está entre as órfãs não marca nada (e a tela avisa)', () => {
    expect(pernaDoDeepLink('tx-ja-pareada', DEB, CRE)).toEqual({ debitId: '', creditId: '', achou: null })
  })

  it('⛔ sem parâmetro, a tela abre como sempre', () => {
    expect(pernaDoDeepLink(null, DEB, CRE).achou).toBeNull()
    expect(pernaDoDeepLink(undefined, DEB, CRE).debitId).toBe('')
  })
})
