/**
 * ⭐⭐⭐ ARQUIVO DE REFERÊNCIA = LEI — o RADAR DE TUDO (fluxo v1, R147–R149) + a EMENDA v1.1 (R150 + PELE v1.1) bate
 * com `docs/fluxo-referencia-v1-2.html`.
 *
 * ⭐ EMENDA v1.2 (R151, a FATURA QUE ROLA): 3ª porta só no cartão, o menu dos 3 sabores, o ⓘ dos dois lados e o chip
 * "baixas · N ✓" do mês.
 *
 * O guard ABRE a lei: o título v1.2 APROVADA, os 13 pinos dela rodando, os tokens --flx-* do radar por VALOR, e a tela
 * renderizada com os itens REAIS do dossiê (fixture sem nome nenhum) mostrando os números de ouro: o hero, a legenda,
 * as 15 colunas (VENCIDO à esquerda), o dia aberto (ter 15), as 8 semanas com a ★, a pontilhada com os marcos, o
 * "entra ~", os avisos da Profit e os 10 mantidos do R95.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import vm from 'node:vm'
import { renderToStaticMarkup } from 'react-dom/server'
import { TelaDoFluxoV1, type DadosDaTela } from '@/components/fluxo-caixa/tela-v1'
import { CartaoDoRadar, FaixaDosMantidos, VENCIDO } from '@/components/fluxo-caixa/radar'
import { PainelVencido, ListaDeBaixas } from '@/components/fluxo-caixa/painel-vencido'
import type { BaixaDoRastro } from '@/lib/fluxo-caixa/baixa'
import { textoDoBalao } from '@/components/vendas/barras-do-periodo'
import { montarRadarDeTudo, type ItemDoRadar, type Fonte } from '@/lib/fluxo-caixa/radar-de-tudo'
import { fmt } from '@/lib/fluxo-caixa/regua-da-tela'
import { ultimosMeses as ultimosMesesMotor } from '@/lib/fluxo-caixa/motor'

const RAIZ = join(__dirname, '..', '..')
const LEI = readFileSync(join(RAIZ, 'docs', 'fluxo-referencia-v1-2.html'), 'utf8')
const SCRIPT = LEI.slice(LEI.lastIndexOf('<script>') + 8, LEI.lastIndexOf('</script>'))
const CSS = readFileSync(join(RAIZ, 'app', 'globals.css'), 'utf8')

function rodarALei(): { saida: string[]; OURO: any } {
  const saida: string[] = []
  const ctx: Record<string, unknown> = { console: { log: (x: string) => saida.push(x) } }
  vm.createContext(ctx)
  vm.runInContext(`${SCRIPT}\n;globalThis.__ouro = OURO`, ctx)
  return { saida, OURO: ctx.__ouro }
}
const { saida, OURO } = rodarALei()

const FIX = JSON.parse(readFileSync(join(RAIZ, 'lib/fluxo-caixa/__tests__/fixtures/radar-cacula-0812.json'), 'utf8')) as {
  hoje: string; saldoHoje: number; itens: Array<{ fonte: Fonte; vence: string; valor: number; estimado: boolean }>
}
/** ids no formato REAL do leitor (o alvo da baixa sai do id: fatura:<cartão>:<mês> · parcela:<id> · conta:<id>) */
const idDe = (f: Fonte, k: number, vence: string) => (f === 'cartao' ? `fatura:card${k}:${vence.slice(0, 7)}` : f === 'emprestimo' ? `parcela:p${k}` : `${f}:${k}`)
const itens: ItemDoRadar[] = FIX.itens.map((x, k) => ({ ...x, id: idDe(x.fonte, k, x.vence), quem: `${x.fonte}-${k}`, curto: `${x.fonte}-${k}`, href: x.fonte === 'conta' ? '/contas-a-pagar' : null }))
const radar = montarRadarDeTudo(itens, FIX.hoje, FIX.saldoHoje)

const CONTAS = [['caixa loja/cofre', 8301.79], ['banco caixa', -4174.84], ['banrisul', -5778.61], ['sicredi', -71815.07], ['stone', 651.54]] as const
const DADOS: DadosDaTela = {
  mes: '2026-12', hoje: FIX.hoje, emAndamento: true, contaId: null,
  contas: CONTAS.map(([nome, saldo], i) => ({ id: `k${i}`, nome, saldo })),
  investimentos: [],
  entrou: OURO.entrou, saiu: OURO.saiu, resultado: OURO.faltou, nEntradas: 57, nSaidas: 220,
  venda: 150000, dividaAMenos: 0, saldoHoje: OURO.saldoHoje, nContasDoSaldo: 5,
  curva: Array.from({ length: 8 }, (_, i) => ({ dia: `2026-12-0${i + 1}`, saldo: i === 6 ? -84671.26 : -70000 - i * 300 })).map((p, i, a) => (i === a.length - 1 ? { ...p, saldo: OURO.saldoHoje } : p)),
  fundo: { dia: '2026-12-07', saldo: -84671.26 },
  dias: [], foraDaConta: { texto: 'renovação de limite 0 ✓', renovacao: { total: 0, pares: 0 }, transferencias: { n: 0, total: 0 }, renovacoesDoMes: [] },
  informativas: [], totalInformativo: 0,
  serie: ultimosMesesMotor('2026-12', 6).map((m) => ({ mes: m, entrou: 1, saiu: 1, resultado: 0, completo: true, motivo: null })),
  saidas: [{ rotulo: 'Matéria-Prima', total: 1, n: 1, sintetico: false, lancamentos: [] }], entradas: [{ rotulo: 'Vendas', total: 1, n: 1, sintetico: false, lancamentos: [] }],
  radar, avisos: { restoDeCartaoVencido: null, extratoAte: null, resto: [] },
  baixas: { lista: [], comProvaUnica: 0 },
  entra: [{ dow: 1, media: 13100 }, { dow: 3, media: 18000 }, { dow: 6, media: 29400 }],
  fila: [], categorias: [],
}
const noop = () => {}
const BX = { empresaId: 'emp1', hoje: FIX.hoje, onMudou: noop }
const tela = (d: DadosDaTela) => renderToStaticMarkup(<TelaDoFluxoV1 d={d} empresaId="emp1" onMudou={noop} mesesOpcoes={['2026-12']} onMes={noop} onConta={noop} onExportar={noop} resolver={async () => 'ok'} />)
const HTML = tela(DADOS)
const sem = (h: string) => h.replace(/<!-- -->/g, '')

describe('a lei v1.1 é a aprovada e roda', () => {
  it('título exato com v1.2 APROVADA', () => expect(LEI).toContain('<title>FLUXO DE CAIXA (tudo que vem) — referência v1.2 APROVADA</title>'))
  it('o script da lei imprime "PINOS OK — 13/13"', () => {
    expect(saida.at(-1)).toBe('PINOS OK — 13/13')
    expect(saida.filter((x) => x.startsWith('✗'))).toEqual([])
  })
})

describe('tokens --flx-* do radar POR VALOR (claro = a lei)', () => {
  const bloco = CSS.slice(CSS.indexOf('--flx-* do RADAR DE TUDO'))
  const raiz = bloco.slice(bloco.indexOf(':root {'), bloco.indexOf('}', bloco.indexOf(':root {')))
  const tokens = [...raiz.matchAll(/(--flx-[a-z-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()] as const)
  it('o bloco claro existe e tem as 5 cores de fonte', () => {
    expect(tokens.map((t) => t[0])).toEqual(expect.arrayContaining(['--flx-conta', '--flx-emp', '--flx-cartao', '--flx-cons', '--flx-venc']))
  })
  it('cada valor está no arquivo-lei', () => {
    const lei = LEI.replace(/\s+/g, '')
    for (const [k, v] of tokens) expect(lei, k).toContain(v.replace(/\s+/g, ''))
  })
})

describe('P1/P2 · os 5 cartões', () => {
  it('ENTROU · SAIU · FALTOU · SALDO HOJE · A PAGAR com os números de ouro', () => {
    for (const t of ['R$ 170.202,66', 'R$ 188.328,86', '−18.126,20', '−72.815,19', 'R$ 173.159,12', 'vencido · 24.992,23', 'jan 96.326,96', 'A PAGAR · ATÉ 31/12']) {
      expect(sem(HTML), t).toContain(t)
    }
  })
  it('o fundo do mês segue no SALDO HOJE (só dado, a régua da lei)', () => expect(sem(HTML)).toContain('fundo do mês −84.671 · dia 07'))
})

describe('P3/P4 · o radar de 14 dias', () => {
  it('a legenda: as 4 fontes do mês + o vencido', () => {
    for (const t of ['contas · 130.568,97', 'empréstimo · 27.755,52', 'cartão · 12.643,15', 'consórcio/cap. · 2.191,48', 'vencido · 24.992,23']) expect(sem(HTML), t).toContain(t)
  })
  it('15 colunas, VENCIDO SEMPRE a primeira', () => {
    const cols = [...HTML.matchAll(/data-coluna="([^"]+)"/g)].map((m) => m[1])
    expect(cols).toHaveLength(15)
    expect(cols[0]).toBe(VENCIDO)
    expect(cols[1]).toBe('2026-12-08')
  })
  it('o total em cima de cada dia (inteiro) — e "~" onde há parcela estimada', () => {
    for (const v of OURO.dias as number[]) expect(sem(HTML)).toContain(Math.round(v).toLocaleString('pt-BR'))
    expect(sem(HTML)).toContain('28.590 ~')
  })
  const aberto = (dia: string | null, vencido = false) => sem(renderToStaticMarkup(<CartaoDoRadar radar={radar} aberto={dia} onAbrir={noop} vencidoAberto={vencido} onVencido={noop} baixas={[]} baixando={BX} />))
  it('o dia aberto ter 15: as linhas com a fonte colorida, o "~" e o caminho pro Contas a Pagar', () => {
    const h = aberto('2026-12-15')
    expect(h).toContain('TER 15/12 · R$ 28.589,57')
    expect(h).toContain('abrir no Contas a Pagar →')
    expect(h).toContain('9.425,98')
    expect(h).toContain('10.610,97')
    expect(h).toContain('~ pós-fixado')
    const fontes = [...h.matchAll(/data-item-fonte="([^"]+)"/g)].map((m) => m[1])
    expect(new Set(fontes)).toEqual(new Set(['conta', 'emprestimo', 'cartao']))
  })
  it('R150 — o VENCIDO abre o PAINEL (com a data de cada item e as 2 portas por linha)', () => {
    const h = aberto(null, true)
    expect(h).toContain('VENCIDO · R$ 24.992,23')
    expect(h).toContain('24/11 · ')
    expect(aberto(null, false)).not.toContain('data-painel-vencido')
  })
  it('tooltip padrão v1.4: nome do dia · valor, sem data', () => {
    expect(textoDoBalao({ diaDaSemana: 2, noGrafico: 28589.57, rateioDoBloco: null }, fmt)).toBe('terça · R$ 28.589,57')
  })
})

describe('P5/P6 · as semanas até 31/01', () => {
  it('as 8 semanas com os valores de ouro e o total por mês', () => {
    const ss = [...sem(HTML).matchAll(/data-semana="([^"]+)"/g)].map((m) => m[1])
    expect(ss).toEqual(['08–13/12', '14–20/12', '21–27/12', '28/12–03/01', '04–10/01', '11–17/01', '18–24/01', '25–31/01'])
    for (const v of OURO.semanas as number[]) expect(sem(HTML)).toContain(fmt(v))
    expect(sem(HTML)).toContain('DEZ 173.159,12 · JAN 96.326,96')
  })
  it('★ só na bomba 11–17/01, com o 33.771,47 ~ em chip', () => {
    expect([...HTML.matchAll(/data-estrela="true"/g)]).toHaveLength(1)
    expect(sem(HTML)).toContain('11–17/01 ★')
    expect(sem(HTML)).toContain('33.771,47 ~')
  })
})

describe('P7 · a curva + se nada entrar', () => {
  it('a pontilhada existe, com os marcos datados e o "~"', () => {
    expect(HTML).toContain('data-se-nada-entrar')
    expect(sem(HTML)).toContain('21/12 −214.709 ~')
    expect(sem(HTML)).toContain('31/12 −245.974 ~')
    expect(sem(HTML)).toContain('vencido 24.992,23 fora da curva')
  })
  it('o "entra ~" é marcado: o menor e o maior dia da semana', () => {
    expect(sem(HTML)).toContain('ENTRA ~ média 8 semanas: seg 13,1k · sáb 29,4k ~')
  })
  it('numa conta só (lente) ou num mês fechado, a pontilhada some', () => {
    expect(tela({ ...DADOS, contaId: 'k1' })).not.toContain('data-se-nada-entrar')
    expect(tela({ ...DADOS, emAndamento: false })).not.toContain('data-se-nada-entrar')
  })
})

describe('R149 · os chips e o SALDO HOJE na mesma régua', () => {
  const comCdb = tela({ ...DADOS, investimentos: [{ id: 'cdb', nome: 'CDB · Banrisul', saldo: 12000 }] })
  it('o investimento tem chip próprio ("bolso"), tracejado, fora da soma', () => {
    expect(sem(comCdb)).toContain('CDB · Banrisul · bolso')
    expect(comCdb).toContain('data-investimento')
    expect(sem(comCdb)).toContain('CDB à parte')
  })
})

describe('Profit · os 2 avisos de estado', () => {
  const profit = sem(tela({ ...DADOS, contas: [{ id: 'b', nome: 'banrisul', saldo: -245.56 }, { id: 's', nome: 'sicredi', saldo: 35724.04 }], saldoHoje: 35478.48, nContasDoSaldo: 2, radar: montarRadarDeTudo([], FIX.hoje, 35478.48), avisos: { restoDeCartaoVencido: 4692.67, extratoAte: '2026-11-30', resto: [] }, entra: [] }))
  it('resto de cartão vencido + extrato desatualizado, e a tela funciona com radar vazio', () => {
    expect(profit).toContain('cartão: resto vencido 4.692,67 ⚠')
    expect(profit).toContain('extrato até 30/11 — importar ⚠')
    expect(profit).toContain('R$ 0,00')
    expect(profit).toContain('35.478,48')
  })
})

describe('P8/R95 · os 10 mantidos atravessam (e as 4 semanas morreram)', () => {
  const R95: Record<string, string[]> = {
    '4 cartões': ['ENTROU · DEZ', 'SAIU · DEZ', 'FALTOU NO MÊS', 'SALDO HOJE · 5 CONTAS'],
    'chips por conta R73': ['todas as contas', 'sicredi'],
    'fora da conta': ['FORA DA CONTA'],
    'o dia a dia': ['O dia a dia'],
    'a curva': ['A curva do caixa'],
    'seis meses': ['Seis meses — entrou × saiu'],
    categorias: ['Saídas por categoria', 'Entradas por categoria'],
    'a classificar': ['A classificar — fila com palpite'],
    CSV: ['>CSV<'],
    'períodos mensais': ['aria-label="mês"'],
  }
  it('cada um, na tela', () => {
    expect(Object.keys(R95)).toHaveLength(10)
    for (const [k, marcas] of Object.entries(R95)) for (const m of marcas) expect(sem(HTML), `${k}: ${m}`).toContain(m)
  })
  it('"As próximas 4 semanas — só registro" foi substituída pelo radar', () => expect(HTML).not.toContain('As próximas 4 semanas'))
})

// ═══════════════════════════ EMENDA v1.1 ═══════════════════════════

describe('⭐ R150 · PAGO NÃO É VENCIDO — o painel resolve na tela', () => {
  const linhas = (h: string) => [...h.matchAll(/data-vencido-linha="([^"]+)"([\s\S]*?)(?=data-vencido-linha=|$)/g)].map((m) => [m[1], m[2]] as const)
  it('o painel nasce ABERTO na tela (vencido verdadeiro nunca se esconde) com o total da lei', () => {
    expect(HTML).toContain('data-painel-vencido')
    expect(sem(HTML)).toContain('VENCIDO · R$ 24.992,23')
  })
  it('as 4 linhas do print: cartão e empréstimo com as 2 portas inline; conta a pagar com a porta DELA', () => {
    const ls = linhas(HTML)
    expect(ls).toHaveLength(radar.vencido.itens.length)
    expect(radar.vencido.itens.length).toBeGreaterThan(0)
    for (const [id, corpo] of ls) {
      const baixavel = id.startsWith('fatura:') || id.startsWith('parcela:')
      expect(corpo.includes('data-porta="casar"') && corpo.includes('casar com débito →'), id).toBe(baixavel)
      expect(corpo.includes('data-porta="paguei"') && corpo.includes('paguei ✓'), id).toBe(baixavel)
      expect(corpo.includes('data-porta="contas"'), id).toBe(!baixavel)
      // R151 — a 3ª porta é SÓ do cartão (empréstimo e conta seguem com as deles)
      expect(corpo.includes('data-porta="rolou"'), id).toBe(id.startsWith('fatura:') || id.startsWith('futura:'))
    }
    // a aritmética do painel (P11): Σ das linhas = o total do VENCIDO, ao centavo
    expect(Math.round(radar.vencido.itens.reduce((s, i) => s + i.valor * 100, 0))).toBe(Math.round(OURO.vencido.caixa * 100 + OURO.vencido.faturas * 100))
  })
  it('conta a pagar vencida NÃO ganha as portas da baixa: a porta dela é o Contas a Pagar', () => {
    // ⚠️ o vencido da Caçula não tem conta — sem este caso o ramo da conta nunca roda (o replantio U5 passava verde)
    const comConta = montarRadarDeTudo([...itens, { id: 'conta:cv1', fonte: 'conta', vence: '2026-11-30', valor: 400, quem: 'boleto', curto: 'boleto', estimado: false, href: '/contas-a-pagar' }], FIX.hoje, FIX.saldoHoje)
    const ls = linhas(tela({ ...DADOS, radar: comConta }))
    const conta = ls.find(([id]) => id === 'conta:cv1')
    expect(conta).toBeTruthy()
    expect(conta![1]).toContain('data-porta="contas"')
    expect(conta![1]).not.toContain('data-porta="casar"')
    expect(conta![1]).not.toContain('data-porta="paguei"')
  })
  it('baixou tudo → coluna rose, pill do hero, legenda e painel SOMEM sozinhos', () => {
    const semVencido = montarRadarDeTudo(itens.filter((i) => i.vence >= FIX.hoje), FIX.hoje, FIX.saldoHoje)
    expect(semVencido.vencido.total).toBe(0)
    const h = tela({ ...DADOS, radar: semVencido })
    expect(h).not.toContain(`data-coluna="${VENCIDO}"`)
    expect(h).not.toContain('data-pill-vencido')
    expect(h).not.toContain('data-legenda-vencido')
    expect(h).not.toContain('data-painel-vencido')
    expect([...h.matchAll(/data-coluna="([^"]+)"/g)]).toHaveLength(14)
    // o A PAGAR não mexe: o vencido sempre foi FORA da soma (prova 7)
    expect(sem(h)).toContain('R$ 173.159,12')
  })
  it('o rastro: "baixas · N" abre a lista com ⓘ e DESFAZER', () => {
    const b: BaixaDoRastro = { id: 'b1', alvo: 'parcela:p1', valor: 7093.19, pagoEm: '2026-11-19', origem: 'CASADA', txId: 't1', criadaEm: '2026-12-09T18:00:00.000Z', desfeitaEm: null, quem: 'Caixa · parcela 35/37', prova: { data: '2026-11-19', descricao: 'CAIXA', valor: 7125.46, conta: 'stone' }, tipo: null, destino: null, valorRolado: null, destinoMes: null, plano: null }
    const h = sem(renderToStaticMarkup(<CartaoDoRadar radar={radar} aberto={null} onAbrir={noop} vencidoAberto={false} onVencido={noop} baixas={[b, { ...b, id: 'b2', desfeitaEm: '2026-12-09T19:00:00.000Z' }]} baixando={BX} />))
    expect(h).toContain('baixas · 1 ✓')
  })
  it('o resto parado (Profit) entra na MESMA régua: o aviso abre as linhas com as 2 portas', () => {
    const resto: ItemDoRadar[] = [{ id: 'futura:c1:2026-09', fonte: 'cartao', vence: '2026-09-15', valor: 4692.67, quem: 'fatura caixa · set', curto: 'fatura caixa', estimado: false, href: null }]
    const h = renderToStaticMarkup(<FaixaDosMantidos avisos={{ restoDeCartaoVencido: 4692.67, extratoAte: '2026-11-30', resto }} onExportar={noop} baixando={BX} />)
    expect(sem(h)).toContain('cartão: resto vencido 4.692,67 ⚠')
    expect(h).toContain('data-aviso="cartao"')
  })
})

describe('⭐ PELE v1.1 · a tela ganha vida (tokens POR VALOR + a régua dos cartões)', () => {
  const bloco = CSS.slice(CSS.indexOf('PELE v1.1 + R150'))
  const raiz = bloco.slice(bloco.indexOf(':root {'), bloco.indexOf('}', bloco.indexOf(':root {')))
  const escuro = bloco.slice(bloco.indexOf('.dark {'), bloco.indexOf('}', bloco.indexOf('.dark {')))
  const tokens = [...raiz.matchAll(/(--[a-z-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()] as const)
  it('band (--band-a/b/c) e wash (--sky-*) com os valores da lei; cada token claro está no arquivo-lei; todo token tem espelho escuro', () => {
    expect(tokens.map((x) => x[0])).toEqual(expect.arrayContaining(['--band-a', '--band-b', '--band-c', '--sky-a', '--sky-b', '--sky-base', '--flx-band', '--flx-sky']))
    const lei = LEI.replace(/\s+/g, '')
    for (const [k, v] of tokens) expect(lei, k).toContain(v.replace(/\s+/g, ''))
    for (const [k] of tokens) expect(escuro, `.dark ${k}`).toContain(`${k}:`)
  })
  it('o band atrás do título claro; o wash no fundo da tela inteira', () => {
    expect(HTML).toMatch(/data-band[^>]*style="background:var\(--flx-band\)"|style="background:var\(--flx-band\)"[^>]*data-band/)
    expect(HTML).toMatch(/data-tela="fluxo-caixa"[^>]*background:var\(--flx-sky\)/)
    expect(HTML).toMatch(/<h2[^>]*color:var\(--flx-band-titulo\)[^>]*>Fluxo de caixa<\/h2>/)
  })
  const cards = [...HTML.matchAll(/<div class="([^"]*)" style="([^"]*)" data-card="([^"]+)"/g)].map((m) => ({ cls: m[1], style: m[2], t: m[3] }))
  const hero = HTML.match(/<div class="([^"]*)" style="([^"]*)" data-hero-apagar="true" data-card="hero"/)
  it('os 5 cartões na MESMA régua: mesma altura mínima, número 26px (hero 30px), sub de UMA linha', () => {
    expect(cards.map((c) => c.t)).toEqual(['verde', 'rosa', 'fio', 'escuro'])
    expect(hero).toBeTruthy()
    for (const c of [...cards.map((x) => x.cls), hero![1]]) expect(c).toContain('min-h-[118px]')
    expect([...HTML.matchAll(/xl:text-\[26px\]/g)]).toHaveLength(4)
    expect(HTML).toMatch(/sm:text-\[30px\]" data-kpi="A PAGAR"/)
    expect([...HTML.matchAll(/data-sub/g)]).toHaveLength(5)
    expect([...HTML.matchAll(/data-sub[^>]*>/g)].length).toBe(5)
  })
  it('SAIU e FALTOU com pele rosa (FALTOU com fio rose no topo); SALDO escuro com borda clara; nenhum branco-morto', () => {
    const por = Object.fromEntries(cards.map((c) => [c.t, c.style]))
    expect(por.rosa).toContain('background:var(--flx-rosa)')
    expect(por.fio).toContain('background:var(--flx-rosa)')
    expect(por.fio).toContain('inset 0 3px 0 var(--flx-fio)')
    expect(por.escuro).toContain('border:1px solid var(--flx-escuro-borda)')
    for (const c of cards) expect(c.style, c.t).not.toContain('background:var(--emp-card)')
  })
})

describe('⭐ P12 · PROSA MORTA — zero fora do ⓘ', () => {
  const comAmortizacao = sem(tela({ ...DADOS, dividaAMenos: 41437.12 }))
  /** o texto VISÍVEL (sem tag nem atributo: aria-label de gráfico é acessibilidade, não prosa na tela) */
  const visivel = (h: string) => h.replace(/<[^>]+>/g, ' ')
  const BANIDAS = ['dinheiro que entrou e saiu das contas', 'não é o DRE', 'saiu mais que entrou', 'viraram dívida a menos']
  it('as 4 frases banidas da lei = ZERO na tela renderizada (o ⓘ fechado não as desenha)', () => {
    const lista = LEI.match(/frasesBanidas:\[([\s\S]*?)\]/)![1]
    for (const f of BANIDAS) expect(lista, `a lei lista "${f}"`).toContain(f)
    for (const h of [sem(HTML), comAmortizacao]) for (const f of BANIDAS) expect(visivel(h).toLowerCase(), f).not.toContain(f.toLowerCase())
  })
  it('o FALTOU vira chip de DADO: "amortização 41,4k" + ⓘ, valor vivo do motor', () => {
    expect(comAmortizacao).toContain('amortização 41,4k')
    expect(comAmortizacao).toMatch(/data-amortizacao="true">amortização 41,4k<\/span><button[^>]*aria-label="sobre: Faltou ou sobrou"/)
  })
  it('os sub-títulos em prosa dos cards viraram ⓘ', () => {
    for (const f of ['clique num dia pra abrir', 'o mesmo motor da tela', 'nada agrupado em', 'de onde o dinheiro vem', 'não soma no Entrou', 'saldo somado']) expect(visivel(sem(HTML)), f).not.toContain(f)
  })
})

// ═══════════════════════════ EMENDA v1.2 — R151 ═══════════════════════════

describe('⭐ R151 · A FATURA QUE ROLA — a 3ª porta e os 3 sabores, na tela', () => {
  const SICREDI: ItemDoRadar = { id: 'fatura:cardS:2026-11', fonte: 'cartao', vence: '2026-11-13', valor: 3968.34, quem: 'fatura sicredi · nov', curto: 'fatura sicredi', estimado: false, href: null }
  const CAIXA: ItemDoRadar = { id: 'parcela:p35', fonte: 'emprestimo', vence: '2026-11-24', valor: 7093.19, quem: 'Caixa · parcela 35/37', curto: 'Caixa #35', estimado: true, href: null }
  const painel = (inicial?: { id: string; modo: 'rolou' }) => sem(renderToStaticMarkup(
    <PainelVencido itens={[SICREDI, CAIXA]} total={11061.53} empresaId="emp1" hoje="2026-12-09" onFechar={noop} onMudou={noop} inicial={inicial} />))
  const linha = (h: string, id: string) => h.slice(h.indexOf(`data-vencido-linha="${id}"`)).split('data-vencido-linha=')[1] ?? ''
  it('cartão vencido: 3 portas, a 3ª "rolou p/ dez →" (a PRÓXIMA do MESMO cartão); empréstimo: 2', () => {
    const h = painel()
    const s = linha(h, SICREDI.id), c = linha(h, CAIXA.id)
    expect(s).toContain('data-porta="casar"'); expect(s).toContain('data-porta="paguei"')
    expect(s).toMatch(/data-porta="rolou">rolou p\/ dez →</)
    expect(c).toContain('data-porta="casar"'); expect(c).toContain('data-porta="paguei"')
    expect(c).not.toContain('data-porta="rolou"')
  })
  it('clicou → o menu inline "rolou como:" com os 3 sabores do gabarito + a destino (3 do mesmo cartão, dez default)', () => {
    const h = painel({ id: SICREDI.id, modo: 'rolou' })
    const m = h.slice(h.indexOf('data-rolou-menu'))
    expect(m).toContain('rolou como:')
    expect(m).toMatch(/data-sabor="TUDO">tudo p\/ fatura dez ✓</)
    expect(m).toMatch(/data-sabor="PARTE">paguei parte · casar \+ rolar resto</)
    expect(m).toMatch(/data-sabor="PARCELEI">parcelei com o banco · N× → radar</)
    expect([...m.matchAll(/<option value="(cartao:[^"]+)"/g)].map((x) => x[1])).toEqual(['cartao:cardS:2026-12', 'cartao:cardS:2027-01', 'cartao:cardS:2027-02'])
    expect(m).toMatch(/<option value="cartao:cardS:2026-12" selected/)
    expect(m).toContain('aria-label="sobre: A fatura que rola"')
    // o empréstimo NUNCA ganha o menu
    expect(painel({ id: CAIXA.id, modo: 'rolou' })).not.toContain('data-rolou-menu')
  })
  it('o resto vencido da Profit ganha as MESMAS 3 portas (é o mesmo bicho)', () => {
    const resto: ItemDoRadar = { id: 'futura:cP:2026-08', fonte: 'cartao', vence: '2026-08-15', valor: 1568.39, quem: 'fatura profit · ago', curto: 'fatura profit', estimado: false, href: null }
    const h = sem(renderToStaticMarkup(<PainelVencido titulo="RESTO VENCIDO" itens={[resto]} total={1568.39} empresaId="emp1" hoje="2026-12-09" onFechar={noop} onMudou={noop} />))
    expect(h).toContain('data-porta="casar"'); expect(h).toContain('data-porta="paguei"')
    expect(h).toMatch(/data-porta="rolou">rolou p\/ set →</)
  })
  it('ⓘ do lado NOVO: a destino lê o vínculo — "inclui rolagem 3.968,34 de nov" (e o valor dela NÃO muda)', () => {
    const dez: ItemDoRadar = { id: 'futura:cardS:2026-12', fonte: 'cartao', vence: '2026-12-13', valor: 5210.55, quem: 'fatura sicredi · dez', curto: 'fatura sicredi', estimado: false, href: null, rolagens: [{ valor: 3968.34, de: '2026-11' }] }
    const r = montarRadarDeTudo([...itens, dez], FIX.hoje, FIX.saldoHoje)
    const h = sem(renderToStaticMarkup(<CartaoDoRadar radar={r} aberto="2026-12-13" onAbrir={noop} vencidoAberto={false} onVencido={noop} baixas={[]} baixando={BX} />))
    expect(h).toContain('data-inclui-rolagem="3.968,34 de nov"')
    expect(h).toContain('aria-label="sobre: Fatura que recebeu rolagem"')
    expect(h).toContain('5.210,55')
  })
  const base: BaixaDoRastro = { id: 'r1', alvo: 'cartao:cardS:2026-11', valor: 3968.34, pagoEm: '2026-12-09', origem: 'DONO', txId: null, criadaEm: '2026-12-09T22:00:00.000Z', desfeitaEm: null, quem: 'fatura sicredi · nov', prova: null, tipo: 'ROLOU', destino: 'cartao:cardS:2026-12', valorRolado: 3968.34, destinoMes: 'dez', plano: null }
  it('ⓘ do lado VELHO + rastro distinto: "rolou p/ dez" ≠ "pago"; parcial e parcelada com selo próprio; desfazer em cada', () => {
    const lista = [
      base,
      { ...base, id: 'r2', alvo: 'cartao:cardB:2026-10', origem: 'CASADA' as const, txId: 't9', tipo: 'PARCIAL' as const, valor: 1000, valorRolado: 600, quem: 'fatura banco caixa · out', prova: { data: '2026-10-20', descricao: 'PAG PARCIAL', valor: 400, conta: 'stone' } },
      { ...base, id: 'r3', alvo: 'futura:cP:2026-08'.replace('futura', 'cartao'), tipo: 'PARCELOU' as const, destino: null, valorRolado: null, destinoMes: null, plano: { n: 6, total: 5100, de: '2027-01', ate: '2027-06' }, quem: 'fatura profit · ago' },
      { ...base, id: 'b1', alvo: 'parcela:p35', tipo: null, destino: null, valorRolado: null, destinoMes: null, origem: 'CASADA' as const, txId: 't1', pagoEm: '2026-11-19', quem: 'Caixa · parcela 35/37' },
    ]
    const h = sem(renderToStaticMarkup(<ListaDeBaixas baixas={lista} empresaId="emp1" hoje="2026-12-09" onMudou={noop} />))
    expect(h).toContain('BAIXAS · 4 ✓')
    expect(h).toMatch(/data-tipo="ROLOU"[\s\S]*?>rolou p\/ dez</)
    expect(h).toMatch(/data-tipo="PARCIAL"[\s\S]*?>parte \+ rolou p\/ dez</)
    expect(h).toMatch(/data-tipo="PARCELOU"[\s\S]*?>parcelada 6×</)
    expect(h).toMatch(/data-tipo="BAIXA"[\s\S]*?>pago 19\/11</)
    expect(h).toContain('aria-label="sobre: Rastro da rolagem"')
    expect([...h.matchAll(/data-desfazer/g)]).toHaveLength(4)
  })
  it('⑥ o chip "baixas · N ✓" conta baixas + rolagens do MÊS; a viva de mês anterior fica na lista (desfazível), fora da conta', () => {
    const velha = { ...base, id: 'v1', criadaEm: '2026-11-20T15:00:00.000Z' }
    const desfeita = { ...base, id: 'd1', desfeitaEm: '2026-12-09T23:00:00.000Z' }
    const chip = sem(renderToStaticMarkup(<CartaoDoRadar radar={{ ...radar, hoje: '2026-12-09' }} aberto={null} onAbrir={noop} vencidoAberto={false} onVencido={noop} baixas={[base, velha, desfeita]} baixando={BX} />))
    expect(chip).toMatch(/data-chip-baixas="true">baixas · 1 ✓</)
    const h = sem(renderToStaticMarkup(<ListaDeBaixas baixas={[base, velha, desfeita]} empresaId="emp1" hoje="2026-12-09" onMudou={noop} />))
    expect(h).toContain('BAIXAS · 1 ✓')
    expect(h).toContain('DE MESES ANTERIORES')
    expect([...h.matchAll(/data-desfazer/g)]).toHaveLength(2)
  })
  it('tokens da porta "rolou" POR VALOR da lei (.resg.rolou) + espelho escuro', () => {
    const lei = LEI.replace(/\s+/g, '')
    expect(lei).toContain('.resg.rolou{background:#FDF1DF;color:#92400E;border:1pxsolid#F3DDB5}')
    expect(CSS).toContain('--flx-rolou-bg: #FDF1DF; --flx-rolou-ink: #92400E; --flx-rolou-borda: #F3DDB5; --flx-rolou-menu: #FFFBF2;')
    expect(lei).toContain('background:#FFFBF2;border:1pxdashed#F3DDB5')
    const escuro = CSS.slice(CSS.indexOf('.dark {', CSS.indexOf('PELE v1.1 + R150')))
    expect(escuro.slice(0, escuro.indexOf('}'))).toMatch(/--flx-rolou-bg: #[0-9a-f]{6}; --flx-rolou-ink: #[0-9A-F]{6}; --flx-rolou-borda: #[0-9a-f]{6}; --flx-rolou-menu: #[0-9a-f]{6};/)
  })
})
