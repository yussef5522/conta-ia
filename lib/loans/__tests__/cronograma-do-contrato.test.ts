// R103 — o cronograma do PDF manda. Prova com o contrato REAL que travou (Banrisul 002100071128048).
import { describe, it, expect } from 'vitest'
import { montarCronogramaDoContrato, provasDoContrato, problemasDaSequencia } from '../cronograma-do-contrato'
import { validateSchedule } from '../validate-schedule'
import { saldoDevedorAtual } from '../saldo'
import { bloqueioDoVinculo, computeLinkSplit } from '../link-payment'
import { CONTRATO_BANRISUL_71128048 as C } from './fixtures/banrisul-002100071128048'

const r2 = (n: number) => Math.round(n * 100) / 100
const monta = () =>
  montarCronogramaDoContrato({ liberado: C.principal, dataLiberacao: C.dataLiberacao, parcelas: C.parcelas, posFixado: true })

describe('R103 — cronograma do contrato gravado verbatim', () => {
  it('as 24 parcelas saem IDÊNTICAS às dadas (nº · vencimento · valor) — diff zero, soma ao centavo', () => {
    const { rows, somaParcelas } = monta()
    expect(rows).toHaveLength(24)
    const diff = rows.filter((r, i) =>
      r.number !== C.parcelas[i].number
      || r.dueDate.toISOString().slice(0, 10) !== C.parcelas[i].dueDate
      || r.payment !== C.parcelas[i].payment)
    expect(diff).toEqual([])
    expect(somaParcelas).toBe(C.somaParcelas)
    expect(r2(rows.reduce((s, r) => s + r.payment, 0))).toBe(776456.13)
  })

  it('NUNCA recalcula PRICE: o 30.383,81 fantasma não aparece e a 1ª ≠ a 24ª (pós-TR decrescente)', () => {
    const { rows } = monta()
    expect(rows.some((r) => r.payment === 30383.81)).toBe(false)
    expect(rows[0].payment).toBe(33771.47)
    expect(rows[23].payment).toBe(31772.53)
  })

  it('a agenda fecha na régua da casa (validateSchedule) com base no LIBERADO; saldo inicial = liberado', () => {
    const { rows } = monta()
    const v = validateSchedule({ rows, base: C.principal, ratePositive: true, isPostFixed: true })
    expect(v.errors).toEqual([])
    expect(v.ok).toBe(true)
    // também passa na régua do PRÉ (juros > 0 em toda parcela, sem balão)
    expect(validateSchedule({ rows, base: C.principal, ratePositive: true, isPostFixed: false }).ok).toBe(true)
    expect(rows[23].closingBalance).toBe(0)
    expect(saldoDevedorAtual(
      { principal: C.principal, installmentsPaidBefore: 0, interestRateMonthly: C.taxaPreMensal, rateType: 'POS', scheduleSource: 'IMPORTED' },
      rows.map((r) => ({ ...r, status: 'OPEN' })),
    )).toBe(C.principal)
  })

  it('IOF financiado vira CUSTO diluído: Σjuros = Σparcelas − liberado (inclui os 17.974,79) — e não dobra', () => {
    const { rows, custoTotal, taxaEfetivaMensal } = monta()
    const somaJuros = r2(rows.reduce((s, r) => s + r.interest + r.correcao, 0))
    expect(somaJuros).toBe(r2(C.somaParcelas - C.principal))
    expect(custoTotal).toBe(167856.13)
    // MEDIDO: efetiva 1,88% a.m. = CET 1,73% (pré + IOF, sobre o liberado) + a TR que o banco
    // estimou nas parcelas (~0,15% a.m.). TR implícita tem que ser positiva e pequena.
    const trImplicita = (1 + taxaEfetivaMensal) / (1 + C.cetMensal) - 1
    expect(trImplicita).toBeGreaterThan(0)
    expect(trImplicita).toBeLessThan(0.003)
  })

  it('pós-fixado: toda parcela é ESTIMATIVA (S22); pré-fixado não', () => {
    expect(monta().rows.every((r) => r.isEstimate)).toBe(true)
    const pre = montarCronogramaDoContrato({ liberado: C.principal, dataLiberacao: C.dataLiberacao, parcelas: C.parcelas, posFixado: false })
    expect(pre.rows.some((r) => r.isEstimate)).toBe(false)
  })

  it('as somas provadas da CONFERÊNCIA (P20): financiado = liberado + IOF; liquidação = soma − desconto', () => {
    const p = provasDoContrato({
      parcelas: C.parcelas, liberado: C.principal, iof: C.iof, tarifas: 0, financiado: C.valorFinanciado,
      descontoQuitacao: C.descontoQuitacao, valorLiquidacao: C.valorLiquidacao,
    })
    expect(p.somaParcelas).toBe(776456.13)
    expect(p.financiadoFecha).toBe(true)
    expect(p.liquidacaoFecha).toBe(true)
    // sinal oposto (REGRA 6): IOF lido errado → a prova acusa, não aprova
    expect(provasDoContrato({ ...{ parcelas: C.parcelas, liberado: C.principal, tarifas: 0, financiado: C.valorFinanciado, descontoQuitacao: null, valorLiquidacao: null }, iof: 15594.11 }).financiadoFecha).toBe(false)
    // ausência ≠ zero: sem financiado no PDF a prova não aparece
    expect(provasDoContrato({ parcelas: C.parcelas, liberado: C.principal, iof: C.iof, tarifas: 0, financiado: null, descontoQuitacao: null, valorLiquidacao: null }).financiadoFecha).toBeNull()
  })

  it('sequência torta é recusada com frase de gente (nº pulado, data para trás)', () => {
    const pulada = C.parcelas.filter((p) => p.number !== 5)
    expect(problemasDaSequencia(pulada, C.dataLiberacao).join()).toMatch(/parcela 5 veio numerada como 6/)
    const trocada = C.parcelas.map((p, i) => (i === 2 ? { ...p, dueDate: '2027-01-10' } : p))
    expect(problemasDaSequencia(trocada, C.dataLiberacao).join()).toMatch(/vence antes da anterior/)
    expect(() => montarCronogramaDoContrato({ liberado: C.principal, dataLiberacao: C.dataLiberacao, parcelas: pulada, posFixado: true })).toThrow()
  })
})

describe('R103 — o vínculo parcela × extrato aceita a diferença pós-TR (mesmo quadro da diferença)', () => {
  it('débito real ≠ estimativa: não trava, capital do cronograma intacto, a diferença vira encargo do contrato', () => {
    const { rows } = monta()
    const p1 = rows[0]
    for (const delta of [+412.37, -95.18, +0.01]) {
      const pago = r2(p1.payment + delta)
      const fatos = {
        installmentNumber: 1, temVinculo11: false, status: 'OPEN', jaVinculados: { quantos: 0, soma: 0 },
        paidTotal: pago, amortization: p1.amortization, interest: p1.interest, openingBalance: p1.openingBalance,
        rateMonthly: C.taxaPreMensal,
      }
      expect(bloqueioDoVinculo(fatos)).toBeNull()
      const s = computeLinkSplit({
        installment: { amortization: p1.amortization, openingBalance: p1.openingBalance },
        paidTotal: pago, rateMonthly: C.taxaPreMensal,
      } as Parameters<typeof computeLinkSplit>[0])
      expect(s.isPartial).toBe(false)
      expect(s.amortization).toBe(p1.amortization)
      expect(s.encargos).toBe(r2(p1.interest + delta))
      expect(r2(s.paidInterest + s.paidCorrection + s.paidPenalty + s.amortization)).toBe(pago)
    }
  })
})
