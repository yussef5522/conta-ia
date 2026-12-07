/** ⭐⭐⭐ R131 ③ (v12) — o prefixo da operação sai do nome do pagador (caso real: 23 regras sujas, 7 grafias duplas) */
import { describe, it, expect } from 'vitest'
import { nomeSemOperacao, corrigirInversao } from '../historico-canonico'
import { counterpartyRulePattern, matchCounterpartyRule } from '@/lib/counterparty/rules'

describe('⭐ nomeSemOperacao — só sai OPERAÇÃO DECLARADA seguida de separador', () => {
  it('o caso real do OFX do Banrisul', () => {
    expect(nomeSemOperacao('PIX RECEBIDO - PRO FIT ITAQUI LTDA')).toBe('PRO FIT ITAQUI LTDA')
    expect(nomeSemOperacao('PIX ENVIADO – JOAO DA SILVA')).toBe('JOAO DA SILVA')
    expect(nomeSemOperacao('TED RECEBIDA: EMPRESA X LTDA')).toBe('EMPRESA X LTDA')
  })
  it('⛔ nome próprio com hífen NUNCA é cortado (o prefixo não é operação)', () => {
    expect(nomeSemOperacao('MARIA-JOSE COMERCIO - FILIAL 2')).toBe('MARIA-JOSE COMERCIO - FILIAL 2')
    expect(nomeSemOperacao('COMERCIAL VALOR - LTDA')).toBe('COMERCIAL VALOR - LTDA')
    expect(nomeSemOperacao('PRO FIT ITAQUI LTDA')).toBe('PRO FIT ITAQUI LTDA')
  })
  it('⛔ operação sem nome depois não vira vazio', () => {
    expect(nomeSemOperacao('PIX RECEBIDO')).toBe('PIX RECEBIDO')
    expect(nomeSemOperacao('PIX RECEBIDO -')).toBe('PIX RECEBIDO -')
    expect(nomeSemOperacao(null)).toBe('')
  })
})

describe('⭐ a PORTA do import grava o nome limpo', () => {
  it('<NAME>PIX RECEBIDO - X <MEMO>PIX RECEBIDO → descrição "PIX RECEBIDO", pagador "X"', () => {
    expect(corrigirInversao({ memo: 'PIX RECEBIDO', name: 'PIX RECEBIDO - PRO FIT ITAQUI LTDA' })).toEqual({ memo: 'PIX RECEBIDO', contraparte: 'PRO FIT ITAQUI LTDA', invertido: false })
  })
  it('a inversão de sempre continua (o pagador no MEMO)', () => {
    expect(corrigirInversao({ memo: 'CACULA MIX', name: 'PIX ENVIADO' })).toEqual({ memo: 'PIX ENVIADO', contraparte: 'CACULA MIX', invertido: true })
  })
})

describe('⭐ a REGRA por pagador: nenhuma nasce suja, e as duas grafias viram UMA', () => {
  it('o padrão da regra sai limpo', () => {
    expect(counterpartyRulePattern('PIX RECEBIDO - PRO FIT ITAQUI LTDA')).toBe('PRO FIT ITAQUI LTDA')
  })
  it('regra VELHA suja casa com a linha limpa do PDF; regra limpa casa com a linha velha suja do OFX', () => {
    const suja = [{ id: 'r1', padrao: 'PIX RECEBIDO - J F R F', categoryId: 'c' }]
    const limpa = [{ id: 'r2', padrao: 'J F R F', categoryId: 'c' }]
    expect(matchCounterpartyRule('J F R F', suja)?.id).toBe('r1')
    expect(matchCounterpartyRule('PIX RECEBIDO - J F R F', limpa)?.id).toBe('r2')
  })
  it('⛔ e um pagador continua sem casar com outro', () => {
    expect(matchCounterpartyRule('A N R', [{ id: 'r', padrao: 'PIX RECEBIDO - J F R F', categoryId: 'c' }])).toBeNull()
  })
})

describe('⭐ REGRA 14 — o irmão PDF (Banrisul) também grava o nome sem a operação', () => {
  it('"NOME: PIX RECEBIDO - X" no PDF vira "X"; o nome limpo de sempre não muda', async () => {
    const { banrisulPdfParser } = await import('@/lib/bank-statement-pdf/banrisul-parser')
    const txt = [
      'B A N R I S U L', 'AGENCIA: 0230', 'CONTA..: 0606342204', 'NOME...: PRO FIT ITAQUI LTDA', '',
      'DIA HISTORICO           DOCUMENTO        V A L O R',
      '01   PIX RECEBIDO        355540              129,90',
      '      NOME: PIX RECEBIDO - JOAO FRANCISCO RODRIGUES FILHO',
      '     PIX RECEBIDO        489226                4,95',
      '      NOME: PRO FIT ITAQUI LTDA',
    ].join('\n')
    const r = banrisulPdfParser.parse(txt)
    expect(r.lines.map((l: { counterpartyName: string | null }) => l.counterpartyName)).toEqual(['JOAO FRANCISCO RODRIGUES FILHO', 'PRO FIT ITAQUI LTDA'])
  })
})
