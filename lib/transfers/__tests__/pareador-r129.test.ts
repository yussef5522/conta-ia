/**
 * ⭐⭐ R129 (v12, 07/12/2026) — o texto pesa CONTRA o par. Caso real (dossiê 07/12, profit):
 * −129,89 "PAGAMENTO BOLETO" (Banrisul, 16/11) × +129,90 "RECEBIMENTO PIX-CX… <CNPJ de terceiro>…" (Sicredi, 17/11).
 */
import { describe, it, expect } from 'vitest'
import { acharPares, sinaisContraOPar, ALERTA_CNPJ_DE_TERCEIRO, ALERTA_BOLETO_X_PIX, type LinhaDoPar } from '../pareador-de-lei'
import { pairKey } from '../suggestion-events'

const CASA = '45123456000190'
const refs = { cnpj: CASA, names: ['PROFIT ITAQUI LTDA'], accountNames: ['banrisul', 'sicredi'], ownerCpfs: [], ownerNames: [] }
const linha = (o: Partial<LinhaDoPar> & Pick<LinhaDoPar, 'id' | 'type' | 'amount' | 'dia' | 'description' | 'bankAccountId'>): LinhaDoPar => ({ contaDaCasa: true, ...o })

const boleto = linha({ id: 'deb', bankAccountId: 'banrisul', type: 'DEBIT', amount: 129.89, dia: '2026-11-16', description: 'PAGAMENTO BOLETO' })
const pixTerceiro = linha({ id: 'cred', bankAccountId: 'sicredi', type: 'CREDIT', amount: 129.9, dia: '2026-11-17', description: 'RECEBIMENTO PIX-CX567148  55356726000153 IRGO FAGUNDES 55356726' })

describe('⭐⭐ R129 — o texto pesa contra', () => {
  it('o caso real acende os DOIS alertas da lei', () => {
    expect(sinaisContraOPar(boleto.description, pixTerceiro.description, refs)).toEqual([ALERTA_CNPJ_DE_TERCEIRO, ALERTA_BOLETO_X_PIX])
  })
  it('⛔ o par falso segue sugerido (a decisão é do dono) mas com a confiança DERRUBADA e nunca automático', () => {
    const [p] = acharPares([boleto, pixTerceiro], refs as never)
    expect(p).toBeDefined()
    expect(p.evidencias).toEqual(expect.arrayContaining(['valor ±1 centavo ✓', ALERTA_CNPJ_DE_TERCEIRO, ALERTA_BOLETO_X_PIX]))
    expect(p.confianca).toBeLessThanOrEqual(0.2)
    expect(p.camada1).toBe(false)
  })
  it('⭐ o CNPJ DA CASA no texto não é alerta (pontuado ou não)', () => {
    expect(sinaisContraOPar('PIX ENVIADO', 'RECEBIMENTO PIX-CX 45.123.456/0001-90 PROFIT', refs)).toEqual([])
  })
  it('⭐ transferência limpa (PIX × PIX, sem CNPJ de ninguém) vale os 0,70 de sempre', () => {
    const d = linha({ id: 'd2', bankAccountId: 'banrisul', type: 'DEBIT', amount: 2500, dia: '2026-11-27', description: 'PIX ENVIADO' })
    const c = linha({ id: 'c2', bankAccountId: 'sicredi', type: 'CREDIT', amount: 2500, dia: '2026-11-27', description: 'RECEBIMENTO PIX' })
    const [p] = acharPares([d, c], refs as never)
    expect(p.confianca).toBeGreaterThanOrEqual(0.7)
    expect(p.evidencias.some((e) => e.endsWith('⚠'))).toBe(false)
  })
  it('⛔⛔ a dupla recusada (IGNORED) nunca mais é sugerida', () => {
    expect(acharPares([boleto, pixTerceiro], refs as never, new Set([pairKey('deb', 'cred')]))).toEqual([])
  })
})
