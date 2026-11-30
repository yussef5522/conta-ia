/**
 * ⭐⭐⭐ A MESA BATE COM A LEI — `docs/conciliacao-referencia.html` (v2 APROVADA, 29/11/2026).
 *
 *   1. o título EXATO da lei e o script dela passando os pinos em node;
 *   2. os 19 PINOS rodando contra a LIB REAL: as funções da referência são TROCADAS pelas da lib
 *      (`regua-da-mesa`, `pareador-de-lei`) e os pinos dela rodam por cima — a lei julga o código;
 *   3. a pele (R84) por VALOR: cada token da mesa está no `:root`/<style> da lei;
 *   4. a linha da mesa renderizada: banco | OK | sistema, o ⇄ do par, o "QUE CONTA É ESSA?" com as
 *      três respostas inline, nenhum <a href> (R75/R81);
 *   5. a mesa no USO (arquivo sem comentário): as portas de hoje (R87), o lote, o turbo, o teclado,
 *      o celular com turbo padrão, a rota antiga viva, S24.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import vm from 'node:vm'
import { renderToStaticMarkup } from 'react-dom/server'
import * as M from '@/lib/conciliacao/regua-da-mesa'
import { PELE, ACABAMENTO } from '@/lib/conciliacao/pele-da-mesa'
import type { LinhaDoPar } from '@/lib/transfers/pareador-de-lei'
import { LinhaDaMesa, type ApoioDaMesa, type LinhaDaCaixaDTO } from '@/components/conciliacao/mesa/linha-da-mesa'

const RAIZ = join(__dirname, '..', '..')
const LEI = readFileSync(join(RAIZ, 'docs/conciliacao-referencia.html'), 'utf8')
const SCRIPT = LEI.slice(LEI.lastIndexOf('<script>') + 8, LEI.lastIndexOf('</script>'))
const STYLE = LEI.slice(LEI.indexOf('<style>'), LEI.indexOf('</style>'))
const semComentario = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
const ler = (p: string) => semComentario(readFileSync(join(RAIZ, p), 'utf8'))

/** o trecho da lei entre dois marcadores (as CONSTANTES e os PINOS — nunca as funções dela) */
const trecho = (de: string, ate: string) => SCRIPT.slice(SCRIPT.indexOf(de), SCRIPT.indexOf(ate))

/** ⭐ os adaptadores: a forma da lei → a forma da lib (a decisão é SEMPRE da lib) */
const diaDoIdx = (i: number) => `2026-11-${String(i).padStart(2, '0')}`
const paraLib = (l: { conta: string; contaDaCasa: boolean; dir: string; v: number; diaIdx: number; data?: number; importadaEm?: number }): LinhaDoPar => ({
  id: `${l.conta}:${l.dir}:${l.v}:${l.diaIdx}`, bankAccountId: l.conta, contaDaCasa: l.contaDaCasa,
  type: l.dir === 'S' ? 'DEBIT' : 'CREDIT', amount: l.v, dia: diaDoIdx(l.diaIdx), description: '',
  chegouEm: l.importadaEm != null ? diaDoIdx(l.importadaEm) : undefined,
})
function pinosContraALib() {
  const ctx: Record<string, unknown> = {
    fmt: M.fmt, r2: M.r2,
    parDeLei: (a: never, b: never) => M.parDeLei(paraLib(a), paraLib(b)),
    chegouDepois: (l: { data: number; importadaEm: number }) => M.chegouDepois({ dia: diaDoIdx(l.data), chegouEm: diaDoIdx(l.importadaEm) }),
    retroativo: (nova: never, antigas: never[]) => {
      const achada = M.retroativo(paraLib(nova), antigas.map(paraLib))
      return achada ? antigas[antigas.map(paraLib).findIndex((x) => x.id === achada.id)] : null
    },
    linhaMesa: M.linhaMesa, turboProximo: M.turboProximo, tempoRestante: M.tempoRestante, somaFecha: M.somaFecha,
    TECLAS: M.TECLAS, gesto: M.gesto, desfazer: M.desfazer, confirmarLote: M.confirmarLote, ofereceRegra: M.ofereceRegra,
    ACAO_TRANSFERENCIA: M.ACAO_TRANSFERENCIA,
  }
  vm.createContext(ctx)
  const constantes = [
    trecho('const SAIDA2500=', 'const ENTRADA2500='), trecho('const ENTRADA2500=', '/* R82'),
    trecho('const MESA=[', '/* ══════════ PINOS'), trecho('const PINOS=[', '/* ══════════ RENDER'),
  ].join('\n')
  vm.runInContext(`${constantes}\n;globalThis.__lei={PINOS,rodaPinos,MESA,CAIXA}`, ctx)
  return (ctx as { __lei: { PINOS: [string, () => boolean][]; rodaPinos: () => string } }).__lei
}

describe('a lei é a aprovada e roda', () => {
  it('título exato + o script da lei passa os pinos dela em node', () => {
    expect(LEI).toContain('<title>CONCILIAÇÃO (financeiro) — referência v2 APROVADA</title>')
    const ctx: Record<string, unknown> = { console: { log: () => {} } }
    vm.createContext(ctx)
    vm.runInContext(`${SCRIPT}\n;globalThis.__r=rodaPinos()`, ctx)
    expect(ctx.__r).toBe('PINOS OK')
  })
})

describe('⭐ os 19 pinos da lei contra a LIB REAL', () => {
  const L = pinosContraALib()
  it('são 19, e TODOS passam com as funções da lib no lugar das da lei', () => {
    expect(L.PINOS).toHaveLength(19)
    const falhos = L.PINOS.filter(([, fn]) => { try { return !fn() } catch { return true } }).map(([n]) => n)
    expect(falhos).toEqual([])
  })
  it('P17 (lib) — categoria: as frequentes do tipo primeiro, e a busca completa sempre existe', () => {
    const cats = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }]
    const o = M.opcoesDaCategoria(cats, ['c', 'x', 'a'])
    expect(o.frequentes.map((c) => c.id)).toEqual(['c', 'a'])
    expect(o.temBusca).toBe(true)
  })
  it('P18 (lib) — a busca acha em TODAS as abertas: sem teto, por nome/valor/vencimento; zero explica e oferece avulsa', () => {
    const abertas = Array.from({ length: 147 }, (_, i) => ({ descricao: `NF ${i}`, fornecedor: i === 77 ? 'MARCIO R.' : 'X', valor: 100 + i, vencimento: '2026-12-10' }))
    expect(M.buscarAbertas(abertas, '')).toHaveLength(147)
    expect(M.buscarAbertas(abertas, 'marcio')).toHaveLength(1)
    expect(M.buscarAbertas(abertas, '177,00')).toHaveLength(1)
    expect(M.buscarAbertas(abertas, '10/12')).toHaveLength(147)
    expect(M.porqueZero('zzz', 147)).toMatch(/147.*avulsa/)
  })
})

describe('R84 — a pele por VALOR', () => {
  it('cada token de cor da mesa está no :root da lei', () => {
    for (const [k, v] of Object.entries(PELE)) {
      if (k === 'sh' || k === 'shc') { expect(STYLE).toContain(v); continue }
      expect(STYLE, k).toContain(v)
    }
  })
  it('os acabamentos (OK verde, OK roxo, selos, bancos) são os da lei', () => {
    for (const v of [ACABAMENTO.okGo, ACABAMENTO.okRox, ACABAMENTO.barraFeitas, ACABAMENTO.btnLote, ...Object.values(ACABAMENTO.banco_)]) expect(STYLE).toContain(v)
    for (const s of [ACABAMENTO.ev, ACABAMENTO.evAmb, ACABAMENTO.evRox, ACABAMENTO.evRos]) { expect(STYLE).toContain(s.bg); expect(STYLE).toContain(s.cor) }
  })
})

const apoio = (linhas: LinhaDaCaixaDTO[]): ApoioDaMesa => ({
  empresaId: 'e1', categorias: [{ id: 'c1', name: 'MP Bebidas', type: 'EXPENSE', dreGroup: 'CUSTO_PRODUTO_VENDIDO' }],
  frequentes: { EXPENSE: ['c1'], INCOME: [] }, abertas: [], cartoes: [], contratos: [], investimentos: [],
  linhasPorId: new Map(linhas.map((l) => [l.id, l])),
})
const base = (x: Partial<LinhaDaCaixaDTO>): LinhaDaCaixaDTO => ({ id: 'l1', tipo: 'DEBIT', valor: 2500, data: '2026-11-27', descricao: 'PIX - CACULA MIX', conta: 'banrisul', sentido: 'SAIDA', estacao: 'CAIXA', palpite: null, categoriaDaConta: null, caso: null, ...x })
const render = (l: LinhaDaCaixaDTO, extra: Partial<Parameters<typeof LinhaDaMesa>[0]> = {}, outras: LinhaDaCaixaDTO[] = []) =>
  renderToStaticMarkup(<LinhaDaMesa l={l} apoio={apoio([l, ...outras])} par={null} desconhecido={false} ativa={false} ocupado={false} erro={null} pedeCategoria={false} onExecutar={() => {}} onFocar={() => {}} trocaPedida={null} {...extra} />)

describe('R82 — a linha da mesa renderizada', () => {
  const credito = base({ id: 'l2', tipo: 'CREDIT', valor: 2500, descricao: 'CRED PIX QR COD EST', conta: 'banco caixa', sentido: 'ENTRADA' })
  it('o par: banco | ⇄ roxo | "É o par — banco caixa" com as evidências e o retroativo', () => {
    const h = render(base({}), { par: { debitoId: 'l1', creditoId: 'l2', confianca: 0.85, evidencias: ['valor exato ✓', 'mesmo dia ✓', 'direções opostas ✓', 'duas contas tuas ✓'], retroativo: 'chegou 2 dias depois — retroativo ✓', camada1: false } }, [credito])
    expect(h).toContain('data-lado="banco"'); expect(h).toContain('data-lado="sistema"'); expect(h).toContain('O SISTEMA RESPONDE')
    expect(h).toContain('data-ok="rox"'); expect(h).toContain('⇄'); expect(h).toContain('É o par — banco caixa')
    for (const e of ['valor exato ✓', 'mesmo dia ✓', 'direções opostas ✓', 'duas contas tuas ✓', 'chegou 2 dias depois — retroativo ✓']) expect(h).toContain(e)
    expect(h).toContain('− R$ 2.500,00')
  })
  it('R70 — destino desconhecido grita com as 3 respostas INLINE (botões, nunca link)', () => {
    const h = render(base({ id: 'l3', tipo: 'CREDIT', valor: 6290.64, descricao: 'CREDITO TRANSFERENCIA CAIXA', sentido: 'ENTRADA' }), { desconhecido: true })
    expect(h).toContain('QUE CONTA É ESSA?')
    for (const o of ['cadastrar a conta…', 'é transferência minha', 'outra resposta…']) expect(h).toContain(`>${o}</button>`)
    expect(h).toContain('data-ok="off"')
  })
  it('palpite de confiança ALTA acende o OK verde; nenhum <a href> na linha (R75/R81)', () => {
    const h = render(base({ id: 'l4', valor: 120, tipo: 'CREDIT', sentido: 'ENTRADA', descricao: 'BANRICOMPRAS', palpite: { acao: 'CATEGORIA', familia: '⚙︎ REGRA APRENDIDA', titulo: 'Tarifas', detalhe: 'regra', diferenca: '✓ valor exato — fecha em R$ 0,00', botao: '', alvo: { categoryId: 'c9' }, confianca: 'ALTA', diferencaValor: 0 } }))
    expect(h).toContain('data-ok="go"')
    expect(h).not.toMatch(/<a\s[^>]*href/)
    expect(h).toContain('trocar resposta · 1–9')
  })
})

describe('a mesa no USO (sem comentário)', () => {
  const MESA = ler('components/conciliacao/mesa/mesa-de-dois-livros.tsx')
  const LINHA = ler('components/conciliacao/mesa/linha-da-mesa.tsx')
  const PAGINA = ler('app/(dashboard)/conciliacao/page.tsx')
  it('R87 — os gestos saem pelas portas de hoje (resolver, /parear, unpair, fila do fluxo) e o corpo pela régua única', () => {
    // ⭐ R88 (30/11) — a consequência traz o TIPO (a ponte abre o painel do sócio): mesma porta
    expect(MESA).toContain("tipoDeRetirada?: 'PRO_LABORE' | 'DISTRIBUICAO' | null } | null }>('/api/conciliacao/resolver', e.corpo)")
    expect(MESA).toContain('/conciliation/apply-active-transfers`')
    expect(MESA).toContain('/unpair`')
    expect(MESA).toContain('/fluxo-caixa/fila`')
    expect(LINHA).toMatch(/corpo: corpoDoGesto\(/)
    expect(LINHA).not.toMatch(/fetch\(|fetchComTimeout\(/) // a linha não grava por fora do container
  })
  it('R87 — a rota do OK valida pelo MESMO schema que a mesa, o lote e a prova usam', () => {
    const rota = ler('app/api/conciliacao/resolver/route.ts')
    expect(rota).toContain("import { schemaDoResolver } from '@/lib/conciliacao/schema-do-resolver'")
    expect(rota).toContain('const schema = schemaDoResolver')
    expect(rota).toContain('schema.safeParse(')
  })
  it('R77 — o lote manda só os IDS pro bulk-confirmar; R83 turbo com anel e ritmo; ZERAR A CAIXA', () => {
    expect(MESA).toContain("'/api/conciliacao/bulk-confirmar', { empresaId, prontos: prontos.map((l) => l.id) }")
    for (const t of ['ZERAR A CAIXA', 'modo turbo', 'confirmar {prontos.length} pronto', 'faltam {fila.length}', 'no teu ritmo', 'S pular', 'U desfazer o último', 'esc voltar pra mesa', 'O BANCO DIZ', 'O SISTEMA RESPONDE']) expect(MESA + LINHA).toContain(t)
    expect(MESA).toContain('tempoRestante(fila.length, ritmo?.porMinuto ?? 0)')
  })
  it('R78 — o teclado é a régua da lib, e R79 o desfazer está na faixa', () => {
    expect(MESA).toContain('acaoDaTecla(ev, digitando)')
    expect(MESA).toContain('desfazer · U')
    expect(MESA).toContain('rastro ✓')
  })
  it('R83 — no CELULAR o turbo é o padrão e a mesa é a segunda aba', () => {
    expect(MESA).toContain("window.matchMedia('(max-width: 767px)').matches")
    expect(MESA).toContain("if (ehCelular()) setModo('turbo')")
    expect(MESA).toContain("(['turbo', 'mesa'] as const)")
  })
  it('R87 — a tela antiga vive em /conciliacao/antiga com o link discreto de volta', () => {
    expect(existsSync(join(RAIZ, 'app/(dashboard)/conciliacao/antiga/page.tsx'))).toBe(true)
    expect(MESA).toContain('voltar pra tela antiga')
    expect(MESA).toContain('/conciliacao/antiga?empresaId=')
  })
  it('⛔ S24 — a página não tem max-w próprio', () => {
    expect(PAGINA).not.toMatch(/max-w-/)
    expect(MESA).not.toMatch(/max-w-\[(?!1040px\]|560px\])/) // só o palco do turbo (1040) e a barra (560), medidas da lei
  })
})
