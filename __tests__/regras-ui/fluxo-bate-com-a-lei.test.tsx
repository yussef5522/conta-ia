/**
 * ⭐⭐ ARQUIVO DE REFERÊNCIA = LEI — o fluxo de caixa v1 bate com `docs/fluxo-referencia.html`.
 *
 * O guard ABRE o arquivo (nunca lembra dele):
 *   1. o título exato da lei aprovada e o script dela rodando em node ("PINOS OK");
 *   2. os 18 pinos da lei rodando CONTRA A LIB REAL — os dados vêm do próprio arquivo (o `vm` executa
 *      as constantes da lei) e quem responde são as funções que a tela usa;
 *   3. tokens por VALOR (as séries entrou × saiu claro/escuro; a paleta = a família --emp-*);
 *   4. a tela renderizada: as seções da lei, a linha muda, os vetos (R72, linha do futuro), S24, e a
 *      fila que se resolve sem sair (R75: nenhum <a href> dentro dela; todo chip é botão).
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import vm from 'node:vm'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  fmt, fmtK, r2, fluxoReal, textoForaDaConta, fundoEHoje, ehDestinoDesconhecido,
  chipsDoPalpite, resolverNaFila, CHIPS_DO_DESTINO, BUSCAR, type ItemDaFila,
} from '@/lib/fluxo-caixa/regua-da-tela'
import { ehParDeRenovacao, acharParesDeRenovacao, type LinhaCandidata } from '@/lib/fluxo-caixa/renovacao'
import { agruparFluxo, ultimosMeses, DRE_APORTE, type LinhaFluxo } from '@/lib/fluxo-caixa/motor'
import { totalDasContas } from '@/lib/balance/destaque-do-card'
import { tetoDaEscala } from '@/components/fluxo-caixa/graficos'
import { PALETA_FLUXO } from '@/lib/fluxo-caixa/paleta'
import { TelaDoFluxoV1, type DadosDaTela } from '@/components/fluxo-caixa/tela-v1'
import { FilaViva } from '@/components/fluxo-caixa/fila-viva'
import type { TelaDoFluxo } from '@/lib/fluxo-caixa/tela'
import { montarRadarDeTudo } from '@/lib/fluxo-caixa/radar-de-tudo'

const RAIZ = join(__dirname, '..', '..')
const LEI = readFileSync(join(RAIZ, 'docs', 'fluxo-referencia.html'), 'utf8')
const SCRIPT = LEI.slice(LEI.lastIndexOf('<script>') + 8, LEI.lastIndexOf('</script>'))
const CSS = readFileSync(join(RAIZ, 'app', 'globals.css'), 'utf8')

/** executa a lei em node e devolve as constantes dela (const não vaza pro contexto: um return expõe) */
function constantesDaLei() {
  const ctx: Record<string, unknown> = { console: { log: () => {} } }
  vm.createContext(ctx)
  vm.runInContext(`${SCRIPT}\n;globalThis.__lei={TELA,RENOVACAO,TRANSFERS,APORTES,DIAS,SALDO,FUNDO,CONTAS,SAIDAS,ENTRADAS,SEMANAS,VENCIDAS_APARTE,FILA,M6,ALTS,rodaPinos}`, ctx)
  return ctx.__lei as any
}
const L = constantesDaLei()

// tipo do servidor ⇄ tipo da tela: se um lado mudar sem o outro, o tsc acusa aqui
const _compat = (t: TelaDoFluxo): DadosDaTela => t
void _compat

let seq = 0
const linha = (p: Partial<LinhaFluxo> & { type: string; amount: number }): LinhaFluxo => ({
  id: `l${++seq}`, date: new Date('2026-11-10T00:00:00Z'), categoriaNome: null, isCardPayment: false,
  ehParcelaEmprestimo: false, ehLiberacaoEmprestimo: false, dreGroup: null, faturaVinculada: false,
  temAporteVinculado: false, contaNome: 'banrisul', descricao: 'x', ...p,
})
const cand = (p: { conta: string; descr: string; dia: number; type: string; v: number }): LinhaCandidata => ({
  id: `c${++seq}`, bankAccountId: p.conta, type: p.type, amount: p.v, date: new Date(Date.UTC(2026, 10, p.dia)), description: p.descr,
})
const itemDaLei = (x: { d: string; desc: string; v: number; palpite: string; tipo: string }, i: number): ItemDaFila => ({
  chave: `f${i}`, tipo: x.tipo as ItemDaFila['tipo'], data: x.d, conta: 'c', descricao: x.desc, valor: x.v, sentido: 'SAIDA',
  txIds: [`t${i}`], palpite: x.palpite, chips: [],
})

describe('a lei é a aprovada e roda', () => {
  it('título exato + o script da lei passa os pinos dela em node', () => {
    expect(LEI).toContain('<title>FLUXO DE CAIXA (financeiro) — referência v1 APROVADA</title>')
    expect(L.rodaPinos()).toBe('PINOS OK')
    expect(LEI).toMatch(/R72 — VETADA PELO DONO/)
  })
})

describe('⭐ os 18 pinos da lei contra a LIB REAL', () => {
  it('P1 fmt pt-BR', () => {
    expect(fmt(487645.65)).toBe('487.645,65')
    expect(fmtK(60947.75)).toBe('60,9k')
  })
  it('P2 dinheiro real = tela − renovação', () => {
    const f = fluxoReal({ entrou: L.TELA.in, saiu: L.TELA.out }, { entrou: L.RENOVACAO.e, saiu: L.RENOVACAO.s })
    expect(f).toEqual({ entrou: 487645.65, saiu: 505681.91, resultado: -18036.26 })
  })
  it('P3 o par de renovação se reconhece (e o PIX não)', () => {
    const s = cand({ conta: 'banrisul', descr: L.RENOVACAO.descrS, dia: 26, type: 'DEBIT', v: L.RENOVACAO.s })
    expect(ehParDeRenovacao(cand({ conta: 'banrisul', descr: L.RENOVACAO.descrE, dia: 26, type: 'CREDIT', v: L.RENOVACAO.e }), s)).toBe(true)
    expect(ehParDeRenovacao(cand({ conta: 'banrisul', descr: 'PIX RECEBIDO', dia: 26, type: 'CREDIT', v: L.RENOVACAO.e }), s)).toBe(false)
    expect(ehParDeRenovacao(cand({ conta: 'banrisul', descr: L.RENOVACAO.descrE, dia: 27, type: 'CREDIT', v: 1 }), s), 'D+1 vale').toBe(true)
    expect(ehParDeRenovacao(cand({ conta: 'banrisul', descr: L.RENOVACAO.descrE, dia: 28, type: 'CREDIT', v: 1 }), s), 'D+2 não').toBe(false)
    expect(ehParDeRenovacao(cand({ conta: 'sicredi', descr: L.RENOVACAO.descrE, dia: 26, type: 'CREDIT', v: 1 }), s), 'outra conta não').toBe(false)
  })
  it('P4 a diferença da renovação vai pra fila: +4.391,10', () => {
    const pares = acharParesDeRenovacao([
      cand({ conta: 'banrisul', descr: L.RENOVACAO.descrE, dia: 26, type: 'CREDIT', v: L.RENOVACAO.e }),
      cand({ conta: 'banrisul', descr: L.RENOVACAO.descrS, dia: 26, type: 'DEBIT', v: -L.RENOVACAO.s }),
      // o crédito "com garantia" de 13/11 SEM par fica dentro
      cand({ conta: 'banrisul', descr: 'OPERACAO DE CRED COM GARANTIA', dia: 13, type: 'CREDIT', v: 5304.09 }),
    ])
    expect(pares).toHaveLength(1)
    expect(pares[0].diferenca).toBe(4391.1)
  })
  it('P5 o dia a dia completo — e a escala do gráfico é a da lei (0 · 45k · 90k)', () => {
    expect(L.DIAS).toHaveLength(27)
    expect(tetoDaEscala(Math.max(...L.DIAS.flatMap((d: number[]) => [d[1], d[2]])))).toBe(90000)
  })
  it('P6 curva: o fundo e o hoje', () => {
    const pts = L.SALDO.map((v: number, i: number) => ({ dia: `2026-11-${String(i + 1).padStart(2, '0')}`, saldo: v }))
    const { fundo, hoje } = fundoEHoje(pts)
    expect(fundo).toEqual({ dia: '2026-11-05', saldo: L.FUNDO.v })
    expect(hoje?.saldo).toBe(-65759)
  })
  it('P7 as contas somam o saldo', () => {
    expect(totalDasContas(L.CONTAS.map((c: [string, number]) => ({ contabil: c[1] })))).toBe(-65759.49)
  })
  it('P8 saídas ordenadas pelo motor, nº1 real', () => {
    const f = agruparFluxo(L.SAIDAS.slice().reverse().map((s: [string, number]) => linha({ type: 'DEBIT', amount: s[1], categoriaNome: s[0] === 'A CLASSIFICAR' ? null : s[0] })))
    expect(f.saidas[0].rotulo).toBe('Matéria-Prima Alimentos')
    expect(f.saidas[0].total).toBe(164648.87)
    expect(f.saidas.every((x, i) => i === 0 || f.saidas[i - 1].total >= x.total)).toBe(true)
  })
  const vendaPeloMotor = () => agruparFluxo(L.ENTRADAS.map((e: [string, number]) => linha({ type: 'CREDIT', amount: e[1], categoriaNome: e[0], dreGroup: 'RECEITA_BRUTA' }))).entrou
  it('P9 a venda por natureza fecha', () => {
    expect(vendaPeloMotor()).toBe(472133.77)
  })
  it('P10 o milhão fecha ao centavo', () => {
    expect(r2(L.RENOVACAO.e + vendaPeloMotor() + 9221.24 + 6290.64)).toBe(L.TELA.in)
  })
  // P11/P12 (R69, "as próximas 4 semanas — só registro") morreram com a lib delas em 08/12: a lei v1
  // (`docs/fluxo-referencia-v1-1.html`, R147) as SUBSTITUIU pelo radar. O que elas protegiam — o vencido
  // nunca soma numa semana, a estimada leva "~" — é cobrado em `lib/fluxo-caixa/__tests__/radar-de-tudo.test.ts`.
  it('P13 o destino desconhecido grita', () => {
    const fila = L.FILA.map(itemDaLei)
    expect(fila.filter(ehDestinoDesconhecido)).toHaveLength(2)
    expect(ehDestinoDesconhecido(fila[0])).toBe(true)
    expect(ehDestinoDesconhecido(fila[4])).toBe(false)
  })
  it('P14 o aporte é informativo — não soma no Entrou do motor', () => {
    const f = agruparFluxo([linha({ type: 'CREDIT', amount: 1000, categoriaNome: 'Receita de Vendas', dreGroup: 'RECEITA_BRUTA' }), linha({ type: 'CREDIT', amount: L.APORTES, categoriaNome: 'Aporte', dreGroup: DRE_APORTE })])
    expect(f.entrou).toBe(1000)
    expect(f.totalInformativo).toBe(10083.14)
  })
  it('P15 o "fora da conta" é linha muda — a frase da lei, pela lib', () => {
    const t = textoForaDaConta({ renovacao: { total: r2(L.RENOVACAO.e + L.RENOVACAO.s), pares: 1 }, transferencias: { n: L.TRANSFERS.qtd, total: L.TRANSFERS.total } })
    expect(t).toBe('renovação de limite 1,21 mi ✓ · transferências internas 653,3k (56) ✓')
    expect(t.length).toBeLessThan(90)
    expect(t).not.toMatch(/porque|dívida trocando|de propósito/i)
  })
  it('P16 seis meses: na lei é amostra declarada; o real nasce do motor (6 meses)', () => {
    expect(L.M6.flag).toBe('amostra')
    expect(ultimosMeses('2026-11', 6)).toEqual(['2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11'])
  })
  it('P17 resolver sem sair da tela (a fila velha não muda)', () => {
    const fila = L.FILA.map(itemDaLei)
    const nova = resolverNaFila(fila, fila[4].chave)
    expect(fila).toHaveLength(7)
    expect(nova).toHaveLength(6)
  })
  it('P18 o palpite é o primeiro chip (5 no total); o destino começa por "cadastrar a conta…"', () => {
    const alts = L.ALTS.map((a: string) => ({ rotulo: a, acao: { kind: 'CATEGORIA' as const, categoryId: a } }))
    const chips = chipsDoPalpite({ rotulo: 'Embalagens Delivery', acao: { kind: 'CATEGORIA', categoryId: 'x' } }, alts)
    expect(chips[0].rotulo).toBe('Embalagens Delivery')
    expect(chips).toHaveLength(5)
    expect(chips[4].rotulo).toBe(BUSCAR)
    expect(CHIPS_DO_DESTINO[0].rotulo).toBe('cadastrar a conta…')
  })
})

describe('tokens por VALOR', () => {
  it('cada gradiente da paleta do fluxo está no <style> da lei', () => {
    for (const [k, v] of Object.entries(PALETA_FLUXO)) {
      if (k === 'branco') continue
      expect(LEI.replace(/\s+/g, ''), k).toContain(v.replace(/\s+/g, ''))
    }
  })
  it('as séries entrou × saiu da lei (claro e escuro) estão no globals', () => {
    expect(LEI).toMatch(/claro #178A5C × #C2418B/)
    expect(LEI).toMatch(/escuro #22A06B × #D45A9E/)
    expect(CSS).toMatch(/:root \{ --flx-in: #178A5C; --flx-out: #C2418B; \}/)
    expect(CSS).toMatch(/\.dark \{ --flx-in: #22A06B; --flx-out: #D45A9E; \}/)
  })
  it('a paleta da lei É a família --emp-* (fundo, card, tintas, sombra)', () => {
    for (const [lei, emp] of [['--bg:#F4F5F7', '--emp-bg: #F4F5F7'], ['--card:#FFFFFF', '--emp-card: #FFFFFF'], ['--ink:#0B1220', '--emp-ink: #0B1220'], ['--ros:#BE123C', '--emp-ros: #BE123C'], ['--ver:#0F766E', '--emp-ver: #0F766E']]) {
      expect(LEI).toContain(lei)
      expect(CSS).toContain(emp)
    }
  })
})

// ── a tela renderizada ──
const FILA_REAL: ItemDaFila[] = [
  { chave: 'renovacao:a:b', tipo: 'renovacao', data: '26/11', conta: 'banrisul', descricao: 'variação da renovação · Conta Única', valor: 4391.1, sentido: 'ENTRADA', txIds: [], palpite: 'o dono dá o destino', chips: [{ rotulo: 'dinheiro novo do limite (dívida)', acao: { kind: 'RENOVACAO', destino: 'DIVIDA_NOVA' } }], par: { creditoId: 'a', debitoId: 'b' } },
  { chave: 'destino:saida', tipo: 'destino', data: '27/11', conta: 'sicredi + banrisul', descricao: 'PIX - CACULA MIX (2×)', valor: 6900, sentido: 'SAIDA', txIds: ['t1', 't2'], palpite: 'QUE CONTA É ESSA?', chips: CHIPS_DO_DESTINO },
  { chave: 'cat:x', tipo: 'ok', data: '16/11', conta: 'stone', descricao: 'BOX PAPER EMBALAGENS LTDA - Pagamento', valor: 3438.48, sentido: 'SAIDA', txIds: ['t3'], palpite: 'Embalagens - Delivery', chips: chipsDoPalpite({ rotulo: 'Embalagens - Delivery', acao: { kind: 'CATEGORIA', categoryId: 'e' } }, [{ rotulo: 'Matéria-Prima - Alimentos', acao: { kind: 'CATEGORIA', categoryId: 'm' } }]) },
]
const DADOS: DadosDaTela = {
  mes: '2026-11', hoje: '2026-11-28', emAndamento: true, contaId: null,
  contas: [{ id: 'k1', nome: 'banrisul', saldo: -8633.39 }, { id: 'k2', nome: 'caixa loja/cofre', saldo: 30082.62 }],
  entrou: 487645.65, saiu: 505681.91, resultado: -18036.26, nEntradas: 179, nSaidas: 373,
  venda: 472133.77, dividaAMenos: 61749.49, saldoHoje: -65759.49, nContasDoSaldo: 5,
  curva: L.SALDO.map((v: number, i: number) => ({ dia: `2026-11-${String(i + 1).padStart(2, '0')}`, saldo: v })),
  fundo: { dia: '2026-11-05', saldo: -91680 },
  dias: L.DIAS.map((d: number[]) => ({ dia: `2026-11-${String(d[0]).padStart(2, '0')}`, entrou: d[1], saiu: d[2], lancamentos: [] })),
  foraDaConta: { texto: 'renovação de limite 1,21 mi ✓ · transferências internas 653,3k (56) ✓', renovacao: { total: 1212808.9, pares: 1 }, transferencias: { n: 56, total: 653300 }, renovacoesDoMes: [] },
  informativas: [], totalInformativo: 10083.14,
  serie: ultimosMeses('2026-11', 6).map((m) => ({ mes: m, entrou: 480000, saiu: 490000, resultado: -10000, completo: true, motivo: null })),
  saidas: L.SAIDAS.map((s: [string, number, number]) => ({ rotulo: s[0], total: s[1], n: s[2], sintetico: false, lancamentos: [] })),
  entradas: L.ENTRADAS.map((s: [string, number, number]) => ({ rotulo: s[0], total: s[1], n: s[2], sintetico: false, lancamentos: [] })),
  investimentos: [],
  radar: montarRadarDeTudo([
    { id: 'v', fonte: 'conta', vence: '2026-11-20', valor: 42258.59, quem: 'vencida', curto: 'vencida', estimado: false, href: null },
    { id: 'p', fonte: 'emprestimo', vence: '2026-12-01', valor: 5239.92, quem: 'parcela', curto: 'parcela', estimado: true, href: null },
  ], '2026-11-28', -65759.49),
  avisos: { restoDeCartaoVencido: null, extratoAte: null, resto: [] }, entra: null,
  baixas: { lista: [], comProvaUnica: 0 },
  fila: FILA_REAL, categorias: [{ id: 'e', nome: 'Embalagens - Delivery', tipo: 'EXPENSE' }],
}
const noop = () => {}
const HTML = renderToStaticMarkup(<TelaDoFluxoV1 d={DADOS} empresaId="emp1" onMudou={noop} mesesOpcoes={['2026-11']} onMes={noop} onConta={noop} onExportar={noop} resolver={async () => 'ok'} />)

describe('a tela segue a lei', () => {
  it('as seções da lei, na ordem da lei', () => {
    // a ordem da lei v1 (R147–R149): o radar, as semanas e a curva + se nada entrar sobem; os mantidos seguem abaixo
    const secoes = ['ENTROU · NOV', 'SAIU · NOV', 'FALTOU NO MÊS', 'SALDO HOJE · 5 CONTAS', 'A PAGAR · ATÉ 30/11', 'todas as contas', 'FORA DA CONTA',
      'O RADAR · 14 DIAS', 'AS SEMANAS · ATÉ', 'A curva do caixa + se nada entrar', 'o dia a dia →', 'O dia a dia', 'Seis meses — entrou × saiu', 'Saídas por categoria', 'A classificar — fila com palpite']
    let at = -1
    for (const s of secoes) { const i = HTML.indexOf(s); expect(i, s).toBeGreaterThan(at); at = i }
  })
  it('o dinheiro inteiro no hero (S18) e o FALTOU com a dívida que caiu', () => {
    expect(HTML).toContain('R$ 487.645,65')
    expect(HTML).not.toContain('As próximas 4 semanas')
    expect(HTML).toContain('R$ 505.681,91')
    expect(HTML).toContain('−18.036,26')
    // PELE v1.1 (P12): a frase morreu — o dado vira chip "amortização 61,7k" + ⓘ
    expect(HTML).toContain('amortização 61,7k')
    expect(HTML).not.toContain('viraram dívida a menos')
  })
  it('R74 — a linha muda: só números e ✓ (a explicação mora no ⓘ)', () => {
    const linhaMuda = /data-fora-texto="true">([^<]*)</.exec(HTML)?.[1] ?? /data-fora-texto[^>]*>([^<]*)</.exec(HTML)?.[1]
    expect(linhaMuda).toBe('renovação de limite 1,21 mi ✓ · transferências internas 653,3k (56) ✓')
  })
  it('R69 → R147③ — o vencido mora À PARTE (coluna VENCIDO), e a parcela estimada leva "~"', () => {
    expect(HTML).toMatch(/data-coluna="VENCIDO"/)
    expect(HTML).toContain('vencido · 42.258,59')
    expect(HTML).toContain('5.239,92 ~')
  })
  // R148② (lei v1): a pontilhada "se nada entrar" é ARITMÉTICA de compromissos, sem venda — o veto à PREVISÃO segue vivo
  it('⛔ os vetos vivos: R72 (folga até o teto) e a previsão de receita não existem', () => {
    expect(HTML).not.toMatch(/folga/i)
    expect(HTML).not.toMatch(/linha do futuro|proje[cç][aã]o|previs[aã]o de/i)
  })
  it('⛔ S24 — a tela não tem max-w próprio', () => {
    const raiz = /<div data-tela="fluxo-caixa"[^>]*>/.exec(HTML)?.[0] ?? ''
    expect(raiz).not.toMatch(/max-w/)
  })
})

describe('⛔ R75 — a fila se resolve AQUI', () => {
  // com um item aberto, o escolhedor inline está desenhado
  const fila = renderToStaticMarkup(<FilaViva itens={FILA_REAL} categorias={[]} resolver={async () => 'ok'} inicialAberto="cat:x" />)
  it('nenhum <a href> dentro da fila: o escolhedor nunca navega pra fora', () => {
    expect(fila).toContain('data-escolhedor')
    expect(fila).not.toMatch(/<a\s/)
  })
  it('o palpite é o primeiro chip e todo chip é botão', () => {
    const chips = [...fila.matchAll(/<(\w+)[^>]*data-chip="(\d)"[^>]*>([^<]*)/g)]
    expect(chips.length).toBe(3)
    expect(chips.every((c) => c[1] === 'button')).toBe(true)
    expect(chips[0][3]).toContain('Embalagens - Delivery')
  })
})
