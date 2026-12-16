/**
 * ⭐⭐⭐ R176 + R177 ⑤ — O ESCOLHEDOR ÚNICO e o CARTÃO ESQUERDO MUDO (12/12/2026, lei `docs/mesa-emenda-referencia-v4.html`).
 * Provas 2, 3 e 5 do sprint. ⚠️ A suíte roda em `node` (sem DOM): a ancoragem é uma função PURA que o componente USA
 * a partir do retângulo VIVO do gatilho (medido aqui com retângulos de verdade — o pixel na tela é do dono); o
 * conteúdo é renderizado estático; os guards de USO leem a fonte SEM comentário.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import { semComentarios } from '../regras-ui/_leitura-de-fonte'
import {
  posicaoDoEscolhedor, secoesDoEscolhedor, idsDoTeclado, achadasNoCatalogo, lembrarRecente,
  GAVETA_ABAIXO_DE, FOLGA_DO_GATILHO, LARGURA_DO_PAINEL, ROTULO_DOS_RECENTES,
} from '@/lib/categoria/escolhedor'
import { ConteudoDoEscolhedor, Escolhedor, PillDeCategoria } from '@/components/categoria/escolhedor'
import { CategoryCombobox } from '@/components/transacoes/category-combobox'
import { PILLS_DO_MOTIVO } from '@/lib/conciliacao/regua-da-diferenca'
import { fraseDaPillDoMotivo } from '@/lib/conciliacao/diferenca-financeira'
import { LinhaDaMesa, type LinhaDaCaixaDTO, type ApoioDaMesa } from '@/components/conciliacao/mesa/linha-da-mesa'
import { seloReflexo } from '@/lib/conciliacao/categoria-da-linha'

const ler = (p: string) => semComentarios(readFileSync(join(process.cwd(), p), 'utf8'))
const ESC = ler('components/categoria/escolhedor.tsx')

/** um catálogo de verdade (nomes e grupos da Caçula) */
const CATS = [
  { id: 'mpa', name: 'Matéria-Prima - Alimentos', dreGroup: 'CUSTO_PRODUTO_VENDIDO', type: 'EXPENSE' },
  { id: 'mpb', name: 'Matéria-Prima - Bebidas', dreGroup: 'CUSTO_PRODUTO_VENDIDO', type: 'EXPENSE' },
  { id: 'emb', name: 'Embalagens - Delivery', dreGroup: 'CUSTO_PRODUTO_VENDIDO', type: 'EXPENSE' },
  { id: 'ent', name: 'Entregador Delivery', dreGroup: 'DESPESAS_COMERCIAIS', type: 'EXPENSE' },
  { id: 'sal', name: 'Salários', dreGroup: 'DESPESAS_PESSOAL', type: 'EXPENSE' },
  { id: 'ene', name: 'Energia Elétrica', dreGroup: 'DESPESAS_ADMINISTRATIVAS', type: 'EXPENSE' },
]
const TELA = { w: 1440, h: 900 }

describe('⭐⭐ prova 2 — R176 ② a ANCORAGEM de lei (colado · flip · largura · gaveta)', () => {
  it('abre COLADO embaixo do gatilho, alinhado à esquerda dele, largura ≥ gatilho', () => {
    const gatilho = { top: 300, bottom: 332, left: 500, width: 420 }
    const p = posicaoDoEscolhedor({ gatilho, tela: TELA })
    expect(p).toMatchObject({ modo: 'ANCORADO', lado: 'BAIXO', top: 332 + FOLGA_DO_GATILHO, left: 500, width: 420 })
    // gatilho estreito: o painel tem a largura mínima de lei (nunca menor que o gatilho)
    expect(posicaoDoEscolhedor({ gatilho: { top: 300, bottom: 328, left: 40, width: 140 }, tela: TELA })).toMatchObject({ width: LARGURA_DO_PAINEL, left: 40 })
  })
  it('FLIP: perto do pé da tela, abre EM CIMA — e a base do painel encosta no topo do gatilho', () => {
    const gatilho = { top: 800, bottom: 832, left: 200, width: 300 }
    const p = posicaoDoEscolhedor({ gatilho, tela: TELA })
    expect(p.modo === 'ANCORADO' && p.lado).toBe('CIMA')
    if (p.modo !== 'ANCORADO') throw new Error('devia ancorar')
    expect(p.top + p.maxHeight).toBe(800 - FOLGA_DO_GATILHO)
  })
  it('nunca sai da tela: gatilho colado na borda direita desliza o painel pra dentro (e nunca vai ao canto 0,0)', () => {
    const p = posicaoDoEscolhedor({ gatilho: { top: 100, bottom: 130, left: 1400, width: 30 }, tela: TELA })
    if (p.modo !== 'ANCORADO') throw new Error('devia ancorar')
    expect(p.left + p.width).toBeLessThanOrEqual(TELA.w - 8)
    expect(p.top).toBe(130 + FOLGA_DO_GATILHO) // segue colado no gatilho, não no canto
  })
  it('no CELULAR (< 640px) vira GAVETA DE BAIXO', () => {
    expect(posicaoDoEscolhedor({ gatilho: { top: 300, bottom: 330, left: 10, width: 300 }, tela: { w: 390, h: 844 } })).toEqual({ modo: 'GAVETA' })
    expect(GAVETA_ABAIXO_DE).toBe(640)
  })
  it('o componente USA a régua a partir do gatilho VIVO; gatilho que sumiu FECHA (⛔ o desgarrado); nada de Radix aqui', () => {
    expect(ESC).toContain('const r = g.getBoundingClientRect()')
    expect(ESC).toContain('setPos(posicaoDoEscolhedor({ gatilho: { top: r.top, bottom: r.bottom, left: r.left, width: r.width }, tela: { w: window.innerWidth, h: window.innerHeight } }))')
    expect(ESC).toContain("if (!g || !g.isConnected) { setAberto(false); return }")
    expect(ESC).toContain("window.addEventListener('scroll', medir, true)")
    expect(ESC).toContain('style={{ top: pos.top, left: pos.left, width: pos.width, maxHeight: pos.maxHeight }}')
    expect(ESC).toContain('data-escolhedor-gaveta')
    expect(ESC).not.toContain('@/components/ui/popover')
  })
})

describe('⭐⭐ prova 2 — R176 ③④ a ORDEM una e o conteúdo IDÊNTICO em toda porta', () => {
  it('busca no COMEÇO e no MEIO das palavras, sem acento, com destaque', () => {
    const nomes = (q: string) => secoesDoEscolhedor({ categorias: CATS, busca: q }).flatMap((s) => s.itens.map((i) => i.cat.name))
    expect(nomes('materia')).toEqual(['Matéria-Prima - Alimentos', 'Matéria-Prima - Bebidas'])
    expect(nomes('del')).toEqual(['Embalagens - Delivery', 'Entregador Delivery'])
    expect(nomes('eletrica')).toEqual(['Energia Elétrica'])
    const h = renderToStaticMarkup(<ConteudoDoEscolhedor secoes={secoesDoEscolhedor({ categorias: CATS, busca: 'beb' })} total={CATS.length} busca="beb" onBusca={() => {}} foco={null} value={null} onPick={() => {}} allowClear={false} criar={false} />)
    expect(h).toMatch(/Matéria-Prima - <mark[^>]*>Beb<\/mark>idas/)
  })
  it('a ordem: ✨ SUGESTÃO (marcada de onde veio) → FREQUENTES · RECENTES → os grupos da DRE com cor; o rodapé "N de M"', () => {
    const s = secoesDoEscolhedor({ categorias: CATS, busca: '', sugestao: { categoryId: 'mpa', fonte: 'IA' }, recentes: ['sal', 'mpa', 'ene'] })
    expect(s.map((x) => x.tipo)).toEqual(['SUGESTAO', 'RECENTES', 'GRUPO', 'GRUPO', 'GRUPO', 'GRUPO'])
    expect(s[0].rotulo).toBe('✨ SUGESTÃO · da IA')
    expect(s[1]).toMatchObject({ rotulo: ROTULO_DOS_RECENTES })
    expect(s[1].itens.map((i) => i.cat.id)).toEqual(['sal', 'ene']) // a sugerida não se repete no atalho
    expect(secoesDoEscolhedor({ categorias: CATS, busca: '', sugestao: { categoryId: 'mpa', fonte: 'REGRA_DO_FORNECEDOR' } })[0].rotulo).toBe('✨ SUGESTÃO · da regra do fornecedor')
    expect(secoesDoEscolhedor({ categorias: CATS, busca: '', sugestao: { categoryId: 'mpa', fonte: 'FREQUENTE' } })[0].rotulo).toBe('✨ SUGESTÃO · frequente')
    expect(achadasNoCatalogo(s)).toBe(CATS.length) // os atalhos não inflam o "N"
    const h = renderToStaticMarkup(<ConteudoDoEscolhedor secoes={s} total={CATS.length} busca="" onBusca={() => {}} foco={null} value={null} onPick={() => {}} allowClear={false} criar={false} />)
    expect(h).toContain('6 de 6 · ↑↓ navega · ↵ escolhe · esc fecha')
    const ordem = ['data-busca-escolhedor', 'data-secao-escolhedor="SUGESTAO"', 'data-secao-escolhedor="RECENTES"', 'data-secao-escolhedor="GRUPO"', 'data-contador-combobox'].map((k) => h.indexOf(k))
    expect(ordem.every((x) => x >= 0)).toBe(true)
    expect(ordem).toEqual([...ordem].sort((a, b) => a - b))
  })
  it('④ a MESMA árvore em toda porta: tirando a sugestão, o conteúdo de 3 portas é IDÊNTICO (snapshot compartilhado)', () => {
    const arvore = (sugestao: Parameters<typeof secoesDoEscolhedor>[0]['sugestao']) => {
      const h = renderToStaticMarkup(<ConteudoDoEscolhedor secoes={secoesDoEscolhedor({ categorias: CATS, busca: '', sugestao, recentes: ['sal'] })} total={CATS.length} busca="" onBusca={() => {}} foco={null} value={null} onPick={() => {}} allowClear={false} criar={false} />)
      return h.replace(/<div class="[^"]*" data-secao-escolhedor="SUGESTAO"[\s\S]*?<\/button><\/div>/, '')
    }
    const despesaDireta = arvore({ categoryId: 'mpa', fonte: 'FREQUENTE' })
    const criarConta = arvore({ categoryId: 'ene', fonte: 'REGRA_DO_FORNECEDOR' })
    const varrer = arvore(null)
    expect(despesaDireta).toBe(varrer)
    expect(criarConta).toBe(varrer)
    expect(varrer).toMatchSnapshot()
  })
  it('o teclado anda na ordem desenhada (o mesmo id pode estar no atalho e no grupo)', () => {
    const s = secoesDoEscolhedor({ categorias: CATS, busca: '', sugestao: { categoryId: 'mpa', fonte: 'IA' } })
    expect(idsDoTeclado(s).slice(0, 3)).toEqual(['sugestao:mpa', 'CUSTO_PRODUTO_VENDIDO:mpa', 'CUSTO_PRODUTO_VENDIDO:mpb'])
    expect(lembrarRecente(['a', 'b', 'c'], 'b')).toEqual(['b', 'a', 'c'])
  })
  it('o `CategoryCombobox` de sempre É o Escolhedor (apelido) e o gatilho é um combobox de verdade', () => {
    expect(CategoryCombobox).toBe(Escolhedor)
    const h = renderToStaticMarkup(<CategoryCombobox value={null} categorias={CATS} onChange={() => {}} gatilho="busca" placeholder="buscar categoria…" dataTestId="x" />)
    expect(h).toContain('role="combobox"')
    expect(h).toContain('data-escolhedor-gatilho="busca"')
    expect(h).toContain('buscar categoria…')
  })
})

/**
 * ⛔⛔ ANTI-RECRIAÇÃO (R176 ①): nos fluxos da lei, NENHUMA outra interface de categoria sobrevive — só o Escolhedor
 * (ou o apelido `CategoryCombobox`). O que se procura é o JEITO de recriar: `<option>` de categoria, filtro caseiro por
 * nome, a lista de botões de categoria com input solto, o popover genérico do shadcn.
 */
const FLUXOS = [
  'components/conciliacao/mesa/linha-da-mesa.tsx',            // despesa direta · outro… da diferença
  'components/conciliacao/mesa/pilula-da-categoria.tsx',      // PEDE_CATEGORIA (a rede do legado)
  'components/conciliacao/mesa/mesa-de-dois-livros.tsx',      // edição de regra
  'components/conciliacao/mesa/vista-das-conciliadas.tsx',    // trocar a categoria da conciliada
  'components/contas-pagar/v2/Varrer.tsx' /* v2: o varrer mudou de casa */,                 // VARRER
  'components/contas-pagar/lei/ListaDaLei.tsx',               // "dar nome" na lista (o legado)
  'components/contas-pagar/lei/PecasDaLei.tsx',               // folha em lote (cria conta)
  'app/(dashboard)/contas-a-pagar/page.tsx',                  // categoria em lote
  'app/(dashboard)/contas-a-pagar/nova/page.tsx',             // criar conta
  'app/(dashboard)/empresas/[id]/regras/nova-regra-modal.tsx', // regra
]
describe('⛔⛔ prova 2 — ANTI-RECRIAÇÃO: um componente, uma cara', () => {
  it.each(FLUXOS)('%s: só o Escolhedor escolhe categoria', (p) => {
    const s = ler(p)
    expect(s, 'usa o Escolhedor').toMatch(/<(CategoryCombobox|Escolhedor)\b/)
    expect(s, '<option> de categoria').not.toMatch(/categor[\w.?()[\]' ]*\.map\(\(\w+\) => <option/i)
    expect(s, '<option>{c.name}').not.toMatch(/<option[^>]*>\{(c|cat)\.name\}/)
    expect(s, 'filtro caseiro por nome').not.toMatch(/\.name\.toLowerCase\(\)\.includes\(/)
    expect(s, 'input "buscar categoria" solto').not.toMatch(/<input[^>]*placeholder="buscar categoria/)
    expect(s, 'popover genérico').not.toContain("from '@/components/ui/popover'")
    expect(s, 'o núcleo de busca fora do Escolhedor').not.toContain('filterCategories(')
  })
  it('o núcleo de busca (`filterCategories`) só é USADO pela régua do Escolhedor (e pela célula da tabela antiga, que delega a ele)', () => {
    expect(ler('lib/categoria/escolhedor.ts')).toContain('filterCategories(')
  })
})

describe('⭐⭐ prova 3 — R176 ⑦ na DIFERENÇA é MOTIVO (4 pills com casa automática; só o "outro…" abre as 55)', () => {
  it('as 4 pills de 1 clique, na ordem da lei, cada uma com a CASA FIXA ("sozinho")', () => {
    expect(PILLS_DO_MOTIVO.map((m) => m.chave)).toEqual(['DESCONTO', 'JUROS', 'MULTA', 'TARIFA', 'OUTRO'])
    expect(fraseDaPillDoMotivo(PILLS_DO_MOTIVO[0], -11.64)).toBe('desconto → Descontos Obtidos · sozinho')
    expect(fraseDaPillDoMotivo(PILLS_DO_MOTIVO[1], 3)).toBe('juros de atraso → Juros e Multas Bancárias · sozinho')
    expect(fraseDaPillDoMotivo(PILLS_DO_MOTIVO[2], 3)).toBe('multa de atraso → Juros e Multas Bancárias · sozinho')
    expect(fraseDaPillDoMotivo(PILLS_DO_MOTIVO[3], 3)).toBe('tarifa → Tarifas Bancárias · sozinho')
    expect(fraseDaPillDoMotivo(PILLS_DO_MOTIVO[4], 3)).toBe('outro… → escolher a categoria')
  })
  it('a linha USA as pills; o Escolhedor da diferença só nasce com o OUTRO', () => {
    const L = ler('components/conciliacao/mesa/linha-da-mesa.tsx')
    expect(L).toContain('{PILLS_DO_MOTIVO.map((m) => {')
    expect(L).toContain('{on ? \'✓ \' : \'\'}{fraseDaPillDoMotivo(m, q.diferenca)}')
    expect(L).toMatch(/q\.perguntaDiferenca && motivo === 'OUTRO' && l\.sentido === 'SAIDA' && \(\s*<div className="mt-1" data-categoria-do-outro>\s*<CategoryCombobox/)
  })
})

// ── prova 5: o cartão esquerdo ──
const CATS_MESA = CATS.map((c) => ({ ...c, isActive: true }))
const linhaBase: LinhaDaCaixaDTO = { id: 'L1', tipo: 'DEBIT', valor: 40.02, data: '2026-12-11', descricao: 'NC ELETROSUL MONITORAMENTO LTDA - Pagamento', conta: 'STONE', sentido: 'SAIDA', estacao: 'CAIXA', palpite: null, categoriaDaConta: null, caso: null }
const apoio = (abertas: unknown[]): ApoioDaMesa => ({ empresaId: 'e', categorias: CATS_MESA, frequentes: { EXPENSE: [], INCOME: [] }, abertas: abertas as never, cartoes: [], contratos: [], investimentos: [], linhasPorId: new Map([[linhaBase.id, linhaBase]]), quase: {} })
const render = (l: LinhaDaCaixaDTO, abertas: unknown[]) => renderToStaticMarkup(<LinhaDaMesa l={l} apoio={apoio(abertas)} par={null} desconhecido={false} ativa={false} ocupado={false} erro={null} pedeCategoria={false} onExecutar={() => {}} onFocar={() => {}} trocaPedida={null} />)
const ladoDoBanco = (h: string) => h.slice(h.indexOf('data-lado="banco"'), h.indexOf('data-feixe'))
const CONTA = { id: 'p1', tipo: 'PAGAR', descricao: 'eletrosul', valor: 40, vencimento: '2026-12-10', categoria: 'Energia Elétrica', categoriaId: 'ene', fornecedor: 'NC ELETROSUL' }
const PALPITE = { acao: 'CASAR_PAGAR' as const, familia: '🧾 CASAR COM CONTA A PAGAR', titulo: 'NC ELETROSUL', detalhe: 'nascida da conta', diferenca: 'pagou R$ 0,02 A MAIS', botao: '', alvo: { contaId: 'p1' }, confianca: 'ALTA' as const, diferencaValor: 0.02, alvoDetalhe: { descricao: 'eletrosul', valor: 40, vencimento: '2026-12-10', fornecedor: 'NC ELETROSUL' } }

describe('⭐⭐ prova 5 — R177 ⑤ o cartão esquerdo: MUDO e LIMPO; o selo SÓ com o par conhecido', () => {
  it('com o par (palpite de casar com candidato): o selo pequeno — bolinha + nome + "da conta casada"', () => {
    const h = ladoDoBanco(render({ ...linhaBase, palpite: PALPITE as never }, [CONTA]))
    expect(h).toContain('data-selo-reflexo="ene"')
    expect(h).toMatch(/data-bolinha="true"[^>]*><\/span><span class="uppercase[^"]*">Energia Elétrica<\/span><span[^>]*>· da conta casada<\/span>/)
  })
  it('a régua pura do selo: SEM par não há selo, mesmo que a categoria exista (nunca reflexo de suposição)', () => {
    expect(seloReflexo({ casar: false, categoria: 'Energia Elétrica', categoryId: 'ene', dreGroup: null })).toBeNull()
    expect(seloReflexo({ casar: true, categoria: 'Energia Elétrica', categoryId: 'ene', dreGroup: null })).toMatchObject({ nome: 'Energia Elétrica' })
  })
  it('sem par: VAZIO — nem selo, nem "sem categoria", nem controle (⛔ o chip âmbar do R173 ① está revogado)', () => {
    const h = ladoDoBanco(render(linhaBase, []))
    expect(h).not.toContain('data-selo-reflexo')
    expect(h).not.toContain('sem categoria')
    expect(h).not.toContain('role="combobox"')
    expect(h).not.toContain('<button')
  })
  it('a FEITA continua mostrando a categoria que ficou (a do gesto, ou a herdada da conta casada)', () => {
    const M = ler('components/conciliacao/mesa/mesa-de-dois-livros.tsx')
    expect(M).toContain('data-categoria-que-ficou')
    expect(M).toContain('setFeitos((f) => [{ linhaId: l.id, rotulo: e.rotulo, quem: nomeDoDono, hora: hora(), desfazer, aprendeu, familia, consequencia, categoria }, ...f].slice(0, 20))')
  })
  it('a pele de pill dos atalhos é a do sistema (bolinha + nome)', () => {
    const h = renderToStaticMarkup(<PillDeCategoria cat={CATS[0]} on sufixo=" · frequente" onClick={() => {}} />)
    expect(h).toContain('data-bolinha')
    expect(h).toContain('✓ Matéria-Prima - Alimentos · frequente')
  })
})
