import { describe, it, expect } from 'vitest'
import { detectCdbNature, isCdbTransfer, CDB_TARGET_CATEGORY } from '../detect'

describe('detectCdbNature — memos reais Banrisul', () => {
  // ⭐ v11 R125 (03/12): aplicação/resgate SÓ pelos 3 textos DECLARADOS (medidos em prod) — a palavra solta não decide
  it('APLICACAO AUTOMATICA CDB → APLICACAO (transferência, fora do DRE)', () => {
    expect(detectCdbNature('APLICACAO AUTOMATICA CDB')).toBe('APLICACAO')
    expect(isCdbTransfer('APLICACAO')).toBe(true)
  })
  it('RESGATE CDB AUTOMATICO e RESGATE AUTOMATICO CDB → RESGATE (transferência)', () => {
    expect(detectCdbNature('RESGATE CDB AUTOMATICO')).toBe('RESGATE')
    expect(detectCdbNature('RESGATE AUTOMATICO CDB')).toBe('RESGATE')
    expect(isCdbTransfer('RESGATE')).toBe(true)
  })
  it('⛔ v11 — a palavra solta NÃO casa (texto não declarado): resgate de consórcio, aplicação sem CDB', () => {
    expect(detectCdbNature('RESGATE AUTOMATICO')).toBeNull()
    expect(detectCdbNature('APLICACAO AUTOMATICA')).toBeNull()
    expect(detectCdbNature('RESGATE CONSORCIO GRUPO 1234')).toBeNull()
  })
  it('IOF → despesa financeira (NÃO é transferência)', () => {
    expect(detectCdbNature('IOF')).toBe('IOF')
    expect(isCdbTransfer('IOF')).toBe(false)
  })
  it('REND CDB AUT → rendimento (receita, só ligado a CDB)', () => {
    expect(detectCdbNature('REND CDB AUT')).toBe('REND')
    expect(isCdbTransfer('REND')).toBe(false)
  })
  it('não confunde transações normais', () => {
    expect(detectCdbNature('PIX ENVIADO')).toBeNull()
    expect(detectCdbNature('PGTO BOLETO')).toBeNull()
    expect(detectCdbNature('CREDITO STONE')).toBeNull()
    // "REND" solto sem CDB não casa (evita falso positivo)
    expect(detectCdbNature('RENDA MENSAL FULANO')).toBeNull()
  })
  it('categorias-alvo mapeadas', () => {
    expect(CDB_TARGET_CATEGORY.APLICACAO).toBe('Aplicação Financeira (saída)')
    expect(CDB_TARGET_CATEGORY.RESGATE).toBe('Resgate de Aplicação (entrada)')
  })
})
