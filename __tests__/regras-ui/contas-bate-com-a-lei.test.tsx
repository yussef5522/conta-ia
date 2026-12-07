/**
 * ⭐⭐⭐ CONTAS A PAGAR BATE COM A LEI v5 (`docs/contas-referencia.html`, v3 aprovada 30/11 00h48; emenda
 * R96–R98 + placares vivos aprovada 30/11 15h16).
 *
 * O guard ABRE a lei:
 *   1. título exato + o script da lei passa os 27 pinos DELA em node;
 *   2. os pinos rodam de novo com as funções da LIB no lugar das da lei (a decisão é da lib);
 *   3. a pele por VALOR (cada token do `:root` e cada fundo do hero/faixa/chip está na lei);
 *   4. o hero e as peças renderizadas;
 *   5. o USO na tela (sem comentário): R95 — nada de hoje se perde; zero cartaz de lei (P27).
 */
import { describe, it, expect } from 'vitest'
import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import vm from 'node:vm'
import { renderToStaticMarkup } from 'react-dom/server'
import { quadroDaDiferenca } from '@/lib/conciliacao/quadro-da-diferenca'
import { sinalConfere, destinoDaDiferenca } from '@/lib/conciliacao/diferenca-financeira'
import { PAINEIS_DA_TELA_ANTIGA } from '@/lib/conciliacao/sub-portas'
import { estadoDoPagamento, statusAoPagar, desfazerPagamento } from '@/lib/contas-pagar/pagar'
import { dataBR } from '@/lib/datas/relogio-de-brasilia'
import { numeroDeNota, porqueZeroNaBusca } from '@/lib/contas-pagar/busca'
import { GERA_PROXIMAS } from '@/lib/contas-pagar/recorrencia'
import { reguaDoCaixaNaSelecao } from '@/lib/contas-pagar/regua-do-caixa-na-selecao'
import { montarRadar } from '@/lib/contas-pagar/radar'
import { ADAPTADOR_CRIA_CONTA } from '@/lib/contas-pagar/de-outras-telas'
import { PELE_CONTAS, CARTOES_DO_HERO, HERO_FUNDO, HERO_VIDA, RADAR, FAIXA_DO_GRUPO, CHIP_DE_ORIGEM, BARRA_DA_SELECAO, PECAS, PLACAR, PLACAR_BRILHO, PLACAR_CONTAGEM_SOMBRA, PILULA, LINHA, DECLARA } from '@/lib/contas-pagar/pele-das-contas'
import { ORDEM_DOS_GRUPOS, contagemDasAbas, linhaDaLei, ABAS, type LinhaFonte } from '@/lib/contas-pagar/lista-da-lei'
import { FiltroDaMesa } from '@/components/contas-pagar/lei/FiltroDaMesa'
import { LinhaDaLeiView, type ListaDaLeiProps } from '@/components/contas-pagar/lei/ListaDaLei'
import { HeroDasContas } from '@/components/contas-pagar/lei/HeroDasContas'
import { BannerSemCategoria } from '@/components/contas-pagar/lei/PecasDaLei'

const RAIZ = join(__dirname, '..', '..')
const LEI = readFileSync(join(RAIZ, 'docs/contas-referencia.html'), 'utf8')
const SCRIPT = LEI.slice(LEI.lastIndexOf('<script>') + 8, LEI.lastIndexOf('</script>'))
const STYLE = LEI.slice(LEI.indexOf('<style>'), LEI.indexOf('</style>')).replace(/\s+/g, '')
const semComentario = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
const ler = (p: string) => semComentario(readFileSync(join(RAIZ, p), 'utf8'))
const sem = (x: string) => x.replace(/\s+/g, '')

function rodarALei(sobrescreve?: (ctx: Record<string, unknown>) => void): string {
  const saida: string[] = []
  const ctx: Record<string, unknown> = { console: { log: (x: string) => saida.push(String(x)) } }
  vm.createContext(ctx)
  vm.runInContext(SCRIPT, ctx)
  if (!sobrescreve) return saida.join('\n')
  sobrescreve(ctx)
  return vm.runInContext('rodaPinos()', ctx) as string
}

// ⭐ v5 — amostras de linha (os casos do print de 15h02)
const AGORA = new Date('2026-11-30T15:00:00Z')
const base = { status: 'PENDING', notes: null, origin: 'MANUAL', recurringScheduleId: null, category: null, supplier: null, employee: null, bankAccount: null, notaOrigem: null, paymentDate: null } as const
const AMOSTRAS: LinhaFonte[] = [
  { ...base, id: 'a1', description: 'luz casa yussef', amount: 259.92, dueDate: '2026-11-18T00:00:00.000Z' },
  { ...base, id: 'a2', description: 'CASPER ALIMENTOS - CASPER ALIMENTOS', amount: 8218.47, dueDate: '2026-11-24T00:00:00.000Z', origin: 'ESTOQUE_NF', supplier: { razaoSocial: 'CASPER ALIMENTOS', nomeFantasia: null }, notaOrigem: { nNF: '48112', href: '/x' }, category: { id: 'c', name: 'MP Alimentos' } },
  { ...base, id: 'a3', description: 'conta de 651,00', amount: 651, dueDate: '2026-11-26T00:00:00.000Z', paymentDate: '2026-11-26T00:00:00.000Z', status: 'RECONCILED' },
  { ...base, id: 'a4', description: 'ENTREGADOR DELIVERY — EVANDRO', amount: 105, dueDate: '2026-11-28T00:00:00.000Z', paymentDate: '2026-11-28T00:00:00.000Z', status: 'RECONCILED', employee: { nome: 'ENTREGADOR DELIVERY' }, bankAccount: { id: 'cx', name: 'caixa loja/cofre', accountType: 'CASH' }, category: { id: 's', name: 'Salários' } },
]
const NADA = () => {}
const propsDaLinha = { empresaId: 'e', grupos: [], paramsBase: () => new URLSearchParams(), status: 'PENDING', coluna: null, onColuna: NADA, versao: 0, fechados: new Set(), onAlternar: NADA, selection: {}, onSelection: NADA, onValores: NADA, onLinhas: NADA, onTotal: NADA, pagasMeta: { mes: '2026-11', conciliadas: 0, semVinculo: 0 }, categorias: [], contas: [], abrirLinha: null, onAbrirLinha: NADA, onEdit: NADA, onMarkPaid: NADA, onMarkUnpaid: NADA, onEfetivar: NADA, onAgendarRepeticao: NADA, onDuplicate: NADA, onDelete: NADA, onCategoria: NADA, onDeclarar: NADA } as unknown as ListaDaLeiProps
const renderLinha = (a: LinhaFonte) => renderToStaticMarkup(<LinhaDaLeiView {...propsDaLinha} row={a as never} />)
const LINHA_RENDER = renderLinha(AMOSTRAS[0])
/** o bloco do TELÃO de uma linha renderizada (a linha tem o telão e o celular) */
const telao = (html: string) => html.slice(html.indexOf('md:grid'), html.indexOf('md:hidden'))

const MOTIVO: Record<string, 'JUROS' | 'MULTA' | 'DESCONTO'> = { juros: 'JUROS', multa: 'MULTA', 'juros+multa': 'JUROS', desconto: 'DESCONTO' }

describe('a lei é a aprovada e roda', () => {
  it('título exato + o script da lei passa os 32 pinos dela em node (v5: R96 · R97 · R98 · placar · vida)', () => {
    expect(LEI).toContain('<title>CONTAS A PAGAR (financeiro) — referência v5 APROVADA</title>')
    expect(rodarALei()).toMatch(/PINOS OK — 32\/32$/)
  })
})

describe('⭐ os 32 pinos da lei contra a LIB REAL', () => {
  it('TODOS passam com as funções da lib no lugar das da lei', () => {
    const r = rodarALei((ctx) => {
      const get = <T,>(n: string) => vm.runInContext(n, ctx) as T
      const tela = get<{ saldoHoje: number }>('TELA_VIVA')
      const ponte = get<{ banco: number; conta: number; atrasoDias: number }>('PONTE')
      ctx.simulaSaldo = (sel: Array<{ v: number }>) => {
        const g = reguaDoCaixaNaSelecao(sel.length, sel.reduce((s, c) => s + c.v, 0), tela.saldoHoje)
        return { soma: g.total, pagandoFica: g.depois }
      }
      ctx.quadroDiferenca = (caminho: 'palpite' | 'busca-manual') => {
        const q = quadroDaDiferenca({ caminho, valorDaLinha: ponte.banco, valorDaConta: ponte.conta, dataDaLinha: '2026-11-20T12:00:00Z', vencimentoDaConta: '2026-11-10T00:00:00Z', motivo: 'JUROS', atrasoOk: true })
        return { campos: [...q.campos], diferenca: q.diferenca, atrasoDias: q.vdata?.dias, caminho }
      }
      ctx.sinalConfere = (m: string, d: number) => sinalConfere(MOTIVO[m] ?? null, d)
      ctx.destinoDiferenca = (m: string, d: number) => {
        const x = destinoDaDiferenca(MOTIVO[m] ?? null, d)
        return { lancamento: x.dre ? 'DESPESA_FINANCEIRA' : 'ajuste declarado', valor: x.valor, dre: x.dre, rastro: true }
      }
      ctx.abrePelaMesa = (p: keyof typeof PAINEIS_DA_TELA_ANTIGA) => ({ painel: [...PAINEIS_DA_TELA_ANTIGA[p]], inline: true })
      ctx.efetivarSemLinha = () => {
        const estado = estadoDoPagamento({ lifecycle: 'EFFECTED', status: statusAoPagar('CHECKING'), paymentDate: '2026-11-30', reconciledWithId: null, bankAccountId: 'b', accountType: 'CHECKING' })
        return { casavel: estado === 'AGUARDANDO_EXTRATO', desfazer: typeof desfazerPagamento === 'function', estado }
      }
      ctx.pagueiPorFora = (origem: string) => ({ saidaNaConta: origem, dre: statusAoPagar('CASH') === 'RECONCILED' ? 'realizado' : 'fora', rastro: true })
      ctx.relogioBrasilia = (iso: string) => dataBR(new Date(iso))
      const vencidas = get<Array<{ quem: string; nf?: string }>>('VENCIDAS_MOSTRADAS')
      ctx.busca = (q: string) => {
        const n = numeroDeNota(String(q))
        const nf = n ? vencidas.find((c) => c.nf && numeroDeNota(c.nf) === n) : undefined
        if (nf) return { acha: true, quem: nf.quem, por: 'nº da nota' }
        const nome = vencidas.find((c) => c.quem.toLowerCase().includes(String(q).toLowerCase()))
        if (nome) return { acha: true, quem: nome.quem, por: 'nome' }
        return { acha: false, motivo: porqueZeroNaBusca(String(q), 147), criarAvulsa: true }
      }
      ctx.ligarRecorrencia = () => ({ geraProximas: GERA_PROXIMAS, editaveis: true, auto: false, rastro: true })
      ;get<{ criaConta: boolean }>('ADAPTADOR').criaConta = ADAPTADOR_CRIA_CONTA
      // ⭐ v5 — R96: a conta de cada aba sai da LIB (a régua dos cartões), não do número da lei
      const viva = get<{ vencidas: { n: number; v: number }; hoje: { n: number; v: number }; aVencer: { n: number; v: number }; pagasNov: { n: number; v: number } }>('TELA_VIVA')
      const abas = contagemDasAbas({ VENCIDA: { contagem: viva.vencidas.n, total: viva.vencidas.v }, VENCE_HOJE: { contagem: viva.hoje.n, total: viva.hoje.v }, A_PAGAR: { contagem: viva.aVencer.n, total: viva.aVencer.v } }, { contagem: viva.pagasNov.n, total: viva.pagasNov.v })
      const fb = get<{ abas: Record<string, unknown> }>('FILTRO_BAR')
      fb.abas.vencidas = abas.VENCIDA; fb.abas.hoje = abas.VENCE_HOJE; fb.abas.aVencer = abas.A_PAGAR
      // R97: a ordem dos grupos É a da lib; a paginação de páginas existe se a tela nova tiver o botão
      const nome = { VENCIDA: 'vencidas', VENCE_HOJE: 'vence hoje', A_PAGAR: 'a vencer', PAGA: 'pagas' } as const
      const lg = get<{ ordem: string[]; paginacaoDePaginas: boolean }>('LISTA_GRUPOS')
      lg.ordem = ORDEM_DOS_GRUPOS.map((g) => nome[g])
      lg.paginacaoDePaginas = /Próxima página|Página anterior/.test(ler('app/(dashboard)/contas-a-pagar/page.tsx') + ler('components/contas-pagar/lei/ListaDaLei.tsx'))
      // R98: a linha MONTADA pela lib nas amostras (aberta sem banco, NF com favorecido repetido, paga sem conta, paga no cofre)
      const ls = AMOSTRAS.map((a) => linhaDaLei(a, AGORA))
      const ll = get<{ avisoSemBancoPorLinha: number; favorecidoDuplicadoNaDescricao: boolean; valorQuebraLinha: boolean; linhaPagaMostra: string[] }>('LINHA_DA_LEI')
      ll.avisoSemBancoPorLinha = Math.max(...ls.map((l) => l.avisosSemBanco))
      ll.favorecidoDuplicadoNaDescricao = ls.some((l) => !!l.descricao && l.descricao.toLowerCase().includes(l.favorecido.toLowerCase()))
      ll.valorQuebraLinha = !/data-valor-da-linha/.test(LINHA_RENDER) || !/class="whitespace-nowrap[^"]*"[^>]*data-valor-da-linha/.test(LINHA_RENDER)
      const cofre = ls[3]
      ll.linhaPagaMostra = [cofre.pagamento ? 'data de pagamento' : '', cofre.contaDeSaida.tipo === 'conta' && cofre.contaDeSaida.confere ? 'conta de saída (cofre incluso)' : ''].filter(Boolean)
    })
    expect(r).toMatch(/PINOS OK — 32\/32$/)
  })

  it('P4 (lib) — o radar MONTADO pela lib a partir das contas reproduz o radar da lei (hoje = card HOJE; ter→dom; além)', () => {
    const ctx: Record<string, unknown> = { console: { log: () => {} } }
    vm.createContext(ctx); vm.runInContext(SCRIPT, ctx)
    const radar = vm.runInContext('RADAR', ctx) as Array<{ n: number; v: number }>
    const alem = vm.runInContext('ALEM_DA_SEMANA', ctx) as { n: number; v: number }
    const contas: Array<{ dueDate: Date; amount: number; categoryId: string | null }> = []
    radar.forEach((d, i) => {
      for (let k = 0; k < d.n; k++) contas.push({ dueDate: new Date(Date.UTC(2026, 10, 30 + i)), amount: k === 0 ? Math.round((d.v - (d.n - 1)) * 100) / 100 : 1, categoryId: 'c' })
    })
    for (let k = 0; k < alem.n; k++) contas.push({ dueDate: new Date(Date.UTC(2026, 11, 20)), amount: k === 0 ? Math.round((alem.v - (alem.n - 1)) * 100) / 100 : 1, categoryId: null })
    const m = montarRadar(contas, '2026-11-30')
    expect(m.dias.map((d) => [d.rotulo, d.n, d.v])).toEqual(radar.map((d, i) => [['SEG 30', 'TER 01', 'QUA 02', 'QUI 03', 'SEX 04', 'SÁB 05', 'DOM 06'][i], d.n, d.v]))
    expect(m.dias[0].hoje).toBe(true)
    expect(m.semana).toEqual({ n: 27, v: 43055.14 })
    expect(m.alem).toEqual({ n: 45, v: 72841.83 })
    expect(m.semCategoria.n).toBe(45)
  })
})

describe('a pele por VALOR (a lei é a fonte)', () => {
  it('cada token do :root da lei', () => {
    const chaves: Array<keyof typeof PELE_CONTAS> = ['bg', 'ink', 'ink2', 'ink3', 'line', 'ind', 'indbg', 'rox', 'roxbg', 'amb', 'ambbg', 'ver', 'verbg', 'ros', 'rosbg']
    for (const k of chaves) expect(STYLE, k).toContain(`--${k}:${PELE_CONTAS[k]}`)
    expect(STYLE).toContain(`--sh:${PELE_CONTAS.sh.replace(/\s+/g, '')}`)
  })
  it('hero (4 cartões em peso igual, os 3 tingidos com contorno), radar, faixas, chips e a barra', () => {
    expect(STYLE).toContain(`.hero{background:${HERO_FUNDO.replace(/\s+/g, '')}`)
    expect(STYLE).toContain(`.hstat.vcd{background:${CARTOES_DO_HERO.VENCIDA.fundo};outline:${CARTOES_DO_HERO.VENCIDA.contorno.replace(/\s+/g, '')}}`)
    expect(STYLE).toContain(`.hstat.hj{background:${CARTOES_DO_HERO.VENCE_HOJE.fundo};outline:${CARTOES_DO_HERO.VENCE_HOJE.contorno.replace(/\s+/g, '')}}`)
    expect(STYLE).toContain(`.hstat.av{background:${CARTOES_DO_HERO.A_PAGAR.fundo};outline:${CARTOES_DO_HERO.A_PAGAR.contorno.replace(/\s+/g, '')}}`)
    expect(STYLE).toContain(`.hstat.pg{background:${CARTOES_DO_HERO.PAGA.fundo}}`)
    expect(STYLE).toContain(`.rbar{width:46px;border-radius:9px9px4px4px;background:${sem(RADAR.barra)};min-height:4px;position:relative;box-shadow:${sem(RADAR.barraSombra)}}`)
    expect(STYLE).toContain(`.rday.hoje.rbar{background:${RADAR.hoje};box-shadow:${RADAR.hojeSombra.replace(/\s+/g, '')}}`)
    expect(FAIXA_DO_GRUPO.VENCIDA.fundo).toBe(PELE_CONTAS.rosbg)
    expect(FAIXA_DO_GRUPO.VENCE_HOJE.fundo).toBe(PELE_CONTAS.ambbg)
    expect(FAIXA_DO_GRUPO.A_PAGAR.fundo).toBe(PELE_CONTAS.indbg)
    expect(STYLE).toContain(`.c-emp{background:${sem(CHIP_DE_ORIGEM.EMPRESTIMO.fundo)};color:${CHIP_DE_ORIGEM.EMPRESTIMO.tinta}}`)
    expect(STYLE).toContain(`.c-fat{background:${sem(CHIP_DE_ORIGEM.FATURA.fundo)};color:${CHIP_DE_ORIGEM.FATURA.tinta}}`)
    expect(STYLE).toContain(`.lfoot{display:flex;align-items:center;gap:14px;background:${sem(BARRA_DA_SELECAO.fundo)};`)
    expect(STYLE).toContain(`box-shadow:${sem(BARRA_DA_SELECAO.sombra)}}`)
    expect(STYLE).toContain(`.lbtn.go{background:${sem(BARRA_DA_SELECAO.go)};color:${BARRA_DA_SELECAO.goTinta};box-shadow:${sem(BARRA_DA_SELECAO.goSombra)}}`)
    expect(STYLE).toContain(`.orow{display:grid;grid-template-columns:92px80px1fr95px165px140px110px148px;gap:11px;align-items:center;padding:10px12px;border-radius:12px;background:${PECAS.outrasLinha}}`)
    expect(STYLE).toContain(`.ligar{font-size:11.5px;font-weight:800;color:#fff;background:${PECAS.ligar}`)
    expect(STYLE).toContain(`.folha{margin-top:14px;background:${PECAS.folhaFundo}`)
    expect(STYLE).toContain(`.hist.hdot{display:inline-block;width:7px;height:7px;border-radius:50%;background:${PECAS.hdot}`)
    expect(STYLE).toContain(`.abtn.prim{background:${PECAS.novaConta}`)
    expect(STYLE).toContain(`.scat.si{width:26px;height:26px;border-radius:50%;background:${PECAS.banner}`)
  })
})

describe('⭐ v5 — placares vivos, pílulas, chips, linha e hero por VALOR (pente 15h10 + 15h13)', () => {
  const classe = { VENCIDA: 'g-ros', VENCE_HOJE: 'g-amb', A_PAGAR: 'g-ind', PAGA: 'g-ver' } as const
  const pil = { VENCIDA: 'p-ros', VENCE_HOJE: 'p-amb', A_PAGAR: 'p-ind', PAGA: 'p-ver' } as const
  it('a faixa de grupo é PLACAR: gradiente + borda viva + ícone com sombra colorida + brilho + contagem em pílula + total 22px', () => {
    for (const g of ['VENCIDA', 'VENCE_HOJE', 'A_PAGAR', 'PAGA'] as const) {
      expect(STYLE, g).toContain(`.ghead.${classe[g]}{background:${sem(PLACAR[g].fundo)};outline:${sem(PLACAR[g].contorno)}}`)
      expect(STYLE, g).toContain(`.${classe[g]}.gic{background:${sem(PLACAR[g].icone)};box-shadow:${sem(PLACAR[g].iconeSombra)}}`)
    }
    expect(STYLE).toContain(`background:${sem(PLACAR_BRILHO)};pointer-events:none}`)
    expect(STYLE).toContain(`box-shadow:${sem(PLACAR_CONTAGEM_SOMBRA)};position:relative;z-index:1}`)
    expect(STYLE).toContain('.ghead.gtotb{font-size:22px')
    expect(STYLE).toContain('.ghead.gic{width:34px;height:34px')
  })
  it('pílulas de estado em gradiente com texto branco e sombra; chips com gradiente suave', () => {
    for (const g of ['VENCIDA', 'VENCE_HOJE', 'A_PAGAR', 'PAGA'] as const) expect(STYLE, g).toContain(`.${pil[g]}{background:${sem(PILULA[g].fundo)};box-shadow:${sem(PILULA[g].sombra)}}`)
    expect(STYLE).toContain('display:inline-block;color:#fff}')
    expect(STYLE).toContain(`.c-nf{background:${sem(CHIP_DE_ORIGEM.NF.fundo)};color:var(--ver)}`)
    expect(STYLE).toContain(`.c-folha{background:${sem(CHIP_DE_ORIGEM.FOLHA.fundo)};color:${CHIP_DE_ORIGEM.FOLHA.tinta}}`)
    expect(STYLE).toContain(`.c-rec{background:${sem(CHIP_DE_ORIGEM.REPETE.fundo)};color:var(--amb)}`)
  })
  it('a linha: 8 colunas, vencimento 15px, valor 16px, filete da vencida; o "declarar" âmbar com glow; hero 28px com brilho', () => {
    expect(STYLE).toContain(`.lrow{display:grid;grid-template-columns:${sem(LINHA.colunas)};`)
    expect(STYLE).toContain(`.lrow.vcd{box-shadow:${sem(LINHA.filete)}}`)
    expect(STYLE).toContain('.vencb{display:block;font-size:15px}')
    expect(STYLE).toContain('.val{font-size:16px;font-weight:800;text-align:right')
    expect(STYLE).toContain(`background:${sem(DECLARA.fundo)};border-radius:999px;padding:5px11px;cursor:pointer;white-space:nowrap;box-shadow:${sem(DECLARA.sombra)}}`)
    expect(STYLE).toContain(`.hstat.hv{font-size:${HERO_VIDA.valorPx}px`)
    expect(STYLE).toContain(`background:${sem(HERO_VIDA.brilhoDoCartao)}}`)
    expect(STYLE).toContain(`background:${sem(HERO_VIDA.brilhoDoHero)};`)
    expect(STYLE).toContain(`box-shadow:${sem(HERO_VIDA.sombraDoIcone)}}`)
  })
})

describe('⭐⭐⭐ R96 + R98 renderizados (a mesa da tabela e a linha da lei)', () => {
  const mesa = renderToStaticMarkup(<FiltroDaMesa aba="TODAS" contagens={{ TODAS: null, VENCIDA: 44, VENCE_HOJE: 31, A_PAGAR: 72, PAGA: 357 }} onAba={NADA} q="" onQ={NADA}
    dataDe="2026-11-01" dataAte="2026-11-30" onPeriodo={NADA} status="PENDING" onStatus={NADA} onRecorte={NADA} visoes={[]} visaoAtiva={null} onVisao={NADA}
    onNovaVisao={NADA} onRenomearVisao={NADA} onDuplicarVisao={NADA} onApagarVisao={NADA} ativo={false} onLimpar={NADA} todosRecolhidos={false} onRecolher={NADA} total={{ n: 147, v: 184971.84 }} />)
  it('R96 — UMA faixa: abas com a conta da régua, busca, período de→até com atalhos, status, mais ⌄, recolher, total do filtro', () => {
    expect(ABAS.map((a) => a.rotulo)).toEqual(['Todas', 'Vencidas', 'Hoje', 'A vencer', 'Pagas no mês'])
    for (const [k, n] of [['VENCIDA', 44], ['VENCE_HOJE', 31], ['A_PAGAR', 72]] as const) expect(mesa).toContain(`data-conta-da-aba="${k}">${n}</b>`)
    expect(mesa).toContain('data-testid="filter-q"')
    expect(mesa).toContain('01/11 → 30/11')
    expect(mesa).toContain('hoje · 7d')
    expect(mesa).toContain('Pendentes')
    expect(mesa).toContain('data-mais-filtros')
    expect(mesa).toContain('− recolher grupos')
    expect(mesa).toMatch(/147 contas<\/b> · R\$ 184\.971,84/)
    expect(mesa).not.toContain('+ Nova') // ⛔ a duplicata morreu (a função vive no "+ Nova conta")
  })
  it('R98 — "⚠ sem banco" UMA vez por linha (por viewport); o valor nunca quebra (nowrap); vencimento 15px + atraso em pílula', () => {
    for (const a of AMOSTRAS) {
      const t = telao(renderLinha(a))
      expect((t.replace(/<[^>]+>/g, ' ').match(/⚠ sem banco/g) ?? []).length, a.id).toBeLessThanOrEqual(1)
      expect(t, a.id).toMatch(/class="whitespace-nowrap[^"]*"[^>]*data-valor-da-linha/)
    }
    expect((telao(LINHA_RENDER).match(/⚠ sem banco/g) ?? []).length).toBe(1)
    expect(LINHA_RENDER).toContain('text-[15px]')
    expect(LINHA_RENDER).toMatch(/data-atraso="true">12 dias/)
  })
  it('R98 — o favorecido NÃO se repete na descrição (CASPER/CASPER → só o chip da nota)', () => {
    const l = linhaDaLei(AMOSTRAS[1], AGORA)
    expect(l.descricao).toBeNull()
    const t = telao(renderLinha(AMOSTRAS[1]))
    // o TEXTO visível (aria-label de lupa/seleção não é tela)
    expect((t.replace(/<[^>]+>/g, ' ').match(/CASPER ALIMENTOS/g) ?? []).length).toBe(1)
    expect(t).toContain('NF 48112 ✓')
    expect(linhaDaLei({ ...AMOSTRAS[1], description: 'CEEE EQUATORIAL — energia', supplier: { razaoSocial: 'CEEE EQUATORIAL', nomeFantasia: null } }, AGORA).descricao).toBe('energia')
  })
  it('R98 — PAGA mostra pagamento e a conta de saída de verdade (cofre ✓); paga SEM conta ganha o botão âmbar "declarar"', () => {
    const cofre = telao(renderLinha(AMOSTRAS[3]))
    expect(cofre).toContain('caixa loja/cofre ✓')
    expect(cofre).toMatch(/data-pagamento="true">28\/11/)
    const torta = telao(renderLinha(AMOSTRAS[2]))
    expect(torta).toContain('data-declarar-conta="a3"')
    expect(torta).toContain('declarar conta de saída')
    expect(cofre).not.toContain('data-declarar-conta')
  })
})

describe('o hero e as peças renderizadas', () => {
  const medidas = {
    VENCIDA: { contagem: 44, total: 44947.92, rotulo: 'VENCIDAS · ATÉ 29/11' },
    VENCE_HOJE: { contagem: 31, total: 24126.95, rotulo: 'VENCE HOJE · SEG 30/11' },
    A_PAGAR: { contagem: 72, total: 115896.97, rotulo: 'A VENCER · A PARTIR DE 01/12' },
  }
  const radar = montarRadar([{ dueDate: new Date('2026-11-30T00:00:00Z'), amount: 24126.95, categoryId: null }], '2026-11-30')
  const h = renderToStaticMarkup(<HeroDasContas medidas={medidas} totalEmAberto={184971.84} onEscolherEscopo={() => {}} radar={radar}
    pagas={{ label: 'Pagas · novembro', total: 362075.88, contagem: 357, conciliadas: 278, semVinculo: 79, ativo: false, onEscolher: () => {} }} />)
  it('4 cartões (vencidas · vence hoje · a vencer · pagas) e o pagas diz "X conciliadas · Y sem vínculo" — sem prometer', () => {
    for (const k of ['VENCIDA', 'VENCE_HOJE', 'A_PAGAR', 'PAGA']) expect(h).toContain(`data-cartao-hero="${k}"`)
    expect(h).toContain('R$ 44.947,92')
    expect(h).toContain('278 conciliadas')
    expect(h).toContain('79 sem vínculo')
    expect(h).not.toMatch(/viram casáveis/)
  })
  it('⛔ herdado dos cartões do tempo: a Σ dos 3 estados fecha com o total em aberto — e se não fechar, GRITA', () => {
    expect(h).not.toContain('data-soma-nao-fecha')
    const torto = renderToStaticMarkup(<HeroDasContas medidas={medidas} totalEmAberto={1} onEscolherEscopo={() => {}} radar={null}
      pagas={{ label: 'Pagas', total: 0, contagem: 0, conciliadas: 0, semVinculo: 0, ativo: false, onEscolher: () => {} }} />)
    expect(torto).toContain('data-soma-nao-fecha')
  })
  it('o radar tem os 7 dias com HOJE marcado', () => {
    expect(h.match(/data-dia-radar=/g)).toHaveLength(7)
    expect(h).toContain('data-hoje="true"')
    expect(h).toContain('O RADAR DA SEMANA')
  })
  it('o banner "dar nome" diz o número e o valor', () => {
    const b = renderToStaticMarkup(<BannerSemCategoria n={98} v={127860.98} onDarNome={() => {}} />)
    expect(b).toContain('98 contas sem categoria · R$ 127.860,98')
    expect(b).toContain('dar nome agora →')
  })
})

describe('a tela no USO (sem comentário)', () => {
  const PAGINA = ler('app/(dashboard)/contas-a-pagar/page.tsx')
  const LISTA = ler('components/contas-pagar/lei/ListaDaLei.tsx')
  const MESA = ler('components/contas-pagar/lei/FiltroDaMesa.tsx')
  const BARRA = ler('components/contas-pagar/BulkActionsBar.tsx')
  it('⭐ R95 — o topo de hoje atravessa: removidas · exportar CSV · imprimir · importar Excel · nova (+ folha em lote + recorrente)', () => {
    expect(PAGINA).toContain('href="/contas-a-pagar/removidas"')
    expect(PAGINA).toMatch(/<ExportButton\b/)
    expect(PAGINA).toMatch(/<PrintButton\b/)
    expect(PAGINA).toContain('/contas-pagar/import')
    expect(PAGINA).toContain('data-testid="nova-avulsa"')
    expect(PAGINA).toContain('data-testid="nova-folha"')
    expect(PAGINA).toContain('data-testid="nova-recorrente"')
  })
  it('⭐ R95/R96 — filtros NA MESA da tabela (abas · busca · período · status · visões salvas + custom · recolher · total), os diálogos de hoje', () => {
    expect(PAGINA).toMatch(/<FiltroDaMesa\b[\s\S]*?visoes=\{savedViewsApi\.views\}[\s\S]*?onNovaVisao=\{[\s\S]*?onRecolher=\{recolherOuAbrir\}[\s\S]*?total=\{totalDoFiltro\}/)
    expect(MESA).toContain("periodoDoAtalho(a)")
    // ⭐ R95 — a seleção do filtro inteiro e o duplicar visão atravessam (eram da tabela velha / das abas)
    expect(PAGINA).toMatch(/selecaoDoFiltro=\{\{ estado: estadoDaSelecaoDoFiltro, marcarTodas: \(\) => void marcarTodasDoFiltro\(\)/)
    expect(PAGINA).toMatch(/paramsDoGrupo\(paramsDosGrupos\(\), g, filters\.status/)
    expect(PAGINA).toMatch(/onDuplicarVisao=\{async \(v\) => \{ const dup = await savedViewsApi\.duplicate\(v\.id\)/)
    // ⛔ R96 — as abas soltas do topo, a tabela velha, o filtro velho e o contador do título morreram
    for (const morto of ['<SavedViewTabs', '<PayableTable', '<PayableFilters', 'no filtro`']) expect(PAGINA, morto).not.toContain(morto)
    for (const c of ['EfetivarDialog', 'EditarContaDialog', 'MarcarPagaDialog', 'MarkPaidBulkDialog', 'ConfirmDialog', 'BulkActionsBar', 'NewViewModal', 'RenameViewDialog']) expect(PAGINA, c).toMatch(new RegExp(`<${c}\\b`))
    expect(PAGINA).toContain('onDuplicate={handleDuplicate}')
    expect(PAGINA).toContain('onMarkUnpaid={handleMarkUnpaid}')
  })
  it('⭐ R95/R98 — o menu da linha: as 6 de hoje + histórico + agendar repetição (8); lupa; TODA coluna ordenável; conta de saída; recolher', () => {
    for (const t of ['row-action-edit', 'row-action-mark-paid', 'row-action-procurar-extrato', 'row-action-efetivar', 'row-action-historico', 'row-action-agendar', 'row-action-duplicate', 'row-action-delete', 'row-action-mark-unpaid']) expect(LISTA, t).toContain(`data-testid="${t}"`)
    expect(LISTA).toContain('row-procurar-extrato-')
    expect(LISTA).toContain('data-conta-saida')
    expect(LISTA).toContain('data-recolher={g}')
    expect(LISTA).toMatch(/data-ordenar=\{h\.c/)
    expect(PAGINA).toMatch(/<ListaDaLei\b[\s\S]*?onAbrirLinha=\{setLinhaAberta\}[\s\S]*?onAgendarRepeticao=\{[\s\S]*?onDeclarar=\{declararNaLinha\}/)
    // ⛔ R97 — a paginação de páginas morreu; o grupo carrega por rolagem contínua
    expect(PAGINA + LISTA).not.toMatch(/Próxima página|Página anterior/)
    expect(LISTA).toMatch(/new IntersectionObserver\(/)
  })
  it('⭐ R95 — a barra de seleção: marcar pagas (entra no DRE) · excluir · limpar · simulação do saldo + declarar conta · mudar categoria · exportar', () => {
    expect(BARRA).toContain("'marcar pagas — entra no DRE'")
    for (const t of ['bulk-mark-paid', 'bulk-delete', 'bulk-clear', 'regua-do-caixa', 'bulk-declarar-conta', 'bulk-mudar-categoria', 'bulk-exportar']) expect(BARRA, t).toContain(`data-testid="${t}"`)
    expect(PAGINA).toMatch(/leiV3=\{\{ onDeclararConta:/)
  })
  it('⭐ herdado dos cartões do tempo (agora no hero): o cartão É o filtro, rótulo do servidor, VENCE HOJE no total, PAGAS por último com a divisão', () => {
    const HERO = ler('components/contas-pagar/lei/HeroDasContas.tsx')
    expect(HERO).toContain("m?.rotulo ?? ''")
    expect(HERO).toContain('onEscolherEscopo(ativo ? undefined : e)')
    expect(HERO.indexOf("'cartao-pagas'")).toBeGreaterThan(HERO.indexOf('cartao-escopo-'))
    expect(PAGINA).toContain('totalEmAberto={kpis.totalVenceHoje + kpis.totalPendente + kpis.totalVencido}')
    expect(PAGINA).toContain('conciliadas: kpis.countPagasConciliadas')
    expect(PAGINA).toContain('semVinculo: kpis.countPagasSemVinculo')
    expect(PAGINA).toContain('label: `Pagas · ${rotuloDoMes(mes)}`')
    expect(PAGINA).not.toContain('StickyFooter')
  })
  it('⭐ a tela nova monta as peças da lei: hero+radar, dar nome, de outras telas, recorrência/folha, histórico', () => {
    for (const c of ['HeroDasContas', 'BannerSemCategoria', 'DeOutrasTelas', 'PainelRecorrenciaFolha', 'HistoricoDaConta']) expect(PAGINA, c).toMatch(new RegExp(`<${c}\\b`))
    expect(PAGINA).toContain('/contas-pagar/radar`')
  })
  it('⭐ R90 — as TRÊS portas de pagar (individual · lote · efetivar) passam pela MESMA função', () => {
    const individual = ler('app/api/contas-a-pagar/[id]/route.ts')
    const lote = ler('app/api/empresas/[id]/contas-pagar/bulk/route.ts')
    const efetivar = ler('app/api/transacoes/[id]/efetivar/route.ts')
    expect(individual).toMatch(/if \(data\.paymentDate && antiga\.lifecycle === 'PAYABLE'\) \{\s*await pagarContas\(/)
    expect(individual).toMatch(/await desfazerPagamento\(prisma, ctx, \{ companyId, id \}\)/)
    expect(lote).toMatch(/parsed\.action === 'mark_paid'\) \{[\s\S]*?await pagarContas\(prisma, ctx, \{/)
    expect(lote).not.toContain("status: 'RECONCILED',\n          date: parsed.paymentDate")
    expect(efetivar).toMatch(/if \(tx\.lifecycle === 'PAYABLE'\) \{\s*try \{\s*await pagarContas\(/)
  })
  it('⛔ P27 — zero cartaz de lei na tela (as frases dos cards que saíram no pente 00h43)', () => {
    for (const f of ['PAGAR TEM UM EFEITO SÓ', 'A PONTE 110', 'R95: NADA DE HOJE SE PERDE', 'REFERÊNCIA V3', 'REFERÊNCIA V5']) {
      expect(LISTA, f).not.toContain(f)
      expect(MESA, f).not.toContain(f)
      expect(PAGINA, f).not.toContain(f)
      expect(ler('components/contas-pagar/lei/HeroDasContas.tsx'), f).not.toContain(f)
      expect(ler('components/contas-pagar/lei/PecasDaLei.tsx'), f).not.toContain(f)
    }
  })
  /**
   * ⛔ INVERTIDO NA FAXINA FASE 1 (07/12/2026): a antiga viveu até 07/12 como prometido e MORREU
   * (0 acesso em 01–07/12, 0 chamador vivo). A lei agora: a página NÃO existe, a nova NÃO aponta
   * pra ela, e o link salvo NUNCA vira 404 — o 301 (EXECUTADO do next.config) leva pra nova.
   */
  it('⛔ a tela antiga morreu: sem página, sem link na nova, e o link salvo cai na nova (301)', async () => {
    expect(existsSync(join(RAIZ, 'app/(dashboard)/contas-a-pagar/antiga/page.tsx')), 'a tela antiga voltou').toBe(false)
    expect(PAGINA, 'a tela nova voltou a apontar pra tela morta').not.toContain('/contas-a-pagar/antiga')
    const cfg = (await import('../../next.config.mjs')).default as { redirects: () => Promise<{ source: string; destination: string; statusCode?: number }[]> }
    const r = (await cfg.redirects()).find((x) => x.source === '/contas-a-pagar/antiga')
    expect(r, 'o link salvo da tela antiga viraria 404').toBeDefined()
    expect(r!.destination).toBe('/contas-a-pagar')
    expect(r!.statusCode).toBe(301)
  })
  it('⛔ S24 — sem max-w próprio na página nova', () => {
    expect(PAGINA).not.toMatch(/className="[^"]*\bmax-w-\[(1[0-9]{3})px\]/)
  })
})
