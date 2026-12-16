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
import { PELE_CONTAS, FAIXA_DO_GRUPO, CHIP_DE_ORIGEM, BARRA_DA_SELECAO, PECAS, LINHA, DECLARA } from '@/lib/contas-pagar/pele-das-contas'
import { ORDEM_DOS_GRUPOS, contagemDasAbas, linhaDaLei, ABAS, type LinhaFonte } from '@/lib/contas-pagar/lista-da-lei'
import { FiltroDaMesa } from '@/components/contas-pagar/lei/FiltroDaMesa'
import { LinhaDaLeiView, type ListaDaLeiProps } from '@/components/contas-pagar/lei/ListaDaLei'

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
const propsDaLinha = { empresaId: 'e', grupos: [], paramsBase: () => new URLSearchParams(), status: 'PENDING', coluna: null, onColuna: NADA, versao: 0, fechados: new Set(), onAlternar: NADA, selection: {}, onSelection: NADA, onValores: NADA, onLinhas: NADA, onTotal: NADA, pagasMeta: { mes: '2026-11', triade: { conciliadas: 0, noCaixa: 0, aguardando: 0 } }, categorias: [], contas: [], abrirLinha: null, onAbrirLinha: NADA, onEdit: NADA, onMarkPaid: NADA, onMarkUnpaid: NADA, onEfetivar: NADA, onAgendarRepeticao: NADA, onDuplicate: NADA, onDelete: NADA, onCategoria: NADA, onDeclarar: NADA } as unknown as ListaDaLeiProps
const renderLinha = (a: LinhaFonte) => renderToStaticMarkup(<LinhaDaLeiView {...propsDaLinha} row={a as never} />)
const LINHA_RENDER = renderLinha(AMOSTRAS[0])
/** o bloco do TELÃO de uma linha renderizada (a linha tem o telão e o celular) */
const telao = (html: string) => html.slice(0, html.indexOf('<span class="mb')) // v2 (16/12): uma marcação; o .mb é só do celular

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
      // ⭐ v1.4 (10/12) — o adaptador DeOutrasTelas MORREU (faturas/parcelas moram no fluxo): não existe código que crie conta a partir delas
      ;get<{ criaConta: boolean }>('ADAPTADOR').criaConta = false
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
      // v2 (16/12, R198 ③): o valor perdeu o sinal ("− 259,92" → "259,92") — sem espaço, não há onde quebrar
      ll.valorQuebraLinha = !/data-valor-da-linha/.test(LINHA_RENDER) || /data-valor-da-linha="true">[^<]*\s[^<]*</.test(LINHA_RENDER)
      const cofre = ls[3]
      ll.linhaPagaMostra = [cofre.pagamento ? 'data de pagamento' : '', cofre.contaDeSaida.tipo === 'conta' && cofre.contaDeSaida.confere ? 'conta de saída (cofre incluso)' : ''].filter(Boolean)
    })
    expect(r).toMatch(/PINOS OK — 32\/32$/)
  })

  it('P4 (lib) — o radar MONTADO pela lib a partir das contas reproduz o radar da lei (hoje = card HOJE; semana civil seg→dom; além)', () => {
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
    // ⭐ v1.3 R153 — o radar cresceu pra 14 dias; os 7 primeiros seguem reproduzindo a lei v5 (o além do fixture, 20/12, fica além dos 14)
    expect(m.dias).toHaveLength(14)
    expect(m.dias.slice(0, 7).map((d) => [d.rotulo, d.n, d.v])).toEqual(radar.map((d, i) => [['SEG 30', 'TER 01', 'QUA 02', 'QUI 03', 'SEX 04', 'SÁB 05', 'DOM 06'][i], d.n, d.v]))
    expect(m.dias[0].hoje).toBe(true)
    // ⭐ R160② (lei cap v1.7, 10/12) — a semana é a CIVIL (seg → dom que contém hoje): 30/11 é segunda, então a semana
    // vai de seg 30 a dom 06 = os 7 dias da lei v5 (a rolante "ter→dom" de 27 · 43.055,14 morreu; hoje entra)
    const r2 = (x: number) => Math.round(x * 100) / 100
    expect(m.semana).toEqual({ de: '2026-11-30', ate: '2026-12-06', n: radar.reduce((t, d) => t + d.n, 0), v: r2(radar.reduce((t, d) => t + d.v, 0)) })
    expect(r2(m.semana.v - radar[0].v)).toBe(43055.14)
    expect({ n: m.alem.n, v: m.alem.v }).toEqual({ n: 45, v: 72841.83 })
    expect(m.semCategoria.n).toBe(45)
  })
})

describe('a pele por VALOR (a lei é a fonte)', () => {
  it('cada token do :root da lei', () => {
    const chaves: Array<keyof typeof PELE_CONTAS> = ['bg', 'ink', 'ink2', 'ink3', 'line', 'ind', 'indbg', 'rox', 'roxbg', 'amb', 'ambbg', 'ver', 'verbg', 'ros', 'rosbg']
    for (const k of chaves) expect(STYLE, k).toContain(`--${k}:${PELE_CONTAS[k]}`)
    expect(STYLE).toContain(`--sh:${PELE_CONTAS.sh.replace(/\s+/g, '')}`)
  })
  // ⛔ v1.3 — hero, radar de 7 dias e placar saíram (a pele nova: `cap-v1-3-bate-com-a-lei`); ficam faixas, chips e a barra
  it('faixas, chips e a barra (as peças da v5 que a v1.3 manteve)', () => {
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
  // ⛔ v1.3 — as pílulas viraram CHIP CHEIO da cor do estado (`--cap-fio-*`); ficam os chips de origem
  it('chips de origem com gradiente suave', () => {
    expect(STYLE).toContain(`.c-nf{background:${sem(CHIP_DE_ORIGEM.NF.fundo)};color:var(--ver)}`)
    expect(STYLE).toContain(`.c-folha{background:${sem(CHIP_DE_ORIGEM.FOLHA.fundo)};color:${CHIP_DE_ORIGEM.FOLHA.tinta}}`)
    expect(STYLE).toContain(`.c-rec{background:${sem(CHIP_DE_ORIGEM.REPETE.fundo)};color:var(--amb)}`)
  })
  // ⛔ v1.3 PELE② — valor 13.5px colorido pelo estado e fio de cor na borda (o filete e o valor 16px morreram)
  it('a linha: 8 colunas, vencimento 15px; o "declarar" âmbar com glow', () => {
    expect(STYLE).toContain(`.lrow{display:grid;grid-template-columns:${sem(LINHA.colunas)};`)
    expect(STYLE).toContain('.vencb{display:block;font-size:15px}')
    expect(STYLE).toContain(`background:${sem(DECLARA.fundo)};border-radius:999px;padding:5px11px;cursor:pointer;white-space:nowrap;box-shadow:${sem(DECLARA.sombra)}}`)
  })
})

describe('⭐⭐⭐ R96 + R98 renderizados (a mesa da tabela e a linha da lei)', () => {
  const mesa = renderToStaticMarkup(<FiltroDaMesa aba="TODAS" contagens={{ TODAS: null, VENCIDA: 44, VENCE_HOJE: 31, A_PAGAR: 72, PAGA: 357 }} onAba={NADA} mesCurto="nov" q="" onQ={NADA}
    dataDe="2026-11-01" dataAte="2026-11-30" onPeriodo={NADA} status="PENDING" onStatus={NADA} onRecorte={NADA} onMeio={NADA} visoes={[]} visaoAtiva={null} onVisao={NADA}
    onNovaVisao={NADA} onRenomearVisao={NADA} onDuplicarVisao={NADA} onApagarVisao={NADA} ativo={false} onLimpar={NADA} todosRecolhidos={false} onRecolher={NADA} total={{ n: 147, v: 184971.84 }} />)
  it('R96 — UMA faixa: abas com a conta da régua, busca, período de→até com atalhos, status, mais ⌄, recolher, total do filtro', () => {
    expect(ABAS.map((a) => a.rotulo)).toEqual(['Todas', 'Vencidas', 'Hoje', 'A vencer', 'Pagas no mês'])
    // v2 (16/12, lei docs/cap-referencia-v2.html C1–C9): a mesma faixa, na pele da família
    for (const [k, n] of [['VENCIDA', 44], ['VENCE_HOJE', 31], ['A_PAGAR', 72]] as const) expect(mesa).toContain(`data-conta-da-aba="${k}">${n}</span>`)
    expect(mesa).toContain('data-testid="filter-q"')
    expect(mesa).toContain('01/11 → 30/11')
    expect(mesa, 'o período (os atalhos hoje · 7 dias · mês moram no popover)').toContain('data-periodo')
    expect(mesa).toContain('pendentes')
    expect(mesa).toContain('data-mais-filtros')
    expect(mesa).toContain('data-recolher-grupos')
    expect(mesa.replace(/<[^>]+>/g, '')).toContain('AS CONTAS · 147 · R$ 184.971,84')
    expect(mesa).not.toContain('+ Nova') // ⛔ a duplicata morreu (a função vive no "+ Nova conta")
  })
  it('R98 — "⚠ sem banco" UMA vez por linha (por viewport); o valor nunca quebra (nowrap); vencimento 15px + atraso em pílula', () => {
    for (const a of AMOSTRAS) {
      const t = telao(renderLinha(a))
      // v2 (16/12, R196 ③): ZERO aviso na linha — o "⚠ sem banco" morreu (conta de saída vazia é "—")
      expect((t.replace(/<[^>]+>/g, ' ').match(/⚠ sem banco/g) ?? []).length, a.id).toBe(0)
      // v2 (R198 ③): o valor é um bloco só (sem sinal, sem espaço) — não quebra
      expect(t, a.id).toMatch(/data-valor-da-linha="true">[^<\s]+</)
    }
    expect(LINHA_RENDER, 'a conta de saída vazia é "—"').toContain('data-conta-saida="vazia">—')
    expect(LINHA_RENDER, 'o vencimento em cima, o atraso embaixo (R198 ④)').toMatch(/data-vence="true"><b>/)
    // ⛔ o relógio nunca decide (10/12): o "12 dias" cravado ficou vermelho em 01/12 (a linha mede contra o dia REAL);
    // a prova é que a pílula diz o atraso que a LIB calcula no mesmo instante
    expect(LINHA_RENDER).toMatch(new RegExp(`data-vence="true"><b>[^<]+</b><small>${linhaDaLei(AMOSTRAS[0]).atrasoDias} dias</small>`))
  })
  it('R98 — o favorecido NÃO se repete na descrição (CASPER/CASPER → só o chip da nota)', () => {
    const l = linhaDaLei(AMOSTRAS[1], AGORA)
    expect(l.descricao).toBeNull()
    const t = telao(renderLinha(AMOSTRAS[1]))
    // o TEXTO visível (aria-label de lupa/seleção não é tela)
    expect((t.replace(/<[^>]+>/g, ' ').match(/CASPER ALIMENTOS/g) ?? []).length).toBe(1)
    expect(t).toContain('NF 48112') // v2 (R196 ②): a nota é "NF nnn" UMA vez, sem selo
    expect(linhaDaLei({ ...AMOSTRAS[1], description: 'CEEE EQUATORIAL — energia', supplier: { razaoSocial: 'CEEE EQUATORIAL', nomeFantasia: null } }, AGORA).descricao).toBe('energia')
  })
  it('R98 — PAGA mostra pagamento e a conta de saída de verdade (cofre ✓); paga SEM conta ganha o botão âmbar "declarar"', () => {
    const cofre = telao(renderLinha(AMOSTRAS[3]))
    expect(cofre).toContain('caixa loja/cofre ✓')
    // v2 (R198 ④): a data do pagamento mora no VENCE ("pago 28/11"); a célula PAGAMENTO é o meio (paga no cofre = dinheiro ✓)
    expect(cofre).toContain('pago 28/11')
    expect(cofre).toMatch(/data-pagamento="true"><span data-meio-da-linha="true"><span class="pm din"/)
    const torta = telao(renderLinha(AMOSTRAS[2]))
    expect(torta).toContain('data-declarar-conta="a3"')
    expect(torta).toContain('declarar conta') // v2 (R198 ⑤): "declarar conta" na própria célula
    expect(cofre).not.toContain('data-declarar-conta')
  })
})

// ⛔ v1.3 — 'o hero e as peças renderizadas' migrou pro guard `cap-v1-3-bate-com-a-lei` (os 4 cartões da
// mesa viva, o radar de 14 dias, a tríade R156 e o banner/VARRER R157).

describe('a tela no USO (sem comentário)', () => {
  const PAGINA = ler('app/(dashboard)/contas-a-pagar/page.tsx')
  const LISTA = ler('components/contas-pagar/lei/ListaDaLei.tsx')
  const MESA = ler('components/contas-pagar/lei/FiltroDaMesa.tsx')
  const BARRA = ler('components/contas-pagar/BulkActionsBar.tsx')
  const TOPO = ler('components/contas-pagar/v2/Topo.tsx')
  it('⭐ R95 — o topo de hoje atravessa: removidas · exportar CSV · imprimir · importar Excel · nova (+ folha em lote + recorrente)', () => {
    // v2 (16/12): o topo mora em `v2/Topo.tsx`, montado SEMPRE pela página
    expect(PAGINA).toMatch(/<TopoDasContas\b/)
    expect(TOPO).toContain('href="/contas-a-pagar/removidas"')
    expect(TOPO).toMatch(/<ExportButton\b/)
    expect(TOPO).toContain('window.print()')
    expect(TOPO).toContain('/contas-pagar/import')
    expect(TOPO).toContain('data-testid="nova-avulsa"')
    expect(TOPO).toContain('data-testid="nova-folha"')
    expect(TOPO).toContain('data-testid="nova-recorrente"')
  })
  it('⭐ R95/R96 — filtros NA MESA da tabela (abas · busca · período · status · visões salvas + custom · recolher · total), os diálogos de hoje', () => {
    expect(PAGINA).toMatch(/<FiltroDaMesa\b[\s\S]*?visoes=\{savedViewsApi\.views\}[\s\S]*?onNovaVisao=\{[\s\S]*?onRecolher=\{recolherOuAbrir\}[\s\S]*?total=\{totalDoFiltro \?\? totalDosCartoes\}/)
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
    expect(BARRA).toContain('marcar pagas<i className="x3">entra no DRE</i>') // v2 (R204 ①)
    for (const t of ['bulk-mark-paid', 'bulk-delete', 'bulk-clear', 'regua-do-caixa', 'bulk-declarar-conta', 'bulk-mudar-categoria', 'bulk-exportar']) expect(BARRA, t).toContain(`data-testid="${t}"`)
    expect(PAGINA).toMatch(/leiV3=\{\{ onDeclararConta:/)
  })
  it('⭐ herdado dos cartões do tempo (agora nos CARTÕES da mesa viva): o cartão É o filtro, rótulo do servidor, VENCE HOJE no total, PAGAS por último com a tríade', () => {
    // v2 (16/12): os cartões moram em `v2/Topo.tsx` (CartoesDasContas)
    const MV = TOPO
    expect(MV).toContain("medidas[e] ?? { contagem: 0, total: 0, rotulo: '' }")
    expect(MV).toContain('onEscolherEscopo(escopoAtivo === e ? undefined : e)')
    expect(MV.indexOf('data-testid="cartao-pagas"')).toBeGreaterThan(MV.indexOf('data-testid="cartao-escopo-A_PAGAR"'))
    expect(PAGINA).toContain('const totalEmAberto = kpis.totalVenceHoje + kpis.totalPendente + kpis.totalVencido')
    expect(PAGINA).toContain('const triade = { conciliadas: kpis.countPagasConciliadas, noCaixa: kpis.countPagasNoCaixa, aguardando: kpis.countPagasAguardando }')
    expect(PAGINA).toContain('rotulo: `PAGAS · ${mesCurto.toUpperCase()}`') // v2: "PAGAS · DEZ"
    expect(PAGINA).not.toContain('StickyFooter')
  })
  it('⭐ a tela nova monta as peças da lei (v1.3): cartões, radar, quando vence, varrer, de outras telas, por fornecedor, recorrência/folha, histórico', () => {
    // v2 (16/12, R197): as peças da lei v2 — o radar, as semanas e os meios moram no PAINEL; o banner virou a pílula
    // do varrer (dentro da mesa); o PainelDoDia morreu (R197 ④)
    for (const c of ['TopoDasContas', 'CartoesDasContas', 'PainelDasContas', 'VarrerNaMesa', 'PorFornecedor', 'OMesQueSeRepete', 'FolhaEmLote', 'HistoricoDaConta', 'PonteDoFluxo']) expect(PAGINA, c).toMatch(new RegExp(`<${c}\\b`))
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
      expect(ler('components/contas-pagar/lei/MesaViva.tsx'), f).not.toContain(f)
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
