// ⭐⭐ O AGOSTO REAL DA CAÇULA, TRAVADO CONTRA O MOTOR VIVO DO VENDAS v4 (02/12/2026).
//
// POR QUE ISTO EXISTE: até 02/12 o único lugar que travava estes números era o teste do
// `resumo-periodo` — a lib do Vendas v3, sem chamador desde o v4 (10/10), guardada SÓ por
// causa deles. *Remoção sem realocação é perda* (15/09): os números migram pra cá ANTES de a
// lib velha sair, e passam pelo MESMO caminho da rota viva (`app/api/empresas/[id]/vendas`):
// linhas de `vendaDiaria` (uma por meio, com `dataCompetencia`/`dataCompetenciaFim`) →
// `paraExtrato` → `montarDias` → `montarCartoes` / `composicaoPorMeio`.
//
// A fixture são as unidades exatas que a tela de agosto montava (valores conferidos em prod,
// calendário validado pelo dono): o bloco de fim de semana 31/07–02/08 = R$ 58.852,69, o bloco
// 07–09/08 = R$ 58.572,95 e os dias avulsos 03–06/08 e 10–11/08. Total 01–11/08 = R$ 222.828,42.
//
// ⚠️ A DIFERENÇA DE MODELO, declarada: no v3 o bloco era UMA célula com número próprio; no v4
// cada dia é célula e o dia dentro de um bloco sem PDV NÃO tem número (aponta pro bloco —
// dividir por 3 seria inventar). Por isso o cartão "Mês até agora" soma só os dias medidos, e
// a identidade que fecha com o total real é: Σ dias medidos + Σ blocos = 222.828,42.

import { describe, it, expect } from 'vitest'
import {
  montarDias,
  montarCartoes,
  composicaoPorMeio,
  composicaoDoVendido,
  vendidoDoPeriodo,
  type EntradaDoExtrato,
} from '../dia-a-dia'

type Linha = { inicio: string; fim: string; porMeio: Record<string, number> }

/** agosto real — o que `vendaDiaria` tinha, unidade a unidade */
const AGOSTO: Linha[] = [
  { inicio: '2026-07-31', fim: '2026-08-02', porMeio: { CARTAO: 35113.82, PIX: 15380.21, DINHEIRO: 8358.66 } },
  { inicio: '2026-08-03', fim: '2026-08-03', porMeio: { CARTAO: 753, DINHEIRO: 734, PIX: 2844.43 } },
  { inicio: '2026-08-04', fim: '2026-08-04', porMeio: { CARTAO: 43089, DINHEIRO: 1110, PIX: 3632.06 } },
  { inicio: '2026-08-05', fim: '2026-08-05', porMeio: { CARTAO: 7994, DINHEIRO: 5287, PIX: 3276.42 } },
  { inicio: '2026-08-06', fim: '2026-08-06', porMeio: { CARTAO: 9289, DINHEIRO: 3189, PIX: 7428.27 } },
  { inicio: '2026-08-07', fim: '2026-08-09', porMeio: { CARTAO: 33537, PIX: 13623, DINHEIRO: 11412.95 } },
  { inicio: '2026-08-10', fim: '2026-08-10', porMeio: { CARTAO: 332, DINHEIRO: 1278, PIX: 1283.87 } },
  { inicio: '2026-08-11', fim: '2026-08-11', porMeio: { CARTAO: 7968, DINHEIRO: 2445, PIX: 3469.73 } },
]

/** ≡ `paraExtrato` da rota: uma entrada por (unidade, meio) */
const EXTRATO: EntradaDoExtrato[] = AGOSTO.flatMap((l) =>
  Object.entries(l.porMeio).map(([meio, total]) => ({ dia: l.inicio, fim: l.fim, total, meio })),
)

/** o recorte "agosto inteiro" visto em 12/08 — o dia seguinte ao último dado, como a tela via */
const HOJE = '2026-08-12'
const DIAS = montarDias({
  de: '2026-08-01',
  ate: '2026-08-31',
  pdv: new Map(), // agosto é anterior ao PDV (SuitAPI só a partir de 09/11): tudo vem do extrato
  extrato: EXTRATO,
  hoje: HOJE,
  moduleInicio: '2026-08-01',
})
const CARTOES = montarCartoes({ dias: DIAS, hoje: HOJE, ehMesInteiro: true, diasSemanaPassada: [] })
const cartao = (q: string) => CARTOES.find((c) => c.qual === q)!
const doDia = (d: string) => DIAS.find((x) => x.dia === d)!
const r2 = (n: number) => Math.round(n * 100) / 100

describe('⭐⭐ agosto real no v4 — os dias avulsos, cada um com o seu número', () => {
  it.each([
    ['2026-08-03', 4331.43],
    ['2026-08-04', 47831.06],
    ['2026-08-05', 16557.42],
    ['2026-08-06', 19906.27],
    ['2026-08-10', 2893.87],
    ['2026-08-11', 13882.73],
  ])('%s = R$ %s (Σ dos meios, fonte EXTRATO, estimado)', (d, total) => {
    const x = doDia(d)
    expect(x.total).toBe(total)
    expect(x.fonte).toBe('EXTRATO')
    expect(x.estimado).toBe(true)
  })
})

describe('⭐⭐ os blocos de fim de semana — o número mora no BLOCO, nunca inventado no dia', () => {
  it('31/07–02/08 = R$ 58.852,69: 01 e 02/08 apontam pro bloco, sem número próprio', () => {
    for (const d of ['2026-08-01', '2026-08-02']) {
      expect(doDia(d).fonte).toBe('BLOCO')
      expect(doDia(d).noBloco).toBe('2026-07-31→2026-08-02')
      expect(doDia(d).total).toBeNull()
    }
    const doBloco = EXTRATO.filter((e) => e.dia === '2026-07-31' && e.fim === '2026-08-02')
    const fatias = composicaoPorMeio(doBloco)
    expect(r2(fatias.reduce((a, f) => a + f.valor, 0))).toBe(58852.69)
  })

  it('07–09/08 = R$ 58.572,95: os 3 dias apontam pro bloco', () => {
    for (const d of ['2026-08-07', '2026-08-08', '2026-08-09']) {
      expect(doDia(d).fonte).toBe('BLOCO')
      expect(doDia(d).noBloco).toBe('2026-08-07→2026-08-09')
      expect(doDia(d).total).toBeNull()
    }
    const doBloco = EXTRATO.filter((e) => e.dia === '2026-08-07')
    expect(r2(composicaoPorMeio(doBloco).reduce((a, f) => a + f.valor, 0))).toBe(58572.95)
  })
})

describe('⭐⭐ os cartões do v4 sobre o agosto real', () => {
  /**
   * ⭐⭐⭐ R142 (08/12, lei docs/vendas-referencia-v1.html) — "um número só": o bloco de fim de
   * semana ENTRA no vendido do período, UMA vez, no mês em que começa (a convenção do SQL por
   * `dataCompetencia`). Até 08/12 ficava de fora "declarado" — e a tela não fechava com a
   * VendaDiaria do mês. O 07–09/08 (58.572,95) entra em agosto; o 31/07–02/08 é de julho.
   */
  it('"Mês até agora" = 6 dias medidos (105.402,78) + o bloco 07–09/08 (58.572,95) = R$ 163.975,73', () => {
    expect(cartao('periodo').valor).toBe(163975.73)
    expect(cartao('periodo').sub).toBe('6 dias vendidos')
  })

  it('melhor dia = terça 04/08, R$ 47.831,06', () => {
    expect(cartao('melhorDia').valor).toBe(47831.06)
    expect(cartao('melhorDia').sub).toBe('terça 04/08')
  })

  it('semana atual (seg 10/08 até hoje) = R$ 16.776,60 — o MESMO número da semana do v3', () => {
    expect(cartao('semana').valor).toBe(r2(2893.87 + 13882.73))
    expect(cartao('semana').sub).toBe('2 dia(s) · desde 10/08')
  })
})

describe('⭐⭐⭐ a identidade que fecha com o total real gravado em prod', () => {
  it('composição por meio do mês: CARTÃO 138.075,82 · PIX 50.937,99 · DINHEIRO 33.814,61', () => {
    const porMeio = Object.fromEntries(composicaoPorMeio(EXTRATO).map((f) => [f.meio, f.valor]))
    expect(porMeio).toEqual({ CARTAO: 138075.82, PIX: 50937.99, DINHEIRO: 33814.61 })
  })

  it('Σ meios = R$ 222.828,42 = "Mês até agora" + o bloco que começou em julho (nenhum centavo some)', () => {
    const somaMeios = r2(composicaoPorMeio(EXTRATO).reduce((a, f) => a + f.valor, 0))
    expect(somaMeios).toBe(222828.42)
    expect(r2(cartao('periodo').valor! + 58852.69)).toBe(somaMeios)
  })

  it('⭐ R144 — o "como entrou" do vendido (composicaoDoVendido) fecha com o cartão do período', () => {
    const soma = r2(composicaoDoVendido(DIAS).reduce((a, f) => a + f.valor, 0))
    expect(soma).toBe(cartao('periodo').valor)
    expect(soma).toBe(vendidoDoPeriodo(DIAS))
  })
})
