// R178 ① + R187 (lei docs/recebimentos-referencia-v3.html) — os detectores classificam a FILA REAL
// medida no PASSO 0-B (13/12/2026, Caçula): 23 notas, 3 devoluções tpNF=0 (7.548,49), 2 pares.
// Valores, tpNF, CFOP e as ligações refNFe são os de prod; CNPJ e chave são sintéticos.
import { describe, it, expect } from 'vitest'
import {
  naturezaDaNota, acharPar, gestoDoPar, ehCfopDeDevolucao, ehCfopDeRemessa, chavesReferenciadas,
  type NotaParaNatureza,
} from '../natureza'

const ch = (n: number) => String(n).padStart(44, '4')
const cnpj = (s: string) => s.padEnd(14, '0')
let seq = 0
const nota = (p: Partial<NotaParaNatureza> & { forn: string; vNF: number; tpNF: string; cfops: string[] }): NotaParaNatureza & { forn: string } => {
  seq++
  return { id: `n${seq}`, chave: ch(seq), emitCnpj: cnpj(p.forn), refs: [], status: 'AGUARDANDO_MERCADORIA', ...p }
}

// a compra original da Oderich (05/10) — RECEBIDA e PAGA em prod
const oderichOriginal = nota({ forn: 'ODERICH', vNF: 6296.01, tpNF: '1', cfops: ['5102'], status: 'CONFIRMADA' })
const spal0412 = nota({ forn: 'SPAL', vNF: 23.79, tpNF: '1', cfops: ['5949'] })
const frig1911 = nota({ forn: 'FRIGSILVA', vNF: 1228.69, tpNF: '1', cfops: ['5401'] })

const FILA = [
  nota({ forn: 'PLAST', vNF: 589, tpNF: '1', cfops: ['6108'] }),
  nota({ forn: 'ODERICH', vNF: 6296.01, tpNF: '0', cfops: ['1202'], refs: [oderichOriginal.chave] }),
  nota({ forn: 'OESA', vNF: 40.16, tpNF: '1', cfops: ['5949'] }),
  nota({ forn: 'REFRIMATE', vNF: 3201.68, tpNF: '1', cfops: ['5101'] }),
  nota({ forn: 'OESA', vNF: 94.65, tpNF: '1', cfops: ['5949'] }),
  frig1911,
  nota({ forn: 'WS', vNF: 5604.75, tpNF: '1', cfops: ['6101'] }),
  nota({ forn: 'SALVADOR', vNF: 1879.24, tpNF: '1', cfops: ['5102'] }),
  nota({ forn: 'FRIGSILVA', vNF: 1228.69, tpNF: '0', cfops: ['1410'] }),
  nota({ forn: 'JPDO', vNF: 1000, tpNF: '1', cfops: ['5102'] }),
  nota({ forn: 'EMBAZEC', vNF: 3400, tpNF: '1', cfops: ['6102'] }),
  spal0412,
  nota({ forn: 'OESA', vNF: 89.12, tpNF: '1', cfops: ['5949'] }),
  nota({ forn: 'OESA', vNF: 52.57, tpNF: '1', cfops: ['5949'] }),
  nota({ forn: 'SPAL', vNF: 23.79, tpNF: '0', cfops: ['1949'], refs: [spal0412.chave] }),
  nota({ forn: 'BRAVO', vNF: 4348.49, tpNF: '1', cfops: ['6102'] }),
  nota({ forn: 'OESA', vNF: 35.46, tpNF: '1', cfops: ['5949'] }),
  nota({ forn: 'FOCATTO', vNF: 1213.44, tpNF: '1', cfops: ['5102'] }),
  nota({ forn: 'BBBAG', vNF: 1029, tpNF: '1', cfops: ['5102'] }),
  nota({ forn: 'LATSC', vNF: 21551.55, tpNF: '1', cfops: ['5101'] }),
  nota({ forn: 'ODISSEA', vNF: 37.71, tpNF: '1', cfops: ['5102'] }),
  nota({ forn: 'CIAFRUTA', vNF: 14.99, tpNF: '1', cfops: [] }),
  nota({ forn: 'CIAFRUTA', vNF: 207, tpNF: '1', cfops: ['5102'] }),
]
const UNIVERSO = [...FILA, oderichOriginal]
const cent = (v: number) => Math.round(v * 100)

describe('R178 ① — os 4 detectores na fila real (13/12)', () => {
  const nat = FILA.map((n) => ({ n, ...naturezaDaNota(n, UNIVERSO) }))

  it('a fila tem 23 notas e R$ 53.189,78 ao centavo', () => {
    expect(FILA).toHaveLength(23)
    expect(cent(FILA.reduce((s, n) => s + (n.vNF ?? 0), 0))).toBe(5318978)
  })

  it('as 3 devoluções tpNF=0 somam 7.548,49 ao centavo (6.296,01 · 1.228,69 · 23,79)', () => {
    const dev = nat.filter((x) => x.selos.some((s) => s.tipo === 'TPNF_ENTRADA'))
    expect(dev.map((x) => x.n.vNF)).toEqual([6296.01, 1228.69, 23.79])
    expect(cent(dev.reduce((s, x) => s + (x.n.vNF ?? 0), 0))).toBe(754849)
  })

  it('CFOP de devolução: 1202 (Oderich) e 1410 (Frigorífico) acusam; 1949 (SPAL) não é CFOP de devolução', () => {
    const cfop = nat.filter((x) => x.selos.some((s) => s.tipo === 'CFOP_DEVOLUCAO')).map((x) => (x.selos.find((s) => s.tipo === 'CFOP_DEVOLUCAO') as { cfop: string }).cfop)
    expect(cfop).toEqual(['1202', '1410'])
  })

  it('NÃO É COMPRA = as 3 devoluções + as 2 vendas que elas anulam (Frigorífico 19/11 e SPAL 04/12) = 5 notas', () => {
    const fora = nat.filter((x) => x.trilho === 'NAO_E_COMPRA')
    expect(fora.map((x) => `${x.n.forn}:${x.n.vNF}:${x.n.tpNF}`)).toEqual([
      'ODERICH:6296.01:0', 'FRIGSILVA:1228.69:1', 'FRIGSILVA:1228.69:0', 'SPAL:23.79:1', 'SPAL:23.79:0',
    ])
  })

  it('R187 ③ — remessa/brinde 5949 ganha SÓ o selo: as OESA ficam no trilho COMPRA', () => {
    const oesa = nat.filter((x) => x.n.forn === 'OESA')
    expect(oesa).toHaveLength(5)
    for (const x of oesa) {
      expect(x.trilho).toBe('COMPRA')
      expect(x.selos.map((s) => s.tipo)).toEqual(['REMESSA'])
    }
  })
})

describe('R187 ① — o par: valor igual NUNCA é prova', () => {
  it('SPAL 23,79: par PROVADO pelo refNFe, nos dois sentidos, mostrando a chave do outro', () => {
    const dev = FILA[14]
    const p1 = acharPar(dev, UNIVERSO)!
    expect(p1).toMatchObject({ prova: 'PROVADO', outraChave: spal0412.chave, ladoDevolucao: 'ESTA' })
    const p2 = acharPar(spal0412, UNIVERSO)!
    expect(p2).toMatchObject({ prova: 'PROVADO', outraChave: dev.chave, ladoDevolucao: 'OUTRA' })
    expect(gestoDoPar(p1)).toBe('ARQUIVAR_PAR')
  })

  it('Frigorífico 1.228,69: sem refNFe → par PROVÁVEL (a tela pergunta; nunca PROVADO)', () => {
    const p = acharPar(FILA[8], UNIVERSO)!
    expect(p.prova).toBe('PROVAVEL')
    expect(p.outraId).toBe(frig1911.id)
  })

  it('Oderich 6.296,01: PROVADO contra a compra JÁ RECEBIDA → o gesto é PROPOR o estorno, nunca arquivar', () => {
    const p = acharPar(FILA[1], UNIVERSO)!
    expect(p).toMatchObject({ prova: 'PROVADO', outraStatus: 'CONFIRMADA' })
    expect(gestoDoPar(p)).toBe('PROPOR_ESTORNO')
  })

  it('duas COMPRAS iguais do mesmo fornecedor nunca viram par (Divine 248,32 ×2 · Cooperativa 3.004,72 ×2)', () => {
    const a = nota({ forn: 'DIVINE', vNF: 248.32, tpNF: '1', cfops: ['5102'] })
    const b = nota({ forn: 'DIVINE', vNF: 248.32, tpNF: '1', cfops: ['5102'] })
    expect(acharPar(a, [a, b])).toBeNull()
  })

  it('negativo: devolução com refNFe que aponta OUTRA nota não vira provável com a de mesmo valor', () => {
    const venda = nota({ forn: 'X', vNF: 100, tpNF: '1', cfops: ['5102'] })
    const dev = nota({ forn: 'X', vNF: 100, tpNF: '0', cfops: ['1202'], refs: [ch(999)] })
    expect(acharPar(dev, [venda, dev])).toBeNull()
  })

  it('negativo: 2 candidatas prováveis = ambíguo → nenhum par (a tela não adivinha)', () => {
    const v1 = nota({ forn: 'Y', vNF: 50, tpNF: '1', cfops: ['5102'] })
    const v2 = nota({ forn: 'Y', vNF: 50, tpNF: '1', cfops: ['5102'] })
    const dev = nota({ forn: 'Y', vNF: 50, tpNF: '0', cfops: ['1202'] })
    expect(acharPar(dev, [v1, v2, dev])).toBeNull()
  })

  it('par com a outra já ARQUIVADA não oferece gesto nenhum', () => {
    const v = nota({ forn: 'Z', vNF: 10, tpNF: '1', cfops: ['5102'], status: 'ARQUIVADA' })
    const d = nota({ forn: 'Z', vNF: 10, tpNF: '0', cfops: ['1202'], refs: [v.chave] })
    expect(gestoDoPar(acharPar(d, [v, d])!)).toBe('NENHUM')
  })
})

describe('peças puras', () => {
  it('CFOP: devolução e remessa pela tabela; lixo não acusa', () => {
    expect(['1202', '2202', '5202', '6411', '1410', '5918'].every(ehCfopDeDevolucao)).toBe(true)
    expect(['5102', '1949', '5949', '', 'abc', '9202'].some(ehCfopDeDevolucao)).toBe(false)
    expect(['5949', '6949', '5910', '6910'].every(ehCfopDeRemessa)).toBe(true)
    expect(ehCfopDeRemessa('1949')).toBe(false)
  })
  it('refNFe: extrai as chaves de 44 dígitos do XML, sem repetir', () => {
    const xml = `<NFref><refNFe>${ch(1)}</refNFe></NFref><NFref><refNFe> ${ch(2)} </refNFe></NFref><refNFe>${ch(1)}</refNFe><refNFe>123</refNFe>`
    expect(chavesReferenciadas(xml)).toEqual([ch(1), ch(2)])
    expect(chavesReferenciadas(null)).toEqual([])
  })
})
