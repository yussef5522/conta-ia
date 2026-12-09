/**
 * ⭐⭐⭐ R147/R148 — O RADAR DE TUDO contra a LEI (`docs/fluxo-referencia-v1-2.html`).
 *
 * ⛔ ARQUIVO DE REFERÊNCIA = LEI: este guard ABRE o arquivo-lei, tira o objeto `OURO` do <script> dele e
 * confere o motor número a número. A fixture são os itens REAIS do dossiê (prod read-only, 08/12 23:13),
 * sem nome nenhum (LGPD): fonte · dia · valor · "~". Se a lei mudar, o guard acompanha; se o motor
 * mudar, o guard morde.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { montarRadarDeTudo, rotuloDaSemana, fimDaJanela, nomeCurto, type ItemDoRadar, type Fonte } from '../radar-de-tudo'

const LEI = readFileSync(join(process.cwd(), 'docs/fluxo-referencia-v1-2.html'), 'utf8')
const script = LEI.slice(LEI.lastIndexOf('<script>'))
const OURO = new Function(`return ${script.match(/const OURO = (\{[\s\S]*?\});\n/)![1]}`)() as {
  saldoHoje: number
  aPagarDez: { a: number; b: number; c: number; e: number }
  aPagarJan: { a: number; b: number; c: number; e: number }
  vencido: { caixa: number; faturas: number }
  dias: number[]
  ter15: { contas: number; emprestimo: number; cartao: number }
  semanas: number[]
  bomba: { idx: number; total: number; p608k: number; estimada: boolean }
  seNadaEntrar: { hoje: number; d21: number; d31: number }
}

const FIX = JSON.parse(readFileSync(join(__dirname, 'fixtures/radar-cacula-0812.json'), 'utf8')) as {
  hoje: string; saldoHoje: number; itens: Array<{ fonte: Fonte; vence: string; valor: number; estimado: boolean }>
}
const itens: ItemDoRadar[] = FIX.itens.map((x, k) => ({ ...x, id: `i${k}`, quem: `${x.fonte} ${k}`, curto: `${x.fonte} ${k}`, href: null }))
const radar = montarRadarDeTudo(itens, FIX.hoje, FIX.saldoHoje)
const comoLei = (p: Record<Fonte, number>) => ({ a: p.conta, b: p.emprestimo, c: p.cartao, e: p.consorcio })

describe('a fixture é o dossiê (o mesmo saldo da lei)', () => {
  it('saldo de hoje = OURO', () => expect(FIX.saldoHoje).toBe(OURO.saldoHoje))
})

describe('P2 · o hero: A PAGAR até o fim do mês, janeiro e o VENCIDO', () => {
  it('dezembro (08–31) por fonte = a lei, ao centavo; total 173.159,12', () => {
    expect(comoLei(radar.esteMes.porFonte)).toEqual(OURO.aPagarDez)
    expect(radar.esteMes.total).toBe(173159.12)
  })
  it('janeiro por fonte = a lei; total 96.326,96', () => {
    expect(comoLei(radar.proximoMes.porFonte)).toEqual(OURO.aPagarJan)
    expect(radar.proximoMes.total).toBe(96326.96)
  })
  it('VENCIDO = parcela 7.093,19 + faturas fechadas 17.899,04 = 24.992,23 — nunca somado num dia', () => {
    expect(radar.vencido.porFonte.emprestimo).toBe(OURO.vencido.caixa)
    expect(radar.vencido.porFonte.cartao).toBe(OURO.vencido.faturas)
    expect(radar.vencido.total).toBe(24992.23)
    expect(radar.vencido.itens.every((i) => i.vence < FIX.hoje)).toBe(true)
  })
})

describe('P3/P4 · o radar de 14 dias', () => {
  it('hoje (ter 08) vazio, e os 13 dias seguintes = a lei', () => {
    expect(radar.dias).toHaveLength(14)
    expect(radar.dias[0].total).toBe(0)
    expect(radar.dias.slice(1).map((d) => d.total)).toEqual(OURO.dias)
  })
  it('cada dia: Σ por fonte = total = Σ dos itens (a pilha fecha)', () => {
    for (const d of radar.dias) {
      const pf = Math.round(Object.values(d.porFonte).reduce((a, b) => a + b, 0) * 100) / 100
      const it = Math.round(d.itens.reduce((a, b) => a + b.valor, 0) * 100) / 100
      expect([pf, it]).toEqual([d.total, d.total])
    }
  })
  it('ter 15 = contas 9.425,98 + empréstimo 8.552,62 (todo ~) + cartão 10.610,97', () => {
    const t = radar.dias.find((d) => d.dia === '2026-12-15')!
    expect(t.total).toBe(28589.57)
    expect({ contas: t.porFonte.conta, emprestimo: t.porFonte.emprestimo, cartao: t.porFonte.cartao }).toEqual(OURO.ter15)
    expect(t.itens.filter((i) => i.fonte === 'emprestimo').every((i) => i.estimado)).toBe(true)
  })
})

describe('P5/P6 · as 8 semanas e a bomba', () => {
  it('as semanas = a lei, e Σ = dez + jan (269.486,08)', () => {
    expect(radar.semanas.map((s) => s.total)).toEqual(OURO.semanas)
    expect(Math.round(radar.semanas.reduce((a, s) => a + s.total, 0) * 100) / 100).toBe(269486.08)
    expect(radar.semanas.map((s) => s.rotulo)).toEqual(['08–13/12', '14–20/12', '21–27/12', '28/12–03/01', '04–10/01', '11–17/01', '18–24/01', '25–31/01'])
  })
  it('★ só na semana da bomba (11–17/01), com o 33.771,47 ~ como maior', () => {
    expect(radar.semanas.map((s) => s.estrela)).toEqual(radar.semanas.map((_, i) => i === OURO.bomba.idx))
    const m = radar.semanas[OURO.bomba.idx].maiores[0]
    expect([m.valor, m.estimado, m.fonte]).toEqual([OURO.bomba.p608k, true, 'emprestimo'])
  })
  it('os 3 maiores de cada semana são os 3 maiores itens dela, em ordem', () => {
    for (const s of radar.semanas) {
      expect(s.maiores.length).toBeLessThanOrEqual(3)
      expect(s.maiores.map((m) => m.valor)).toEqual([...s.maiores.map((m) => m.valor)].sort((a, b) => b - a))
    }
  })
  it('R148① — 11 das 15 parcelas da janela são estimadas', () => expect(radar.estimadas).toEqual({ n: 11, de: 15 }))
})

describe('P7 · "se nada entrar" é aritmética de fatos (vencido FORA)', () => {
  it('−72.815,19 → 21/12 −214.709,04 → 31/12 −245.974,31', () => {
    expect(radar.seNadaEntrar.marcos).toEqual([
      { dia: '2026-12-21', saldo: OURO.seNadaEntrar.d21 },
      { dia: '2026-12-31', saldo: OURO.seNadaEntrar.d31 },
    ])
    expect(radar.seNadaEntrar.pontos[0]).toEqual({ dia: '2026-12-08', saldo: OURO.seNadaEntrar.hoje })
  })
  it('a curva só desce (nenhuma venda entra) e não conta o vencido', () => {
    const p = radar.seNadaEntrar.pontos
    for (let i = 1; i < p.length; i++) expect(p[i].saldo).toBeLessThanOrEqual(p[i - 1].saldo)
    expect(p.at(-1)!.saldo).toBe(Math.round((FIX.saldoHoje - radar.esteMes.total) * 100) / 100)
  })
})

describe('as réguas do calendário e dos nomes', () => {
  it('rótulo da semana: mesmo mês junta, virada de mês mostra os dois', () => {
    expect(rotuloDaSemana('2026-12-08', '2026-12-13')).toBe('08–13/12')
    expect(rotuloDaSemana('2026-12-28', '2027-01-03')).toBe('28/12–03/01')
  })
  it('a janela termina no domingo da 8ª semana (25–31/01)', () => expect(fimDaJanela('2026-12-08')).toBe('2027-01-31'))
  it('o nome curto tira a razão social', () => {
    expect(nomeCurto('BOX PAPER EMBALAGENS LTDA')).toBe('Box Paper')
    expect(nomeCurto('DOCEOLI ALIMENTOS LTDA')).toBe('Doceoli Alimentos')
  })
})
