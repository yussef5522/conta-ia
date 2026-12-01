/**
 * ⭐⭐⭐ A MESA BATE COM A LEI — `docs/conciliacao-referencia.html` (v3 APROVADA, 30/11/2026 21h13:
 * R99 duas portas no sem-palpite + UP DE VIDA + CLAREZA DE LEITURA; v2 de 29/11 por baixo).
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
import { PELE, ACABAMENTO, VIDA } from '@/lib/conciliacao/pele-da-mesa'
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
    expect(LEI).toContain('<title>CONCILIAÇÃO (financeiro) — referência v3 APROVADA</title>')
    const ctx: Record<string, unknown> = { console: { log: () => {} } }
    vm.createContext(ctx)
    vm.runInContext(`${SCRIPT}\n;globalThis.__r=rodaPinos()`, ctx)
    expect(ctx.__r).toBe('PINOS OK')
  })
})

describe('⭐ os 22 pinos da lei contra a LIB REAL', () => {
  const L = pinosContraALib()
  it('são 22, e TODOS passam com as funções da lib no lugar das da lei', () => {
    expect(L.PINOS).toHaveLength(22)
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
  it('as 8 ETIQUETAS são exatamente as da mesa da lei (texto e cor da classe)', () => {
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
  it('o par: banco | ⇄ roxo | "É o par — banco caixa" com as evidências e o retroativo', () => {
    const h = render(base({}), { par: { debitoId: 'l1', creditoId: 'l2', confianca: 0.85, evidencias: ['valor exato ✓', 'mesmo dia ✓', 'direções opostas ✓', 'duas contas tuas ✓'], retroativo: 'chegou 2 dias depois — retroativo ✓', camada1: false } }, [credito])
    expect(h).toContain('data-lado="banco"'); expect(h).toContain('data-lado="sistema"')
    // ⭐ v3 CLAREZA — o rótulo repetido MORREU do cartão; a etiqueta de MODO abre a resposta
    expect(h).not.toContain('O SISTEMA RESPONDE')
    expect(cartaoDaResposta(h)).toMatch(/^[^>]*>\s*<span[^>]*data-modo="PAR"[^>]*>PAR ⇄<\/span>/)
    expect(h).toContain('data-ok="rox"'); expect(h).toContain('⇄'); expect(h).toContain('É o par — banco caixa')
    expect(h).toMatch(/data-dinheiro="true">R\$ 2\.500,00</)
    for (const e of ['valor exato ✓', 'mesmo dia ✓', 'direções opostas ✓', 'duas contas tuas ✓', 'chegou 2 dias depois — retroativo ✓']) expect(h).toContain(e)
    expect(h).toContain('− R$ 2.500,00')
  })
  it('R70 — destino desconhecido grita com as 3 respostas INLINE (botões, nunca link)', () => {
    const h = render(base({ id: 'l3', tipo: 'CREDIT', valor: 6290.64, descricao: 'CREDITO TRANSFERENCIA CAIXA', sentido: 'ENTRADA' }), { desconhecido: true })
    expect(h).toContain('QUE CONTA É ESSA?')
    // ⭐ R99 — a entrada sem par ganha a PRIMEIRA porta, no feminino, antes das 3 de hoje
    const botoes = [...h.matchAll(/<button[^>]*>([^<]*)<\/button>/g)].map((m) => m[1])
    expect(botoes.slice(0, 4)).toEqual(['é conta a receber → buscar nas abertas', 'cadastrar a conta…', 'é transferência minha', 'outra resposta…'])
    expect(h).toContain('data-ok="off"')
    expect(h).toContain('data-modo="RESPONDER"')
  })
  it('⛔ a SAÍDA pra conta tua (R70) NÃO ganha a porta de contas a receber', () => {
    const h = render(base({ id: 'l3s', descricao: 'TRANSFERENCIA ENVIADA CAIXA' }), { desconhecido: true })
    expect(h).not.toContain('é conta a receber')
    expect(h).not.toContain('data-busca-contas')
  })
  it('⭐⭐ R99 — a SAÍDA SEM PALPITE (OESA) tem as DUAS portas: contas PRIMEIRO, categoria depois', () => {
    const h = render(base({ id: 'oesa', valor: 700.47, data: '2026-11-30', descricao: LINHA_OESA.descricao, conta: 'stone' }))
    const contas = h.indexOf('data-porta="contas"'), cat = h.indexOf('data-porta="categoria"')
    expect(contas).toBeGreaterThan(0); expect(cat).toBeGreaterThan(contas)
    expect(h).toContain('>É CONTA A PAGAR →<'); expect(h).toContain('>OU DESPESA DIRETA:<')
    expect([...h.matchAll(/data-quase="([^"]+)"/g)].map((m) => m[1])).toEqual(['oesa1', 'oesa2'])
    expect(h).toContain('OESA COMERCIO E REPR. · 713,90 · venceu 25/11 · NF 51.340 ✓')
    expect(h).toContain('nome bate · valor difere −13,43 → quadro da diferença')
    expect(h).toContain('placeholder="/ buscar nas 4 abertas — nome · valor · vencimento · nº da nota"')
    expect(h).toContain('MP Bebidas · frequente'); expect(h).toContain('buscar categoria…')
    expect(h).toContain('data-ok="off"'); expect(h).toContain('data-modo="RESPONDER"')
    expect(h).toMatch(/data-dinheiro="true">R\$ 700,47</)
    expect(h).toContain('data-chip-banco')
  })
  it('⭐ a ENTRADA sem palpite tem as mesmas duas portas no feminino (conta a receber · receita direta)', () => {
    const h = render(base({ id: 'ent', tipo: 'CREDIT', sentido: 'ENTRADA', valor: 700.47, descricao: 'TED OESA DEVOLUCAO' }))
    expect(h).toContain('>É CONTA A RECEBER →<'); expect(h).toContain('>OU RECEITA DIRETA:<')
    expect([...h.matchAll(/data-quase="([^"]+)"/g)].map((m) => m[1])).toEqual(['receber'])
  })
  it('palpite de confiança ALTA acende o OK verde; nenhum <a href> na linha (R75/R81)', () => {
    const h = render(base({ id: 'l4', valor: 120, tipo: 'CREDIT', sentido: 'ENTRADA', descricao: 'BANRICOMPRAS', palpite: { acao: 'CATEGORIA', familia: '⚙︎ REGRA APRENDIDA', titulo: 'Tarifas', detalhe: 'regra', diferenca: '✓ valor exato — fecha em R$ 0,00', botao: '', alvo: { categoryId: 'c9' }, confianca: 'ALTA', diferencaValor: 0 } }))
    expect(h).toContain('data-ok="go"')
    expect(h).not.toMatch(/<a\s[^>]*href/)
    expect(h).toContain('trocar resposta · 1–9')
    expect(h).toContain('data-modo="REGRA_TUA"')
  })
  it('⭐ as 8 etiquetas renderizam com o texto e a cor da lei', () => {
    for (const [modo, e] of Object.entries(M.ETIQUETAS)) {
      const h = renderToStaticMarkup(<EtiquetaDeModo modo={modo as M.ModoDaResposta} />)
      expect(h, modo).toContain(`>${e.texto}</span>`)
      expect(h, modo).toContain(`background:${VIDA.modo[e.tom].fundo}`)
    }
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
