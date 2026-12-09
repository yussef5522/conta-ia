/**
 * ⭐⭐⭐ v1.1 ⑤ + ④ — BLOCO NÃO EMPILHA, com os números REAIS da Caçula de novembro (medidos em
 * prod em 08/12 21:3x, `lerDiasDeVenda`). P-2 da Vendas 1.1.
 *
 * O DEFEITO que o dono viu (pente 21:24): a barra somava o BLOCO sex–dom INTEIRO no 1º dia —
 * 06/11 desenhava 10.314,16 + 27.736,64 = 38.050,80 enquanto o balão dizia 10.314,16, e o 08/11
 * (16.370,89) saía MENOR. Idem 13/11 (+58.335,83), 19/11 (+40.677,67), 27/11 (+35.126,62).
 */
import { describe, it, expect } from 'vitest'
import { montarDias, montarCartoes, vendidoDoPeriodo, rateioEmCentavos } from '../dia-a-dia'

import { UNICOS, BLOCOS, d, EXTRATO_NOV as EXTRATO } from './fixtures/cacula-nov'
const DIAS = montarDias({ de: d('01'), ate: d('30'), pdv: new Map(), extrato: EXTRATO, hoje: '2026-12-08', moduleInicio: '2026-08-01' })
const doDia = (x: string) => DIAS.find((y) => y.dia === d(x))!
const r2 = (n: number) => Math.round(n * 100) / 100

describe('v1.1 ⑤ — a soma do mês NÃO muda', () => {
  it('⭐ o vendido do mês segue 522.387,73 — e Σ das barras = 522.387,73', () => {
    expect(vendidoDoPeriodo(DIAS)).toBe(522387.73)
    expect(r2(DIAS.reduce((a, x) => a + (x.noGrafico ?? 0), 0))).toBe(522387.73)
  })
})

describe('v1.1 ⑤ — cada dia confere com os vínculos, ao centavo', () => {
  it('Σ das partes de cada bloco = o valor da linha do bloco (= Σ dos vínculos)', () => {
    for (const [i, f, , total] of BLOCOS) {
      const dias: string[] = []
      for (let n = Number(i); n <= Number(f); n++) dias.push(String(n).padStart(2, '0'))
      const partes = [...rateioEmCentavos(Math.round(total * 100), dias.map(d)).values()]
      expect(partes.reduce((a, b) => a + b, 0)).toBe(Math.round(total * 100))
    }
  })

  it('⭐ cada barra = linhas de dia único do dia + a sua parte dos blocos que o cobrem', () => {
    for (const [dia, unico] of Object.entries(UNICOS)) {
      let parte = 0
      for (const [i, f, , total] of BLOCOS) {
        if (dia < i || dia > f) continue
        const dias: string[] = []
        for (let n = Number(i); n <= Number(f); n++) dias.push(d(String(n).padStart(2, '0')))
        parte += rateioEmCentavos(Math.round(total * 100), dias).get(d(dia))!
      }
      expect(Math.round(doDia(dia).noGrafico! * 100), `dia ${dia}`).toBe(Math.round(unico * 100) + parte)
    }
  })
})

describe('v1.1 ④ — os dias que o dono viu errados, ANTES × DEPOIS', () => {
  it.each([
    // dia · antes (o que a barra desenhava: dia + bloco inteiro) · depois (dia + a parte do bloco)
    ['06', 38050.80, 19559.71],
    ['08', 16370.89, 25616.43],
    ['13', 60037.85, 21147.30],
    ['19', 72746.87, 42238.62],
    ['27', 65929.36, 42511.62],
  ])('%s/11: antes %s → depois %s', (dia, antes, depois) => {
    expect(r2((doDia(dia as string).total ?? 0) + (doDia(dia as string).blocoValor ?? 0))).toBe(antes)
    expect(doDia(dia as string).noGrafico).toBe(depois)
  })

  it('⭐ o "dia de 16 mil" (08/11) nunca menor que o "de 10 mil" (06/11) — e as alturas seguem os valores', () => {
    expect(doDia('08').noGrafico!).toBeGreaterThan(doDia('06').noGrafico!)
    expect(doDia('06').total).toBe(10314.16) // o balão de antes dizia isto
  })

  it('o ★ é a barra mais alta (27/11 com a parte do bloco) e o cartão "melhor dia" diz o MESMO número', () => {
    const recordes = DIAS.filter((x) => x.recorde).map((x) => x.dia)
    expect(recordes).toEqual([d('27')])
    const c = montarCartoes({ dias: DIAS, hoje: '2026-12-08', ehMesInteiro: true, diasSemanaPassada: [] })
    expect(c.find((x) => x.qual === 'melhorDia')!.valor).toBe(42511.62)
  })
})
