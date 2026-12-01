// R103 (1.3) — aviso é língua de gente: nada de rateType/indexer/parcelasAPagarLista/camelCase na tela.
import { describe, it, expect } from 'vitest'
import { avisosDoContrato } from '../avisos-do-contrato'
import { normalizeExtraction, type ContractExtraction } from '../contract-extract'
import { CONTRATO_BANRISUL_71128048 as C } from './fixtures/banrisul-002100071128048'

/** o que o modelo devolveu no caso real (avisos crus em língua de máquina) */
const CRU = {
  bank: 'Banrisul', contractNumber: C.contractNumber, amortizationSystem: 'PRICE', rateType: 'POS', indexer: 'TR',
  indexerPercent: null, dataContratacao: C.dataContratacao, dataLiberacao: C.dataLiberacao, principal: C.principal,
  valorFinanciado: C.valorFinanciado, iof: C.iof, tarifas: null, taxaPreMensal: C.taxaPreMensal, nParcelas: 24,
  parcelasPagas: 0, parcelasAPagar: 24, primeiraParcela: '2027-01-17', vencimentoFinal: '2028-12-17', diaVencimento: 17,
  saldoDevedorAtual: null, amortizacaoConstante: null, carencia: null, especie: 'CEB Empréstimo', renovacao: true, cetMensal: C.cetMensal,
  valorLiquidacao: C.valorLiquidacao, descontoQuitacao: C.descontoQuitacao,
  parcelasAPagarLista: C.parcelas,
  warnings: ['indexer null — TR not in enum', 'rateType inferred POS', 'parcelasAPagarLista: discount ignored'],
}

const MAQUINA = /[a-z][A-Z]|\bnull\b|\bundefined\b|rateType|indexer|parcelasAPagar|amortizationSystem|\bPOS\b|\bPRE\b/
const textos = (e: ContractExtraction) => avisosDoContrato(e).map((a) => a.texto)

describe('R103 — avisos da extração em português que dizem o que decidir', () => {
  it('o caso real (Banrisul pós-TR): UM aviso, o da lei, sem língua de máquina', () => {
    const t = textos(normalizeExtraction(CRU))
    expect(t).toEqual([
      'Pós-fixado em TR: a parcela do mês é a estimativa do banco — o valor exato vem no extrato e casa na mesa como juros do contrato.',
    ])
  })

  it('TR é lido (antes virava null) e "Taxa Referencial" também', () => {
    expect(normalizeExtraction(CRU).indexer).toBe('TR')
    expect(normalizeExtraction({ ...CRU, indexer: 'Taxa Referencial' }).indexer).toBe('TR')
    expect(normalizeExtraction({ ...CRU, indexer: 'outro' }).indexer).toBe('OUTRO')
  })

  it('nenhum aviso, em nenhum cenário torto, tem língua de máquina — e cada um diz o que fazer', () => {
    const cenarios: Record<string, unknown>[] = [
      CRU,
      { ...CRU, indexer: null },
      { ...CRU, principal: null },
      { ...CRU, dataLiberacao: null, dataContratacao: null },
      { ...CRU, parcelasAPagarLista: [] },
      { ...CRU, parcelasAPagarLista: C.parcelas.slice(0, 20) },
      { ...CRU, parcelasAPagarLista: C.parcelas.filter((p) => p.number !== 7) },
      { ...CRU, iof: 15594.11 },
      { ...CRU, rateType: 'PRE', indexer: null },
      { ...CRU, indexer: 'OUTRO' },
    ]
    const todos = cenarios.flatMap((c) => avisosDoContrato(normalizeExtraction(c)))
    expect(todos.length).toBeGreaterThan(6)
    for (const a of todos) {
      expect(a.texto).not.toMatch(MAQUINA)
      // o que bloqueia diz o que fazer; o informativo é o da lei (a decisão é o botão de salvar)
      if (a.bloqueia) expect(a.texto).toMatch(/salva|preencha|escolha|confira|corrija/i)
      else expect(a.texto).toMatch(/^Pós-fixado em .+: a parcela do mês é a estimativa do banco|^O PDF não trouxe o cronograma/)
    }
  })

  it('os avisos crus do modelo NÃO viram aviso de tela (vão pro log)', () => {
    const t = textos(normalizeExtraction(CRU)).join(' ')
    for (const w of CRU.warnings) expect(t).not.toContain(w)
  })

  it('o que pede decisão bloqueia; o informativo não', () => {
    expect(avisosDoContrato(normalizeExtraction(CRU)).every((a) => !a.bloqueia)).toBe(true)
    expect(avisosDoContrato(normalizeExtraction({ ...CRU, indexer: null })).some((a) => a.bloqueia)).toBe(true)
    expect(avisosDoContrato(normalizeExtraction({ ...CRU, iof: 15594.11 })).some((a) => a.bloqueia)).toBe(true)
  })
})
