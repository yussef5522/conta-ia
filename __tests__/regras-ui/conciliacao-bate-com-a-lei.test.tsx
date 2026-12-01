/**
 * ⭐⭐⭐ A MESA BATE COM A LEI — `docs/conciliacao-referencia.html` (v4 APROVADA, 30/11/2026 22h01:
 * R100 porta fechada até o clique · R101 sub-tela inline · R102 uma gramática só; v3 e v2 por baixo).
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
import { PELE, ACABAMENTO, VIDA, GRAMATICA, CASAMENTO, CONCILIADAS } from '@/lib/conciliacao/pele-da-mesa'
import { LinhaConciliada } from '@/components/conciliacao/mesa/vista-das-conciliadas'
import { LOTE_DAS_CONCILIADAS, FILTROS_DAS_CONCILIADAS, alvosDaTrocaDeCategoria, type ConciliadaDTO } from '@/lib/conciliacao/conciliadas'
import { SocioNaMesa } from '@/components/conciliacao/mesa/socio-na-mesa'
import { posicaoDoSocio, corpoDaRetirada, podeConfirmarRetirada, estadoInicial, type ContextoDaRetirada } from '@/lib/conciliacao/socio-na-mesa'
import { buildPontePayload } from '@/lib/bridges/build-ponte-payload'
import { KIND_INFO } from '@/lib/withdrawals/tipos-da-retirada'
import { quasePalpitesPorNome } from '@/lib/conciliacao/quase-palpite'
import type { ContaAberta } from '@/lib/conciliacao/mesa-extras'
import type { LinhaDoPar } from '@/lib/transfers/pareador-de-lei'
import { LinhaDaMesa, EtiquetaDeModo, type ApoioDaMesa, type LinhaDaCaixaDTO } from '@/components/conciliacao/mesa/linha-da-mesa'

const RAIZ = join(__dirname, '..', '..')
const LEI = readFileSync(join(RAIZ, 'docs/conciliacao-referencia.html'), 'utf8')
const SCRIPT = LEI.slice(LEI.lastIndexOf('<script>') + 8, LEI.lastIndexOf('</script>'))
const STYLE = LEI.slice(LEI.indexOf('<style>'), LEI.indexOf('</style>'))
/** o <style> da lei com cada `var(--x)` trocado pelo valor do :root (a pele guarda o valor resolvido) */
const ROOT = Object.fromEntries([...STYLE.slice(STYLE.indexOf(':root{'), STYLE.indexOf('}', STYLE.indexOf(':root{'))).matchAll(/--([\w]+):([^;]+);/g)].map((m) => [m[1], m[2].trim()]))
const RESOLVIDO = STYLE.replace(/var\(--([\w]+)\)/g, (_, k: string) => ROOT[k] ?? `var(--${k})`)
/** as declarações de UMA regra da lei (seletor exato) */
const regra = (sel: string) => { const i = STYLE.indexOf(`${sel}{`); if (i < 0) throw new Error(`a lei não tem ${sel}`); return STYLE.slice(i + sel.length + 1, STYLE.indexOf('}', i)) }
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
    expect(LEI).toContain('<title>CONCILIAÇÃO (financeiro) — referência v6 APROVADA</title>')
    const ctx: Record<string, unknown> = { console: { log: () => {} } }
    vm.createContext(ctx)
    vm.runInContext(`${SCRIPT}\n;globalThis.__r=rodaPinos()`, ctx)
    expect(ctx.__r).toBe('PINOS OK')
  })
})

describe('⭐ os 30 pinos da lei contra a LIB REAL', () => {
  const L = pinosContraALib()
  it('são 30, e TODOS passam com as funções da lib no lugar das da lei', () => {
    expect(L.PINOS).toHaveLength(30)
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
    expect(M.porqueZero('zzz', 147)).toMatch(/147.*nº da nota.*avulsa/)
  })
  it('⭐ R99 (lib) — a busca acha pelo Nº DA NOTA (a régua da R93): "51.340", "51340" e "nf 51340"', () => {
    const abertas = [{ descricao: 'OESA — NF 51340', fornecedor: 'OESA', valor: 713.9, vencimento: '2026-11-25', nota: '51340' }, { descricao: 'X', fornecedor: 'Y', valor: 1, vencimento: '2026-11-25', nota: '9' }]
    for (const q of ['51.340', '51340', 'nf 51340']) expect(M.buscarAbertas(abertas, q).map((a) => a.nota), q).toEqual(['51340'])
  })
})

/** a amostra da lei (OESA 700,47) traduzida pra forma da lib */
const ABERTAS_OESA: ContaAberta[] = [
  { id: 'oesa1', tipo: 'PAGAR', descricao: 'OESA COMERCIO E REPR. — NF 51340 (parcela 001)', fornecedor: 'OESA COMERCIO E REPR.', valor: 713.9, vencimento: '2026-11-25', origem: 'NF', categoria: null, nota: '51340' },
  { id: 'oesa2', tipo: 'PAGAR', descricao: 'OESA COMERCIO E REPR. — NF 51999', fornecedor: 'OESA COMERCIO E REPR.', valor: 1427.8, vencimento: '2026-12-09', origem: 'NF', categoria: null, nota: '51999' },
  // ⛔ o falso-amigo: a razão social genérica ("COMERCIO", "REPRESENTACOES") NÃO identifica ninguém
  { id: 'outro', tipo: 'PAGAR', descricao: 'VALONI COMERCIO E REPRESENTACOES', fornecedor: 'VALONI COMERCIO E REPRESENTACOES', valor: 700.47, vencimento: '2026-11-30', origem: 'MANUAL', categoria: null },
  // ⛔ o falso-amigo de 1ª palavra genérica: "COMERCIO" está na linha da OESA, mas não diz QUEM é
  { id: 'pires', tipo: 'PAGAR', descricao: 'COMERCIO DE BEBIDAS PIRES', fornecedor: 'COMERCIO DE BEBIDAS PIRES', valor: 700, vencimento: '2026-11-30', origem: 'MANUAL', categoria: null },
  { id: 'receber', tipo: 'RECEBER', descricao: 'OESA devolução', fornecedor: null, valor: 700.47, vencimento: '2026-11-30', origem: 'MANUAL', categoria: null },
]
const LINHA_OESA = { descricao: 'OESA COMERCIO E REPRESENTACOES S A - Pagamento', valor: 700.47, data: '2026-11-30', sentido: 'SAIDA' as const }

describe('⭐⭐ R99 — o quase-palpite POR NOME (lib), o caso OESA da lei', () => {
  it('acha as contas da OESA mesmo com valor e data diferentes; o porquê diz a diferença e manda pro quadro', () => {
    const q = quasePalpitesPorNome(LINHA_OESA, ABERTAS_OESA)
    expect(q.map((x) => x.contaId)).toEqual(['oesa1', 'oesa2'])
    expect(q[0].porque).toBe('nome bate · valor difere −13,43 → quadro da diferença')
    expect(q[0]).toMatchObject({ diferenca: -13.43, pedeQuadro: true, palavra: 'oesa' })
  })
  it('⛔ falso-amigo: mesmo valor EXATO, nome só de razão social → NÃO oferece; e a conta a RECEBER nunca aparece numa saída', () => {
    const q = quasePalpitesPorNome(LINHA_OESA, ABERTAS_OESA)
    expect(q.some((x) => ['outro', 'pires', 'receber'].includes(x.contaId))).toBe(false)
  })
  it('a entrada procura nas contas a RECEBER (o feminino da porta)', () => {
    const q = quasePalpitesPorNome({ ...LINHA_OESA, sentido: 'ENTRADA', descricao: 'TED OESA DEVOLUCAO' }, ABERTAS_OESA)
    expect(q.map((x) => x.contaId)).toEqual(['receber'])
    expect(q[0].porque).toBe('nome bate · valor exato')
  })
  it('até 3 ofertas, nunca mais', () => {
    const muitas = Array.from({ length: 6 }, (_, i) => ({ ...ABERTAS_OESA[0], id: `o${i}`, valor: 700 + i }))
    expect(quasePalpitesPorNome(LINHA_OESA, muitas)).toHaveLength(3)
  })
})

describe('⭐ R99 — a tecla "/" e o modo da resposta (lib)', () => {
  it('"/" busca CONTAS no sem-palpite e na entrada sem par; MESA com palpite, com par e na saída pra conta tua', () => {
    expect(M.alvoDaBarra({ palpite: false, par: false, desconhecido: false, sentido: 'SAIDA' })).toBe('CONTAS')
    expect(M.alvoDaBarra({ palpite: false, par: false, desconhecido: true, sentido: 'ENTRADA' })).toBe('CONTAS')
    expect(M.alvoDaBarra({ palpite: true, par: false, desconhecido: false, sentido: 'SAIDA' })).toBe('MESA')
    expect(M.alvoDaBarra({ palpite: false, par: true, desconhecido: false, sentido: 'SAIDA' })).toBe('MESA')
    expect(M.alvoDaBarra({ palpite: false, par: false, desconhecido: true, sentido: 'SAIDA' })).toBe('MESA')
  })
  it('as 9 ETIQUETAS são exatamente as da mesa da lei (texto e cor da classe) — v4 traz RETIRADA DE SÓCIO', () => {
    const L = pinosContraALib() as unknown as { MESA: { modo: string; mcls: string }[] }
    const daLei = new Map(L.MESA.map((l) => [l.modo, l.mcls.replace('m-', '')]))
    const daLib = new Map(Object.values(M.ETIQUETAS).map((e) => [e.texto, e.tom]))
    expect(daLib).toEqual(daLei)
    for (const [tom, c] of Object.entries(VIDA.modo)) {
      expect(regra(`.m-${tom}`), tom).toBe(`background:${c.fundo};box-shadow:${c.sombra}`)
    }
  })
  it('o modo de cada resposta da mesa da lei sai da régua (gesto → etiqueta)', () => {
    expect(M.modoDaResposta({ feita: true })).toBe('FEITA')
    expect(M.modoDaResposta({ par: true })).toBe('PAR')
    expect(M.modoDaResposta({ acao: 'CATEGORIA', familia: '⚙︎ REGRA APRENDIDA' })).toBe('REGRA_TUA')
    expect(M.modoDaResposta({ acao: 'CATEGORIA', familia: 'CATEGORIA HERDADA' })).toBe('CATEGORIA')
    expect(M.modoDaResposta({ acao: 'CASAR_PAGAR', contas: 1 })).toBe('CASAR_CONTA')
    expect(M.modoDaResposta({ alt: 'CASAR', contas: 2 })).toBe('SOMA_FECHA')
    expect(M.modoDaResposta({ acao: 'ESTORNO', ligaLinha: true })).toBe('LIGA_2_LINHAS')
    expect(M.modoDaResposta({})).toBe('RESPONDER')
  })
})

describe('R84 — a pele por VALOR', () => {
  it('cada token de cor da mesa está no :root da lei', () => {
    for (const [k, v] of Object.entries(PELE)) {
      if (k === 'sh' || k === 'shc') { expect(STYLE).toContain(v); continue }
      expect(STYLE, k).toContain(v)
    }
  })
  it('os acabamentos (OK farol, OK roxo, barra que brilha, turbo, faixa, selos, bancos com glow) são os da lei', () => {
    const A = ACABAMENTO
    for (const v of [A.okGo, A.okGoSombra, A.okGoTinta, A.okRox, A.okRoxSombra, A.barraFeitas, A.barraFeitasGlow, A.barraPares, A.barraParesGlow, A.trilho, A.trilhoInset,
      A.btnLote, A.btnTurboFundo, A.btnTurboSombra, A.faixaFundo, A.faixaBorda, A.faixaTinta, ...Object.values(A.banco_), ...Object.values(A.bancoGlow)]) expect(RESOLVIDO, v).toContain(v)
    for (const s of [A.ev, A.evAmb, A.evRox, A.evRos]) { expect(RESOLVIDO).toContain(`background:${s.bg};color:${s.cor}`) }
  })
  it('⭐ v3 VIDA — cartões que flutuam, sheen, feixe, teclas, caixas das portas: todo valor está no <style> da lei', () => {
    const valores = (o: unknown): string[] => typeof o === 'string' ? [o] : o && typeof o === 'object' ? Object.entries(o).filter(([k]) => k !== 'px').flatMap(([, v]) => valores(v)) : []
    for (const v of valores(VIDA)) expect(RESOLVIDO, v).toContain(v)
  })
  it('⭐ v4 GRAMÁTICA — rádio-lista, cabeçalho, voltar, placar, pendentes, pílulas, seletores e confirmar: todo valor está na lei', () => {
    const valores = (o: unknown): string[] => typeof o === 'string' ? [o] : o && typeof o === 'object' ? Object.entries(o).filter(([k]) => k !== 'px').flatMap(([, v]) => valores(v)) : []
    for (const v of valores(GRAMATICA)) expect(RESOLVIDO, v).toContain(v)
    expect(regra('.opt')).toContain(`border:1.5px solid ${GRAMATICA.opt.borda}`)
    expect(regra('.opt:hover')).toBe(`border-color:${GRAMATICA.opt.bordaFoco}`)
    expect(regra('.opt.mais')).toBe(`border-style:dashed;color:${GRAMATICA.opt.maisTinta}`)
    expect(regra('.tpill.on')).toBe(`background:${GRAMATICA.tpill.onFundo};color:#fff;box-shadow:${GRAMATICA.tpill.onSombra}`)
    expect(regra('.confirm-ret')).toContain(`background:${GRAMATICA.confirmar.fundo};color:${GRAMATICA.confirmar.tinta}`)
    const px = (sel: string, prop: string) => Number(regra(sel).match(new RegExp(`(?:^|;)${prop}:([\\d.]+)px`))?.[1])
    const P = GRAMATICA.px
    expect(px('.opt', 'font-size')).toBe(P.opt); expect(px('.opt b', 'font-size')).toBe(P.optValor); expect(px('.opt .rb', 'width')).toBe(P.bolinha)
    expect(px('.phead', 'font-size')).toBe(P.phead); expect(px('.voltar', 'font-size')).toBe(P.voltar)
    expect(px('.lista-contas', 'max-height')).toBe(P.listaMax); expect(P.listaMax).toBe(240)
    expect(px('.placar', 'font-size')).toBe(P.placar); expect(px('.placar b', 'font-size')).toBe(P.placarValor)
    expect(px('.pend', 'font-size')).toBe(P.pend); expect(px('.tpill', 'font-size')).toBe(P.tpill)
    expect(px('.selrow', 'font-size')).toBe(P.sel); expect(px('.confirm-ret', 'font-size')).toBe(P.confirmar)
  })
  it('⭐ v3 CLAREZA — as MEDIDAS da leitura são as da lei (px por regra, nunca "parecido")', () => {
    const px = (sel: string, prop: string) => Number(regra(sel).match(new RegExp(`(?:^|;)${prop}:([\\d.]+)px`))?.[1])
    const P = VIDA.px
    expect(px('.lado .vl', 'font-size')).toBe(P.valorDoBanco)
    expect(px('.palco .lado .vl', 'font-size')).toBe(P.valorNoPalco)
    expect(px('.phone .lado .vl', 'font-size')).toBe(P.valorNoCelular)
    expect(px('.lado .ds', 'font-size')).toBe(P.descricaoDoBanco)
    expect(px('.sist .alvo', 'font-size')).toBe(P.alvo)
    expect(px('.dinheiro', 'font-size')).toBe(P.dinheiro)
    expect(px('.sist .sub2', 'font-size')).toBe(P.sub)
    expect(px('.okc', 'width')).toBe(P.farol)
    expect(px('.palco .okc', 'width')).toBe(P.farolNoPalco)
    expect(px('.phone .okc', 'width')).toBe(P.farolNoCelular)
    expect(px('.livros .lt', 'font-size')).toBe(P.livros)
    expect(px('.teclas b', 'font-size')).toBe(P.tecla)
    expect(regra('.teclas')).toContain(`font-size:${P.teclas}px`)
    expect(px('.modo', 'font-size')).toBe(P.etiqueta)
    expect(px('.bq', 'height')).toBe(P.chip)
    expect(px('.bq', 'font-size')).toBe(P.chipTexto)
    expect(px('.meio .mk', 'font-size')).toBe(P.legenda)
  })
})

/** o texto VISÍVEL (sem tags) — o que o dono lê */
const visivel = (h: string) => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
const apoio = (linhas: LinhaDaCaixaDTO[]): ApoioDaMesa => ({
  empresaId: 'e1', categorias: [{ id: 'c1', name: 'MP Bebidas', type: 'EXPENSE', dreGroup: 'CUSTO_PRODUTO_VENDIDO' }],
  frequentes: { EXPENSE: ['c1'], INCOME: [] }, abertas: ABERTAS_OESA, cartoes: [], contratos: [], investimentos: [],
  linhasPorId: new Map(linhas.map((l) => [l.id, l])),
  // ⭐ os quase-palpites saem da LIB (a mesma que a rota da mesa roda)
  quase: Object.fromEntries(linhas.map((l) => [l.id, quasePalpitesPorNome({ descricao: l.descricao, valor: Math.abs(l.valor), data: l.data, sentido: l.sentido }, ABERTAS_OESA)])),
})
/** só o cartão da RESPOSTA (o que vem depois de data-lado="sistema") */
const cartaoDaResposta = (h: string) => h.slice(h.indexOf('data-lado="sistema"'))
const base = (x: Partial<LinhaDaCaixaDTO>): LinhaDaCaixaDTO => ({ id: 'l1', tipo: 'DEBIT', valor: 2500, data: '2026-11-27', descricao: 'PIX - CACULA MIX', conta: 'banrisul', sentido: 'SAIDA', estacao: 'CAIXA', palpite: null, categoriaDaConta: null, caso: null, ...x })
const render = (l: LinhaDaCaixaDTO, extra: Partial<Parameters<typeof LinhaDaMesa>[0]> = {}, outras: LinhaDaCaixaDTO[] = []) =>
  renderToStaticMarkup(<LinhaDaMesa l={l} apoio={apoio([l, ...outras])} par={null} desconhecido={false} ativa={false} ocupado={false} erro={null} pedeCategoria={false} onExecutar={() => {}} onFocar={() => {}} trocaPedida={null} {...extra} />)

describe('R82 — a linha da mesa renderizada', () => {
  const credito = base({ id: 'l2', tipo: 'CREDIT', valor: 2500, descricao: 'CRED PIX QR COD EST', conta: 'banco caixa', sentido: 'ENTRADA' })
  /** as opções da rádio-lista na ordem, com a espécie (opcao/mais) */
  const opcoes = (h: string) => [...h.matchAll(/data-opt="(opcao|mais)"[^>]*>.*?<span class="min-w-0">([^<]*)<\/span>/g)].map((m) => `${m[1]}:${m[2]}`)
  const PALPITE_CASAR = { acao: 'CASAR_PAGAR' as const, familia: '🧾 CASAR COM CONTA A PAGAR', titulo: 'Bortolazzo Bebidas', detalhe: 'nascida da NF', diferenca: '✓ valor exato — fecha em R$ 0,00', botao: '', alvo: { contaId: 'p1' }, confianca: 'ALTA' as const, diferencaValor: 0, alvoDetalhe: { descricao: 'BORTOLAZZO NF 1', valor: 5479.2, vencimento: '2026-11-30', fornecedor: 'Bortolazzo Bebidas' } }

  it('o par: banco | ⇄ roxo | "É o par — banco caixa" com as evidências; a etiqueta abre o cartão COM o ⌄', () => {
    const h = render(base({}), { par: { debitoId: 'l1', creditoId: 'l2', confianca: 0.85, evidencias: ['valor exato ✓', 'mesmo dia ✓', 'direções opostas ✓', 'duas contas tuas ✓'], retroativo: 'chegou 2 dias depois — retroativo ✓', camada1: false } }, [credito])
    expect(h).toContain('data-lado="banco"'); expect(h).toContain('data-lado="sistema"')
    expect(h).not.toContain('O SISTEMA RESPONDE')
    expect(cartaoDaResposta(h)).toMatch(/^[^>]*>\s*<div><button[^>]*data-modo="PAR"[^>]*data-etiqueta-troca[^>]*>PAR ⇄<i[^>]*>⌄<\/i><\/button>/)
    expect(h).toContain('data-ok="rox"'); expect(h).toContain('É o par — banco caixa')
    expect(h).toMatch(/data-dinheiro="true">R\$ 2\.500,00</)
    for (const e of ['valor exato ✓', 'mesmo dia ✓', 'direções opostas ✓', 'duas contas tuas ✓', 'chegou 2 dias depois — retroativo ✓']) expect(h).toContain(e)
    expect(h).toContain('− R$ 2.500,00')
  })
  it('⭐ R102 — a ENTRADA sem par: rádio-lista de 4 (a porta de receber primeiro, as 3 de hoje depois, MESMA espécie)', () => {
    const h = render(base({ id: 'l3', tipo: 'CREDIT', valor: 6290.64, descricao: 'CREDITO TRANSFERENCIA CAIXA', sentido: 'ENTRADA' }), { desconhecido: true })
    expect(h).toContain('QUE CONTA É ESSA?')
    expect(opcoes(h)).toEqual(['opcao:é conta a receber…', 'mais:cadastrar a conta…', 'mais:é transferência minha', 'mais:outra resposta…'])
    expect(h).toMatch(/data-busca-contas="true"[^>]*data-opt="opcao"/)
    expect(h).toContain('data-ok="off"'); expect(h).toContain('data-modo="RESPONDER"')
  })
  it('⛔ a SAÍDA pra conta tua (R70) NÃO ganha a porta de contas a receber: 3 opções', () => {
    const h = render(base({ id: 'l3s', descricao: 'TRANSFERENCIA ENVIADA CAIXA' }), { desconhecido: true })
    expect(opcoes(h)).toEqual(['mais:cadastrar a conta…', 'mais:é transferência minha', 'mais:outra resposta…'])
    expect(h).not.toContain('data-busca-contas')
  })
  it('⭐⭐ R100/R102 — a SAÍDA SEM PALPITE (OESA) nasce FECHADA: até 2 quase (valor + Δ) e as 2 portas como opções; zero prosa', () => {
    const h = render(base({ id: 'oesa', valor: 700.47, data: '2026-11-30', descricao: LINHA_OESA.descricao, conta: 'stone' }))
    expect(opcoes(h)).toEqual([
      'opcao:OESA COMERCIO E REPR. · venceu 25/11 · NF 51.340 ✓', 'opcao:OESA COMERCIO E REPR. · vence 09/12 · NF 51.999 ✓',
      'mais:outra conta a pagar…', 'mais:despesa direta (categoria)…',
    ])
    expect([...h.matchAll(/data-quase="([^"]+)"/g)].map((m) => m[1])).toEqual(['oesa1', 'oesa2'])
    expect([...h.matchAll(/data-delta="true">([^<]*)</g)].map((m) => m[1])).toEqual(['Δ −13,43', 'Δ −727,33'])
    expect(h).toMatch(/713,90<\/b>/)
    // ⛔ porta FECHADA: nenhuma caixa aberta, nenhuma lista, nenhuma categoria por padrão
    expect(h).not.toContain('data-porta='); expect(h).not.toContain('data-busca-abertas'); expect(h).not.toContain('MP Bebidas')
    // ⛔ zero prosa: o subtítulo-explicação e o "porquê" escrito morreram
    const v = visivel(h)
    for (const morto of ['sem palpite', 'o automático falhou', 'nome bate', 'quadro da diferença', 'trocar resposta']) expect(v, morto).not.toContain(morto)
    expect(h).toContain('data-ok="off"'); expect(h).toContain('data-modo="RESPONDER"')
    expect(h).toMatch(/data-dinheiro="true">R\$ 700,47</)
  })
  it('⭐ R102 — as portas são da MESMA espécie (linha-opção), tracejadas; e a lista mostra no máximo 2 quase-palpites', () => {
    const h = render(base({ id: 'oesa', valor: 700.47, data: '2026-11-30', descricao: LINHA_OESA.descricao }))
    const estilos = [...h.matchAll(/<button[^>]*data-opt="(opcao|mais)"[^>]*style="([^"]*)"/g)].map((m) => `${m[1]}|${/border:1\.5px (dashed|solid)/.exec(m[2])?.[1]}`)
    expect(estilos).toEqual(['opcao|solid', 'opcao|solid', 'mais|dashed', 'mais|dashed'])
    const tres = M.opcoesDoSemPalpite('SAIDA', [1, 2, 3].map((i) => ({ contaId: `q${i}`, texto: `q${i}`, valor: i, diferenca: i })))
    expect(tres.map((o) => o.chave)).toEqual(['q1', 'q2', 'outra-conta', 'direta'])
  })
  it('⭐ a ENTRADA sem palpite: as mesmas portas no feminino (outra conta a receber… · receita direta…)', () => {
    const h = render(base({ id: 'ent', tipo: 'CREDIT', sentido: 'ENTRADA', valor: 700.47, descricao: 'TED OESA DEVOLUCAO' }))
    expect(opcoes(h).slice(-2)).toEqual(['mais:outra conta a receber…', 'mais:receita direta (categoria)…'])
    expect([...h.matchAll(/data-quase="([^"]+)"/g)].map((m) => m[1])).toEqual(['receber'])
  })
  it('⭐ R100 — a porta ABERTA (tecla 1 = casar, o mesmo estado do clique em "outra conta…"): cabeçalho, ← voltar e a lista CONTIDA a 240px', () => {
    const h = render(base({ id: 'oesa', valor: 700.47, data: '2026-11-30', descricao: LINHA_OESA.descricao, conta: 'stone' }), { trocaPedida: 1 })
    expect(h).toMatch(/data-phead="true">CASAR COM CONTA A PAGAR<button[^>]*data-voltar="true">← voltar às duas portas<\/button>/)
    expect(h).toMatch(/style="max-height:240px"[^>]*data-lista-contas/)
    expect(h).toContain('placeholder="/ buscar nas 4 abertas — nome · valor · vencimento · nº da nota"')
    expect(h).not.toContain('data-radio-lista') // a lista fechada saiu: a porta aberta ocupa o lugar
    expect(h).toContain('data-modo="CASAR_CONTA"')
  })
  it('⭐ R100 — o PALPITE de conta (Bortolazzo) é ENXUTO: etiqueta ⌄ + alvo + valor · sub · selos; nenhuma caixa aberta', () => {
    const h = render(base({ id: 'bort', valor: 5479.2, descricao: 'BOLETO BORTOLAZZO BEBIDAS', categoriaDaConta: 'MP Bebidas', palpite: PALPITE_CASAR }))
    expect(h).toContain('Bortolazzo Bebidas'); expect(h).toMatch(/data-dinheiro="true">R\$ 5\.479,20</)
    expect(h).toContain('valor exato ✓'); expect(h).toContain('data-etiqueta-troca')
    expect(h).not.toContain('data-porta='); expect(h).not.toContain('data-opt=')
    for (const morto of ['NÃO É ESSA', 'DESPESA DIRETA', 'trocar resposta']) expect(visivel(h), morto).not.toContain(morto)
    expect(h).toContain('data-ok="go"')
  })
  it('palpite de confiança ALTA acende o OK verde; nenhum <a href> na linha (R75/R81); a troca mora no ⌄, nunca em texto', () => {
    const h = render(base({ id: 'l4', valor: 120, tipo: 'CREDIT', sentido: 'ENTRADA', descricao: 'BANRICOMPRAS', palpite: { acao: 'CATEGORIA', familia: '⚙︎ REGRA APRENDIDA', titulo: 'Tarifas', detalhe: 'regra', diferenca: '✓ valor exato — fecha em R$ 0,00', botao: '', alvo: { categoryId: 'c9' }, confianca: 'ALTA', diferencaValor: 0 } }))
    expect(h).toContain('data-ok="go"')
    expect(h).not.toMatch(/<a\s[^>]*href/)
    expect(visivel(h)).not.toContain('trocar resposta')
    expect(h).toMatch(/data-modo="REGRA_TUA"[^>]*data-etiqueta-troca/)
  })
  it('⛔ R102 — zero emoji nos controles da linha (todos os estados)', () => {
    const estados = [
      render(base({ id: 'oesa', valor: 700.47, data: '2026-11-30', descricao: LINHA_OESA.descricao })),
      render(base({ id: 'l3', tipo: 'CREDIT', sentido: 'ENTRADA', descricao: 'CREDITO TRANSFERENCIA CAIXA' }), { desconhecido: true }),
      render(base({ id: 'bort', valor: 5479.2, palpite: PALPITE_CASAR, categoriaDaConta: 'x' })),
      ...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => render(base({ id: `t${n}`, valor: 700.47, descricao: LINHA_OESA.descricao }), { trocaPedida: n })),
    ]
    for (const h of estados) expect(visivel(h).match(/\p{Extended_Pictographic}/gu) ?? []).toEqual([])
  })
  it('⭐ as 9 etiquetas renderizam com o texto e a cor da lei; com troca, o ⌄ vem junto', () => {
    for (const [modo, e] of Object.entries(M.ETIQUETAS)) {
      const h = renderToStaticMarkup(<EtiquetaDeModo modo={modo as M.ModoDaResposta} />)
      expect(h, modo).toContain(`>${e.texto}</span>`)
      expect(h, modo).toContain(`background:${VIDA.modo[e.tom].fundo}`)
    }
    expect(renderToStaticMarkup(<EtiquetaDeModo modo="CASAR_CONTA" onTrocar={() => {}} />)).toMatch(/<button[^>]*>CASAR CONTA<i[^>]*>⌄<\/i><\/button>/)
  })
})

/** o contexto da RGE SUL da lei (placar, pendentes, sócio, perfil PF com conta) */
const CTX_RGE: ContextoDaRetirada = {
  socios: [{ id: 's1', nome: 'yussef', papel: 'SOCIO' }],
  profiles: [{ id: 'pf1', name: 'yussef', accounts: [{ id: 'cpf1', name: 'nubank', bankName: 'Nubank' }], expenseCategories: [{ id: 'g1', name: 'Escola' }] }],
  lucroContext: { desde: '2026-05', lucroApurado: 1124299.01, distribuido: 299211.32, disponivel: 825087.69, negativo: false, naoClassificado: { count: 12, valor: 13216.1 } },
}
describe('⭐⭐ R101 — o painel do sócio na LINHA (lib + render)', () => {
  it('a pele compacta da lei: placar numa linha, pendentes com "resolver →", 5 tipos com o selo DRE, sócio · perfil · conta · "já gastei" · confirmar', () => {
    const h = renderToStaticMarkup(<SocioNaMesa empresaId="e1" linhaId="rge" contexto={CTX_RGE} tipoInicial="DISTRIBUICAO" onConfirmado={() => {}} onPular={() => {}} />)
    const v = visivel(h)
    for (const t of ['apurado R$ 1.124.299,01', 'já distribuído R$ 299.211,32', 'disponível R$ 825.087,69', 'desde 05/2026', '12 retiradas não classificadas · R$ 13.216,10', 'resolver →', 'já gastei esse dinheiro', 'confirmar retirada']) expect(v, t).toContain(t)
    const tipos = [...h.matchAll(/data-tipo="([A-Z_]+)" aria-pressed="(true|false)"[^>]*>([^<]*)</g)].map((m) => `${m[2] === 'true' ? '●' : '○'} ${m[3]}`)
    expect(tipos).toEqual(['○ Pró-labore · AFETA DRE', '● Distribuição de Lucros ✓ · NÃO AFETA DRE', '○ Reembolso · AFETA DRE', '○ Adiantamento · NÃO AFETA DRE', '○ Genérica · NÃO AFETA DRE'])
    for (const d of ['data-sel-socio', 'data-sel-perfil', 'data-sel-conta', 'data-ja-gastei', 'data-confirmar-retirada']) expect(h, d).toContain(d)
    expect(visivel(h).match(/\p{Extended_Pictographic}/gu) ?? []).toEqual([])
  })
  it('os tipos e o "afeta DRE" são os MESMOS do painel antigo (uma fonte só)', () => {
    expect(Object.keys(KIND_INFO)).toEqual(['PRO_LABORE', 'DISTRIBUICAO', 'REEMBOLSO', 'ADIANTAMENTO', 'RETIRADA_SOCIOS'])
    expect(Object.values(KIND_INFO).map((k) => k.affectsDre)).toEqual([true, false, true, false, false])
  })
  it('⛔ a porta é a de sempre: o corpo da mesa = `buildPontePayload` do painel antigo, campo a campo; a regra do confirmar é a mesma', () => {
    const e = { ...estadoInicial(CTX_RGE, 'DISTRIBUICAO'), socioId: 's1' }
    expect(e).toMatchObject({ profileId: 'pf1', accountId: 'cpf1' }) // perfil único → conta única (auto, igual)
    expect(podeConfirmarRetirada(e)).toBe(true)
    expect(podeConfirmarRetirada({ ...e, spendChecked: true })).toBe(false) // "já gastei" exige a categoria do gasto
    for (const x of [e, { ...e, spendChecked: true, spendCategoryId: 'g1' }]) {
      expect(corpoDaRetirada('e1', 'rge', x)).toEqual(buildPontePayload({ companyId: 'e1', pjTransactionId: 'rge', profileId: x.profileId, pfBankAccountId: x.accountId, kind: x.kind, socioPFId: x.socioId, spendChecked: x.spendChecked, spendCategoryId: x.spendCategoryId }))
    }
  })
  it('⭐ ONDE abre: logo depois da linha; se ela saiu da caixa, NO LUGAR dela; nunca no topo por padrão', () => {
    expect(posicaoDoSocio(['a', 'rge', 'c'], 'rge', 'c')).toBe(2)
    expect(posicaoDoSocio(['a', 'c', 'd'], 'rge', 'c')).toBe(1) // a RGE saiu da caixa: entra antes da "c", onde ela estava
    expect(posicaoDoSocio(['a', 'c'], 'rge', null)).toBe(2) // era a última: fica no fim
    expect(posicaoDoSocio(['b', 'c'], 'rge', 'b')).toBe(0) // era a primeira: topo é o LUGAR dela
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
  it('⛔ v4 — travas: a troca em TEXTO, o subtítulo-explicação e as caixas abertas por padrão NÃO voltam; o sócio NÃO teleporta pro topo', () => {
    expect(LINHA).not.toContain('trocar resposta')
    expect(LINHA).not.toContain('o automático falhou')
    expect(LINHA).not.toMatch(/NÃO É ESSA\? →|OU DESPESA DIRETA:|É CONTA A PAGAR →/)
    expect(LINHA).toContain('<EtiquetaDeModo modo={modo} onTrocar={() => setMenu(!menu)} aberta={menu} />')
    // a rádio-lista vem da régua e as portas são opções dela
    expect(LINHA).toContain('opcoesDoSemPalpite(l.sentido,')
    expect(LINHA).toContain('opcoesDoDesconhecido(l.sentido).map(')
    expect(LINHA).toContain('style={{ maxHeight: GRAMATICA.px.listaMax }}')
    // ⭐ R101 — o painel do sócio: sem WithdrawalPanel no topo; entra na fila pela régua e no turbo junto da linha
    expect(MESA).not.toContain('WithdrawalPanel')
    expect(MESA).not.toContain('data-ponte-do-socio')
    expect(MESA).toContain('out.splice(posicaoDoSocio(ls.map((l) => l.id), ponte.linha.id, ponte.antesDe), 0, linhaDoSocio)')
    expect(MESA).toContain('{comSocio(fila, (l, i) => linha(l, i))}')
    expect(MESA).toContain('{ponte && linhaDoSocio}{linha(atualTurbo, turboI, true)}')
    const SOCIO = ler('components/conciliacao/mesa/socio-na-mesa.tsx')
    expect(SOCIO).toContain("fetchComTimeout<{ erro?: string }>('/api/pontes', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpoDaRetirada(empresaId, linhaId, e))")
    expect(SOCIO).toContain('`/api/empresas/${empresaId}/withdrawal-context`')
  })
  it('R78 — o teclado é a régua da lib, e R79 o desfazer está na faixa', () => {
    expect(MESA).toContain('acaoDaTecla(ev, digitando)')
    // ⭐ R99 — "/" consulta a régua e, no sem-palpite, abre a busca de CONTAS da linha
    expect(MESA).toContain("alvoDaBarra({ palpite: !!linhaAtual.palpite, par: !!p, desconhecido: desconhecidos.has(linhaAtual.id), sentido: linhaAtual.sentido }) === 'CONTAS'")
    expect(MESA).toContain('[data-busca-contas]`) : null')
    expect(MESA).toContain('if (contas) contas.click(); else buscaRef.current?.focus()')
    expect(MESA).toContain('quase: extras?.quase ?? {}')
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

describe('⭐⭐ v5 — R112 ESCOLHEU, ESCOLHIDO + R113 a categoria no casamento (01/12)', () => {
  // o caso DIVINE da lei: linha 1.191,49 em 30/11 × conta 1.123,00 que venceu 27/11, SEM categoria
  const DIVINE: ContaAberta = { id: 'divine', tipo: 'PAGAR', descricao: 'DIVINE ALIMENTOS LTDA. — NF 171035', fornecedor: 'DIVINE ALIMENTOS LTDA.', valor: 1123, vencimento: '2026-11-27', origem: 'NF', categoria: null, nota: '171035', catsDoCredor: ['mpAlim'] }
  const CATS = [
    { id: 'mpAlim', name: 'MP Alimentos', type: 'EXPENSE', dreGroup: 'CUSTO_PRODUTO_VENDIDO' },
    { id: 'c1', name: 'MP Bebidas', type: 'EXPENSE', dreGroup: 'CUSTO_PRODUTO_VENDIDO' },
    { id: 'fixa', name: 'Despesa fixa', type: 'EXPENSE', dreGroup: 'DESPESAS_ADMINISTRATIVAS' },
  ]
  const linhaDivine = base({ id: 'div', valor: 1191.49, data: '2026-11-30', descricao: 'DIVINE ALIMENTOS LTDA - Pagamento', conta: 'stone' })
  const apoioDivine = (conta: ContaAberta): ApoioDaMesa => ({
    empresaId: 'e1', categorias: CATS as never, frequentes: { EXPENSE: ['c1', 'fixa', 'mpAlim'], INCOME: [] }, abertas: [conta], cartoes: [], contratos: [], investimentos: [],
    linhasPorId: new Map([[linhaDivine.id, linhaDivine]]),
    quase: { [linhaDivine.id]: quasePalpitesPorNome({ descricao: linhaDivine.descricao, valor: 1191.49, data: '2026-11-30', sentido: 'SAIDA' }, [conta]) },
  })
  const renderDivine = (conta: ContaAberta, extra: Partial<Parameters<typeof LinhaDaMesa>[0]> = {}) =>
    renderToStaticMarkup(<LinhaDaMesa l={linhaDivine} apoio={apoioDivine(conta)} par={null} desconhecido={false} ativa={false} ocupado={false} erro={null} pedeCategoria={false} onExecutar={() => {}} onFocar={() => {}} trocaPedida={null} {...extra} />)
  const ESCOLHE_1 = { quasePedido: { n: 1, seq: 1 } }

  it('a DIVINE é quase-palpite POR NOME (a lib acha) — é dela que o casamento nasce', () => {
    expect(apoioDivine(DIVINE).quase.div.map((q) => q.contaId)).toEqual(['divine'])
  })
  it('⭐ R112 — escolher o quase (tecla 1 = o clique) rende o CARTÃO ÚNICO; a lista geral NÃO existe no DOM', () => {
    const h = render(base({ id: 'oesa', valor: 700.47, data: '2026-11-30', descricao: LINHA_OESA.descricao, conta: 'stone' }), ESCOLHE_1)
    expect(h).toContain('data-casamento="oesa1"')
    expect(h).toContain('data-cartao-unico')
    expect(h).toMatch(/data-trocar-conta="true">trocar conta →<\/button>/)
    expect(h).toMatch(/data-soma-casamento="true"><span>713,90 de 700,47<\/span><span[^>]*>diferença −13,43<\/span>/)
    // ⛔ nada da lista geral: nem a busca, nem a lista das abertas, nem a rádio-lista, nem o cabeçalho da porta
    for (const x of ['data-lista-contas', 'data-busca-abertas', 'data-find-match', 'data-radio-lista', 'data-phead', 'data-aberta=']) expect(h, x).not.toContain(x)
    expect(h).toContain('data-modo="CASAR_CONTA"')
  })
  it('⭐ a tecla 2 escolhe o SEGUNDO quase-palpite', () => {
    expect(render(base({ id: 'oesa', valor: 700.47, data: '2026-11-30', descricao: LINHA_OESA.descricao }), { quasePedido: { n: 2, seq: 1 } })).toContain('data-casamento="oesa2"')
  })
  it('⭐ o caso DIVINE: soma, "por que pagou 68,49 a mais?", juros marcado, desconto riscado, destino na cara, DAR NOME com o credor primeiro', () => {
    const h = renderDivine(DIVINE, ESCOLHE_1)
    const v = visivel(h)
    expect(v).toContain('DIVINE ALIMENTOS LTDA. · venceu 27/11 · NF 171.035 ✓ 1.123,00 trocar conta →')
    expect(v).toContain('1.123,00 de 1.191,49 diferença +68,49')
    expect(v).toContain('POR QUE PAGOU 68,49 A MAIS?')
    expect(h).toMatch(/data-motivo="JUROS"[^>]*>juros de atraso ✓<\/button>/)
    expect(h).toMatch(/data-motivo="DESCONTO" data-riscado="true"[^>]*text-decoration:line-through;opacity:0.6[^>]*>desconto concedido ⊘ sinal<\/button>/)
    expect(v).toContain('68,49 → despesa financeira ✓ rastro')
    expect(v).toContain('DAR NOME — a conta veio da nota sem categoria:')
    expect([...h.matchAll(/data-chip-categoria="[^"]+"[^>]*>([^<]+)<\/button>/g)].map((m) => m[1]))
      .toEqual(['MP Alimentos · frequente deste credor', 'MP Bebidas', 'Despesa fixa'])
    expect(h).toContain('placeholder="buscar categoria…"')
    // a ORDEM da coluna: cartão → soma → quadro → DAR NOME
    const ordem = ['data-cartao-unico', 'data-soma-casamento', 'data-porque', 'data-destino-financeiro', 'data-dar-nome'].map((k) => h.indexOf(k))
    expect(ordem).toEqual([...ordem].sort((a, b) => a - b))
    expect(ordem.every((i) => i > 0)).toBe(true)
  })
  it('⭐ R113 — o OK só acende com a coluna completa: sem categoria fica apagado; com a conta já classificada acende SOZINHO', () => {
    expect(renderDivine(DIVINE, ESCOLHE_1)).toContain('data-ok="off"')
    const comCategoria = renderDivine({ ...DIVINE, categoria: 'MP Alimentos' }, ESCOLHE_1)
    expect(comCategoria).toContain('data-ok="go"')
    expect(comCategoria).not.toContain('data-dar-nome')
  })
  it('⭐ R113 ao centavo: sem diferença o quadro não aparece, mas o DAR NOME sim; conta MANUAL não diz "veio da nota"', () => {
    const h = renderDivine({ ...DIVINE, valor: 1191.49, origem: 'MANUAL' }, ESCOLHE_1)
    expect(h).not.toContain('data-porque')
    expect(visivel(h)).toContain('1.191,49 de 1.191,49 soma fecha o valor ✓')
    expect(visivel(h)).toContain('DAR NOME — a conta está sem categoria:')
    expect(h).toContain('data-ok="off"')
  })
  it('⭐ Esc/← voltam às opções: o casamento tem o voltar (invisível, só teclado/leitor de tela)', () => {
    expect(renderDivine(DIVINE, ESCOLHE_1)).toMatch(/data-casamento="divine"[\s\S]*<button type="button" class="sr-only" data-voltar="true">/)
  })
  it('⛔ zero emoji e zero prosa nova no casamento', () => {
    for (const h of [renderDivine(DIVINE, ESCOLHE_1), render(base({ id: 'oesa', valor: 700.47, data: '2026-11-30', descricao: LINHA_OESA.descricao }), ESCOLHE_1)]) {
      const v = visivel(cartaoDaResposta(h))
      expect(v.match(/\p{Extended_Pictographic}/gu) ?? []).toEqual([])
      for (const morto of ['sem palpite', 'o automático falhou', 'quadro da diferença', 'trocar resposta', 'nome bate']) expect(v, morto).not.toContain(morto)
    }
  })
  it('R84 — a pele do casamento por VALOR: cada token está no render da lei v5', () => {
    const P = CASAMENTO
    for (const v of [P.cartao.borda, P.cartao.fundo, P.visto.fundo, P.soma.borda, P.darNome.fundo, `border-color:${P.darNome.borda}`, `color:${P.soma.diferenca}`, `color:${P.destino}`])
      expect(SCRIPT, v).toContain(v)
    expect(SCRIPT).toContain(`width:${P.visto.tamanho}px;height:${P.visto.tamanho}px`)
    expect(SCRIPT).toContain(`font-size:${P.visto.fonte}px`)
    expect(SCRIPT).toContain(`font-size:${P.px.nome}px`)
    expect(SCRIPT).toContain(`font-size:${P.px.valor}px`)
    expect(SCRIPT).toContain(`margin-left:${P.px.trocar}px`)
    expect(SCRIPT).toContain(`padding-top:8px;font-size:${P.px.soma}px`)
    expect(SCRIPT).toContain(`font-size:${P.px.destino}px;font-weight:800;color:${P.destino}`)
    expect(regra('.pt')).toContain(`font-size:${P.px.pt}px`)
    expect(regra('.amb2')).toBe(`color:${P.porque}`)
    // os textos da lei, literais
    for (const t of ['trocar conta →', 'DAR NOME — a conta veio da nota sem categoria:', 'POR QUE PAGOU', 'A MAIS?', ' ✓ rastro', 'diferença +']) expect(SCRIPT, t).toContain(t)
  })
  it('⛔ TRAVA (uso, sem comentário): o clique no quase NUNCA volta a abrir a lista geral; teclado 1/2 e Esc/← pelo mesmo caminho', () => {
    const LINHA = ler('components/conciliacao/mesa/linha-da-mesa.tsx')
    const MESA = ler('components/conciliacao/mesa/mesa-de-dois-livros.tsx')
    expect(LINHA).toContain("onClick={o.acao === 'CONTA' ? () => entrarNoCasamento(o.chave) :")
    expect(LINHA).not.toContain('abrirBusca([o.chave])')
    expect(LINHA).not.toMatch(/abrirBusca\(\[/)
    // a tecla e o clique chamam a MESMA função
    expect(LINHA).toContain('if (id) entrarNoCasamento(id)')
    // o OK do casamento grava pela régua do casamento (= a da busca manual, provada no banco)
    expect(LINHA).toContain('corpo: corpoDoCasamento({ empresaId: apoio.empresaId, txId: l.id, sentido: l.sentido, contaId: contaUnica.id, quadro: qm, livre, categoryId: categoria })')
    expect(MESA).toContain('[data-radio-lista] [data-quase]`).length')
    expect(MESA).toContain('if (n >= 1 && n <= quaseNaLista) setQuasePedido({ id: linhaAtual.id, n, seq: Date.now() })')
    expect(MESA).toContain("if (ev.key === 'ArrowLeft' && voltarDoCasamento) { ev.preventDefault(); voltarDoCasamento.click(); return }")
    expect(MESA).toContain('else if (voltarDoCasamento) voltarDoCasamento.click(); else setModo')
  })
})

describe('⭐⭐ v6 — R114 a conciliada mora na mesa + R115 o desfazer na linha (01/12)', () => {
  /** os 4 casamentos REAIS do dono (TELA 1B) + o grupo e a avulsa de amostra */
  const par = (o: Partial<ConciliadaDTO> & { conta: ConciliadaDTO['contas'][0] }): ConciliadaDTO => ({
    linhaId: o.linhaId ?? 'x', tipo: 'par', data: '2026-11-30T12:00:00.000Z', banco: { id: 'b', nome: 'stone' }, descricao: o.descricao ?? '', valor: o.valor ?? 0,
    contas: [o.conta], categoria: o.conta.categoria, categoriaDaLinha: o.conta.categoria?.id ?? null, diferenca: o.diferenca ?? null, avulsa: null,
    quem: 'Yussef Musa', quando: o.quando ?? '2026-12-01T21:21:00.000Z', efeitoDoDesfazer: o.efeitoDoDesfazer ?? 'a linha volta pra mesa · a conta reabre',
  })
  const MP = { id: 'mp', nome: 'Matéria-Prima - Alimentos' }
  const OESA = par({ linhaId: 'oesa', descricao: 'OESA COMERCIO E REPRESENTACOES S A - Pagamento', valor: -700.47, conta: { id: 'c-oesa', descricao: 'OESA COMERCIO E REPRESENTACOES SA', valor: 665.01, vencimento: '2026-11-26', nota: '4086444', categoria: MP }, diferenca: { valor: 35.46, motivo: 'juros', destino: 'Juros e Multas Bancárias', filho: true }, efeitoDoDesfazer: 'a linha volta pra mesa · a conta reabre · 35,46 sai do DRE' })
  const RGE = par({ linhaId: 'rge', descricao: 'RGE SUL DISTRIBUIDORA DE ENERGIA S.A - Transferência | Pix', valor: -203.53, conta: { id: 'c-rge', descricao: 'luz escritorio', valor: 203.53, vencimento: '2026-11-18', nota: null, categoria: { id: 'en', nome: 'Energia Elétrica' } } })
  const LAT = par({ linhaId: 'lat', descricao: 'LATICINIOS SANTO CRISTO - Pagamento', valor: -2422.63, conta: { id: 'c-lat', descricao: 'LATICINIOS SANTO CRISTO', valor: 2361.25, vencimento: null, nota: null, categoria: MP }, diferenca: { valor: 61.38, motivo: 'juros', destino: 'Juros e Multas Bancárias', filho: true }, efeitoDoDesfazer: 'a linha volta pra mesa · a conta reabre · 61,38 sai do DRE' })
  const GRUPO: ConciliadaDTO = { ...par({ linhaId: 'g', descricao: 'PAGAMENTO FORNECEDOR FRIGORIFICO', valor: -4812.3, conta: { id: 'n1', descricao: 'nota 1', valor: 1604.1, vencimento: null, nota: null, categoria: MP } }), tipo: 'grupo', contas: [1, 2, 3].map((i) => ({ id: `n${i}`, descricao: `nota ${i}`, valor: 1604.1, vencimento: null, nota: null, categoria: MP })) }
  const AVULSA: ConciliadaDTO = { ...par({ linhaId: 'a', descricao: 'TAR PACOTE SERVICOS', valor: -49.9, conta: { id: '', descricao: '', valor: 0, vencimento: null, nota: null, categoria: { id: 't', nome: 'Tarifas Bancárias' } } }), tipo: 'avulsa', contas: [], avulsa: { motivo: 'tarifa mensal' }, efeitoDoDesfazer: 'a linha volta pra mesa · a categoria fica' }
  const nada = () => {}
  const linha = (c: ConciliadaDTO, extra: Partial<Parameters<typeof LinhaConciliada>[0]> = {}) => renderToStaticMarkup(
    <LinhaConciliada c={c} aberta={false} confirmando={false} ocupado={false} erro={null} trocando={null} categorias={[]} frequentes={{ EXPENSE: [], INCOME: [] }}
      onAbrir={nada} onPedirDesfazer={nada} onCancelar={nada} onDesfazer={nada} onTrocar={nada} onEscolher={nada} {...extra} />)

  it('a linha num golpe de olho: data · banco | extrato | valor | ⇄ | conta (vencimento · NF) | CATEGORIA | DIFERENÇA | quem · quando | desfazer', () => {
    const v = visivel(linha(OESA))
    for (const t of ['30/11', 'STONE', 'OESA COMERCIO E REPRESENTACOES S A - Pagamento', '− 700,47', '⇄', 'OESA COMERCIO E REPRESENTACOES SA', 'venceu 26/11 · NF 4.086.444 ✓', 'Matéria-Prima - Alimentos', '+35,46 juros', 'yussef · 01/12 18:21', 'desfazer'])
      expect(v, t).toContain(t)
    expect(visivel(linha(RGE))).toContain('ao centavo ✓')
  })
  it('os 3 tipos atravessam vivos: par, GRUPO · n NOTAS, AVULSA com "↩ trazer de volta"', () => {
    expect(visivel(linha(GRUPO))).toContain('GRUPO · 3 NOTAS')
    expect(visivel(linha(GRUPO))).toContain('soma de 3 notas · soma fecha ✓')
    const a = visivel(linha(AVULSA))
    for (const t of ['AVULSA', 'arquivada como despesa avulsa', 'motivo: tarifa mensal', 'Tarifas Bancárias', '↩ trazer de volta']) expect(a, t).toContain(t)
  })
  it('R101 — o clique abre o par completo INLINE: FEITA ✓, o filho da diferença, casada por · rastro ✓, desfazer e TROCAR A CATEGORIA', () => {
    const h = linha(OESA, { aberta: true })
    expect(h).toContain('data-par-aberto="oesa"')
    const v = visivel(h)
    for (const t of ['FEITA', 'R$ 700,47', 'R$ 665,01', '+35,46 → Juros e Multas Bancárias · lançamento filho ✓', 'casada por yussef · 01/12 18:21 · rastro ✓', 'desfazer — volta pra mesa', 'categoria · Matéria-Prima - Alimentos ⌄'])
      expect(v, t).toContain(t)
    expect(h).not.toMatch(/<a\s/)
  })
  it('R115 · 2.4 — a confirmação é INLINE, com o efeito em números DAQUELA linha (LATICINIOS)', () => {
    const v = visivel(linha(LAT, { confirmando: true }))
    expect(v).toContain('desfazer este casamento? a linha volta pra mesa · a conta reabre · 61,38 sai do DRE desfazer não')
  })
  it('⛔ zero emoji além do ↩ da lei; e a prosa da tela velha não volta', () => {
    for (const c of [OESA, RGE, LAT, GRUPO, AVULSA]) {
      const v = visivel(linha(c, { aberta: true, confirmando: true }))
      expect((v.match(/\p{Extended_Pictographic}/gu) ?? []).filter((x) => x !== '↩')).toEqual([])
      for (const morto of ['Anterior', 'Próxima', 'Página', 'Já conciliadas', 'Desfazer conciliação?']) expect(v, morto).not.toContain(morto)
    }
  })
  it('R84 — a pele das conciliadas por VALOR: cada token e cada medida estão no <style> da lei v6', () => {
    const K = CONCILIADAS
    for (const v of [K.porta.borda, K.porta.fundo, K.porta.tinta, K.per.fundo, K.volta.fundo, K.chip.fundo, K.chip.on, K.chip.onSombra, K.linha.fundo, K.linha.fundoOn, K.linha.bordaOn,
      K.valor, K.seta, K.cat.fundo, K.cat.tinta, K.dif.fundo, K.dif.tinta, K.difZero.fundo, K.difZero.tinta, K.desfazer.tinta, K.desfazer.borda, K.desfazer.hover, K.confirma.fundo, K.confirma.borda, K.confirma.sim])
      expect(RESOLVIDO, v).toContain(v)
    expect(regra('.crow')).toContain(`grid-template-columns:${K.colunas}`)
    expect(STYLE).toContain(`.crow{grid-template-columns:${K.colunasCelular}}`)
    const px: [string, number][] = [['.btn-cnc', K.px.porta], ['.cnc-count', K.px.count], ['.cnc-count b', K.px.countB], ['.per', K.px.per], ['.btn-volta', K.px.volta], ['.cch', K.px.chip],
      ['.crow', K.px.linha], ['.cdata', K.px.data], ['.csub', K.px.sub], ['.ccat', K.px.cat], ['.cdif', K.px.dif], ['.cquem', K.px.quem], ['.cdesf', K.px.desfazer], ['.cconf', K.px.confirma], ['.cfoot', K.px.rodape]]
    for (const [sel, n] of px) expect(regra(sel), sel).toContain(`font-size:${n}px`)
    // a régua da linha mora no componente, por valor (Tailwind estático)
    const VISTA = ler('components/conciliacao/mesa/vista-das-conciliadas.tsx')
    expect(VISTA).toContain(`min-[1100px]:grid-cols-[${K.colunas.replace(/ /g, '_')}]`)
    expect(VISTA).toContain(`grid-cols-[${K.colunasCelular.replace(/ /g, '_')}]`)
  })
  it('P28/P29 (lib) — lote de 100, os 5 chips da lei, e trocar a categoria nunca toca o vínculo (só conta e, se herdou, a linha)', () => {
    expect(LOTE_DAS_CONCILIADAS).toBe(100)
    expect([...FILTROS_DAS_CONCILIADAS]).toEqual(['todas', 'comConta', 'grupos', 'avulsas', 'comDiferenca'])
    expect(alvosDaTrocaDeCategoria(OESA, 'c-oesa', 'en')).toEqual(['c-oesa', 'oesa'])
    expect(alvosDaTrocaDeCategoria(OESA, 'c-oesa', 'mp')).toEqual([])
    expect(alvosDaTrocaDeCategoria(AVULSA, null, 'x')).toEqual(['a'])
  })
  it('⛔ TRAVAS (uso, sem comentário): sem confirm() nativo, sem paginação 25, lê do servidor, desfaz pela porta da mesa, troca pelo PUT de hoje; a porta mora no topo da mesa e tem endereço', () => {
    const VISTA = ler('components/conciliacao/mesa/vista-das-conciliadas.tsx')
    const MESA = ler('components/conciliacao/mesa/mesa-de-dois-livros.tsx')
    const PAGE = ler('app/(dashboard)/conciliacao/page.tsx')
    const ROTA = ler('app/api/conciliacao/conciliadas/route.ts')
    expect(VISTA).not.toMatch(/\bconfirm\s*\(/)
    expect(VISTA).not.toMatch(/limit=|[?&]page=|[>'"`]\s*(Anterior|Próxima)\b|\b25\b/)
    expect(VISTA).toContain('`/api/conciliacao/conciliadas?${q}`')
    expect(VISTA).toContain("fetch('/api/conciliacao/desfazer-na-mesa'")
    expect(VISTA).toContain("esperado: c.tipo === 'avulsa' ? 'AVULSA' : 'CASAMENTO'")
    expect(VISTA).toContain("for (const id of alvosDaTrocaDeCategoria(c, contaId, nova)) {")
    expect(VISTA).toContain("fetch(`/api/transacoes/${id}`, { method: 'PUT'")
    expect(VISTA).toContain('new IntersectionObserver(')
    expect(VISTA).toContain("if (ev.key === 'Escape')")
    expect(ROTA).toContain('lerConciliadas(prisma, {')
    expect(MESA).toContain('data-porta-conciliadas')
    expect(MESA).toContain("fetch(`/api/conciliacao/conciliadas?empresaId=${empresaId}&so=contagem`)")
    expect(MESA).toContain('if (vista) return')
    expect(MESA).toContain('<VistaDasConciliadas ')
    expect(PAGE).toContain("q.set('vista', 'conciliadas')")
    expect(PAGE).toContain("searchParams.get('vista') === 'conciliadas'")
  })
})
