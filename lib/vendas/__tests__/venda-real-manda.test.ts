/**
 * ⭐⭐⭐ R166 — A VENDA REAL MANDA (lei `docs/vendas-referencia-v2.html`, 11/12/2026).
 *
 * O dia com PDV no estoque (`stock_venda_linha`) é EXIBIDO pelo PDV mesmo sem linha PDV gravada na
 * `VendaDiaria` (o passado anterior a 09/12 não se reprocessa — só se exibe). O extrato só preenche o
 * dia SEM PDV, com `~`. E o vendido fecha ao centavo nas 3 somas: Σ dias === vendido === Σ como entrou.
 *
 * Prova 2 e 3 do sprint. Puro (montarLeitura) + o gravador com banco de mentira (a MESMA partição).
 */
import { describe, it, expect } from 'vitest'
import { montarLeitura, type LinhaDaDona } from '../leitura-das-vendas'
import { vendidoDoPeriodo, composicaoDoVendido } from '../dia-a-dia'
import { gravarVendaDoPdv, partesDoPdv, centavosPorMeioDosPedidos, fonteDoMaterializado } from '../venda-do-pdv'
import type { Meio } from '../meio'

const D = (s: string) => new Date(`${s}T00:00:00.000Z`)
const ext = (ini: string, fim: string, meio: string, v: number): LinhaDaDona => ({ dataCompetencia: D(ini), dataCompetenciaFim: D(fim), meio, valorLiquido: v, origem: 'EXTRATO_INFERIDO' })
const st = (vendeu: number) => ({ vendeu, unidades: 10, produtos: vendeu, complementos: 0 })
const cent = (v: number) => Math.round(v * 100)

// sex 04/12 → dom 06/12 + seg 07/12 (calendário de dez/2026)
const HOJE = '2026-12-11'

describe('R166 ① — o PDV do estoque manda no dia, sem ~ (prova 2)', () => {
  const linhas = [
    ext('2026-12-07', '2026-12-07', 'PIX', 212.89), // dia com PDV: o extrato vira só "recebido"
    ext('2026-12-08', '2026-12-08', 'CARTAO', 6527.88), // dia SEM PDV: o extrato preenche com ~
  ]
  const pdvStock = new Map([['2026-12-07', st(15403.04)]])
  const pesos = new Map([['2026-12-07', new Map<Meio, number>([['PIX', 700], ['CARTAO', 200], ['DINHEIRO', 100]])]])
  const l = montarLeitura(linhas, pdvStock, '2026-07-31', '2026-12-07', '2026-12-08', HOJE, true, pesos)
  const d7 = l.dias.find((d) => d.dia === '2026-12-07')!
  const d8 = l.dias.find((d) => d.dia === '2026-12-08')!

  it('dia com PDV no estoque e SEM linha PDV gravada → fonte PDV, número do caixa, sem ~', () => {
    expect(d7.fonte).toBe('PDV')
    expect(d7.estimado).toBe(false)
    expect(d7.total).toBe(15403.04)
  })
  it('o meio do dia é a partição da porta única (pesos da Suit), Σ = total ao centavo', () => {
    const esperado = partesDoPdv(cent(15403.04), pesos.get('2026-12-07'))
    for (const [m, c] of esperado) expect(cent(d7.porMeio[m])).toBe(c)
    expect(Object.values(d7.porMeio).reduce((a, v) => a + cent(v), 0)).toBe(cent(15403.04))
  })
  it('dia só com extrato → continua EXTRATO, com ~', () => {
    expect(d8.fonte).toBe('EXTRATO')
    expect(d8.estimado).toBe(true)
    expect(d8.total).toBe(6527.88)
  })
  it('dia do XLS (sem pesos da Suit) → OUTRO, nunca meio inventado', () => {
    const x = montarLeitura([], new Map([['2026-11-03', st(7193.91)]]), '2026-07-31', '2026-11-03', '2026-11-03', HOJE, true, new Map())
    expect(x.dias[0].porMeio).toEqual({ OUTRO: 7193.91 })
  })
  it('o bloco do fds que cobre um dia com PDV não soma no vendido (o PDV é a venda; o bloco é recebido)', () => {
    const x = montarLeitura(
      [ext('2026-12-04', '2026-12-06', 'PIX', 35000)],
      new Map([['2026-12-05', st(30994.7)]]),
      '2026-07-31', '2026-12-04', '2026-12-06', HOJE, true, new Map(),
    )
    expect(vendidoDoPeriodo(x.dias)).toBe(30994.7)
    expect(x.dias.find((d) => d.dia === '2026-12-05')!.estimado).toBe(false)
  })
})

describe('R166 ④ — consistência ao centavo: Σ dias === vendido === Σ como entrou (prova 3)', () => {
  it('10 dias de PDV com pesos tortos (restos) + 1 dia de extrato fecham nas 3 somas', () => {
    const pdvStock = new Map<string, ReturnType<typeof st>>()
    const pesos = new Map<string, Map<Meio, number>>()
    const valores = [16662.71, 20222.44, 20864.32, 20558.28, 30994.7, 30488.23, 15403.04, 15114.94, 12614.12, 13060.81]
    valores.forEach((v, i) => {
      const dia = `2026-12-${String(i + 1).padStart(2, '0')}`
      pdvStock.set(dia, st(v))
      pesos.set(dia, new Map<Meio, number>([['PIX', 333 + i], ['CARTAO', 333], ['DINHEIRO', 334 - i]]))
    })
    const l = montarLeitura([ext('2026-11-30', '2026-11-30', 'PIX', 0.07)], pdvStock, '2026-07-31', '2026-11-30', '2026-12-10', HOJE, true, pesos)
    const somaDias = l.dias.reduce((a, d) => a + cent(d.total ?? 0) + cent(d.blocoValor ?? 0), 0)
    const vendido = cent(vendidoDoPeriodo(l.dias)!)
    const comoEntrou = composicaoDoVendido(l.dias).reduce((a, f) => a + cent(f.valor), 0)
    expect(somaDias).toBe(vendido)
    expect(comoEntrou).toBe(vendido)
    expect(vendido).toBe(19598359 + 7) // 195.983,59 do estoque + o 0,07 do extrato
  })
})

describe('R166 — UMA partição: o gravador e o leitor dão o MESMO meio ao centavo', () => {
  it('gravarVendaDoPdv escreve exatamente partesDoPdv', async () => {
    const criadas: { meio: string; valorLiquido: number }[] = []
    const db = {
      vendaDiaria: {
        deleteMany: async () => ({ count: 0 }),
        create: async ({ data }: { data: { meio: string; valorLiquido: number } }) => { criadas.push(data); return data },
      },
    } as unknown as Parameters<typeof gravarVendaDoPdv>[0]
    const pesos = new Map<Meio, number>([['PIX', 487707], ['CARTAO', 598063], ['DINHEIRO', 175642]])
    await gravarVendaDoPdv(db, 'emp', '2026-12-09', 1261412, pesos)
    const lido = partesDoPdv(1261412, pesos)
    expect(new Map(criadas.map((c) => [c.meio, cent(c.valorLiquido)]))).toEqual(lido)
  })
  it('a conta do meio pula pedido abandonado e item cancelado (a régua do materializado)', () => {
    const t = centavosPorMeioDosPedidos([
      { status: 'delivered', sumidoEm: null, itens: [{ precoCent: 1000, canceladoEm: null }, { precoCent: 500, canceladoEm: new Date() }], pagamentos: [{ tipo: 'PIX', valorCent: 1000 }] },
      { status: 'abandoned', sumidoEm: null, itens: [{ precoCent: 9999, canceladoEm: null }], pagamentos: [{ tipo: 'PIX', valorCent: 9999 }] },
    ])
    expect([...t.values()].reduce((a, b) => a + b, 0)).toBe(1000)
  })
  it('O EVENTO MANDA: só o dia que a Suit entregou tem meio (XLS por cima → XLS)', () => {
    expect(fonteDoMaterializado('FECHADO')).toBe('API')
    expect(fonteDoMaterializado('XLS_POR_CIMA')).toBe('XLS')
    expect(fonteDoMaterializado(null)).toBe('XLS')
  })
})
