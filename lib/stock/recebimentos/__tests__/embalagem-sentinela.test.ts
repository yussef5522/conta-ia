// R179 ① ② ⑦ (lei docs/recebimentos-referencia-v3.html) — o catálogo de embalagens e a sentinela de
// custo com as FIXTURES REAIS do dossiê e do raio-x (13/12/2026): granola 1→0,25 · óleo 900ml 1→0,9 ·
// Garoto UN→CX→KG · molho OESA 103180 (12,12 sobrescrito por 1,01 em 28/08) · Coca LT12 (LAT, fator 1).
import { describe, it, expect } from 'vitest'
import { vereditoDaEmbalagem, registrarNoCatalogo, catalogoDoLegado, exigePergunta, provaDaNota, type Embalagem } from '../embalagem'
import { sentinelaDeCusto, custoPorUnidadeDeEstoque, PISO_DA_BANDA, diferencaDaSentinela, sentinelaPergunta } from '../sentinela'

const conf = (unidadeNota: string, fator: number, dia = '2026-11-06'): Embalagem => ({ unidadeNota, fator, estado: 'CONFIRMADA', ultimaConferencia: dia, origem: 'CONFERENCIA' })

describe('R179 ① — embalagem nova ADICIONA e PERGUNTA; nunca sobrescreve', () => {
  it('Garoto: o catálogo conhece UN×1; chega CX×12 (KG) → NOVA, pergunta, e a UN continua lá depois de registrar', () => {
    const cat = [conf('UN', 1)]
    const v = vereditoDaEmbalagem(cat, 'CX', 12)
    expect(v).toEqual({ estado: 'NOVA', conhecidas: cat })
    expect(exigePergunta(v)).toBe(true)
    const depois = registrarNoCatalogo(cat, 'CX', 12, '2026-12-13')
    expect(depois.map((e) => `${e.unidadeNota}×${e.fator}`)).toEqual(['UN×1', 'CX×12'])
    expect(vereditoDaEmbalagem(depois, 'UN', 1).estado).toBe('CONHECIDA')
    expect(vereditoDaEmbalagem(depois, 'CX', 12).estado).toBe('CONHECIDA')
  })

  it('o mesmo código, a MESMA unidade e outro fator (granola: UN 1 → UN 0,25) também é NOVA — o número não troca calado', () => {
    expect(vereditoDaEmbalagem([conf('UN', 1)], 'UN', 0.25).estado).toBe('NOVA')
    expect(vereditoDaEmbalagem([conf('UN', 0.9)], 'UN', 1).estado).toBe('NOVA') // óleo 900 ml
  })

  it('conhecida e confirmada passa sem pergunta (zero clique); a variação de arredondamento do XML não é embalagem nova', () => {
    const v = vereditoDaEmbalagem([conf('UN', 1.01)], 'UND', 1.0101)
    expect(v.estado).toBe('CONHECIDA')
    expect(exigePergunta(v)).toBe(false)
  })

  it('primeira vez do código: nada a perguntar (vale o que a pessoa conferir)', () => {
    expect(vereditoDaEmbalagem([], 'UN', 1)).toEqual({ estado: 'PRIMEIRA_VEZ' })
  })
})

describe('R179 ① — o LEGADO não é herdado como confiável (decisão do dono, 13/12)', () => {
  it('molho OESA 103180: a história tem UN×12,12 (28/08) e o mapa foi sobrescrito pra UN×1,01 → as DUAS convivem, A CONFIRMAR', () => {
    const cat = catalogoDoLegado({
      mapa: { unidadeNota: 'UN', fator: 1.01 },
      historico: [{ unidadeNota: 'UN', fatorEfetivo: 12.12, dia: '2026-08-28' }],
      custoSuspeito: false,
    })
    expect(cat.map((e) => [e.unidadeNota, e.fator, e.estado])).toEqual([['UN', 12.12, 'A_CONFIRMAR'], ['UN', 1.01, 'A_CONFIRMAR']])
    // na próxima nota a tela PERGUNTA, mesmo propondo o fator do mapa
    expect(exigePergunta(vereditoDaEmbalagem(cat, 'UN', 1.01))).toBe(true)
    // a pessoa responde: a 1,01 vira CONFIRMADA e a 12,12 CONTINUA no catálogo (nunca apagada)
    const depois = registrarNoCatalogo(cat, 'UN', 1.01, '2026-12-13')
    expect(depois.map((e) => [e.fator, e.estado])).toEqual([[12.12, 'A_CONFIRMAR'], [1.01, 'CONFIRMADA']])
  })

  it('legado com fator único mas custo suspeito (a sentinela acusou) também nasce A CONFIRMAR', () => {
    const cat = catalogoDoLegado({ mapa: { unidadeNota: 'CX', fator: 12 }, historico: [{ unidadeNota: 'CX', fatorEfetivo: 12, dia: '2026-12-05' }], custoSuspeito: true })
    expect(cat).toEqual([{ unidadeNota: 'CX', fator: 12, estado: 'A_CONFIRMAR', ultimaConferencia: '2026-12-05', origem: 'LEGADO' }])
  })

  it('legado limpo (um fator, custo dentro da banda) vale como CONFIRMADO — o que o dono conferiu até hoje', () => {
    const cat = catalogoDoLegado({ mapa: { unidadeNota: 'CX', fator: 18 }, historico: [{ unidadeNota: 'CX', fatorEfetivo: 18, dia: '2026-10-08' }, { unidadeNota: 'CX', fatorEfetivo: 18, dia: '2026-12-10' }], custoSuspeito: false })
    expect(cat).toEqual([{ unidadeNota: 'CX', fator: 18, estado: 'CONFIRMADA', ultimaConferencia: '2026-12-10', origem: 'LEGADO' }])
  })
})

describe('R179 ② — a sentinela de custo (banda do próprio item)', () => {
  it('Coca LT12: 7 LAT × fator 12 dá R$ 0,2467/UN contra a mediana 2,96 → FORA', () => {
    const custo = custoPorUnidadeDeEstoque(20.72 / 7, 12)
    expect(custo).toBe(0.2467)
    const s = sentinelaDeCusto(custo, [2.9649, 2.9649, 2.9608])
    expect(s).toMatchObject({ estado: 'FORA', mediana: 2.9649, tolerancia: PISO_DA_BANDA })
  })

  it('molho OESA 103180: R$ 40,40/KG (1 UN × 1,01) contra a história 5,70 · 5,70 · 7,14 → FORA (na tela real NÃO aparece "confere")', () => {
    const s = sentinelaDeCusto(custoPorUnidadeDeEstoque(40.8, 1.01), [5.703, 5.703, 7.1412])
    expect(s.estado).toBe('FORA')
    expect(s).toMatchObject({ mediana: 5.703 })
  })

  it('a prova da lei: o óleo (f=1 no lugar de 0,9 → 10% fora) e a granola (4×) acendem no DIA 1', () => {
    expect(sentinelaDeCusto(custoPorUnidadeDeEstoque(9, 1), [10, 10, 10.1]).estado).toBe('FORA')
    expect(sentinelaDeCusto(custoPorUnidadeDeEstoque(11.8, 1), [47.2, 47.2, 46.9]).estado).toBe('FORA')
    // e o fator certo confere
    expect(sentinelaDeCusto(custoPorUnidadeDeEstoque(9, 0.9), [10, 10, 10.1]).estado).toBe('CONFERE')
    expect(sentinelaDeCusto(custoPorUnidadeDeEstoque(11.8, 0.25), [47.2, 47.2, 46.9]).estado).toBe('CONFERE')
  })

  it('o requeijão que oscila de verdade NÃO vira alarme de rotina DENTRO da banda; ⛔ R192 ⑤ (v3.1): a história nunca alarga além de 0,6×–1,7× — 24,00 contra a mediana 41,93 (0,57×) passa a acender', () => {
    expect(sentinelaDeCusto(26, [41.9333, 24, 41.9333]).estado).toBe('CONFERE') // 0,62× — dentro do teto
    expect(sentinelaDeCusto(24, [41.9333, 24, 41.9333]).estado).toBe('FORA') // 0,57× — abaixo de 0,6×
  })

  it('⛔⛔ R192 ⑤ — A BANDA NÃO APRENDE COM O ERRO: história suja (uma entrada 12× fora) e o dobro ou a metade acendem SEMPRE', () => {
    const suja = [5.7, 5.5, 68.4, 5.9, 5.6, 5.8] // uma entrada 12× fora (o fator errado que entrou calado)
    expect(sentinelaDeCusto(5.7 * 2, suja).estado).toBe('FORA') // o dobro
    expect(sentinelaDeCusto(5.7 / 2, suja).estado).toBe('FORA') // a metade
    expect(sentinelaDeCusto(5.7, suja).estado).toBe('CONFERE') // o preço de sempre segue calmo
    // a oscilação legítima de até 50% (que alargava a banda) não deixa a metade exata passar
    const larga = [10, 15, 10, 5.1, 10]
    expect(sentinelaDeCusto(5, larga).estado).toBe('FORA') // 0,5× da mediana 10
    expect(sentinelaDeCusto(20, larga).estado).toBe('FORA') // 2×
  })

  it('R192 ① — a diferença em número: "N×" (dobro ou mais) · "÷N" (metade ou menos) · senão ±NN%', () => {
    expect(diferencaDaSentinela(39.76 / 5.7)).toBe('7×')
    expect(diferencaDaSentinela(2)).toBe('2×')
    expect(diferencaDaSentinela(0.5)).toBe('÷2')
    expect(diferencaDaSentinela(0.25)).toBe('÷4')
    expect(diferencaDaSentinela(1.12)).toBe('+12%')
    expect(diferencaDaSentinela(0.92)).toBe('−8%')
  })

  it('oscilação acima de 50% na história não alarga a banda (ela mesma já é suspeita)', () => {
    const s = sentinelaDeCusto(30, [10, 10, 40])
    expect(s).toMatchObject({ estado: 'FORA', tolerancia: PISO_DA_BANDA })
  })

  it('menos de 2 entradas = SEM RÉGUA (nunca "confere" sem régua); o chip compara com a ÚLTIMA compra', () => {
    expect(sentinelaDeCusto(5, [5])).toEqual({ estado: 'SEM_REGUA', custo: 5, entradas: 1 })
    expect(sentinelaDeCusto(11, [10, 10, 10])).toMatchObject({ variacaoUltima: 0.1 })
  })
})

describe('R179 ⑦ — a prova da própria nota (qTrib/uTrib), ao lado do fator lembrado', () => {
  it('Coca LT12: uTrib LAT × 7 sobre qCom 7 → a nota diz fator 1 (o mapa lembrado diz 12)', () => {
    expect(provaDaNota({ qCom: 7, uTrib: 'LAT', qTrib: 7, unidadeControle: 'UN' })).toBe(1)
  })
  it('caixa com 12 × 1,01 kg tributada em KG → 12,12; em gramas converte; família diferente não prova nada', () => {
    expect(provaDaNota({ qCom: 1, uTrib: 'KG', qTrib: 12.12, unidadeControle: 'KG' })).toBe(12.12)
    expect(provaDaNota({ qCom: 2, uTrib: 'G', qTrib: 1000, unidadeControle: 'KG' })).toBe(0.5)
    expect(provaDaNota({ qCom: 1, uTrib: 'CX', qTrib: 1, unidadeControle: 'KG' })).toBeNull()
    expect(provaDaNota({ qCom: 1, uTrib: 'UN', qTrib: 1, unidadeControle: 'KG' })).toBeNull()
  })

  it('⭐ B (v3.1 fecho) — pergunta UMA vez: fora da banda, perto do último confirmado não pergunta; longe dele pergunta; sem confirmação pergunta; dentro da banda nunca', () => {
    const h = [5.7, 5.7, 7.14]
    const fora = sentinelaDeCusto(40.4, h)
    expect(fora.estado).toBe('FORA')
    expect(sentinelaPergunta(fora, null)).toBe(true) // ninguém confirmou: pergunta
    expect(sentinelaPergunta(fora, 39.76)).toBe(false) // confirmado 39,76 · 40,40 está dentro da tolerância do item
    expect(sentinelaPergunta(sentinelaDeCusto(79.52, h), 39.76)).toBe(true) // fugiu do último confirmado
    expect(sentinelaPergunta(sentinelaDeCusto(5.8, h), null)).toBe(false) // dentro da banda: não pergunta
  })
})
