// R170 ① — keyword-detector × D18. O histórico real do Banrisul da liquidação da bandeira via
// Conta Única ("OP.CREDITO C/GARANTIA" / "OP. CREDITO C/GARANTIA") nunca mais vira Empréstimos.
import { describe, it, expect } from 'vitest'
import { detectKeyword, historicoSemPalpite } from '@/lib/ai-categorizer/keyword-detector'
import { classifyForImport } from '@/lib/ai-categorizer/pipeline'
import { buildRuleIndex } from '@/lib/ai-categorizer/predict'
import { sinalCompativel } from '@/lib/ai-categorizer/sinal-da-regra'
import type { RuleSnapshot } from '@/lib/ai-categorizer/types'

const vazio = buildRuleIndex('emp-r170', [])

describe('R170 ① — OP. CREDITO C/GARANTIA (D18) não é Empréstimos', () => {
  for (const texto of ['OP.CREDITO C/GARANTIA', 'OP. CREDITO C/GARANTIA', 'op. credito c/garantia']) {
    it(`"${texto}" — a Camada 2A fica calada (sem palpite de Empréstimos)`, () => {
      expect(historicoSemPalpite(texto)).toBe(true)
      expect(detectKeyword(texto)).toBeNull()
      const r = classifyForImport({ description: texto, type: 'INCOME' }, vazio)
      expect(r.layer).toBeNull()
      expect(r.keywordMatch).toBeUndefined()
    })
  }

  it('com a regra D18 que o dono ensinou (Receita de Vendas), o CRÉDITO cai na regra', () => {
    const regra: RuleSnapshot = {
      id: 'r-d18', companyId: 'emp-r170', tipoMatch: 'CONTAINS' as RuleSnapshot['tipoMatch'], padrao: 'OP. CREDITO C/GARANTIA',
      categoryId: 'cat-receita-vendas', supplierId: null, confianca: 0.99, vezesAplicada: 602,
      isActive: true, fonte: 'MANUAL', dreGroupDaCategoria: 'RECEITA_BRUTA',
    }
    const idx = buildRuleIndex('emp-r170', [regra])
    const r = classifyForImport({ description: 'OP.CREDITO C/GARANTIA', type: 'CREDIT' }, idx)
    expect(r.layer).toBe('RULE')
    expect(r.rulePrediction?.categoryId).toBe('cat-receita-vendas')
    // o DÉBITO com o mesmo nome não casa a regra da venda (trava de sinal) e nem vira Empréstimos
    const d = classifyForImport({ description: 'OP.CREDITO C/GARANTIA', type: 'DEBIT' }, idx)
    expect(d.layer).toBeNull()
  })
})

describe('R170 ① — negativos: os textos vizinhos não mudam', () => {
  it('renovação R67 "OPERACAO DE CRED COM GARANTIA" não é tocada pela trava', () => {
    expect(historicoSemPalpite('OPERACAO DE CRED COM GARANTIA')).toBe(false)
  })
  it('conta garantida Sicredi C61 (AMORTIZACAO/LIQUIDACAO CONTRATO-…) não é tocada', () => {
    expect(historicoSemPalpite('AMORTIZACAO CONTRATO-C61234567')).toBe(false)
    expect(historicoSemPalpite('LIQUIDACAO CONTRATO-C61234567')).toBe(false)
  })
  it('EMPRESTIMO / MUTUO continuam indo pra Empréstimos', () => {
    expect(detectKeyword('PAGTO EMPRESTIMO 12/48')?.categoryNameHint).toBe('Empréstimos')
    expect(detectKeyword('MUTUO SOCIO')?.categoryNameHint).toBe('Empréstimos')
  })
})

describe('R170 ① — sinal-da-regra usa o grupo REAL do DRE', () => {
  it("'RECEITAS_FINANCEIRAS' é grupo de entrada: débito contradiz, crédito passa", () => {
    expect(sinalCompativel('RECEITAS_FINANCEIRAS', 'DEBIT')).toBe(false)
    expect(sinalCompativel('RECEITAS_FINANCEIRAS', 'CREDIT')).toBe(true)
  })
})
