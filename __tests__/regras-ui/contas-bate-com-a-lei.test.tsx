/**
 * ⭐⭐⭐ CONTAS A PAGAR BATE COM A LEI v3 (`docs/contas-referencia.html`, aprovada 30/11 00h48).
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
import { PELE_CONTAS, CARTOES_DO_HERO, HERO_FUNDO, RADAR, FAIXA_DO_GRUPO, CHIP_DE_ORIGEM, BARRA_DA_SELECAO, PECAS } from '@/lib/contas-pagar/pele-das-contas'
import { HeroDasContas } from '@/components/contas-pagar/lei/HeroDasContas'
import { BannerSemCategoria } from '@/components/contas-pagar/lei/PecasDaLei'

const RAIZ = join(__dirname, '..', '..')
const LEI = readFileSync(join(RAIZ, 'docs/contas-referencia.html'), 'utf8')
const SCRIPT = LEI.slice(LEI.lastIndexOf('<script>') + 8, LEI.lastIndexOf('</script>'))
const STYLE = LEI.slice(LEI.indexOf('<style>'), LEI.indexOf('</style>')).replace(/\s+/g, '')
const semComentario = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
const ler = (p: string) => semComentario(readFileSync(join(RAIZ, p), 'utf8'))

function rodarALei(sobrescreve?: (ctx: Record<string, unknown>) => void): string {
  const saida: string[] = []
  const ctx: Record<string, unknown> = { console: { log: (x: string) => saida.push(String(x)) } }
  vm.createContext(ctx)
  vm.runInContext(SCRIPT, ctx)
  if (!sobrescreve) return saida.join('\n')
  sobrescreve(ctx)
  return vm.runInContext('rodaPinos()', ctx) as string
}

const MOTIVO: Record<string, 'JUROS' | 'MULTA' | 'DESCONTO'> = { juros: 'JUROS', multa: 'MULTA', 'juros+multa': 'JUROS', desconto: 'DESCONTO' }

describe('a lei é a aprovada e roda', () => {
  it('título exato + o script da lei passa os 27 pinos dela em node', () => {
    expect(LEI).toContain('<title>CONTAS A PAGAR (financeiro) — referência v3 APROVADA</title>')
    expect(rodarALei()).toMatch(/PINOS OK — 27\/27$/)
  })
})

describe('⭐ os 27 pinos da lei contra a LIB REAL', () => {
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
    })
    expect(r).toMatch(/PINOS OK — 27\/27$/)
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
    expect(STYLE).toContain(`background:${RADAR.barra}`)
    expect(STYLE).toContain(`.rday.hoje.rbar{background:${RADAR.hoje};box-shadow:${RADAR.hojeSombra.replace(/\s+/g, '')}}`)
    expect(STYLE).toContain('.ghead.g-ros{background:var(--rosbg)}')
    expect(FAIXA_DO_GRUPO.VENCIDA.fundo).toBe(PELE_CONTAS.rosbg)
    expect(FAIXA_DO_GRUPO.VENCE_HOJE.fundo).toBe(PELE_CONTAS.ambbg)
    expect(FAIXA_DO_GRUPO.A_PAGAR.fundo).toBe(PELE_CONTAS.indbg)
    expect(STYLE).toContain(`.c-emp{background:var(--roxbg);color:${CHIP_DE_ORIGEM.EMPRESTIMO.tinta}}`)
    expect(STYLE).toContain(`.c-fat{background:${CHIP_DE_ORIGEM.FATURA.fundo};color:${CHIP_DE_ORIGEM.FATURA.tinta}}`)
    expect(STYLE).toContain(`.lfoot{display:flex;align-items:center;gap:14px;background:var(--ink)`)
    expect(BARRA_DA_SELECAO.fundo).toBe(PELE_CONTAS.ink)
    expect(STYLE).toContain(`.lbtn.go{background:${BARRA_DA_SELECAO.go};color:${BARRA_DA_SELECAO.goTinta}}`)
    expect(STYLE).toContain(`.orow{display:grid;grid-template-columns:92px80px1fr95px165px140px110px148px;gap:11px;align-items:center;padding:10px12px;border-radius:12px;background:${PECAS.outrasLinha}}`)
    expect(STYLE).toContain(`.ligar{font-size:11.5px;font-weight:800;color:#fff;background:${PECAS.ligar}`)
    expect(STYLE).toContain(`.folha{margin-top:14px;background:${PECAS.folhaFundo}`)
    expect(STYLE).toContain(`.hist.hdot{display:inline-block;width:7px;height:7px;border-radius:50%;background:${PECAS.hdot}`)
    expect(STYLE).toContain(`.abtn.prim{background:${PECAS.novaConta}`)
    expect(STYLE).toContain(`.scat.si{width:26px;height:26px;border-radius:50%;background:${PECAS.banner}`)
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
  const TABELA = ler('components/contas-pagar/PayableTable.tsx')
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
  it('⭐ R95 — filtros, visões salvas, status, período, busca, paginação, os diálogos de hoje', () => {
    expect(PAGINA).toMatch(/<PayableFilters\b/)
    expect(PAGINA).toContain('const SHOW_SAVED_VIEWS_TABS_IN_CONTAS_PAGAR = true')
    for (const c of ['EfetivarDialog', 'EditarContaDialog', 'MarcarPagaDialog', 'MarkPaidBulkDialog', 'ConfirmDialog', 'BulkActionsBar', 'NewViewModal', 'RenameViewDialog']) expect(PAGINA, c).toMatch(new RegExp(`<${c}\\b`))
    expect(PAGINA).toContain('onDuplicate={handleDuplicate}')
    expect(PAGINA).toContain('onMarkUnpaid={handleMarkUnpaid}')
  })
  it('⭐ R95 — o menu da linha: as 6 de hoje + histórico + agendar repetição (8); lupa; colunas ordenáveis + conta de saída', () => {
    for (const t of ['row-action-edit', 'row-action-mark-paid', 'row-action-procurar-extrato', 'row-action-efetivar', 'row-action-historico', 'row-action-agendar', 'row-action-duplicate', 'row-action-delete']) expect(TABELA, t).toContain(`data-testid="${t}"`)
    expect(TABELA).toContain('row-procurar-extrato-')
    expect(TABELA).toContain("id: 'contaSaida'")
    expect(TABELA).toContain('data-recolher={secao.escopo}')
    expect(PAGINA).toMatch(/<PayableTable[\s\S]*?\bleiV3\b[\s\S]*?onHistorico=\{[\s\S]*?onAgendarRepeticao=\{/)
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
    for (const f of ['PAGAR TEM UM EFEITO SÓ', 'A PONTE 110', 'R95: NADA DE HOJE SE PERDE', 'REFERÊNCIA V3']) {
      expect(PAGINA, f).not.toContain(f)
      expect(ler('components/contas-pagar/lei/HeroDasContas.tsx'), f).not.toContain(f)
      expect(ler('components/contas-pagar/lei/PecasDaLei.tsx'), f).not.toContain(f)
    }
  })
  it('⭐ a tela antiga vive em /contas-a-pagar/antiga (até 07/12) com o link pra nova', () => {
    expect(existsSync(join(RAIZ, 'app/(dashboard)/contas-a-pagar/antiga/page.tsx'))).toBe(true)
    expect(ler('app/(dashboard)/contas-a-pagar/antiga/page.tsx')).toContain('data-ir-pra-nova')
  })
  it('⛔ S24 — sem max-w próprio na página nova', () => {
    expect(PAGINA).not.toMatch(/className="[^"]*\bmax-w-\[(1[0-9]{3})px\]/)
  })
})
