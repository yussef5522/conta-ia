// R183 (lei docs/recebimentos-referencia-v3.html) — o prazo da SEFAZ: 90 dias da AUTORIZAÇÃO
// (Ajuste SINIEF 14/26, cl. 15ª-C — conferido na fonte oficial no PASSO 0-B, 13/12/2026).
// Relógio INJETADO, fixo e no passado (SUÍTE ESTÁVEL).
import { describe, it, expect } from 'vitest'
import { autorizacaoDoXml, situacaoDoPrazo, diaBr, DIAS_DO_PRAZO } from '../prazo-sefaz'

const HOJE = '2026-12-13' // o dia da medição

describe('R183 — o prazo da manifestação conclusiva', () => {
  it('a prova do dono: nota autorizada em 02/10 com 90 dias vence em 31/12', () => {
    expect(DIAS_DO_PRAZO).toBe(90)
    expect(situacaoDoPrazo('2026-10-02', HOJE, false)).toEqual({ estado: 'NO_PRAZO', autorizadaEm: '2026-10-02', prazoFinal: '2026-12-31', diasRestantes: 18, chip: true })
  })

  it('a fila real: PLAST 02/10 (18 dias, chip) · ODERICH 23/10 (39 dias, sem chip) · CIA DA FRUTA 13/12 (90 dias)', () => {
    expect(situacaoDoPrazo('2026-10-23', HOJE, false)).toMatchObject({ prazoFinal: '2027-01-21', diasRestantes: 39, chip: false })
    expect(situacaoDoPrazo('2026-12-13', HOJE, false)).toMatchObject({ prazoFinal: '2027-03-13', diasRestantes: 90, chip: false })
  })

  it('o chip acende em 30 dias, não em 31', () => {
    expect(situacaoDoPrazo('2026-10-14', HOJE, false)).toMatchObject({ diasRestantes: 30, chip: true })
    expect(situacaoDoPrazo('2026-10-15', HOJE, false)).toMatchObject({ diasRestantes: 31, chip: false })
  })

  it('VENCIDA é estado próprio: Cia da Fruta 21/08 venceu em 19/11, há 24 dias · o último dia ainda é NO PRAZO', () => {
    expect(situacaoDoPrazo('2026-08-21', HOJE, false)).toEqual({ estado: 'VENCIDA', autorizadaEm: '2026-08-21', prazoFinal: '2026-11-19', diasVencida: 24 })
    expect(situacaoDoPrazo('2026-09-14', HOJE, false)).toMatchObject({ estado: 'NO_PRAZO', diasRestantes: 0, chip: true })
  })

  it('nota com conclusiva registrada não tem chip (MANIFESTADA); sem autorização = DESCONHECIDO, nunca chute', () => {
    expect(situacaoDoPrazo('2026-10-02', HOJE, true)).toEqual({ estado: 'MANIFESTADA', autorizadaEm: '2026-10-02', prazoFinal: '2026-12-31' })
    expect(situacaoDoPrazo(null, HOJE, false)).toEqual({ estado: 'DESCONHECIDO' })
  })

  it('a autorização sai do <dhRecbto> do XML, no DIA do Brasil (fuso do próprio carimbo ou convertido)', () => {
    expect(autorizacaoDoXml('<protNFe><infProt><dhRecbto>2026-11-30T23:12:54-03:00</dhRecbto></infProt></protNFe>')).toBe('2026-11-30')
    expect(autorizacaoDoXml('<resNFe><dhRecbto>2026-12-01T01:30:00Z</dhRecbto></resNFe>')).toBe('2026-11-30')
    expect(autorizacaoDoXml('<NFe><dhEmi>2026-12-01T10:00:00-03:00</dhEmi></NFe>')).toBeNull()
    expect(autorizacaoDoXml(null)).toBeNull()
    expect(diaBr(new Date('2026-12-14T02:00:00Z'))).toBe('2026-12-13')
  })
})
