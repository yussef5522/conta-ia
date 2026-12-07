/**
 * ⭐⭐⭐ GUARD v10 — A FAMÍLIA (R123) + O FAROL POR VALOR (R124), lei `docs/conciliacao-referencia.html`
 * v10 APROVADA, TELA 1F `#w1f`.
 *
 * As travas (replantadas contra o defeito no sprint — REGRA 11):
 *  1. FAMÍLIA NUNCA CONFIRMA SOZINHA — nunca "pronto", nunca ALTA, nunca caso PALPITE: só a prévia.
 *  2. FAROL QUE FALA — 5.000 no meio de 99,90 vem desmarcado; 199,80 passa; grupo de 4 não tem farol.
 *  3. PRÓPRIA EMPRESA FORA — a família não a conta, não a aprende.
 *  4. OFERTA COM CONTAGEM — o 2º nível diz "N na caixa · P pagadores" e "SEMPRE PELO LOTE".
 * ⚠️ O código é lido SEM comentário.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import vm from 'node:vm'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  familiaDaDescricao, padraoDaFamilia, lerPadraoDaFamilia, contagemDaFamilia, nomeDaFamilia, PREFIXOS_DA_FAMILIA, ETIQUETA_DA_FAMILIA,
} from '@/lib/conciliacao/familia'
import { palpiteDaFamilia, palpiteDaRegra, type RegrasDaCaixa } from '@/lib/conciliacao/regras-na-caixa'
import { ehPronto, casoDoPalpite, daFamiliaNoLote, entraNoLote, corpoDoGesto } from '@/lib/conciliacao/prontos'
import { escolherPalpite, type PalpiteDaLinha } from '@/lib/conciliacao/palpite-da-linha'
import {
  foraPeloValor, farolValor, mediana, gruposDaPrevia, marcadasIniciais, totalDaPrevia, cabecalhoDaPrevia, FAROL_DO_VALOR, type LinhaDaPrevia,
} from '@/lib/conciliacao/previa-do-lote'
import { buildRuleIndex } from '@/lib/ai-categorizer/predict'
import { PreviaDoLote } from '@/components/conciliacao/mesa/previa-do-lote'

const RAIZ = join(__dirname, '..', '..')
const LEI = readFileSync(join(RAIZ, 'docs/conciliacao-referencia.html'), 'utf8')
const SCRIPT = LEI.slice(LEI.lastIndexOf('<script>') + 8, LEI.lastIndexOf('</script>'))
const semComentario = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
const ler = (p: string) => semComentario(readFileSync(join(RAIZ, p), 'utf8'))
const MESA = ler('components/conciliacao/mesa/mesa-de-dois-livros.tsx')
const PRONTOS = ler('lib/conciliacao/prontos.ts')
const REGRAS = ler('lib/conciliacao/regras-na-caixa.ts')
/** o bloco de uma função: pula a ASSINATURA (parênteses balanceados) e lê o corpo por chaves balanceadas */
function corpo(src: string, inicio: string): string {
  const i = src.indexOf(inicio); if (i < 0) throw new Error(`não achei ${inicio}`)
  let j = src.indexOf('(', i), p = 0
  for (; j < src.length; j++) { if (src[j] === '(') p++; else if (src[j] === ')') { p--; if (p === 0) break } }
  let n = 0
  for (let k = src.indexOf('{', j); k < src.length; k++) { if (src[k] === '{') n++; else if (src[k] === '}') { n--; if (n === 0) return src.slice(i, k + 1) } }
  throw new Error('bloco aberto')
}

const ALUNO = (i: number) => `RECEBIMENTO PIX-PIX_CRED ${11111111100 + i} ALUNO ${String.fromCharCode(65 + (i % 26))}${String.fromCharCode(65 + Math.floor(i / 26))} SILVA`
const regrasCom = (dreGroup = 'RECEITA_BRUTA'): RegrasDaCaixa => ({
  index: buildRuleIndex('A', []), contaDescricao: new Map(), vezesPorRegra: new Map(),
  categorias: new Map([['mens', { name: 'Receita de Mensalidades', dreGroup, type: 'INCOME' }]]),
  familias: new Map([[padraoDaFamilia('sicredi', 'ENTRADA', 'RECEBIMENTO PIX'), { id: 'fam', categoryId: 'mens', vezes: 0 }]]),
})
const pFam = (valor: number) => escolherPalpite([palpiteDaFamilia(regrasCom(), { description: ALUNO(1), type: 'CREDIT', bankAccountId: 'sicredi' })!], 'ENTRADA', valor)!

describe('a lei v10 é a aprovada e roda', () => {
  it('título v10 + TELA 1F + 40 pinos OK; o farol da lib = o da lei', () => {
    // a lei é UMA (o arquivo versionado): a v11 (03/12 17h36) segue trazendo a tela e os pinos desta campanha
    expect(LEI).toContain('<title>CONCILIAÇÃO (financeiro) — referência v11 APROVADA</title>')
    expect(LEI).toContain('id="w1f"')
    const ctx: Record<string, unknown> = { console: { log: () => {} } }
    vm.createContext(ctx)
    vm.runInContext(`${SCRIPT}\n;globalThis.__r=rodaPinos();globalThis.__n=PINOS.length;globalThis.__f=farolValor;globalThis.__R=R124;globalThis.__L=LOTE_V10`, ctx)
    expect(ctx.__r).toBe('PINOS OK')
    expect(ctx.__n).toBe(43)
    const leiFarol = ctx.__f as (v: number, m: number, n: number) => boolean
    for (const [v, m, n] of [[5000, 99.9, 38], [199.8, 99.9, 38], [5000, 99.9, 4], [299.7, 99.9, 5], [299.71, 99.9, 5], [0, 0, 9]]) expect(farolValor(v!, m!, n!)).toBe(leiFarol(v!, m!, n!))
    const R = ctx.__R as { minItens: number; multiploDaMediana: number }
    expect([FAROL_DO_VALOR.minimo, FAROL_DO_VALOR.multiplo]).toEqual([R.minItens, R.multiploDaMediana])
  })
})

describe('R123 — o prefixo da operação é DECLARADO (medido em prod, 03/12)', () => {
  it('Sicredi: PIX_CRED / PIX_CRE (truncado) / PIX-CX na entrada; PIX_DEB na saída; nome e documento são o resto', () => {
    expect(familiaDaDescricao('RECEBIMENTO PIX-PIX_CRED 12345678900 IRONILDA F BATISTA', 'ENTRADA')).toEqual({ prefixo: 'RECEBIMENTO PIX', pagador: 'IRONILDA F BATISTA' })
    expect(familiaDaDescricao('RECEBIMENTO PIX-PIX_CRE 98765 ANGELICA', 'ENTRADA')?.prefixo).toBe('RECEBIMENTO PIX')
    expect(familiaDaDescricao('RECEBIMENTO PIX-CX 4455 ETIELEN', 'ENTRADA')?.prefixo).toBe('RECEBIMENTO PIX-CX')
    expect(familiaDaDescricao('PAGAMENTO PIX-PIX_DEB 123 FORNECEDOR X', 'SAIDA')?.prefixo).toBe('PAGAMENTO PIX')
    // direção errada, Banrisul, Stone: sem cara de família (um nível só)
    expect(familiaDaDescricao('PAGAMENTO PIX-PIX_DEB 123 X', 'ENTRADA')).toBeNull()
    for (const d of ['PIX RECEBIDO - R C A', 'STONE CRED VISA 2000', 'JUROS DE MORA 123', 'RECEBIMENTO PIX-PIX_CREDITO 1 X']) expect(familiaDaDescricao(d, 'ENTRADA')).toBeNull()
    expect(PREFIXOS_DA_FAMILIA.map((f) => f.banco)).toEqual(['Sicredi', 'Sicredi', 'Sicredi'])
  })
  it('a chave é conta + direção + operação — nenhum número, nenhum nome', () => {
    const p = padraoDaFamilia('acc1', 'ENTRADA', 'RECEBIMENTO PIX')
    expect(p).toBe('acc1|E|RECEBIMENTO PIX')
    expect(lerPadraoDaFamilia(p)).toEqual({ bankAccountId: 'acc1', sentido: 'ENTRADA', prefixo: 'RECEBIMENTO PIX' })
    expect(corpo(REGRAS, 'export async function aprenderAFamilia(')).not.toMatch(/amount|valor/)
    expect(corpo(REGRAS, 'export function palpiteDaFamilia(')).not.toMatch(/amount|valor/)
  })
})

describe('⛔ trava 1 — a FAMÍLIA NUNCA CONFIRMA SOZINHA (em nenhuma confiança)', () => {
  it('o palpite é sempre MÉDIA, com a etiqueta própria — e só entra no lote pela porta da prévia', () => {
    const p = pFam(99.9)
    expect(p).toMatchObject({ familia: ETIQUETA_DA_FAMILIA, confianca: 'MEDIA', alvo: { familia: true, familiaNoLote: true } })
    expect(ehPronto(p, { categoriaDaConta: null })).toBe(false)
    expect(daFamiliaNoLote(p)).toBe(true)
    expect(entraNoLote(p, { categoriaDaConta: null })).toBe(true)
    // ⛔ mesmo forçada a ALTA, a família não vira pronto nem caso PALPITE
    const forcada: PalpiteDaLinha = { ...p, confianca: 'ALTA' }
    expect(ehPronto(forcada, { categoriaDaConta: null })).toBe(false)
    expect(casoDoPalpite(forcada, true, null)).toBeNull()
    // família cuja categoria não encerra a linha não entra nem no lote
    const pMerc = escolherPalpite([palpiteDaFamilia(regrasCom('CUSTO_PRODUTO_VENDIDO'), { description: ALUNO(1), type: 'CREDIT', bankAccountId: 'sicredi' })!], 'ENTRADA', 99.9)
    expect(daFamiliaNoLote(pMerc)).toBe(false)
  })
  it('estrutural: o 1º gesto do ehPronto recusa a família; o palpite dela não conhece ALTA', () => {
    expect(corpo(PRONTOS, 'export function ehPronto(')).toMatch(/^export function ehPronto\([^)]*\): boolean \{\s*if \(ehDaFamilia\(p\)\) return false/)
    const fam = corpo(REGRAS, 'export function palpiteDaFamilia(')
    expect(fam).toContain("confianca: 'MEDIA'")
    expect(fam).not.toContain("'ALTA'")
    // o pagador (mais específico) vence a família: ela só fala quando NENHUMA regra falou
    expect(corpo(REGRAS, 'export function palpiteDaRegra(')).toContain('if (!p?.categoryId) return palpiteDaFamilia(r, l)')
  })
  it('o rótulo e as bandeiras da tela nunca viajam pro resolver', () => {
    const c = corpoDoGesto('e', 't', 'RECEBIMENTO_VENDA', pFam(99.9).alvo)
    for (const k of ['familia', 'familiaNoLote', 'regraRotulo', 'regraId']) expect(c).not.toHaveProperty(k)
    expect(c).toMatchObject({ categoryId: 'mens' })
  })
})

describe('⛔ trava 2 — o FAROL POR VALOR fala (R124)', () => {
  const linhas = (vs: number[]): LinhaDaPrevia[] => vs.map((v, i) => ({ id: `l${i}`, data: '2026-11-30', descricao: ALUNO(i), valor: v, palpite: pFam(v) }))
  it('o caso da lei: 36×99,90 + 199,80 + 5.000 → só o 5.000 desmarcado; 37 marcadas', () => {
    const vs = [...Array(36).fill(99.9), 199.8, 5000]
    expect(mediana(vs)).toBe(99.9)
    expect([...foraPeloValor(vs.map((v, i) => ({ id: `l${i}`, valor: v })))]).toEqual(['l37'])
    const g = gruposDaPrevia(linhas(vs))
    expect(g).toHaveLength(1)
    expect(g[0]!.linhas[0]!.id).toBe('l37')
    expect(g[0]!.motivoDoFora.get('l37')).toBe('VALOR')
    const m = marcadasIniciais(g)
    expect(totalDaPrevia(g, m).n).toBe(37)
    expect(m.has('l36')).toBe(true) // 199,80 passa
    expect(cabecalhoDaPrevia(g)).toBe('38 prontas · 1 família')
    const html = renderToStaticMarkup(<PreviaDoLote grupos={g} onConfirmar={() => {}} onFechar={() => {}} ocupado={false} />)
    expect(html).toContain('valor fora do padrão — desmarcada')
    expect(html).toContain('⚙ FAMÍLIA · RECEBIMENTO PIX')
    expect(html).toContain('✓ confirmar 37')
  })
  it('grupo de 4 não tem farol; o farol vale no lote INTEIRO (não só família)', () => {
    expect(foraPeloValor([99.9, 99.9, 99.9, 5000].map((v, i) => ({ id: `${i}`, valor: v }))).size).toBe(0)
    const P = (v: number) => escolherPalpite([palpiteDaRegra({ ...regrasCom(), familias: new Map(), contaDescricao: new Map([['acc|stone cred visa', { id: 'st', categoryId: 'mens', vezes: 1 }]]) }, { description: 'STONE CRED VISA 1', type: 'CREDIT', bankAccountId: 'acc' })!], 'ENTRADA', v)!
    const g = gruposDaPrevia([100, 110, 90, 105, 2000].map((v, i) => ({ id: `s${i}`, data: '2026-11-30', descricao: 'STONE CRED VISA', valor: v, palpite: P(v) })))
    expect(g[0]!.familia).toBe(false)
    expect([...g[0]!.foraDoPadrao]).toEqual(['s4'])
  })
})

describe('⛔ trava 3 — a PRÓPRIA EMPRESA fica fora da família', () => {
  it('a contagem não a conta; o aprender a recusa', () => {
    const ls = [
      { conta: 'sicredi', sentido: 'ENTRADA' as const, descricao: ALUNO(1) },
      { conta: 'sicredi', sentido: 'ENTRADA' as const, descricao: ALUNO(2) },
      { conta: 'sicredi', sentido: 'ENTRADA' as const, descricao: ALUNO(2) },
      { conta: 'sicredi', sentido: 'ENTRADA' as const, descricao: 'RECEBIMENTO PIX-PIX_CRED 123 PRO FIT ITAQUI LTDA', propriaEmpresa: true },
      { conta: 'banrisul', sentido: 'ENTRADA' as const, descricao: ALUNO(3) },
    ]
    expect(contagemDaFamilia(ls, { conta: 'sicredi', sentido: 'ENTRADA', prefixo: 'RECEBIMENTO PIX' })).toEqual({ naCaixa: 3, pagadores: 2 })
    // ⭐ R131 ① (v12) emenda a R120: a casa só fica fora quando é TRANSFERÊNCIA de verdade (nome + perna espelho)
    expect(corpo(REGRAS, 'export async function aprenderAFamilia(')).toMatch(/if \(await ehTransferenciaDaCasaPorId\(db, companyId, txId, empresa\)\) return null/)
  })
})

describe('⛔ trava 4 — a oferta em DOIS níveis, com a contagem na cara', () => {
  it('a lei diz o que a tela diz', () => {
    const w1f = LEI.slice(LEI.indexOf('id="w1f"'), LEI.indexOf('id="t2"'))
    for (const t of ['APRENDER ⌄', 'só I.F.B.', '1 pagador', 'a família · RECEBIMENTO PIX · entrada · sicredi', 'SEMPRE PELO LOTE', 'na caixa · ', 'pagadores', 'valor fora do padrão — desmarcada']) expect(w1f).toContain(t)
    expect(nomeDaFamilia('RECEBIMENTO PIX', 'ENTRADA', 'Sicredi')).toBe('a família · RECEBIMENTO PIX · entrada · sicredi')
  })
  it('a mesa: só oferece com cara de família, o 2º nível leva a contagem e o selo, e escolher abre a PRÉVIA (nunca grava linha)', () => {
    const ex = corpo(MESA, 'const executarAgora = useCallback(') // R128: o corpo do gesto mora no executarAgora (o executar só enfileira)
    expect(ex).toContain('const fam = familiaDaLinha({ descricao: l.descricao, pagador: l.contraparte }, l.sentido)') // R131 ④ — a porta única da família (texto OU campo próprio)
    expect(ex).toContain("l.palpite?.alvo.propriaEmpresa !== true")
    expect(MESA).toContain('valor={`${c.naCaixa} na caixa · ${c.pagadores} pagador${c.pagadores === 1 ? \'\' : \'es\'}`}')
    expect(MESA).toContain('extra={<SeloCurto t="SEMPRE PELO LOTE" tom="ng" />}')
    expect(MESA).toContain('valor="1 pagador"')
    const ap = corpo(MESA, 'const aprenderFamilia = useCallback(')
    expect(ap).toContain("'/api/conciliacao/regra-familia'")
    expect(ap).toContain('setPrevia({ filtro: r.familia.regraId })')
    expect(ap).not.toMatch(/bulk-confirmar|\/api\/conciliacao\/resolver|gravarLote/)
  })
  it('desativar a família = a porta de pausar (rastro), no painel de regras', () => {
    expect(MESA).toContain("{r.ativa ? (r.tipoMatch === TIPO_FAMILIA ? 'desativar' : 'pausar') : 'retomar'}")
    expect(MESA).toContain('`${ETIQUETA_DA_FAMILIA} · pegou ${r.vezes} pelo lote`')
    expect(ler('app/api/conciliacao/regra-familia/route.ts')).toContain("gesto: 'REGRA_DA_FAMILIA'")
  })
})
