// ⭐⭐ R234 (v4 · parte 2) — o painel da fila, PURO: a espera na régua da coluna, os boletos de segunda a domingo,
// a coluna BOLETO da linha e a régua única das barras. Datas FIXAS no passado (relógio injetado).
import { describe, it, expect } from 'vitest'
import { faixasDeEspera, faixaDaEspera, tomDaEspera, boletosDaFila, boletoDaLinha, baldeDoVencimento, rotulosDosBaldes, alturasDoGrafico, diasQueExistem, eixoDoGrafico } from '../painel-da-fila'

const HOJE = '2026-12-22' // terça

describe('② ESPERA NA FILA — a régua da coluna', () => {
  it('as 4 faixas fecham a lista dada (n e R$) e usam a MESMA borda da cor da coluna', () => {
    const ls = [0, 2, 3, 7, 8, 30, 31, 43, null].map((d, i) => ({ esperandoDias: d, vNF: (i + 1) * 1.11 }))
    const f = faixasDeEspera(ls)
    expect(f.map((x) => x.n)).toEqual([3, 2, 2, 2]) // 0,2,null · 3,7 · 8,30 · 31,43
    expect(f.reduce((t, x) => t + x.n, 0)).toBe(ls.length)
    expect(Math.round(f.reduce((t, x) => t + x.v, 0) * 100)).toBe(Math.round(ls.reduce((t, x) => t + x.vNF, 0) * 100))
    // a cor da coluna acende exatamente onde a faixa muda de tom
    expect([7, 8, 30, 31].map(tomDaEspera)).toEqual(['', 'w-amb', 'w-amb', 'w-ros'])
    expect([7, 8, 30, 31].map(faixaDaEspera)).toEqual(['ate7', 'ate30', 'ate30', 'mais30'])
  })
})

describe('③ OS BOLETOS DA FILA — semana de segunda a domingo', () => {
  it('os baldes do retrato da lei (hoje ter 22/12): vencido · até dom 27 · seg 28/12–dom 03/01 · seg 04–dom 10/01 · depois', () => {
    expect(rotulosDosBaldes(HOJE)).toEqual({ vencido: 'vencido', esta: 'até dom 27', prox1: 'seg 28/12 – dom 03/01', prox2: 'seg 04 – dom 10/01', depois: 'depois' })
    expect(['2026-12-21', '2026-12-22', '2026-12-27', '2026-12-28', '2027-01-03', '2027-01-04', '2027-01-10', '2027-01-11'].map((d) => baldeDoVencimento(d, HOJE)))
      .toEqual(['vencido', 'esta', 'esta', 'prox1', 'prox1', 'prox2', 'prox2', 'depois'])
    // num domingo, "esta semana" é só o próprio domingo
    expect(baldeDoVencimento('2026-12-28', '2026-12-27')).toBe('prox1')
  })
  it('cada parcela cai em UM balde e o total fecha (n e R$)', () => {
    const ls = [
      { parcelas: [{ dVenc: '2026-11-24', valor: 1000.5 }, { dVenc: '2026-12-23', valor: 0.01 }] },
      { parcelas: [{ dVenc: '2027-02-01', valor: 99.99 }] },
      { parcelas: [] },
    ]
    const b = boletosDaFila(ls, HOJE)
    expect(b.total).toEqual({ n: 3, v: 1100.5 })
    expect(b.baldes.map((x) => [x.id, x.n])).toEqual([['vencido', 1], ['esta', 1], ['prox1', 0], ['prox2', 0], ['depois', 1]])
  })
  it('a coluna BOLETO: 1º vencimento + quantas; vencido em rose, até domingo em âmbar; sem parcela = null', () => {
    expect(boletoDaLinha([], HOJE)).toBeNull()
    expect(boletoDaLinha([{ dVenc: '2026-11-24', valor: 1 }], HOJE)).toMatchObject({ rotulo: 'ter 24/11', dica: 'vencido', tom: 'r-venc' })
    expect(boletoDaLinha([{ dVenc: '2026-12-23', valor: 1 }], HOJE)).toMatchObject({ rotulo: 'qua 23/12', dica: 'amanhã', tom: 'r-hoje' })
    expect(boletoDaLinha([{ dVenc: '2027-01-12', valor: 1 }, { dVenc: '2027-01-05', valor: 1 }, { dVenc: '2027-01-19', valor: 1 }, { dVenc: '2027-01-26', valor: 1 }], HOJE))
      .toMatchObject({ rotulo: 'ter 05/01', dica: '4 boletos', tom: '' })
    expect(boletoDaLinha([{ dVenc: '2026-12-31', valor: 1 }], HOJE)).toMatchObject({ dica: 'em 9 dias', tom: '' })
  })
})

describe('① CHEGOU × RECEBIDA — a régua das barras', () => {
  it('as duas séries na MESMA escala: a maior barra do mês = 100%; zero = sem barra; pequeno nunca some', () => {
    const d = (dia: string, chegou: number, recebida: number) => ({ dia, chegaram: 1, chegou, recebidas: 1, recebida, semDownload: false })
    const { teto, barras } = alturasDoGrafico([d('2026-12-01', 50037, 15123.52), d('2026-12-02', 0, 25018.5), d('2026-12-03', 10, 0)])
    expect(teto).toBe(50037)
    expect(barras[0]).toEqual({ dia: '2026-12-01', c: 100, r: (15123.52 / 50037) * 100 })
    expect(barras[1].c).toBe(0)
    expect(barras[1].r).toBeCloseTo(50, 1)
    expect(barras[2].c).toBe(1.2)
  })
  it('o eixo nunca passa do topo: 50.037 → 25 mil (49,96%) e 50 mil (99,93%)', () => {
    const e = eixoDoGrafico(50037)
    expect(e.map((x) => x.rotulo)).toEqual(['25 mil', '50 mil'])
    expect(e[0].pct).toBeCloseTo(49.96, 2)
    expect(e[1].pct).toBeCloseTo(99.93, 2)
  })
  it('dia futuro não existe', () => {
    expect(diasQueExistem('2026-12', '2026-12-22')).toHaveLength(22)
    expect(diasQueExistem('2026-11', '2026-12-22')).toHaveLength(30)
    expect(diasQueExistem('2027-01', '2026-12-22')).toEqual([])
  })
})

describe('R233 ① — "pra depois" NÃO soma no herói (cartão = aba = grupo, A6)', () => {
  it('a nota adiada sai do herói e do grupo das compras, e vai pro grupo/aba "pra depois"', async () => {
    const { gruposDaFila, contadores } = await import('../fila-da-tela')
    const { numerosDosCartoes } = await import('../numeros-dos-cartoes')
    const nat = { trilho: 'COMPRA' as const, par: null, selos: [] }
    const l = (id: string, vNF: number, o: Partial<{ adiada: boolean; nItens: number; mapeados: number; aCaminho: boolean }> = {}) =>
      ({ id, emitNome: id, emitCnpj: null, vNF, dataEmissao: '2026-12-01T12:00:00Z', nItens: o.nItens ?? 1, mapeados: o.mapeados ?? 1, adiada: o.adiada ?? false, aCaminho: o.aCaminho ?? false, natureza: nat })
    const fila = [l('PRONTA', 100), l('NOVA', 50, { mapeados: 0 }), l('CAMINHO', 25, { nItens: 0, mapeados: 0, aCaminho: true }), l('ADIADA', 1000, { adiada: true })]
    const c = numerosDosCartoes({ fila, arquivadas: [], recebidas: [] })
    expect(c.compras).toEqual({ valor: 175, notas: 3 })
    expect(gruposDaFila(fila).depois).toMatchObject({ n: 1, v: 1000 })
    expect(contadores(fila)).toEqual({ fila: 3, prontas: 1, novo: 1, caminho: 1, nao: 0, depois: 1 })
  })
})
