/** ⭐⭐⭐ R132 — a porta do alfabeto (P-9): o caso real "OP.Cr�dito C/garantia" / "Pacote de Servi�os" */
import { describe, it, expect } from 'vitest'
import { textoDoArquivo, alfabetoDeclarado, AlfabetoError, CARACTERE_DE_DEFEITO } from '../alfabeto'

const cp1252 = (s: string) => Uint8Array.from([...s].map((c) => { const k = c.charCodeAt(0); if (k > 255) throw new Error('fora do latin-1'); return k }))
const utf8 = (s: string) => new TextEncoder().encode(s)
const OFX = (corpo: string, charset = '1252') => `OFXHEADER:100\nDATA:OFXSGML\nVERSION:102\nSECURITY:NONE\nENCODING:USASCII\nCHARSET:${charset}\nCOMPRESSION:NONE\n\n<OFX>${corpo}</OFX>`

describe('⭐⭐⭐ R132 — acento nunca vira �', () => {
  it('o arquivo REAL do banco (cp1252, CHARSET:1252): o acento chega inteiro', () => {
    const b = cp1252(OFX('<MEMO>OP.Crédito C/garantia<MEMO>Pacote de Serviços<MEMO>Cartão Débito Operação'))
    expect(new TextDecoder('utf-8').decode(b)).toContain(CARACTERE_DE_DEFEITO) // ⛔ o jeito velho (file.text()) — o defeito
    const r = textoDoArquivo(b, 'banrisul.ofx')
    expect(r.texto).toContain('OP.Crédito C/garantia')
    expect(r.texto).toContain('Pacote de Serviços')
    expect(r.texto).toContain('Cartão Débito Operação')
    expect(r).toMatchObject({ alfabeto: 'windows-1252', declarado: 'windows-1252', decidiuPor: 'bytes' })
  })
  it('⭐ header que MENTE (diz 1252, vem UTF-8): os bytes mandam', () => {
    const r = textoDoArquivo(utf8(OFX('<MEMO>OP.Crédito C/garantia')), 'sicredi.ofx')
    expect(r.texto).toContain('OP.Crédito C/garantia')
    expect(r).toMatchObject({ alfabeto: 'utf-8', declarado: 'windows-1252' })
  })
  it('UTF-8 com BOM e sem acento nenhum (ASCII) passam iguais', () => {
    expect(textoDoArquivo(Uint8Array.from([0xef, 0xbb, 0xbf, ...utf8('Serviços')]), 'x.csv').texto).toBe('Serviços')
    expect(textoDoArquivo(utf8('PIX RECEBIDO'), 'x.ofx')).toMatchObject({ texto: 'PIX RECEBIDO', alfabeto: 'utf-8' })
  })
  it('⛔⛔ o arquivo que JÁ veio com � dentro: o import PARA e diz qual arquivo e qual alfabeto', () => {
    const b = utf8(OFX('<MEMO>Servi�os<MEMO>Cr�dito'))
    expect(() => textoDoArquivo(b, 'quebrado.ofx')).toThrow(AlfabetoError)
    try { textoDoArquivo(b, 'quebrado.ofx') } catch (e) {
      expect((e as AlfabetoError).message).toContain('quebrado.ofx')
      expect((e as AlfabetoError).message).toContain('utf-8')
      expect((e as AlfabetoError).ocorrencias).toBe(2)
    }
  })
  it('o header declarado é lido nas 3 formas', () => {
    expect(alfabetoDeclarado(utf8('CHARSET:1252\n'))).toBe('windows-1252')
    expect(alfabetoDeclarado(utf8('ENCODING:UTF-8\n'))).toBe('utf-8')
    expect(alfabetoDeclarado(utf8('<?xml version="1.0" encoding="ISO-8859-1"?>'))).toBe('windows-1252')
    expect(alfabetoDeclarado(utf8('<OFX>'))).toBeNull()
  })
})

import { curaDoAlfabeto } from '../alfabeto'
import { canonizarHistorico } from '@/lib/bank-profiles/historico-canonico'

describe('⭐⭐ R132 ② — a cura do passado pelo dicionário (P48 da lei)', () => {
  it('os dois casos reais do print', () => {
    expect(curaDoAlfabeto('OP.Cr�dito C/garantia')).toEqual({ curado: 'OP.Crédito C/garantia', resolvido: true })
    expect(curaDoAlfabeto('Pacote de Servi�os')).toEqual({ curado: 'Pacote de Serviços', resolvido: true })
    expect(canonizarHistorico(curaDoAlfabeto('OP.Cr�dito C/garantia').curado)).toBe('OP CREDITO C GARANTIA')
  })
  it('os da lista da lei: Cartão · Operação · Débito', () => {
    expect(curaDoAlfabeto('Cart�o D�bito Opera��o').curado).toBe('Cartão Débito Operação')
  })
  it('⛔ o que o dicionário não conhece NUNCA é chutado: volta com o � e resolvido=false', () => {
    expect(curaDoAlfabeto('Jo�o da Silva')).toEqual({ curado: 'Jo�o da Silva', resolvido: false })
  })
  it('texto sem defeito não muda', () => {
    expect(curaDoAlfabeto('PIX RECEBIDO')).toEqual({ curado: 'PIX RECEBIDO', resolvido: true })
  })
})
