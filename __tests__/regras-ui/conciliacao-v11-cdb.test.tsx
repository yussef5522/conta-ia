/**
 * ⭐⭐⭐ GUARD v11 — O BOLSO DO CDB (R125 · R126 · R127), lei `docs/conciliacao-referencia.html` v11 APROVADA,
 * TELA 1G `#w1g`.
 *
 * As travas (replantadas contra o defeito no sprint — REGRA 11):
 *  1. VENDA EM SWEEP SÓ COM A DUPLA — o resolver recusa; a fila e o PUT também; a mesa pergunta (voltar fácil).
 *  2. REGRA NUNCA NASCE DE SWEEP + VENDA — gesto, família, fila e o PUT (memória de fornecedor) perguntam antes.
 *  3. A PORTA QUE FALTAVA — o menu da MESA tem TRANSFERÊNCIAS E APLICAÇÕES nas duas direções.
 *  4. DETECTOR DECLARADO — os 3 textos medidos; RESGATE solto NÃO casa.
 *  5. BOLSO COM RASTRO — a posição inicial passa pela âncora (evento) + auditoria.
 * ⚠️ O código é lido SEM comentário.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import vm from 'node:vm'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  VARIANTES_DO_SWEEP, CDB_TARGET_CATEGORY, detectCdbNature, sweepDaLinha, sweepComVenda, bancoDaConta, TRAVA_DA_VENDA_EM_SWEEP,
  SECAO_DE_TRANSFERENCIAS, SELO_NAO_AFETA_DRE, SELO_NUNCA_E_VENDA,
} from '@/lib/cdb/detect'
import { palpiteDoCdb } from '@/lib/conciliacao/cdb-na-caixa'
import { escolherPalpite } from '@/lib/conciliacao/palpite-da-linha'
import { ehPronto, corpoDoGesto } from '@/lib/conciliacao/prontos'
import { modoDaResposta, ETIQUETAS } from '@/lib/conciliacao/regua-da-mesa'
import { secoesDaMesa, secoesDoMenu } from '@/lib/conciliacao/categorias-do-gesto'
import { gruposDaPrevia, cabecalhoDaPrevia, marcadasIniciais, somaPorSentido, categoriaCurta, farolDoValorVale, type LinhaDaPrevia } from '@/lib/conciliacao/previa-do-lote'
import { GRUPO_DA_PROPRIA_EMPRESA } from '@/lib/conciliacao/propria-empresa'
import { CDB } from '@/lib/conciliacao/pele-da-mesa'
import { TravaDaVenda } from '@/components/conciliacao/mesa/trava-da-venda'
import { valorDigitado } from '@/components/conciliacao/mesa/linha-da-mesa'

const RAIZ = join(__dirname, '..', '..')
const LEI = readFileSync(join(RAIZ, 'docs/conciliacao-referencia.html'), 'utf8')
const SCRIPT = LEI.slice(LEI.lastIndexOf('<script>') + 8, LEI.lastIndexOf('</script>'))
const W1G = LEI.slice(LEI.indexOf('id="w1g"'), LEI.indexOf('id="t2"'))
const semComentario = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
const ler = (p: string) => semComentario(readFileSync(join(RAIZ, p), 'utf8'))
/** a regra CSS da lei, por seletor exato */
const css = (sel: string) => { const m = LEI.match(new RegExp(`(?:^|[}\\s])${sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\{([^}]*)\\}`)); if (!m) throw new Error(`sem ${sel}`); return m[1]! }
/** o bloco de uma função: pula a ASSINATURA (parênteses balanceados) e lê o corpo por chaves balanceadas */
function corpo(src: string, inicio: string): string {
  const i = src.indexOf(inicio); if (i < 0) throw new Error(`não achei ${inicio}`)
  let j = src.indexOf('(', i), p = 0
  for (; j < src.length; j++) { if (src[j] === '(') p++; else if (src[j] === ')') { p--; if (p === 0) break } }
  let n = 0
  for (let k = src.indexOf('{', j); k < src.length; k++) { if (src[k] === '{') n++; else if (src[k] === '}') { n--; if (n === 0) return src.slice(i, k + 1) } }
  throw new Error('bloco aberto')
}
/** o trecho de um `case` do switch até o próximo `case '` */
const caso = (src: string, rotulo: string) => { const i = src.indexOf(rotulo); return src.slice(i, src.indexOf("case '", i + rotulo.length + 40)) }

const lei = () => {
  const ctx: Record<string, unknown> = { console: { log: () => {} } }
  vm.createContext(ctx)
  vm.runInContext(`${SCRIPT}\n;globalThis.__r=rodaPinos();globalThis.__n=PINOS.length;globalThis.__L={R125,R126,R127,CDB_NOV};globalThis.__fv=farolDoValorVale`, ctx)
  return ctx as { __fv: (g: { cdb: boolean; propriaEmpresa: boolean }) => boolean; __r: string; __n: number; __L: { R125: { variantes: string[]; palpiteCerto: { resgate: string; aplicacao: string }; grupoDasCategorias: string }; R126: Record<string, boolean>; R127: { bolsoTipo: string; rendimento: string }; CDB_NOV: { resgates: number; vResg: number; aplicacoes: number; vAplic: number; abertas: number } } }
}

describe('a lei v11 é a aprovada e o que ela pede existe na LIB', () => {
  it('título v11 + TELA 1G + 43 pinos OK', () => {
    expect(LEI).toContain('<title>CONCILIAÇÃO (financeiro) — referência v11 APROVADA</title>')
    expect(LEI).toContain('id="w1g"')
    const c = lei()
    expect(c.__r).toBe('PINOS OK')
    expect(c.__n).toBe(43)
  })
  it('P41 contra a lib: as 3 variantes DECLARADAS e o palpite certo são os da lei', () => {
    const { R125, R127 } = lei().__L
    expect(VARIANTES_DO_SWEEP.map((v) => v.texto)).toEqual(R125.variantes)
    expect(CDB_TARGET_CATEGORY.RESGATE).toBe(R125.palpiteCerto.resgate)
    expect(CDB_TARGET_CATEGORY.APLICACAO).toBe(R125.palpiteCerto.aplicacao)
    expect(R127.bolsoTipo).toBe('INVESTMENT')
  })
  it('os tokens da TELA 1G por VALOR: .m-cdb · .selo2.ng · .selo2.ros · .cconf (voltar verde inline) · título da seção', () => {
    expect(css('.m-cdb')).toBe(`background:${CDB.modo.fundo}`)
    expect(css('.selo2.ng')).toBe(`background:${CDB.seloNg.fundo};color:${CDB.seloNg.tinta};border-color:${CDB.seloNg.borda.replace('1px solid ', '')}`)
    expect(css('.selo2.ros')).toBe(`background:${CDB.seloRos.fundo};color:${CDB.seloRos.tinta};border-color:${CDB.seloRos.borda.replace('1px solid ', '')}`)
    const cconf = css('.cconf')
    for (const t of [`background:${CDB.trava.fundo}`, `border:${CDB.trava.borda}`, `color:${CDB.trava.tinta}`, `border-radius:${CDB.trava.raio}px`, `padding:${CDB.trava.padY}px ${CDB.trava.padX}px`, `font-size:${CDB.trava.px}px`]) expect(cconf).toContain(t)
    expect(W1G).toContain(`<b class="sim" style="background:${CDB.trava.voltar.fundo}">voltar</b><b class="nao">sim, é venda</b>`)
    expect(css('.cconf .nao')).toContain(`border-radius:${CDB.trava.venda.raio}px`)
    expect(W1G).toContain(`color:${CDB.secao.tinta}">${SECAO_DE_TRANSFERENCIAS}</b><span class="selo2 ng">${SELO_NAO_AFETA_DRE}</span>`)
  })
  it('as frases da TELA 1G saem da lib (etiqueta, selos, trava, sub, grupo da prévia, porta do bolso)', () => {
    for (const t of [`${ETIQUETAS.CDB.texto} <i`, SELO_NAO_AFETA_DRE, SELO_NUNCA_E_VENDA, TRAVA_DA_VENDA_EM_SWEEP, 'bolso CDB Banrisul → conta corrente',
      '⚙ CDB AUTOMÁTICO · bolso Banrisul', 'Transferências e Aplicações', '+77.595,09 · −36.995,76', 'informar posição inicial →', 'é transferência minha']) expect(W1G).toContain(t)
    expect(palpiteDoCdb('RESGATE', { id: 'r', name: CDB_TARGET_CATEGORY.RESGATE }, 'Banrisul', null).detalhe).toBe('bolso CDB Banrisul → conta corrente')
  })
})

describe('trava 4 — o detector DECLARADO (a ressalva do dossiê)', () => {
  it('as 3 variantes casam no sentido delas; o sinal trocado e a palavra solta não', () => {
    expect(sweepDaLinha('RESGATE CDB AUTOMATICO', 'CREDIT')?.natureza).toBe('RESGATE')
    expect(sweepDaLinha('Resgate Automático CDB', 'CREDIT')?.natureza).toBe('RESGATE')
    expect(sweepDaLinha('APLICACAO AUTOMATICA CDB', 'DEBIT')?.natureza).toBe('APLICACAO')
    expect(sweepDaLinha('APLICACAO AUTOMATICA CDB', 'CREDIT')).toBeNull() // estorno de aplicação não é sweep
    expect(sweepDaLinha('RESGATE CDB AUTOMATICO', 'DEBIT')).toBeNull()
    for (const d of ['RESGATE', 'RESGATE CONSORCIO GRUPO 12', 'RESGATE TITULO CAPITALIZACAO', 'APLICACAO EM FUNDO', 'RESGATE AUTOMATICO']) {
      expect(detectCdbNature(d), d).toBeNull()
      expect(sweepDaLinha(d, 'CREDIT'), d).toBeNull()
    }
  })
  it('sweepComVenda: só sweep + categoria de RECEITA', () => {
    expect(sweepComVenda('RESGATE CDB AUTOMATICO', 'CREDIT', 'INCOME')).toBe(true)
    expect(sweepComVenda('RESGATE CDB AUTOMATICO', 'CREDIT', 'TRANSFER')).toBe(false)
    expect(sweepComVenda('STONE CRED VISA', 'CREDIT', 'INCOME')).toBe(false)
  })
})

describe('R125 — o palpite do bolso: CDB ⇄ BOLSO, ALTA, pronto; o grupo próprio da prévia', () => {
  const pal = (n: 'RESGATE' | 'APLICACAO', v: number) => escolherPalpite([palpiteDoCdb(n, { id: n, name: CDB_TARGET_CATEGORY[n] }, 'Banrisul', null)], n === 'RESGATE' ? 'ENTRADA' : 'SAIDA', v)!
  it('etiqueta CDB, pronto (TRANSFERENCIA encerra a linha), nunca venda; o corpo não carrega o que é da tela', () => {
    const p = pal('RESGATE', 2295.09)
    expect(modoDaResposta({ acao: p.acao, familia: p.familia })).toBe('CDB')
    expect(p.acao).toBe('CATEGORIA')
    expect(ehPronto(p, { categoriaDaConta: null })).toBe(true)
    const corpoDoLote = corpoDoGesto('E', 't', p.acao, p.alvo)
    expect(corpoDoLote).toEqual({ empresaId: 'E', txId: 't', acao: 'CATEGORIA', categoryId: 'RESGATE' })
  })
  it('17 linhas → 1 grupo "17 prontas · 1 família", pílula por linha, entrada e saída separadas', () => {
    const ls: LinhaDaPrevia[] = [
      ...Array.from({ length: 11 }, (_, i) => ({ id: `r${i}`, data: `2026-11-${String(i + 1).padStart(2, '0')}`, descricao: 'RESGATE CDB AUTOMATICO', valor: 1000 + i, sentido: 'ENTRADA' as const, palpite: pal('RESGATE', 1000 + i) })),
      ...Array.from({ length: 6 }, (_, i) => ({ id: `a${i}`, data: `2026-11-${String(i + 1).padStart(2, '0')}`, descricao: 'APLICACAO AUTOMATICA CDB', valor: 900 + i, sentido: 'SAIDA' as const, palpite: pal('APLICACAO', 900 + i) })),
    ]
    const g = gruposDaPrevia(ls)
    expect(g).toHaveLength(1)
    expect([g[0]!.cdb, g[0]!.rotulo, g[0]!.categoria]).toEqual([true, 'CDB AUTOMÁTICO · bolso Banrisul', 'Transferências e Aplicações'])
    expect(cabecalhoDaPrevia(g)).toBe('17 prontas · 1 família')
    const x = somaPorSentido(g[0]!.linhas, marcadasIniciais(g))
    expect(x).toEqual({ entra: 11055, sai: 5415 })
    expect(categoriaCurta(CDB_TARGET_CATEGORY.RESGATE)).toBe('Resgate de Aplicação')
    expect(categoriaCurta(CDB_TARGET_CATEGORY.APLICACAO)).toBe('Aplicação Financeira')
  })
  // ⭐⭐ R124 EMENDADA (07/12) — o farol por VALOR não vale em grupo de transferência/sweep; vale em receita/despesa
  it('R124 emendada: o grupo CDB abre com as 17 MARCADAS mesmo com 7 pernas acima de 3× a mediana (o caso da profit)', () => {
    // 10 pernas pequenas + 7 grandes: mediana = a 9ª (pequena) → as 7 grandes passam de 3× (o farol antigo desmarcava as 7)
    const vs = [300, 310, 320, 330, 340, 350, 360, 370, 380, 390, 2500, 2600, 2700, 2800, 2900, 3000, 3100]
    const ls: LinhaDaPrevia[] = vs.map((v, i) => {
      const n = i % 2 ? 'APLICACAO' : 'RESGATE'
      return { id: `c${i}`, data: `2026-11-${String(i + 1).padStart(2, '0')}`, descricao: n === 'RESGATE' ? 'RESGATE CDB AUTOMATICO' : 'APLICACAO AUTOMATICA CDB', valor: v, sentido: n === 'RESGATE' ? 'ENTRADA' as const : 'SAIDA' as const, palpite: pal(n, v) }
    })
    const g = gruposDaPrevia(ls)
    expect(g).toHaveLength(1)
    expect(g[0]!.cdb).toBe(true)
    expect(g[0]!.foraDoPadrao.size).toBe(0)
    expect(marcadasIniciais(g).size).toBe(17)
  })
  it('R124 emendada: a transferência da PRÓPRIA empresa também não tem farol por valor', () => {
    const base = pal('RESGATE', 1)
    const p = { ...base, alvo: { categoryId: 'tr', regraId: GRUPO_DA_PROPRIA_EMPRESA } }
    const vs = [100, 100, 100, 100, 100, 9000]
    const g = gruposDaPrevia(vs.map((v, i) => ({ id: `p${i}`, data: '2026-11-01', descricao: 'PIX ENVIADO PROFIT', valor: v, palpite: p })))
    expect(g[0]!.propriaEmpresa).toBe(true)
    expect(marcadasIniciais(g).size).toBe(6)
  })
  it('R124 emendada: o grupo de MENSALIDADES continua desmarcando o 5.000 no meio dos 99,90 (o farol vale em receita)', () => {
    const base = pal('RESGATE', 1)
    const p = { ...base, familia: 'MENSALIDADE', alvo: { categoryId: 'rec', regraId: 'regra-mensalidade', regraRotulo: 'Mensalidades' } }
    const vs = [...Array(36).fill(99.9), 199.8, 5000]
    const g = gruposDaPrevia(vs.map((v, i) => ({ id: `m${i}`, data: '2026-11-01', descricao: 'PIX RECEBIDO', valor: v, sentido: 'ENTRADA' as const, palpite: p })))
    expect([g[0]!.cdb, g[0]!.propriaEmpresa]).toEqual([false, false])
    expect([...g[0]!.foraDoPadrao]).toEqual(['m37'])
    expect(g[0]!.motivoDoFora.get('m37')).toBe('VALOR')
    expect(marcadasIniciais(g).size).toBe(37)
  })
  it('R124 emendada: a régua da lib é a da LEI (farolDoValorVale aberto do arquivo, nas 4 combinações)', () => {
    const { __fv } = lei()
    for (const cdb of [true, false]) for (const propriaEmpresa of [true, false])
      expect(farolDoValorVale({ cdb, propriaEmpresa })).toBe(__fv({ cdb, propriaEmpresa }))
  })
  it('a lei fecha com os números reais da profit (o pino P43 rodado aqui contra a soma da lib)', () => {
    const { CDB_NOV } = lei().__L
    expect(CDB_NOV.abertas).toBe(CDB_NOV.resgates + CDB_NOV.aplicacoes)
  })
})

describe('trava 1 — VENDA EM SWEEP SÓ COM A DUPLA (as portas que gravam categoria)', () => {
  it('o resolver: no caso CATEGORIA/RECEBIMENTO_VENDA a recusa vem ANTES do update e o schema aceita só `true`', () => {
    const R = caso(ler('lib/conciliacao/resolver-linha.ts'), "case 'RECEBIMENTO_VENDA': {")
    const trava = R.indexOf('throw new ResolverError(TRAVA_DA_VENDA_EM_SWEEP, CODIGO_DA_VENDA_EM_SWEEP)')
    expect(trava).toBeGreaterThan(0)
    expect(R).toContain("if (sweep && catDoGesto?.type === 'INCOME' && input.vendaEmSweep !== true)")
    expect(trava).toBeLessThan(R.indexOf('db.transaction.update('))
    expect(ler('lib/conciliacao/schema-do-resolver.ts')).toContain('vendaEmSweep: z.literal(true).optional()')
  })
  it('a fila do fluxo recusa ANTES de classificar; o PUT de transação recusa sem a dupla', () => {
    const F = ler('lib/fluxo-caixa/resolver-fila.ts')
    const recusa = F.indexOf('throw new FilaDoFluxoError(CODIGO_DA_VENDA_EM_SWEEP')
    expect(recusa).toBeGreaterThan(0)
    expect(recusa).toBeLessThan(F.indexOf('await classifyWithLearning('))
    // R170 ② — a trava saiu do PUT pra UMA porta (`conferirVendaEmSweep`), que o PUT, o POST e o lote chamam
    // (o comportamento é provado contra o banco em __tests__/r170/sweep-tres-portas.integration.test.ts)
    for (const rota of ['app/api/transacoes/[id]/route.ts', 'app/api/transacoes/route.ts', 'app/api/transacoes/lote/route.ts']) {
      const P = ler(rota)
      expect(P, rota).toContain('await conferirVendaEmSweep(prisma, {')
      expect(P, rota).toContain('if (trava.recusa) return NextResponse.json(trava.recusa, { status: 422 })')
    }
  })
  it('a mesa: a recusa VENDA_EM_SWEEP vira a pergunta; "sim, é venda" reenvia com a dupla; voltar é o caminho fácil', () => {
    const M = ler('components/conciliacao/mesa/mesa-de-dois-livros.tsx')
    expect(M).toContain('if (code === CODIGO_DA_VENDA_EM_SWEEP) { setTravaVenda((x) => ({ ...x, [l.id]: { e, categoriaAnterior } })); return }')
    expect(M).toContain('corpo: { ...t.e.corpo, vendaEmSweep: true }')
    const h = renderToStaticMarkup(<TravaDaVenda onVoltar={() => {}} onVenda={() => {}} />)
    expect(h).toContain(TRAVA_DA_VENDA_EM_SWEEP)
    expect(h.indexOf('data-trava-voltar')).toBeLessThan(h.indexOf('data-trava-sim-venda'))
    expect(h).toContain(`background:${CDB.trava.voltar.fundo}`)
  })
})

describe('trava 2 — REGRA NUNCA NASCE DE SWEEP + VENDA (toda porta de aprender pergunta)', () => {
  it('gesto · família · fila · PUT (contraparte e memória de fornecedor)', () => {
    const REGRAS = ler('lib/conciliacao/regras-na-caixa.ts')
    for (const f of ['export async function aprenderDoGesto(', 'export async function aprenderAFamilia(']) {
      const b = corpo(REGRAS, f)
      expect(b, f).toContain('if (sweepComVenda(tx.description, tx.type, cat.type)) return null')
      expect(b.indexOf('sweepComVenda('), f).toBeLessThan(b.indexOf('db.aiLearningRule.upsert('))
    }
    expect(ler('lib/fluxo-caixa/resolver-fila.ts')).toContain('!sweepComVenda(t.description, t.type, tipoDoGesto)')
    const P = ler('app/api/transacoes/[id]/route.ts')
    expect(P).toContain('!vendaEmSweep &&\n      data.createCounterpartyRule &&')
    // estrutural: a CONDIÇÃO do `if` que envolve a memória de fornecedor (nunca janela de distância)
    const memoria = P.indexOf('await autoMemorizeVendor({')
    const seDoBloco = P.lastIndexOf('    if (\n', memoria)
    expect(P.slice(seDoBloco, P.indexOf(') {', seDoBloco))).toContain('!vendaEmSweep &&')
  })
  it('a caixa: o palpite do CDB TOMA O LUGAR de qualquer outro e a regra nunca vê o sweep', () => {
    const C = ler('lib/conciliacao/palpites-da-caixa.ts')
    const ramo = C.indexOf('if (sweep) {\n      candidatos.length = 0')
    expect(ramo).toBeGreaterThan(0)
    expect(ramo).toBeLessThan(C.indexOf('palpiteDaRegra(regras'))
    expect(C).toContain('} else if (candidatos.length === 0 && daCasa) {')
  })
})

describe('trava 3 — A PORTA QUE FALTAVA: o menu da MESA, nas duas direções', () => {
  const cats = [
    { id: 'r', name: 'Resgate de Aplicação (entrada)', type: 'TRANSFER', dreGroup: 'TRANSFERENCIA' },
    { id: 'a', name: 'Aplicação Financeira (saída)', type: 'TRANSFER', dreGroup: 'TRANSFERENCIA' },
    { id: 'x', name: 'Aporte inativo', type: 'TRANSFER', dreGroup: 'TRANSFERENCIA', isActive: false },
    { id: 'c', name: 'Receita Cartão', type: 'INCOME', dreGroup: 'RECEITA_BRUTA' },
    { id: 'd', name: 'Material', type: 'EXPENSE', dreGroup: 'DESPESAS_ADMINISTRATIVAS' },
  ]
  it('entrada e saída terminam na seção (com o selo, só ativas); o menu de sempre fica como estava', () => {
    for (const s of ['ENTRADA', 'SAIDA'] as const) {
      const m = secoesDaMesa(cats, s)
      expect(m[m.length - 1]).toMatchObject({ titulo: SECAO_DE_TRANSFERENCIAS, selo: SELO_NAO_AFETA_DRE })
      expect(m[m.length - 1]!.itens.map((c) => c.id)).toEqual(['a', 'r'])
      expect(secoesDoMenu(cats, s).flatMap((x) => x.itens).some((c) => c.dreGroup === 'TRANSFERENCIA')).toBe(false)
    }
  })
  it('a MESA usa o menu da mesa (linha e vista)', () => {
    const L = ler('components/conciliacao/mesa/linha-da-mesa.tsx')
    expect(L).toContain('const validas = useMemo(() => secoesDaMesa(apoio.categorias, l.sentido)')
    expect(L).toContain('transferencias.itens.map((c) => (')
    expect(L).not.toMatch(/\bsecoesDoMenu\(/)
    expect(ler('components/conciliacao/mesa/vista-das-conciliadas.tsx')).toContain('secoesDaMesa(categorias, sentido)')
    // (a caixa antiga, que seguia no `secoesDoMenu`, morreu na faxina fase 1 de 07/12)
  })
})

describe('trava 5 — O BOLSO: posição com rastro, /cdb-reclass pela porta única', () => {
  it('informarPosicaoInicial passa pela âncora (evento) e pela auditoria — nunca grava a posição direto', () => {
    const B = corpo(ler('lib/cdb/bolso.ts'), 'export async function informarPosicaoInicial(')
    expect(B).toContain('await definirAncoraDeAbertura(db, {')
    expect(B).toContain('await logAudit(ctx, {')
    expect(B).not.toMatch(/openingBalance\s*:/)
  })
  it('o confirm do /cdb-reclass não escreve em transaction: chama a sequência do resolver', () => {
    const R = ler('app/api/empresas/[id]/cdb-reclass/confirm/route.ts')
    expect(R).not.toMatch(/\.transaction\.update\(/)
    expect(R).toContain('reclassificarCdb(prisma, ctx, empresaId, body.assignments')
    const L = ler('lib/cdb/reclassificar.ts')
    expect(L).not.toMatch(/\.transaction\.update\(/)
    expect(L).toContain('comAntesDoGesto(db, ctx, { companyId: empresaId, txId: a.txId, acao: \'CATEGORIA\' }')
    expect(L).toContain("() => resolverLinha({ companyId: empresaId, txId: a.txId, acao: 'CATEGORIA', categoryId: a.categoryId")
  })
  it('o banco do bolso e o valor digitado', () => {
    expect(bancoDaConta({ name: 'banrisul', bankName: null })).toBe('Banrisul')
    expect(bancoDaConta({ name: 'x', bankName: 'Banco do Brasil' })).toBe('Banco Do Brasil')
    expect(valorDigitado('18.500,40')).toBe(18500.4)
    expect(valorDigitado('R$ 1.234,5')).toBe(1234.5)
    expect(valorDigitado('18500.4')).toBe(18500.4)
    expect(valorDigitado('')).toBeNull()
    expect(valorDigitado('-5')).toBeNull()
  })
})
