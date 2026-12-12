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
import { PELE, ACABAMENTO, VIDA, GRAMATICA, CASAMENTO, CONCILIADAS, PONTES, PILULA, CDB } from '@/lib/conciliacao/pele-da-mesa'
import { reguaDoLote, buscaPodeGravar, chipsDaPilula, estadoDaPilula, TEXTO_DAR_NOME, TEXTO_BUSCAR_CATEGORIA } from '@/lib/conciliacao/pilula-da-categoria'
import { ListaDeContasComPilula } from '@/components/conciliacao/mesa/pilula-da-categoria'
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
import { LinhaDaContaGarantida } from '@/components/conciliacao/mesa/linha-da-conta-garantida'
import { pontesDaLinha, ordemDasPontes, alvosDaPonte, somaDaFatura, etiquetaDasPontes, ACRESCIMO_DA_FATURA, type ApoioDasPontes } from '@/lib/conciliacao/pontes-da-mesa'
import { gruposDaContaGarantida, parcelaDosPedacos } from '@/lib/conciliacao/conta-garantida-na-mesa'
import { CHIPS_DA_VISTA, DESFAZER_DO_TIPO, ultimos30Dias, tipoDaLinha } from '@/lib/conciliacao/conciliadas'
import type { OpcaoDeContrato, OpcaoDeAporte } from '@/lib/conciliacao/sub-portas'
import type { FaturaPraQuitar } from '@/lib/credit-card-pj/faturas-pra-quitar'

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
  vm.runInContext(`${constantes}\n;globalThis.__lei={PINOS,rodaPinos,MESA,CAIXA,PONTES,TIPOS_VISTA,DESFAZER_POR_TIPO,CURAS_V7,R119}`, ctx)
  return (ctx as { __lei: { PINOS: [string, () => boolean][]; rodaPinos: () => string } }).__lei
}

describe('a lei é a aprovada e roda', () => {
  it('título exato + o script da lei passa os pinos dela em node', () => {
    expect(LEI).toContain('<title>CONCILIAÇÃO (financeiro) — referência v11 APROVADA</title>')
    const ctx: Record<string, unknown> = { console: { log: () => {} } }
    vm.createContext(ctx)
    vm.runInContext(`${SCRIPT}\n;globalThis.__r=rodaPinos()`, ctx)
    expect(ctx.__r).toBe('PINOS OK')
  })
})

describe('⭐ os 43 pinos da lei contra a LIB REAL', () => {
  const L = pinosContraALib()
  it('são 43 (v11: P41–P43 do bolso do CDB, amarrados à lib em conciliacao-v11-cdb), e TODOS passam com as funções da lib no lugar das da lei (a P13 sincronizada na v10 roda contra a régua de 1 gesto)', () => {
    expect(L.PINOS).toHaveLength(43)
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
  it('as 9 ETIQUETAS da mesa são exatamente as da lei (texto e cor da classe) — v4 traz RETIRADA DE SÓCIO; v7 soma as 4 das PONTES', () => {
    const L = pinosContraALib() as unknown as { MESA: { modo: string; mcls: string }[] }
    const daLei = new Map(L.MESA.map((l) => [l.modo, l.mcls.replace('m-', '')]))
    const PONTE_TONS = ['fat', 'parc', 'apo', 'c61']
    // ⭐ v11 — a etiqueta do CDB mora na TELA 1G (não na mesa da TELA 1): conferida logo abaixo, contra a lei
    const daLib = new Map(Object.values(M.ETIQUETAS).filter((e) => !PONTE_TONS.includes(e.tom) && e.tom !== 'cdb').map((e) => [e.texto, e.tom]))
    expect(daLib).toEqual(daLei)
    expect(regra('.m-cdb')).toBe(`background:${CDB.modo.fundo}`)
    expect(LEI).toContain(`m-cdb">${M.ETIQUETAS.CDB.texto} <i`)
    // ⭐ v7 — as 4 das pontes: texto e classe da TELA 1C (a lei pinta sem sombra)
    expect(Object.values(M.ETIQUETAS).filter((e) => PONTE_TONS.includes(e.tom)).map((e) => `${e.texto}|${e.tom}`)).toEqual(['FATURA|fat', 'PARCELA|parc', 'APORTE|apo', 'CONTA GARANTIDA|c61'])
    for (const [tom, c] of Object.entries(PONTES.modo)) expect(regra(`.m-${tom}`), tom).toBe(`background:${c.fundo}`)
    for (const t of ['FATURA', 'PARCELA', 'APORTE', 'CONTA GARANTIDA']) expect(LEI).toContain(`m-${({ FATURA: 'fat', PARCELA: 'parc', APORTE: 'apo', 'CONTA GARANTIDA': 'c61' } as Record<string, string>)[t]}">${t} <i`)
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
      // ⭐ v7 R116 — as TRÊS pontes SEMPRE no rádio (sem candidato: "…→", abrem o seletor ali mesmo)
      'mais:pagamento de fatura…', 'mais:parcela de empréstimo…', 'mais:aporte em investimento…',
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
    // ⭐ v7 R116 — as 3 pontes sem candidato entram tracejadas entre os quase e as 2 portas (P31 sempreNoRadio)
    expect(estilos).toEqual(['opcao|solid', 'opcao|solid', 'mais|dashed', 'mais|dashed', 'mais|dashed', 'mais|dashed', 'mais|dashed'])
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
  it('⭐ as 14 etiquetas renderizam com o texto e a cor da lei; com troca, o ⌄ vem junto', () => {
    // v11 (R125): a 14ª é CDB ⇄ BOLSO, com a cor `.m-cdb` da lei
    expect(Object.keys(M.ETIQUETAS)).toHaveLength(14)
    for (const [modo, e] of Object.entries(M.ETIQUETAS)) {
      const h = renderToStaticMarkup(<EtiquetaDeModo modo={modo as M.ModoDaResposta} />)
      expect(h, modo).toContain(`>${e.texto}</span>`)
      const cor = e.tom === 'cdb' ? CDB.modo : e.tom === 'fat' || e.tom === 'parc' || e.tom === 'apo' || e.tom === 'c61' ? PONTES.modo[e.tom] : VIDA.modo[e.tom]
      expect(h, modo).toContain(`background:${cor.fundo}`)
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
    // ⭐ v9 R122 — o lote manda só IDS, as MARCADAS na prévia, em fatias (nunca a lista inteira às cegas)
    expect(MESA).toContain("confirmarEmFatias(ids, (fatia) => postar<PlacarDoLote>('/api/conciliacao/bulk-confirmar', { empresaId, prontos: fatia }))")
    expect(MESA).not.toContain('prontos: prontos.map((l) => l.id)')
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
    // ⭐ R174 ② (lei `docs/mesa-emenda-referencia-v4.html`) — a lista desenha o que está NA TELA (vivas + FEITAS no lugar), o sócio segue no lugar da linha
    expect(MESA).toContain('{comSocio(naTela.filter((x) => !(ponte && x.l.id === ponte.linha.id)).map((x) => x.l), (l) => {')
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
  /**
   * ⛔ R87 INVERTIDO (faxina fase 1, 07/12/2026). A antiga viveu os 7 dias do rollback de um
   * clique e MORREU: 0 abertura real em 01–07/12 (os 162 hits eram o prefetch `_rsc` do link da
   * mesa; 0 requisição com referer da tela antiga). Daqui pra frente a lei é: a página NÃO existe,
   * a mesa NÃO aponta pra ela, e o link salvo NUNCA vira 404 — o 301 leva pra mesa.
   * ⚠️ O redirect é EXECUTADO (`redirects()` do next.config), não procurado como texto.
   */
  it('R87 — a tela antiga morreu: sem página, sem link na mesa, e o link salvo cai na mesa (301)', async () => {
    expect(existsSync(join(RAIZ, 'app/(dashboard)/conciliacao/antiga/page.tsx')), 'a tela antiga voltou').toBe(false)
    expect(MESA, 'a mesa voltou a apontar pra tela morta').not.toContain('/conciliacao/antiga')
    expect(MESA).not.toContain('voltar pra tela antiga')
    const cfg = (await import('../../next.config.mjs')).default as { redirects: () => Promise<{ source: string; destination: string; statusCode?: number; permanent?: boolean }[]> }
    const r = (await cfg.redirects()).find((x) => x.source === '/conciliacao/antiga')
    expect(r, 'o link salvo da tela antiga viraria 404').toBeDefined()
    expect(r!.destination).toBe('/conciliacao')
    expect(r!.statusCode).toBe(301)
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
    // ⭐ v8 R119 — a pílula SEMPRE visível no cartão (sem nome → "dar nome ⌄")
    expect(v).toContain('DIVINE ALIMENTOS LTDA. · venceu 27/11 · NF 171.035 ✓ dar nome ⌄ 1.123,00 trocar conta →')
    expect(v).toContain('1.123,00 de 1.191,49 diferença +68,49')
    expect(v).toContain('POR QUE PAGOU 68,49 A MAIS?')
    // ⭐ R176 ⑦ (lei `docs/mesa-emenda-referencia-v4.html`) — na diferença é MOTIVO: a pill diz a CASA fixa onde o filho nasce
    // sozinho; o juros marcado (✓) e o desconto riscado (⊘ sinal) atravessam
    expect(h).toMatch(/data-motivo="JUROS"[^>]*>✓ juros de atraso → Juros e Multas Bancárias · sozinho<\/button>/)
    expect(h).toMatch(/data-motivo="DESCONTO" data-riscado="true"[^>]*text-decoration:line-through;opacity:0.6[^>]*>desconto ⊘ sinal<\/button>/)
    expect(h).toMatch(/data-motivo="OUTRO"[^>]*>outro… → escolher a categoria<\/button>/)
    expect(v).toContain('68,49 → despesa financeira ✓ rastro')
    expect(v).toContain('DAR NOME — a conta veio da nota sem categoria:')
    // ⭐ R176 ⑤ (lei v4) — os atalhos ganharam a PELE DE PILL do sistema (bolinha + nome); a ordem e o texto atravessam
    expect([...h.matchAll(/data-chip-categoria="[^"]+"[^>]*>(?:<span[^>]*><\/span>)?<span class="truncate">([^<]+)<\/span><\/button>/g)].map((m) => m[1]))
      .toEqual(['MP Alimentos · frequente deste credor', 'MP Bebidas', 'Despesa fixa'])
    // ⭐ R174 ① (lei `docs/mesa-emenda-referencia-v4.html`) — "buscar categoria…" segue À VISTA, agora no gatilho do COMBOBOX (o nativo/campo solto morreu)
    expect(h).toContain('buscar categoria…')
    expect(h).toContain('data-testid="combobox-categoria"')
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
    expect(LINHA).toContain("onClick={() => entrarNoCasamento(o.chave)} dados={{ 'data-quase': o.chave }}")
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
    chip: 'casamento', alvo: null, transferGroupId: null, desfazer: { modo: 'mesa', esperado: 'CASAMENTO' },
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
    for (const t of ['FEITA', 'R$ 700,47', 'R$ 665,01', '+35,46 → Juros e Multas Bancárias · lançamento filho ✓', 'casada por yussef · 01/12 18:21 · rastro ✓', 'desfazer — volta pra mesa', 'categoria · Matéria-Prima - Alimentos'])
      // ⭐ R176 ① — o "⌄" virou o chevron do ESCOLHEDOR (a troca abre ele, ancorado); o texto da lei atravessa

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
    // ⭐ v7 R118 — os chips da lei v7 (TELA 1B emendada): todas + os 7 tipos + com diferença
    expect([...FILTROS_DAS_CONCILIADAS]).toEqual(['todas', 'casamento', 'avulsa', 'parcela', 'fatura', 'aporte', 'transferencia', 'categoria', 'comDiferenca'])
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
    // ⭐ v7 R118 — cada tipo pela SUA porta: o esperado vem do servidor (DESFAZER_DO_TIPO); transferência pelo unpair
    expect(VISTA).toContain('esperado: c.desfazer.esperado')
    expect(VISTA).toContain("c.desfazer.modo === 'unpair' && c.transferGroupId")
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

describe('⭐⭐⭐ v7 — R116 as pontes com porta nomeada · R117 a conta garantida · R118 a vista conta tudo · curas de ferro (01/12)', () => {
  type Lei7 = {
    PONTES: { fatura: { banco: number; fatura: number; aMais: number; cartao: string }; parcela: { banco: number; contrato: string; n: number }
      aporte: { banco: number; contrato: string; parcela: number }; c61: { pedacos: number[]; soma: number; contrato: string; n: number }
      escolhaManual: { caso: { linha: number; contrato: string; parcela: number; delta: number } } }
    TIPOS_VISTA: Record<string, { d30: number; total: number }>
    DESFAZER_POR_TIPO: Record<string, string>
  }
  const LEI7 = pinosContraALib() as unknown as Lei7
  const P = LEI7.PONTES
  // ⭐ o mundo da TELA 1C, com os números REAIS da lei
  const CONTRATOS: OpcaoDeContrato[] = [
    { id: 'cef', nome: 'Caixa Econômica Federal', detalhe: '', parcela: P.parcela.n, credor: P.parcela.contrato, falta: P.parcela.banco },
    { id: 'sic', nome: 'Sicredi · C41022227-1', detalhe: '', parcela: P.c61.n, credor: P.c61.contrato, falta: P.c61.soma },
    { id: 'ban', nome: 'Banrisul', detalhe: '', parcela: 61, credor: 'Banrisul', falta: 2340.45 },
  ]
  const FATURA_MP: FaturaPraQuitar = { invoiceMonth: '2026-11', net: P.fatura.fatura, vencimento: '2026-11-25', jaPaga: false, estado: 'fechada', falta: P.fatura.fatura, vencida: false, quitacao: false }
  const CARTOES = [{ id: 'mp', nome: P.fatura.cartao, faturas: [FATURA_MP] }]
  const C = P.escolhaManual.caso
  const INVESTIMENTOS: OpcaoDeAporte[] = [
    { id: 'cbc', nome: C.contrato, detalhe: '', valorParcela: C.parcela, totalAportado: 0 },
    { id: 'cbr', nome: 'Consórcio Banrisul', detalhe: '', valorParcela: 1478.51, totalAportado: 0 },
    { id: 'rg', nome: P.aporte.contrato, detalhe: '', valorParcela: P.aporte.parcela, totalAportado: 0 },
    { id: 'rg70', nome: 'Capitalização RG 70', detalhe: '', valorParcela: 70.02, totalAportado: 0 },
  ]
  const AP = { cartoes: CARTOES, contratos: CONTRATOS, investimentos: INVESTIMENTOS } satisfies ApoioDasPontes
  const render7 = (l: LinhaDaCaixaDTO) => renderToStaticMarkup(<LinhaDaMesa l={l} apoio={{ ...apoio([l]), ...AP }} par={null} desconhecido={false} ativa={false} ocupado={false} erro={null} pedeCategoria={false} onExecutar={() => {}} onFocar={() => {}} trocaPedida={null} />)
  const opcoes = (h: string) => [...h.matchAll(/data-opt="(opcao|mais)"[^>]*>.*?<span class="min-w-0">([^<]*)<\/span>/g)].map((m) => `${m[1]}:${m[2]}`)

  it('P31 (lib × lei) — as TRÊS pontes sempre no rádio da saída; a nomeada só com candidato ao centavo; a ordem pelo cheiro', () => {
    const cef = pontesDaLinha('SAIDA', 'DEBITO PRESTA SIEMP', P.parcela.banco, AP)
    expect(cef.map((o) => o.texto)).toEqual([`parcela de empréstimo → ${P.parcela.contrato} · nº ${P.parcela.n}`, 'pagamento de fatura…', 'aporte em investimento…'])
    expect(etiquetaDasPontes(cef)).toBe('PARCELA')
    // ⭐ a NOMEADA sobe mesmo contra o cheiro: texto sem cheiro (ordem fatura·parcela·aporte), candidato só no aporte
    const semCheiro = pontesDaLinha('SAIDA', 'PIX 0123 TITULO', P.aporte.banco, AP)
    expect(semCheiro.map((o) => o.ponte)).toEqual(['APORTE', 'FATURA', 'PARCELA'])
    expect(semCheiro[0].texto).toBe(`aporte em investimento → ${P.aporte.contrato}`)
    expect(pontesDaLinha('ENTRADA', 'DEBITO PRESTA SIEMP', P.parcela.banco, AP)).toEqual([])
    expect(ordemDasPontes('CAPITALIZACAO RIO GRANDE')[0]).toBe('APORTE')
    expect(ordemDasPontes('ADMINISTRADORA DE CONSORCIO NAC')[0]).toBe('APORTE')
    expect(ordemDasPontes('PAGAMENTO CARTAO DE CREDITO')[0]).toBe('FATURA')
    expect(ordemDasPontes('EMPRESTIMO')[0]).toBe('PARCELA')
    // ⛔ dois batendo = nenhum nomeado (porta nomeada SÓ com candidato único)
    const dois = pontesDaLinha('SAIDA', 'X', P.parcela.banco, { ...AP, contratos: [...CONTRATOS, { ...CONTRATOS[0], id: 'cef2' }] })
    expect(dois.every((o) => !o.candidato)).toBe(true)
    // a fatura a maior (P31): 430,51 + 97,31 = 527,82 → acréscimo (o destino padrão, sem despesa financeira)
    expect(somaDaFatura(P.fatura.banco, P.fatura.fatura).aMais).toBe(P.fatura.aMais)
    expect(ACRESCIMO_DA_FATURA).toBe('acréscimo da fatura')
    // a escolha manual do aporte: Δ 26,36 e o mais perto primeiro (grava o valor REAL da linha)
    const a = alvosDaPonte('APORTE', C.linha, AP)
    expect(a[0].texto).toBe(C.contrato); expect(a[0].delta).toBe(C.delta)
  })
  it('P32 (lib × lei) — conta garantida: os pedaços do dia num grupo só, Σ ao centavo, a parcela do contrato principal', () => {
    const linhas = P.c61.pedacos.map((v, i) => ({ id: `p${i}`, descricao: `${i === 0 ? 'AMORTIZACAO' : 'LIQUIDACAO'} CONTRATO-C61022527`, data: '2026-11-25', conta: 'sicredi', valor: -v, sentido: 'SAIDA' as const }))
    const g = gruposDaContaGarantida([...linhas, { ...linhas[0], id: 'outro-dia', data: '2026-11-26' }])
    expect(g).toHaveLength(1)
    expect(g[0].pedacos.map((p) => p.valor)).toEqual(P.c61.pedacos)
    expect(g[0].soma).toBe(P.c61.soma)
    expect(parcelaDosPedacos(g[0].soma, CONTRATOS)?.parcela).toBe(P.c61.n)
    // ⛔ um pedaço só não é grupo; outra conta não junta
    expect(gruposDaContaGarantida([linhas[0], { ...linhas[1], conta: 'banrisul' }])).toEqual([])
  })
  it('P33 (lib × lei) — a vista conta os 7 tipos (um tipo por linha: a régua anti-dupla), desfazer por tipo, período 30 dias', () => {
    expect([...CHIPS_DA_VISTA]).toEqual(Object.keys(LEI7.TIPOS_VISTA))
    const modoDaLei = (v: string) => (v === 'devolve-anterior' ? 'mesa' : v)
    for (const k of CHIPS_DA_VISTA) expect(DESFAZER_DO_TIPO[k].modo, k).toBe(modoDaLei(LEI7.DESFAZER_POR_TIPO[k]))
    expect(DESFAZER_DO_TIPO.categoria.esperado).toBe('CATEGORIA')
    expect(DESFAZER_DO_TIPO.transferencia.esperado).toBeNull()
    expect(ultimos30Dias(new Date('2026-12-01T15:00:00Z'))).toEqual({ de: '2026-11-02', ate: '2026-12-01' })
    // ⭐ a avulsa TEM categoria — e é avulsa, nunca "só categoria" também (o mock somava duas vezes)
    const vazia = { reconciledFrom: [], loanInstallmentPayments: [], isCardPayment: false, businessCreditCardId: null, investmentContribution: null, transferGroupId: null, status: 'RECONCILED', categoryId: 'tarifas' }
    expect(tipoDaLinha(vazia, true)).toBe('avulsa')
    expect(tipoDaLinha(vazia, false)).toBe('categoria')
    expect(tipoDaLinha({ ...vazia, investmentContribution: { contract: { nome: 'x' } } }, false)).toBe('aporte')
    expect(tipoDaLinha({ ...vazia, status: 'PENDING', categoryId: null }, false)).toBeNull()
  })
  it('⭐ a TELA 1C renderizada — parcela nomeada no rádio · aporte pelo cheiro · fatura a maior · aporte palpite · conta garantida', () => {
    const cef = render7(base({ id: 'cef', valor: -P.parcela.banco, data: '2026-11-27', descricao: 'DEBITO PRESTA SIEMP', conta: 'banco caixa' }))
    expect(opcoes(cef)).toEqual([`opcao:parcela de empréstimo → ${P.parcela.contrato} · nº ${P.parcela.n}`, 'mais:pagamento de fatura…', 'mais:aporte em investimento…', 'mais:outra conta a pagar…', 'mais:despesa direta (categoria)…'])
    expect(cef).toContain('data-modo="PARCELA"'); expect(cef).toContain('ao centavo ✓'); expect(cef).toContain('data-ok="off"')
    const cons = render7(base({ id: 'cons', valor: -C.linha, data: '2026-11-10', descricao: 'ADMINISTRADORA DE CONSORCIO NAC', conta: 'banco caixa' }))
    expect(opcoes(cons)[0]).toBe('mais:aporte em investimento…')
    expect(cons).toContain('data-modo="RESPONDER"')
    const PALPITE = (acao: string, alvo: Record<string, unknown>) => ({ acao, familia: 'x', titulo: 't', detalhe: '', diferenca: '✓ valor exato', botao: '', alvo, confianca: 'ALTA' as const, diferencaValor: 0 })
    const mp = render7(base({ id: 'mp', valor: -P.fatura.banco, data: '2026-11-23', descricao: 'PIX - MERCADO PAGO INSTITUICAO DE PAGAMENTO', palpite: PALPITE('PGTO_CARTAO', { cardId: 'mp', invoiceMonth: '2026-11' }) as never }))
    expect(visivel(mp)).toContain(`${P.fatura.cartao} · nov/2026`)
    expect(visivel(mp)).toContain('430,51 de 527,82 · 97,31 a mais')
    expect(mp).toContain('+97,31 → acréscimo da fatura ✓ rastro'); expect(mp).toContain('fatura fica PAGA no cartão ✓')
    expect(mp).toContain('data-modo="FATURA"'); expect(mp).toContain('data-ok="go"'); expect(mp).toContain('pagar fatura')
    const rg = render7(base({ id: 'rg', valor: -P.aporte.banco, data: '2026-12-01', descricao: 'CAPITALIZACAO RIO GRANDE', palpite: PALPITE('APORTE_INVESTIMENTO', { contractId: 'rg' }) as never }))
    expect(visivel(rg)).toContain(`parcela cadastrada ${M.fmt(P.aporte.parcela)}`)
    for (const t of ['valor = parcela ✓', 'NÃO AFETA DRE', 'patrimônio ↑']) expect(rg, t).toContain(t)
    expect(rg).toContain('data-modo="APORTE"'); expect(rg).toContain('data-ok="go"')
    const linhas = P.c61.pedacos.map((v, i) => ({ id: `p${i}`, descricao: `${i === 0 ? 'AMORTIZACAO' : 'LIQUIDACAO'} CONTRATO-C61022527`, data: '2026-11-25', conta: 'sicredi', valor: -v, sentido: 'SAIDA' as const }))
    const g = gruposDaContaGarantida(linhas)[0]
    const ap = { ...apoio([]), ...AP }
    const cg = renderToStaticMarkup(<LinhaDaContaGarantida g={g} apoio={ap} ativa={false} ocupado={false} erro={null} onExecutar={() => {}} onFocar={() => {}} onSeparar={() => {}} />)
    for (const t of ['Σ os 3 pedaços', '10.234,35', `${P.c61.contrato} · parcela nº ${P.c61.n}`, 'NUNCA DESPESA FINANCEIRA', 'vínculo ao contrato principal', 'casar os 3', 'soma ao centavo ✓', 'CONTA GARANTIDA']) expect(visivel(cg), t).toContain(t)
    expect(cg).toContain('data-ok="go"')
    // 2.4 — soma que não bate: sem palpite, juntos, o seletor aberto e a saída "um a um"
    const sem = renderToStaticMarkup(<LinhaDaContaGarantida g={g} apoio={{ ...ap, contratos: [] }} ativa={false} ocupado={false} erro={null} onExecutar={() => {}} onFocar={() => {}} onSeparar={() => {}} />)
    expect(visivel(sem)).toContain('qual parcela os 3 pedaços pagam?'); expect(sem).toContain('data-ok="off"'); expect(sem).toContain('data-seletor-ponte="PARCELA"'); expect(sem).toContain('data-separar-pedacos')
  })
  it('⭐ a vista renderiza os tipos novos: etiqueta do tipo, alvo, "ao centavo ✓"; transferência desfaz (par)', () => {
    const novo = (tipo: ConciliadaDTO['tipo'], alvo: string): ConciliadaDTO => ({
      linhaId: tipo, tipo, data: '2026-11-26T12:00:00.000Z', banco: { id: 'b', nome: 'banrisul' }, descricao: 'EMPRESTIMO', valor: -2340.45, contas: [], categoria: null, categoriaDaLinha: null,
      diferenca: null, avulsa: null, quem: null, quando: null, efeitoDoDesfazer: 'a linha volta pra mesa', chip: tipo === 'par' || tipo === 'grupo' ? 'casamento' : tipo, alvo, transferGroupId: tipo === 'transferencia' ? 'g1' : null,
      desfazer: DESFAZER_DO_TIPO[tipo === 'par' || tipo === 'grupo' ? 'casamento' : tipo],
    })
    const h = (c: ConciliadaDTO) => renderToStaticMarkup(<LinhaConciliada c={c} aberta={false} confirmando={false} ocupado={false} erro={null} trocando={null} categorias={[]} frequentes={{ EXPENSE: [], INCOME: [] }} onAbrir={() => {}} onPedirDesfazer={() => {}} onCancelar={() => {}} onDesfazer={() => {}} onTrocar={() => {}} onEscolher={() => {}} />)
    const par = h(novo('parcela', 'contrato Banrisul · parcela nº 61'))
    expect(par).toContain('data-chip-tipo="parcela">PARCELA<'); expect(par).toContain('contrato Banrisul · parcela nº 61'); expect(par).toContain('ao centavo ✓')
    expect(h(novo('fatura', 'banco caixa · fatura nov/2026'))).toContain('>FATURA<')
    expect(h(novo('aporte', 'Consórcio Banrisul · aporte nov/2026'))).toContain('>APORTE<')
    const tr = h(novo('transferencia', 'par: entrada 15.000,00 na stone · 28/11'))
    expect(tr).toContain('>TRANSF<'); expect(visivel(tr)).toContain('desfazer (par)')
    const cat = h(novo('categoria', 'categoria dada: Tarifas Bancárias'))
    expect(cat).toContain('>CATEGORIA<'); expect(cat).not.toContain('ao centavo ✓')
  })
  it('⭐ a pele das pontes e dos tipos, POR VALOR (lei v7: .tt-* · .selo2 · .pped · .psum · .soma2 · .selet)', () => {
    const tt: Record<string, keyof typeof CONCILIADAS.tipo> = { '.tt-par': 'PARCELA', '.tt-fat': 'FATURA', '.tt-apo': 'APORTE', '.tt-tra': 'TRANSF', '.tt-cat': 'CATEGORIA' }
    for (const [sel, k] of Object.entries(tt)) expect(regra(sel), sel).toBe(`background:${CONCILIADAS.tipo[k].fundo};color:${CONCILIADAS.tipo[k].tinta}`)
    expect(regra('.ctp')).toContain(`font-size:${CONCILIADAS.px.tipo}px`)
    expect(regra('.selo2')).toContain(`background:${PONTES.selo.ok.fundo};color:${PONTES.selo.ok.tinta};border:${PONTES.selo.ok.borda}`)
    expect(regra('.selo2')).toContain(`font-size:${PONTES.px.selo}px`)
    for (const k of ['ng', 'ros'] as const) expect(regra(`.selo2.${k}`), k).toBe(`background:${PONTES.selo[k].fundo};color:${PONTES.selo[k].tinta};border-color:${PONTES.selo[k].borda.replace('1px solid ', '')}`)
    expect(regra('.pped .pl b')).toContain(`color:${PONTES.pedaco.tinta}`)
    expect(regra('.psum')).toContain(`border-top:${PONTES.pedaco.soma}`)
    expect(regra('.psum')).toContain(`font-size:${PONTES.px.soma}px`)
    expect(regra('.soma2')).toContain(`border-top:${PONTES.soma2.borda}`)
    expect(regra('.soma2 b')).toBe(`color:${PONTES.soma2.mais}`)
    expect(regra('.selet')).toBe(`margin:4px 0 6px ${PONTES.selet.recuo}px;border-left:${PONTES.selet.borda};padding-left:12px`)
    expect(regra('.selet .opt')).toContain(`font-size:${PONTES.px.seletOpt}px`)
    for (const t of ['fatura fica PAGA no cartão ✓', 'NÃO AFETA DRE', 'patrimônio ↑', 'NUNCA DESPESA FINANCEIRA', 'vínculo ao contrato principal', 'trocar parcela ⌄', 'trocar cartão ou fatura ⌄', 'aporte em investimento…', 'pagamento de fatura…', 'parcela de empréstimo…']) expect(LEI, t).toContain(t)
  })
  it('⛔ TRAVAS (uso, sem comentário) — as pontes no rádio, os pedaços pela rota do contrato, e as 6 curas de ferro no USO', () => {
    const LINHA = ler('components/conciliacao/mesa/linha-da-mesa.tsx')
    const MESA = ler('components/conciliacao/mesa/mesa-de-dois-livros.tsx')
    expect(LINHA).toContain('const opcoesPontes = pontesDaLinha(l.sentido, l.descricao, valor, apoioDasPontes)')
    expect(LINHA).toContain("dados={{ 'data-ponte': o.ponte, 'data-ponte-nomeada': 'true' }}")
    expect(LINHA).toContain('{ponteAberta === o.ponte && seletorDaPonte(o.ponte)}')
    expect(LINHA).toContain('if (!alt && ponte) return gestoDaPonte(ponte.tipo, ponte.id)')
    expect(MESA).toContain('gruposDaContaGarantida(todas.map(')
    expect(MESA).toContain("await postar(`/api/empresas/${empresaId}/emprestimos/${e.loanId}/parcelas/${e.installmentNumber}`, { transactionIds: e.transactionIds })")
    expect(MESA).toContain("await postar('/api/conciliacao/desfazer-na-mesa', { empresaId, txId: a.id, categoriaAnterior: null, esperado: a.desfazer.esperado })")
    // as curas de ferro (P34)
    expect(ler('app/api/empresas/[id]/cartoes/[cardId]/casar-pagamento/route.ts')).toContain('await carimbarSeTemVinculo(prisma, targetTx.id, companyId)')
    expect(ler('app/api/empresas/[id]/emprestimos/[loanId]/parcelas/[number]/route.ts')).toContain('for (const txId of transactionIds) await carimbarSeTemVinculo(db, txId, empresaId)')
    expect(ler('lib/conciliacao/desfazer-grupo.ts')).toContain('const baixasDesfeitas = await desfazerBaixasDoGrupo(groupId, db)')
    const PICKER = ler('app/(dashboard)/empresas/[id]/despesas/category-picker.tsx')
    expect(PICKER).toContain("return secoesDoMenu(categorias.map((c) => ({ ...c, type: c.type ?? '' })), 'SAIDA')"); expect(PICKER).not.toContain('GROUP_ORDER')
    const BPP = ler('lib/transfers/build-pair-pendentes.ts')
    expect(BPP).toContain('if (!parDeLei(linha(txA), linha(txB)))'); expect(BPP).not.toMatch(/const CENT = 0\.01/)
    const ATD = ler('lib/conciliation/active-transfer-detector.ts')
    expect(ATD).toContain("creditsDaJanela.filter((c) => parDeLei(linhaDe(debit, 'DEBIT'), linhaDe(c, 'CREDIT')))"); expect(ATD).not.toContain('amount: debit.amount,'); expect(ATD).not.toMatch(/setDate\(/)
    expect(ler('lib/ofx/detect-transfer.ts')).toContain('if (!parDeLei(')
    const INV = ler('app/(dashboard)/empresas/[id]/investimentos/page.tsx')
    expect(INV).toContain('data-excluir-de-vez'); expect(INV).toContain("setExcluir({ id: c.id, passo: 2 })")
    expect(ler('lib/investimentos/registrar-aporte.ts')).not.toContain('Reative-o')
    const DEL = ler('app/api/empresas/[id]/investimentos/[contratoId]/route.ts')
    expect(DEL).toContain("await desfazerNaMesa(prisma, ctx, { companyId: empresaId, txId: a.transactionId, categoriaAnterior: null, esperado: 'APORTE' })"); expect(DEL).not.toContain('TEM_HISTORICO')
  })
})


describe('⭐⭐⭐ v8 — R119 a categoria mora na coluna da resposta (02/12)', () => {
  type ContaDaLei = { ds: string; v: number; cat?: string; semCat?: boolean; marcada?: boolean; freq?: string[] }
  type Lei8 = { MESA: { soma?: number; falta?: number; v: number; buscaQ?: string; porValor?: ContaDaLei[] }[]; R119: { estados: string[]; cobre: string[] } }
  const LEI8 = pinosContraALib() as unknown as Lei8
  const CRISTIAN = LEI8.MESA.find((l) => l.soma === 291.04)!
  const HDI = LEI8.MESA.find((l) => l.buscaQ === 'seguro')!
  // ⭐ as categorias do caso real (as da lei são o caso de 23/11; na tela elas vêm do BANCO)
  const CATS8 = [
    { id: 'mpa', name: 'Matéria-Prima - Alimentos', type: 'EXPENSE', dreGroup: 'CUSTO_PRODUTO_VENDIDO' },
    { id: 'emb', name: 'Embalagens', type: 'EXPENSE', dreGroup: 'CUSTO_PRODUTO_VENDIDO' },
    { id: 'luz', name: 'Energia Elétrica', type: 'EXPENSE', dreGroup: 'DESPESAS_ADMINISTRATIVAS' },
    { id: 'hor', name: 'Matéria-Prima - Hortifruti', type: 'EXPENSE', dreGroup: 'CUSTO_PRODUTO_VENDIDO' },
  ]
  const idDaCat = (nome?: string) => CATS8.find((c) => c.name === nome)?.id ?? null
  /** a lista do Cristian traduzida pra forma da lib (a 274,74 da duda: sem nome, credor com Matéria-Prima - Alimentos) */
  const ABERTAS_CRISTIAN: ContaAberta[] = CRISTIAN.porValor!.map((c, i) => ({
    id: `k${i}`, tipo: 'PAGAR', descricao: c.ds, fornecedor: c.ds.split(' · ')[0], valor: c.v, vencimento: '2026-11-23', origem: 'NF',
    categoria: c.cat ?? null, categoriaId: idDaCat(c.cat), ...(c.semCat ? { catsDoCredor: ['mpa'] } : {}),
  }))
  const MARCADAS = CRISTIAN.porValor!.map((c, i) => (c.marcada ? `k${i}` : null)).filter((x): x is string => !!x)
  const SEM_NOME = `k${CRISTIAN.porValor!.findIndex((c) => c.semCat)}`
  const FREQ_DO_TIPO = ['emb', 'mpa']
  const nomeDe = (abertas: ContaAberta[]) => (id: string) => abertas.find((a) => a.id === id)?.categoria ?? null
  const valorDe = (id: string) => ABERTAS_CRISTIAN.find((a) => a.id === id)!.valor

  it('P35 (lib × lei) — o caso Cristian ao centavo: 2 marcadas (uma com nome, uma sem) somam 291,04 e falta 8,96', () => {
    expect(MARCADAS).toHaveLength(2)
    const s = M.somaFecha(MARCADAS.map(valorDe), Math.abs(CRISTIAN.v))
    expect([s.soma, s.falta, s.fecha]).toEqual([CRISTIAN.soma, CRISTIAN.falta, false])
    expect(MARCADAS.map((id) => estadoDaPilula(ABERTAS_CRISTIAN.find((a) => a.id === id)!))).toEqual(['TEM', 'FALTA'])
    // a lei lista os 3 estados e os 4 lugares — a lib e a tela cobrem os mesmos
    expect(LEI8.R119.estados).toHaveLength(3); expect(LEI8.R119.cobre).toEqual(['busca manual', 'soma fecha N:1', 'casamento R112', 'quadro R88'])
  })
  it('⭐ 2.1 — o OK do lote: soma fechada E todas as marcadas com nome; a 1ª sem nome é a que a pílula aponta', () => {
    const r = reguaDoLote({ fecha: true, marcadas: MARCADAS, nomeDe: nomeDe(ABERTAS_CRISTIAN) })
    expect(r).toEqual({ acende: false, semNome: [SEM_NOME] })
    const nomeadas = ABERTAS_CRISTIAN.map((a) => (a.id === SEM_NOME ? { ...a, categoria: 'Matéria-Prima - Alimentos' } : a))
    expect(reguaDoLote({ fecha: true, marcadas: MARCADAS, nomeDe: nomeDe(nomeadas) })).toEqual({ acende: true, semNome: [] })
    // a trava ÚNICA da busca: N contas → a soma; uma conta → o quadro; e o nome nos dois
    const base8 = { valorDe, nomeDe: nomeDe(nomeadas), quadro: null }
    expect(buscaPodeGravar({ ...base8, marcadas: MARCADAS, valorDaLinha: 300 })).toBe(false) // falta 8,96
    expect(buscaPodeGravar({ ...base8, marcadas: MARCADAS, valorDaLinha: 291.04 })).toBe(true)
    expect(buscaPodeGravar({ ...base8, nomeDe: nomeDe(ABERTAS_CRISTIAN), marcadas: MARCADAS, valorDaLinha: 291.04 })).toBe(false) // fecha, mas sem nome
    expect(buscaPodeGravar({ ...base8, nomeDe: nomeDe(ABERTAS_CRISTIAN), marcadas: [SEM_NOME], valorDaLinha: 274.74, quadro: { respondido: true } })).toBe(false)
    expect(buscaPodeGravar({ ...base8, marcadas: [SEM_NOME], valorDaLinha: 280, quadro: { respondido: true } })).toBe(true)
    expect(buscaPodeGravar({ ...base8, marcadas: [], valorDaLinha: 0 })).toBe(false)
  })
  it('⭐ 1.2 — os chips do "dar nome": as frequentes DO CREDOR primeiro, na ordem e com o texto da lei; "buscar categoria…" no fim', () => {
    const freqDaLei = CRISTIAN.porValor!.find((c) => c.semCat)!.freq!
    const chips = chipsDaPilula(CATS8, ['mpa'], FREQ_DO_TIPO)
    expect([...chips.map((c) => c.rotulo), TEXTO_BUSCAR_CATEGORIA]).toEqual(freqDaLei)
    // 1.3 — na TROCA a atual não se repete
    expect(chipsDaPilula(CATS8, ['mpa'], FREQ_DO_TIPO, 'mpa').map((c) => c.cat.id)).toEqual(['emb'])
  })

  const listaCristian = (abertas: ContaAberta[], pilulaAberta: string | null) => renderToStaticMarkup(
    <ListaDeContasComPilula contas={abertas} marcadas={MARCADAS} pilulaAberta={pilulaAberta} texto={(a) => a.descricao}
      validas={CATS8 as never} frequentesDoTipo={FREQ_DO_TIPO} onMarcar={() => {}} onPilula={() => {}} onEscolher={() => {}} />)
  const pilulas = (h: string) => [...h.matchAll(/data-pilula="(tem|falta)" data-pilula-conta="([^"]+)"[^>]*>([^<]+)<\/button>/g)].map((m) => ({ estado: m[1], conta: m[2], texto: m[3] }))

  it('⭐ SOMA FECHA N:1 (a lei visual) — toda linha com pílula; 16,30 roxa · 274,74 âmbar aberta com os chips do credor', () => {
    const h = listaCristian(ABERTAS_CRISTIAN, SEM_NOME)
    const p = pilulas(h)
    expect(p).toHaveLength(ABERTAS_CRISTIAN.length)
    expect(p.map((x) => x.texto)).toEqual(CRISTIAN.porValor!.map((c) => c.cat ?? TEXTO_DAR_NOME))
    expect(p.filter((x) => x.estado === 'falta').map((x) => x.conta)).toEqual([SEM_NOME])
    // as duas marcadas estão marcadas; os chips moram SOB a linha sem nome (e só nela)
    expect([...h.matchAll(/data-aberta="([^"]+)" data-marcada="true"/g)].map((m) => m[1])).toEqual(MARCADAS)
    expect([...h.matchAll(/data-chips-da-pilula="([^"]+)"/g)].map((m) => m[1])).toEqual([SEM_NOME])
    expect(h.indexOf(`data-aberta="${SEM_NOME}"`)).toBeLessThan(h.indexOf(`data-chips-da-pilula="${SEM_NOME}"`))
    // a ordem da linha é a da lei: caixa · texto · PÍLULA · valor
    const linha = h.slice(h.indexOf(`data-aberta="${SEM_NOME}"`), h.indexOf(`data-chips-da-pilula="${SEM_NOME}"`))
    expect(visivel(linha.slice(linha.indexOf('>') + 1, linha.lastIndexOf('<'))).trim()).toMatch(/duda · vence 23\/11 · nascida da NF ✓ dar nome ⌄ 274,74$/)
  })
  it('⭐ a HDI (busca "seguro") também ganhou pílula: Energia Elétrica', () => {
    expect(HDI.porValor!.every((c) => c.cat || c.semCat)).toBe(true)
    const abertas = HDI.porValor!.map((c, i) => ({ id: `h${i}`, tipo: 'PAGAR' as const, descricao: c.ds, fornecedor: null, valor: c.v, vencimento: null, origem: 'MANUAL' as const, categoria: c.cat ?? null }))
    const h = renderToStaticMarkup(<ListaDeContasComPilula contas={abertas} marcadas={[]} pilulaAberta={null} texto={(a) => a.descricao} validas={CATS8 as never} frequentesDoTipo={[]} onMarcar={() => {}} onPilula={() => {}} onEscolher={() => {}} />)
    expect(pilulas(h).map((x) => x.texto)).toEqual(['Energia Elétrica'])
  })

  // ── as pílulas nos 4 lugares, na LINHA DA MESA de verdade ──
  const apoio8 = (l: LinhaDaCaixaDTO, abertas: ContaAberta[]): ApoioDaMesa => ({
    empresaId: 'e1', categorias: CATS8 as never, frequentes: { EXPENSE: FREQ_DO_TIPO, INCOME: [] }, abertas, cartoes: [], contratos: [], investimentos: [],
    linhasPorId: new Map([[l.id, l]]),
    quase: { [l.id]: quasePalpitesPorNome({ descricao: l.descricao, valor: Math.abs(l.valor), data: l.data, sentido: l.sentido }, abertas) },
  })
  const render8 = (l: LinhaDaCaixaDTO, abertas: ContaAberta[], extra: Partial<Parameters<typeof LinhaDaMesa>[0]> = {}) =>
    renderToStaticMarkup(<LinhaDaMesa l={l} apoio={apoio8(l, abertas)} par={null} desconhecido={false} ativa={false} ocupado={false} erro={null} pedeCategoria={false} onExecutar={() => {}} onFocar={() => {}} trocaPedida={null} {...extra} />)
  const LINHA_CRISTIAN = base({ id: 'cris', valor: CRISTIAN.v, data: '2026-11-23', descricao: 'Cristian de Matos Fortes - Transferência | Pix', conta: 'stone' })

  it('lugar 1 · BUSCA MANUAL ("outra conta a pagar…" → CASAR COM CONTA A PAGAR): toda conta da lista tem pílula', () => {
    const h = render8(LINHA_CRISTIAN, ABERTAS_CRISTIAN, { trocaPedida: 1 })
    expect(h).toContain('data-find-match')
    const linhas = [...h.matchAll(/data-aberta="([^"]+)"/g)].map((m) => m[1])
    expect(linhas).toHaveLength(ABERTAS_CRISTIAN.length)
    expect(pilulas(h).map((x) => x.conta)).toEqual(linhas)
    // nada marcado = OK apagado
    expect(h).toContain('data-ok="off"')
  })
  it('lugar 2 · SOMA FECHA N:1 — a lista da busca é a ListaDeContasComPilula, e o OK passa pela trava única (uso, sem comentário)', () => {
    const LDM = ler('components/conciliacao/mesa/linha-da-mesa.tsx')
    expect(LDM.match(/<ListaDeContasComPilula /g) ?? []).toHaveLength(1)
    expect(LDM).not.toContain('achadas.map(')
    const caso = LDM.slice(LDM.indexOf("case 'CASAR': {"), LDM.indexOf("case 'CATEGORIA': {"))
    expect(caso).toContain('if (!buscaPodeGravar({ marcadas, valorDe: ')
    expect(caso).toContain('quadro: qm, nomeDe })) return null')
    // ⛔ a régua velha (só a soma / só o quadro) não volta como porta paralela
    expect(caso).not.toMatch(/s\.fecha\)|qm\.respondido \?|somaFecha\(/)
    // a pílula que abre sozinha é a 1ª marcada SEM nome (a mesma régua do OK)
    expect(LDM).toContain('const semNomeMarcadas = reguaDoLote({ fecha: somaMarcadas.fecha, marcadas, nomeDe }).semNome')
    expect(LDM).toContain('pilulaAberta !== undefined ? pilulaAberta : (semNomeMarcadas[0] ?? null)')
  })
  it('lugar 3 · CARTÃO DO CASAMENTO R112 — a pílula SEMPRE: com nome (roxa) e sem nome ("dar nome ⌄", R113 segue)', () => {
    const conta = (categoria: string | null): ContaAberta => ({ ...ABERTAS_CRISTIAN[1], id: 'duda', fornecedor: 'Cristian de Matos', valor: 300, categoria, categoriaId: idDaCat(categoria ?? undefined) })
    const com = render8(LINHA_CRISTIAN, [conta('Matéria-Prima - Alimentos')], { quasePedido: { n: 1, seq: 1 } })
    expect(com).toContain('data-cartao-unico')
    expect(pilulas(cartaoDaResposta(com))).toEqual([{ estado: 'tem', conta: 'duda', texto: 'Matéria-Prima - Alimentos' }])
    expect(com).toContain('data-ok="go"')
    const sem = render8(LINHA_CRISTIAN, [conta(null)], { quasePedido: { n: 1, seq: 1 } })
    expect(pilulas(cartaoDaResposta(sem))).toEqual([{ estado: 'falta', conta: 'duda', texto: TEXTO_DAR_NOME }])
    expect(sem).toContain('data-dar-nome'); expect(sem).toContain('data-ok="off"')
  })
  it('lugar 4 · QUADRO R88 — o palpite de casar com diferença mostra a pílula da conta logo acima do quadro', () => {
    const contaP: ContaAberta = { id: 'p1', tipo: 'PAGAR', descricao: 'CEEE fatura out', fornecedor: 'CEEE', valor: 110, vencimento: '2026-11-10', origem: 'MANUAL', categoria: 'Energia Elétrica', categoriaId: 'luz' }
    const palpite = { acao: 'CASAR_PAGAR' as const, familia: '🧾 CASAR COM CONTA A PAGAR', titulo: 'CEEE', detalhe: 'manual', diferenca: 'paga a mais 25,00', botao: '', alvo: { contaId: 'p1' }, confianca: 'MEDIA' as const, diferencaValor: 25, alvoDetalhe: { descricao: 'CEEE fatura out', valor: 110, vencimento: '2026-11-10', fornecedor: 'CEEE' } }
    const l = base({ id: 'ceee', valor: 135, data: '2026-11-20', descricao: 'CEEE EQUATORIAL', palpite: palpite as never, categoriaDaConta: 'Energia Elétrica' })
    const h = render8(l, [contaP])
    expect(h).toContain('data-quadro-diferenca')
    expect(pilulas(h)).toEqual([{ estado: 'tem', conta: 'p1', texto: 'Energia Elétrica' }])
    expect(h.indexOf('data-pilula=')).toBeLessThan(h.indexOf('data-quadro-diferenca'))
    // o nome vem FRESCO das abertas (a troca pela pílula aparece sem recarregar a caixa)
    expect(pilulas(render8(l, [{ ...contaP, categoria: 'Embalagens' }]))[0].texto).toBe('Embalagens')
    // sem nome → âmbar, e o "dar nome" de sempre logo abaixo
    const sem = render8({ ...l, categoriaDaConta: null }, [{ ...contaP, categoria: null, categoriaId: null }])
    expect(pilulas(sem)[0]).toMatchObject({ estado: 'falta', texto: TEXTO_DAR_NOME })
    expect(sem).toContain('data-seletor-categoria')
  })
  it('⭐ 2.2 — PEDE_CATEGORIA não é beco: a mesa relê as contas e a pílula da que falta abre sozinha (uso, sem comentário)', () => {
    const MESA = ler('components/conciliacao/mesa/mesa-de-dois-livros.tsx')
    expect(MESA).toContain("if (code === 'PEDE_CATEGORIA') { setPedeCat((x) => ({ ...x, [l.id]: true })); void carregar() }")
    const LDM = ler('components/conciliacao/mesa/linha-da-mesa.tsx')
    expect(LDM).toContain('if (pedeCategoria !== ultimoPede) { setUltimoPede(pedeCategoria); if (pedeCategoria) setPilulaAberta(undefined) }')
  })
  it('⛔ R85 — a pílula grava pela porta de sempre: /api/conciliacao/dar-nome → darNomeAsContas, a MESMA do set_category de Contas a Pagar', () => {
    const MESA = ler('components/conciliacao/mesa/mesa-de-dois-livros.tsx')
    expect(MESA).toContain("postar<{ categoria: { id: string; nome: string } }>('/api/conciliacao/dar-nome', { empresaId, contaIds, categoryId })")
    expect(ler('app/api/conciliacao/dar-nome/route.ts')).toContain('await darNomeAsContas(prisma, ctx, {')
    const BULK = ler('app/api/empresas/[id]/contas-pagar/bulk/route.ts')
    expect(BULK).toContain("await darNomeAsContas(prisma, ctx, { companyId: empresaId, ids: found.map((t) => t.id), categoryId: parsed.categoryId, via: 'contas-a-pagar', request })")
    // ⛔ nenhuma outra gravação de categoria nas duas casas (a porta tem dono)
    for (const f of [BULK, ler('app/api/conciliacao/dar-nome/route.ts'), ler('components/conciliacao/mesa/pilula-da-categoria.tsx')]) expect(f).not.toMatch(/data: \{ categoryId/)
    // ⛔ e nunca o PUT da escada de status (numa conta ABERTA, categoria ⇒ RECONCILED e ela sumiria das abertas)
    expect(ler('components/conciliacao/mesa/pilula-da-categoria.tsx')).not.toContain('/api/transacoes/')
    expect(MESA.match(/\/api\/transacoes\//g) ?? []).toHaveLength(0)
  })
  it('⛔ zero emoji e zero prosa nova: o que a pílula escreve é o nome, "dar nome ⌄" e "buscar categoria…" (as palavras da lei)', () => {
    expect(LEI).toContain(TEXTO_DAR_NOME); expect(LEI).toContain(TEXTO_BUSCAR_CATEGORIA)
    const h = listaCristian(ABERTAS_CRISTIAN, SEM_NOME)
    const v = visivel(h.replace(/<span class="min-w-0[^"]*">[^<]*<\/span>/g, ''))
    expect(v.match(/\p{Extended_Pictographic}/gu) ?? []).toEqual([])
    const sobra = v.replace(/[\d.,]+/g, ' ').split(/\s+/).join(' ')
    for (const c of CATS8) expect(sobra.replaceAll(c.name, '')).not.toContain(c.name)
    expect(sobra.replace(/Matéria-Prima - Alimentos · frequente do credor|Matéria-Prima - Hortifruti|Matéria-Prima - Alimentos|Energia Elétrica|Embalagens|dar nome ⌄|buscar categoria…|✓/g, '').trim()).toBe('')
  })
  it('R84 — a pele da pílula por VALOR: cada token e cada medida estão no <style> da lei v8', () => {
    const lcat = regra('.lcat'), falta = regra('.lcat.falta'), fr = regra('.freqrow'), fc = regra('.fchip'), on = regra('.fchip.on')
    expect(lcat).toContain(`font-size:${PILULA.px.fonte}px`); expect(lcat).toContain('font-weight:800'); expect(lcat).toContain('border-radius:999px')
    expect(lcat).toContain(`padding:${PILULA.px.padY}px ${PILULA.px.padX}px`); expect(lcat).toContain(`background:${PILULA.tem.fundo}`)
    expect(lcat).toContain(`color:${PILULA.tem.tinta}`); expect(lcat).toContain(`max-width:${PILULA.px.max}px`); expect(lcat).toContain('text-overflow:ellipsis')
    expect(falta).toContain(`background:${PILULA.falta.fundo}`); expect(falta).toContain(`color:${PILULA.falta.tinta}`); expect(falta).toContain(`border:${PILULA.falta.borda}`)
    expect(fr).toContain(`gap:${PILULA.px.gap}px`); expect(fr).toContain(`margin:${PILULA.px.acima}px 0 ${PILULA.px.abaixo}px ${PILULA.px.recuo}px`)
    expect(fc).toContain(`font-size:${PILULA.px.chip}px`); expect(fc).toContain(`padding:${PILULA.px.chipY}px ${PILULA.px.chipX}px`)
    expect(fc).toContain(`border:${PILULA.chip.borda}`); expect(fc).toContain(`background:${PILULA.chip.fundo}`); expect(fc).toContain(`color:${PILULA.chip.tinta}`)
    expect(on).toContain(`background:${PILULA.chipOn.fundo}`); expect(on).toContain(`color:${PILULA.chipOn.tinta}`); expect(on).toContain(`box-shadow:${PILULA.chipOn.sombra}`)
    // e o render usa ESSES tokens (o primeiro chip "on", a pílula âmbar tracejada)
    const h = listaCristian(ABERTAS_CRISTIAN, SEM_NOME)
    expect(h).toContain(`border:${PILULA.falta.borda}`); expect(h).toContain(`box-shadow:${PILULA.chipOn.sombra}`)
  })
})
