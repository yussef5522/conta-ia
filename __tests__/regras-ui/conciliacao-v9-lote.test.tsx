/**
 * ⭐⭐⭐ GUARD v9 — O LOTE DO APRENDIZADO (R120 · R121 · R122), lei `docs/conciliacao-referencia.html`
 * v9 APROVADA (03/12 01h03), TELA 1E `#w1e`.
 *
 * As travas (cada uma replantada contra o defeito no sprint — REGRA 11):
 *  1. PRÉVIA ANTES DO L — o botão e a tecla L só ABREM a prévia; a única chamada ao lote mora no
 *     `gravarLote`, que só a prévia dispara. Esc fecha sem gravar.
 *  2. OUTLIER NUNCA MARCADO SOZINHO — o fora do padrão nasce desmarcado e no topo do grupo.
 *  3. PRÓPRIA EMPRESA NUNCA RECEITA — o palpite é transferência, a regra nunca a vê, e o gesto dela
 *     não ensina.
 *  4. AS MEDIDAS DA LEI — os tokens da prévia batem por VALOR com o <style> da lei.
 *  5. ZERO PROSA — a prévia só tem os textos da lei.
 * ⚠️ O código é lido SEM comentário (o arquivo que documenta o defeito não pode ser o que o absolve).
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import vm from 'node:vm'
import { renderToStaticMarkup } from 'react-dom/server'
import { PREVIA } from '@/lib/conciliacao/pele-da-mesa'
import {
  foraDoPadrao, formaDaDescricao, gruposDaPrevia, marcadasIniciais, totalDaPrevia, somaDoGrupo, idsMarcados,
  fatiasDoLote, confirmarEmFatias, teclaDaPrevia, LOTE_MAXIMO, type LinhaDaPrevia,
} from '@/lib/conciliacao/previa-do-lote'
import { palpiteDaPropriaEmpresa, palpiteDaRegra, type RegrasDaCaixa } from '@/lib/conciliacao/regras-na-caixa'
import { GRUPO_DA_PROPRIA_EMPRESA, SELO_DA_PROPRIA_EMPRESA } from '@/lib/conciliacao/propria-empresa'
import { pagadorEhAPropriaEmpresa, caraDeDestino } from '@/lib/fluxo-caixa/fila'
import { buildRuleIndex, casarContraparte, predictCategory } from '@/lib/ai-categorizer/predict'
import { ehPronto, corpoDoGesto } from '@/lib/conciliacao/prontos'
import { escolherPalpite, type PalpiteDaLinha } from '@/lib/conciliacao/palpite-da-linha'
import { PreviaDoLote } from '@/components/conciliacao/mesa/previa-do-lote'
import type { RuleSnapshot } from '@/lib/ai-categorizer/types'

const RAIZ = join(__dirname, '..', '..')
const LEI = readFileSync(join(RAIZ, 'docs/conciliacao-referencia.html'), 'utf8')
const STYLE = LEI.slice(LEI.indexOf('<style>'), LEI.indexOf('</style>'))
const SCRIPT = LEI.slice(LEI.lastIndexOf('<script>') + 8, LEI.lastIndexOf('</script>'))
const semComentario = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
const ler = (p: string) => semComentario(readFileSync(join(RAIZ, p), 'utf8'))
const regra = (sel: string) => { const i = STYLE.indexOf(`${sel}{`); if (i < 0) throw new Error(`a lei não tem ${sel}`); return STYLE.slice(i + sel.length + 1, STYLE.indexOf('}', i)) }
const ROOT = Object.fromEntries([...STYLE.slice(STYLE.indexOf(':root{'), STYLE.indexOf('}', STYLE.indexOf(':root{'))).matchAll(/--([\w]+):([^;]+);/g)].map((m) => [m[1], m[2].trim()]))
const valor = (sel: string, prop: string) => {
  const m = regra(sel).match(new RegExp(`(?:^|;)${prop}:([^;]+)`))
  if (!m) throw new Error(`${sel} sem ${prop}`)
  return m[1]!.trim().replace(/var\(--([\w]+)\)/g, (_, k: string) => ROOT[k] ?? k)
}

const MESA = ler('components/conciliacao/mesa/mesa-de-dois-livros.tsx')
const LINHA = ler('components/conciliacao/mesa/linha-da-mesa.tsx')
const COMP = ler('components/conciliacao/mesa/previa-do-lote.tsx')
const PALPITES = ler('lib/conciliacao/palpites-da-caixa.ts')

/** o corpo de uma função/const do arquivo (do nome até o fim do bloco, por chaves balanceadas) */
function corpo(src: string, inicio: string): string {
  const i = src.indexOf(inicio)
  if (i < 0) throw new Error(`não achei ${inicio}`)
  let k = src.indexOf('{', i); let n = 0
  for (let j = k; j < src.length; j++) { if (src[j] === '{') n++; else if (src[j] === '}') { n--; if (n === 0) return src.slice(i, j + 1) } }
  throw new Error('bloco aberto')
}

const palpite = (o: Partial<PalpiteDaLinha> & { alvo: Record<string, unknown> }): PalpiteDaLinha => ({
  acao: 'RECEBIMENTO_VENDA', familia: '⚙︎ REGRA APRENDIDA', titulo: 'Receita de Mensalidades', detalhe: '', diferenca: '✓', diferencaValor: 0, botao: '', confianca: 'ALTA', ...o,
})
const lin = (id: string, descricao: string, valor: number, p: PalpiteDaLinha, data = '2026-11-20'): LinhaDaPrevia => ({ id, descricao, valor, data, palpite: p })

describe('a lei v9 é a aprovada e o que ela pede existe', () => {
  it('título v9 + TELA 1E + PINOS OK em node', () => {
    // a lei é UMA (o arquivo versionado): a v11 (03/12 17h36) segue trazendo a tela e os pinos desta campanha
    expect(LEI).toContain('<title>CONCILIAÇÃO (financeiro) — referência v11 APROVADA</title>')
    expect(LEI).toContain('id="w1e"')
    const ctx: Record<string, unknown> = { console: { log: () => {} } }
    vm.createContext(ctx)
    vm.runInContext(`${SCRIPT}\n;globalThis.__r=rodaPinos();globalThis.__n=PINOS.length;globalThis.__L=LOTE_V9;globalThis.__R=R122`, ctx)
    expect(ctx.__r).toBe('PINOS OK')
    expect(ctx.__n).toBe(43)
    expect((ctx.__R as { lotesDe: number }).lotesDe).toBe(LOTE_MAXIMO)
  })
})

describe('⛔ trava 1 — a PRÉVIA vem antes do L (o lote nunca grava às cegas)', () => {
  it('o botão e a tecla L só ABREM a prévia', () => {
    expect(MESA).toMatch(/disabled=\{!prontos\.length\} onClick=\{\(\) => abrirPrevia\(\)\}/)
    expect(MESA).toContain("else if (a === 'lote') abrirPrevia()")
    expect(corpo(MESA, 'const abrirPrevia = useCallback(')).not.toContain('bulk-confirmar')
  })
  it('a ÚNICA chamada ao lote mora no gravarLote, e só a prévia o dispara', () => {
    expect(MESA.split("'/api/conciliacao/bulk-confirmar'").length - 1).toBe(1)
    expect(corpo(MESA, 'const gravarLote = useCallback(')).toContain("'/api/conciliacao/bulk-confirmar'")
    expect(MESA.split('gravarLote(').length - 1).toBe(1)
    expect(MESA).toContain('onConfirmar={(ids) => void gravarLote(ids)} onFechar={() => setPrevia(null)}')
  })
  it('Esc fecha SEM gravar: a tecla só fecha, e com a prévia aberta o teclado da mesa cala', () => {
    expect(teclaDaPrevia('Escape')).toBe('FECHAR')
    for (const k of ['Enter', 'l', 'L', ' ']) expect(teclaDaPrevia(k)).toBeNull()
    expect(COMP).toContain("if (teclaDaPrevia(e.key) === 'FECHAR') { e.preventDefault(); e.stopPropagation(); onFechar() }")
    expect(corpo(COMP, 'useEffect(() => {')).not.toContain('onConfirmar')
    expect(MESA).toContain('if (previa) return')
  })
  it('fatias de 200: cada id viaja UMA vez, na ordem, nenhuma fatia passa do limite da rota', async () => {
    const ids = Array.from({ length: 437 }, (_, i) => `t${i}`)
    expect(fatiasDoLote(ids).map((f) => f.length)).toEqual([200, 200, 37])
    const vistos: string[] = []
    const r = await confirmarEmFatias([...ids, 't3', 't7'], async (f) => { expect(f.length).toBeLessThanOrEqual(200); vistos.push(...f); return { confirmadas: f.length, puladas: 0, erros: [] } })
    expect(vistos).toEqual(ids)
    expect(r.confirmadas).toBe(437)
  })
})

describe('R120 — o gesto ENSINA (uma vez basta) e a oferta 2× morreu', () => {
  it('depois de UM gesto com categoria a mesa chama o aprender; o ramo da oferta velha não existe mais', () => {
    const ex = corpo(MESA, 'const executarAgora = useCallback(') // R128: o corpo do gesto mora no executarAgora (o executar só enfileira)
    expect(ex).toMatch(/\['CATEGORIA', 'RECEBIMENTO_VENDA', 'AVULSA_CONFIRMADA'\]\.includes\(String\(e\.corpo\.acao\)\)\) \{\s*const a = await fetchComTimeout<[^>]+>\('\/api\/conciliacao\/regra-oferta', \{ method: 'POST'/)
    for (const morto of ['historicoCategorias', 'aceitarRegra', 'virar regra', 'oferta:', '2× a mesma']) expect(MESA).not.toContain(morto)
    expect(ler('app/api/conciliacao/regra-oferta/route.ts')).toContain('aprenderDoGesto(prisma, p.data.empresaId, p.data.txId, p.data.categoryId)')
    expect(ler('lib/conciliacao/regras-na-caixa.ts')).not.toMatch(/vezes\s*<\s*2/)
  })
})

describe('⛔ trava 2 — o FORA DO PADRÃO nunca vem marcado sozinho (sugere, nunca decide)', () => {
  const pix = (i: number) => lin(`p${i}`, `PIX RECEBIDO - R C A ${1000 + i}`, 2850, palpite({ alvo: { regraId: 'rca', regraRotulo: 'R C A', categoryId: 'c' } }), `2026-11-${String(10 + i).padStart(2, '0')}`)
  const ted = lin('ted', 'TED RECEBIDA 0605 R C A', 31050, palpite({ alvo: { regraId: 'rca', regraRotulo: 'R C A', categoryId: 'c' } }), '2026-11-01')
  it('a forma: maiúsculas, número vira #', () => {
    expect(formaDaDescricao('Pix  Recebido 123 R.C.A')).toBe('PIX RECEBIDO # R.C.A')
  })
  it('1 TED no meio de 11 PIX → acusada; amostra < 5 ou dominante < 60% → nada', () => {
    expect([...foraDoPadrao([...Array.from({ length: 11 }, (_, i) => ({ id: `p${i}`, descricao: 'PIX RECEBIDO - R C A 1' })), { id: 'ted', descricao: 'TED RECEBIDA R C A' }])]).toEqual(['ted'])
    expect(foraDoPadrao([{ id: 'a', descricao: 'X' }, { id: 'b', descricao: 'X' }, { id: 'c', descricao: 'Y' }]).size).toBe(0)
    expect(foraDoPadrao(['A', 'A', 'A', 'B', 'B', 'C'].map((d, i) => ({ id: String(i), descricao: d }))).size).toBe(0)
  })
  it('na prévia: DESMARCADO, no TOPO do grupo, destacado — e o total não o conta', () => {
    const g = gruposDaPrevia([...Array.from({ length: 11 }, (_, i) => pix(i)), ted])
    expect(g).toHaveLength(1)
    expect(g[0]!.linhas[0]!.id).toBe('ted')
    const m = marcadasIniciais(g)
    expect(m.has('ted')).toBe(false)
    expect(totalDaPrevia(g, m)).toEqual({ n: 11, soma: 31350 })
    const html = renderToStaticMarkup(<PreviaDoLote grupos={g} onConfirmar={() => {}} onFechar={() => {}} ocupado={false} />)
    expect(html).toMatch(/data-previa-linha="ted" data-marcada="false" data-fora="true"/)
    expect(html).toContain('fora do padrão — desmarcada')
    expect(html).toContain('✓ confirmar 11')
    // marcar o outlier é GESTO do dono: só então ele entra
    expect(idsMarcados(g, new Set([...m, 'ted']))).toContain('ted')
  })
})

describe('⛔ trava 3 — a PRÓPRIA EMPRESA nunca vira receita', () => {
  const casa = { cnpj: '12345678000190', name: 'PROFIT ITAQUI LTDA' }
  it('o banco escreve "PRO FIT" e a casa é reconhecida (o defeito da régua com espaço)', () => {
    expect(pagadorEhAPropriaEmpresa('PIX RECEBIDO - PRO FIT ITAQUI LTDA', casa)).toBe(true)
    expect(pagadorEhAPropriaEmpresa('PIX RECEBIDO 12.345.678/0001-90', casa)).toBe(true)
    expect(pagadorEhAPropriaEmpresa('PIX RECEBIDO - PROFIT ACADEMIA', casa)).toBe(false)
    expect(caraDeDestino('PIX RECEBIDO - PRO FIT ITAQUI LTDA', 'CREDIT', casa)).toBe(true)
  })
  it('o palpite é TRANSFERÊNCIA, pronto, com o selo — e o corpo nunca leva categoria de receita', () => {
    const c = palpiteDaPropriaEmpresa(casa.name)
    expect(c.acao).toBe('TRANSFERENCIA_RECEBIDA')
    expect(c.alvo).toMatchObject({ propriaEmpresa: true, regraId: GRUPO_DA_PROPRIA_EMPRESA })
    expect(c.alvo.categoryId).toBeUndefined()
    const p = escolherPalpite([c], 'ENTRADA', 4000)!
    expect(ehPronto(p, { categoriaDaConta: null })).toBe(true)
    const g = gruposDaPrevia([lin('x', 'PIX RECEBIDO - PRO FIT ITAQUI LTDA', 4000, p)])
    expect(g[0]).toMatchObject({ propriaEmpresa: true, categoria: 'TRANSFERÊNCIA ⇄', selo: SELO_DA_PROPRIA_EMPRESA })
  })
  it('na caixa a trava vem ANTES da regra (a regra nunca vê a entrada da casa)', () => {
    const bloco = PALPITES.slice(PALPITES.indexOf('const daCasa ='), PALPITES.indexOf('const p0 = escolherPalpite('))
    // a regra mora no ELSE da casa: linha da casa (aguardando o par ou não) nunca chega à regra
    expect(bloco).toMatch(/if \(candidatos\.length === 0 && daCasa\) \{\s*if \(!l\.pendingTransfer\) candidatos\.push\(palpiteDaPropriaEmpresa\(aCasa!\.name\)\)\s*\} else if \(candidatos\.length === 0 && regras\)/)
    expect(bloco).not.toMatch(/const daCasa = [^\n]*pendingTransfer/)
  })
  it('na linha, o OK da casa vai pela porta do "é transferência minha" (DESTINO), nunca pelo resolver', () => {
    expect(LINHA).toContain("if (p && p.alvo.propriaEmpresa === true) return { tipo: 'DESTINO', txId: l.id, rotulo: 'transferência minha — aguardando o par' }")
  })
})

describe('R121 — o índice da mesa lê a regra POR PAGADOR (e só da empresa dele)', () => {
  const snap = (o: Partial<RuleSnapshot>): RuleSnapshot => ({
    id: 'r', companyId: 'A', tipoMatch: 'CONTRAPARTE', padrao: 'JOAO DA SILVA TESTE', categoryId: 'sal', supplierId: null,
    confianca: 1, vezesAplicada: 4, isActive: true, fonte: 'MANUAL', dreGroupDaCategoria: 'DESPESAS_PESSOAL', ...o,
  } as RuleSnapshot)
  it('casa pelo campo declarado, respeita o sinal, e regra de OUTRA empresa não entra', () => {
    const idx = buildRuleIndex('A', [snap({}), snap({ id: 'b', companyId: 'B', padrao: 'MARIA DE OUTRA EMPRESA' })])
    expect(idx.contraparteRules.map((r) => r.id)).toEqual(['r'])
    expect(casarContraparte({ counterpartyName: 'Joao da Silva Teste', type: 'DEBIT' }, idx)?.categoryId).toBe('sal')
    expect(casarContraparte({ counterpartyName: 'Joao da Silva Teste', type: 'CREDIT' }, idx)).toBeNull()
    expect(casarContraparte({ counterpartyName: 'MARIA DE OUTRA EMPRESA', type: 'DEBIT' }, idx)).toBeNull()
    expect(casarContraparte({ counterpartyName: null, type: 'DEBIT' }, idx)).toBeNull()
    // ⛔ o import não muda: predictCategory continua só pela descrição
    expect(predictCategory({ description: 'JOAO DA SILVA TESTE', type: 'DEBIT' }, idx)).toBeNull()
  })
  it('o palpite por pagador entra com a família ⚙ e a frase da regra, com o rótulo do grupo', () => {
    const r: RegrasDaCaixa = {
      index: buildRuleIndex('A', [snap({})]), contaDescricao: new Map(),
      categorias: new Map([['sal', { name: 'Salários', dreGroup: 'DESPESAS_PESSOAL', type: 'EXPENSE' }]]),
      vezesPorRegra: new Map([['r', { padrao: 'JOAO DA SILVA TESTE', vezes: 4 }]]),
    }
    const c = palpiteDaRegra(r, { description: 'PIX ENVIADO', type: 'DEBIT', bankAccountId: 'b1', counterpartyName: 'JOAO DA SILVA TESTE' })!
    expect(c).toMatchObject({ familia: '⚙︎ REGRA APRENDIDA', detalhe: 'tua regra do pagador · aplicada 4×', confianca: 'ALTA', alvo: { regraId: 'r', regraRotulo: 'JOAO DA SILVA TESTE' } })
    // o rótulo da tela nunca viaja pro resolver
    expect(corpoDoGesto('e', 't', c.acao, c.alvo)).not.toHaveProperty('regraRotulo')
  })
})

describe('⭐ a prévia soma ao centavo (o mock da lei, por grupo)', () => {
  it('3 grupos, total e contagem recalculam ao desmarcar', () => {
    const P = (regraId: string, rot: string) => palpite({ alvo: { regraId, regraRotulo: rot, categoryId: 'c' } })
    const ls = [
      ...[1105.54, 254.10, 3899.70].map((v, i) => lin(`s${i}`, 'STONE CRED VISA', v, P('stone', 'STONE CRED VISA'))),
      ...[2850, 2850].map((v, i) => lin(`r${i}`, 'PIX R.C.A.', v, P('rca', 'R C A'))),
      lin('pf', 'PIX PRO FIT ITAQUI LTDA', 4000, escolherPalpite([palpiteDaPropriaEmpresa('PRO FIT')], 'ENTRADA', 4000)!),
    ]
    const g = gruposDaPrevia(ls)
    expect(g.map((x) => x.chave)).toEqual(['stone', 'rca', GRUPO_DA_PROPRIA_EMPRESA])
    const m = marcadasIniciais(g)
    expect(totalDaPrevia(g, m)).toEqual({ n: 6, soma: 14959.34 })
    m.delete('s1')
    expect(somaDoGrupo(g[0]!, m)).toBe(5005.24)
    expect(totalDaPrevia(g, m)).toEqual({ n: 5, soma: 14705.24 })
    expect(gruposDaPrevia(ls, 'rca').map((x) => x.chave)).toEqual(['rca'])
  })
})

describe('⭐ as medidas da lei (TELA 1E), por VALOR', () => {
  it('caixa, grupo, linha, fora do padrão, ✓, botão', () => {
    expect(PREVIA.caixa.fundo).toBe(valor('.previa', 'background'))
    expect(`${PREVIA.caixa.raio}px`).toBe(valor('.previa', 'border-radius'))
    expect(`${PREVIA.caixa.padY}px ${PREVIA.caixa.padX}px`).toBe(valor('.previa', 'padding'))
    expect(PREVIA.caixa.sombra).toBe(valor('.previa', 'box-shadow'))
    expect(PREVIA.cabeca.borda).toBe(valor('.pvh', 'border-bottom'))
    expect(PREVIA.grupo.borda).toBe(valor('.pgrp', 'border'))
    expect(`${PREVIA.grupo.raio}px`).toBe(valor('.pgrp', 'border-radius'))
    expect(`${PREVIA.grupo.padY}px ${PREVIA.grupo.padX}px`).toBe(valor('.pgrp', 'padding'))
    expect(PREVIA.grupo.fundo).toBe(valor('.pgrp', 'background'))
    expect(PREVIA.grupo.divisor).toBe(valor('.pgh', 'border-bottom'))
    expect(PREVIA.linha.divisor).toBe(valor('.pline', 'border-bottom'))
    expect(`${PREVIA.linha.px}px`).toBe(valor('.pline', 'font-size'))
    expect(PREVIA.fora.fundo).toBe(valor('.pline.out', 'background'))
    expect(PREVIA.fora.borda).toBe(valor('.pline.out', 'border'))
    expect(PREVIA.fora.tinta).toBe(valor('.previa .pline.out b', 'color'))
    expect(PREVIA.mais.tinta).toBe(valor('.pmais', 'color'))
    expect(`${PREVIA.mais.px}px`).toBe(valor('.pmais', 'font-size'))
    expect(PREVIA.rodape.borda).toBe(valor('.pfoot', 'border-top'))
    expect(PREVIA.ok.fundo).toBe(valor('.pok', 'background'))
    expect(PREVIA.ok.sombra).toBe(valor('.pok', 'box-shadow'))
    expect(`${PREVIA.ok.raio}px`).toBe(valor('.pok', 'border-radius'))
    expect(PREVIA.cb.borda).toBe(valor('.previa .cb', 'border'))
    expect(PREVIA.cb.on).toBe(valor('.previa .cb.on', 'background'))
    expect(`${PREVIA.cb.lado}px`).toBe(valor('.previa .cb', 'width'))
  })
  it('a faixa: "⚙ aprendi" · N parecidas · revisar as N · agora não (as cores do mock)', () => {
    const w1e = LEI.slice(LEI.indexOf('id="w1e"'), LEI.indexOf('class="previa"'))
    expect(w1e).toContain(`color:${PREVIA.faixa.parecidas}`)
    expect(w1e).toContain(`border-color:${PREVIA.faixa.revisarBorda}`)
    for (const t of ['⚙ aprendi', 'parecidas na caixa', 'revisar as', 'agora não']) expect(w1e).toContain(t)
    for (const t of ['t="⚙ aprendi"', 'na caixa</span>', 'revisar as {n}', 'agora não</button>']) expect(MESA).toContain(t)
  })
})

describe('⛔ zero prosa — a prévia só fala o que a lei fala', () => {
  it('nenhum parágrafo explicativo; os textos são os do mock', () => {
    const P = palpite({ alvo: { regraId: 'stone', regraRotulo: 'STONE CRED VISA', categoryId: 'c' } })
    const g = gruposDaPrevia(Array.from({ length: 5 }, (_, i) => lin(`s${i}`, 'STONE CRED VISA', 100, P)))
    const html = renderToStaticMarkup(<PreviaDoLote grupos={g} onConfirmar={() => {}} onFechar={() => {}} ocupado={false} />)
    expect(html).not.toMatch(/<p[\s>]/)
    const texto = html.replace(/<[^>]+>/g, '|').split('|').map((s) => s.trim()).filter(Boolean)
    const permitido = /^(REVISAR O LOTE|\d+ prontas? · \d+ regras?|⚙ .+|Receita de Mensalidades|\d+ linhas?|R\$\s[\d.,]+|✓?|\d\d\/\d\d · .+|[\d.,]+|▸ mais \d+|\d+ marcadas?|· R\$\s[\d.,]+|✓ confirmar \d+|não)$/
    expect(texto.filter((t) => !permitido.test(t))).toEqual([])
    expect(html).toContain('▸ mais 2')
  })
})
