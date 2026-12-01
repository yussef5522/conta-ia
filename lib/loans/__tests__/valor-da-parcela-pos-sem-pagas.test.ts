/**
 * ⭐ R103(b)/S22 (01/12/2026) — a próxima parcela do PÓS-FIXADO nunca fica sem valor no card.
 * O caso: Banrisul 002100071128048 (PRICE pós · TR, cronograma lido do PDF, 0 pagas) — a carteira
 * mostrava "só se conhece no vencimento" embora o cronograma gravado traga a estimativa do banco.
 * Roda o caminho REAL do card: `prepararContrato` → `avaliarParcela` → `valorDaParcela`.
 */
import { describe, it, expect } from 'vitest'
import { prepararContrato, avaliarParcela, type ContratoParaValor, type ParcelaParaValor } from '../valor-da-parcela'
import { CONTRATO_BANRISUL_71128048 as C } from './fixtures/banrisul-002100071128048'

const AGORA = new Date('2026-12-01T12:00:00Z')
// a janela é o mês da parcela 1 do CONTRATO (dado da fixture), não um relógio — o caminho bancário nem a lê
const VENC1 = new Date(`${C.parcelas[0].dueDate}T12:00:00Z`)
const JANELA = { mes: C.parcelas[0].dueDate.slice(0, 7), de: VENC1, ate: VENC1 }

const parcela = (o: Partial<ParcelaParaValor> & { number: number; dueDate: Date; payment: number }): ParcelaParaValor => ({
  status: 'OPEN', interest: 0, paidTotal: null, reconciledTransactionId: null, reconciledTransaction: null, payments: [], ...o,
})

/** o cronograma do contrato como GRAVADO (juro da estimativa do banco > 0 em toda parcela) */
const importado = (rateType: string, ajustes: (ps: ParcelaParaValor[]) => ParcelaParaValor[] = (x) => x): ContratoParaValor => ({
  rateType,
  interestRateMonthly: 0.015,
  scheduleSource: 'IMPORTED',
  installments: ajustes(C.parcelas.map((p) => parcela({
    number: p.number, dueDate: new Date(`${p.dueDate}T12:00:00Z`), payment: p.payment, interest: 9000,
  }))),
})

const proxima = (l: ContratoParaValor) => {
  const prep = prepararContrato(l)
  const i = l.installments.find((x) => x.status !== 'PAID')!
  return avaliarParcela(l, prep, i, JANELA, AGORA).v
}

describe('R103(b) — card da carteira: valor da próxima parcela', () => {
  it('pós SEM pagas + cronograma importado → ~33.771,47 (estimativa declarada, nunca vazio)', () => {
    const v = proxima(importado('POS'))
    expect(v.valor).toBe(33771.47)
    expect(v.valorEhPrevisto).toBe(true)
    expect(v.valorPorque).toMatch(/^~estimativa do banco/)
  })

  it('pós COM parcela paga → idêntico a hoje (previsão pela última casada)', () => {
    const v = proxima(importado('POS', (ps) => ps.map((p) =>
      p.number === 1 ? { ...p, status: 'PAID', paidTotal: 34183.84, reconciledTransactionId: 'tx1' } : p)))
    expect(v).toEqual({ valor: 34183.84, valorEhPrevisto: true, valorPorque: '~previsto com base na parcela 1 já paga' })
  })

  it('pré-fixado → idêntico a hoje (a agenda é FATO, sem ~)', () => {
    const v = proxima(importado('PRE'))
    expect(v).toEqual({ valor: 33771.47, valorEhPrevisto: false, valorPorque: null })
  })

  it('pós SEM pagas com agenda só-amortização (juro 0) → segue "a apurar" (não promete menos)', () => {
    const v = proxima(importado('POS', (ps) => ps.map((p) => ({ ...p, interest: 0 }))))
    expect(v.valor).toBeNull()
    expect(v.valorEhPrevisto).toBe(false)
  })
})
