/**
 * ⭐⭐⭐ R174 — A MESA NÃO FOGE DE BAIXO DOS DEDOS (11/12/2026, lei `docs/mesa-emenda-referencia-v4.html`).
 * Provas 2–5 do sprint. ⚠️ A suíte roda em `node` (sem DOM): o comportamento mora em funções PURAS que o
 * componente USA (ordem, esteira, teclado do combobox) e o render é estático; os guards de USO leem a fonte
 * SEM comentário. O salto de scroll de verdade só se mede no navegador — o guard prova que NENHUM gesto rola
 * a tela nem insere nada acima da lista (a faixa morreu), e que o único rolar é o J, pedido pelo dono.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import { semComentarios } from '../regras-ui/_leitura-de-fonte'
import { filterCategories, teclaDoCombobox, contadorDoCombobox } from '@/lib/transacoes/category-search'
import { ordemQueNaoFoge, proximaPendente, acaoDaTecla } from '@/lib/conciliacao/regua-da-mesa'
import { CategoryCombobox } from '@/components/transacoes/category-combobox'
import { LinhaDaMesa, type LinhaDaCaixaDTO, type ApoioDaMesa } from '@/components/conciliacao/mesa/linha-da-mesa'
import { ATALHOS_DA_MESA } from '@/components/conciliacao/mesa/mesa-de-dois-livros'

const ler = (p: string) => semComentarios(readFileSync(join(process.cwd(), p), 'utf8'))
const MESA = ler('components/conciliacao/mesa/mesa-de-dois-livros.tsx')
const LINHA = ler('components/conciliacao/mesa/linha-da-mesa.tsx')
const PILULA = ler('components/conciliacao/mesa/pilula-da-categoria.tsx')
/** o corpo de uma função `const nome = useCallback(...)` até o fecho dela */
const corpo = (src: string, inicio: string) => { const i = src.indexOf(inicio); expect(i, inicio).toBeGreaterThan(-1); return src.slice(i, src.indexOf('\n  }, [', i)) }

const CATS = [
  { id: 'e1', name: 'Energia Elétrica', dreGroup: 'DESPESAS_ADMINISTRATIVAS' },
  { id: 'd1', name: 'EMBALAGENS - Delivery', dreGroup: 'CUSTO_PRODUTO_VENDIDO' },
  { id: 'd2', name: 'Entregador Delivery', dreGroup: 'DESPESAS_COMERCIAIS' },
  { id: 'm1', name: 'Material de Limpeza', dreGroup: 'DESPESAS_ADMINISTRATIVAS' },
]
const nomes = (q: string) => filterCategories(CATS, q).map((s) => s.cat.name)

describe('⭐ prova 2 — R174 ① o COMBOBOX que busca (o do criar-conta, reusado)', () => {
  it('filtra no COMEÇO e no MEIO das palavras, sem acento — e destaca o trecho', () => {
    expect(nomes('energia')).toEqual(['Energia Elétrica'])
    expect(nomes('eletrica')).toEqual(['Energia Elétrica'])          // sem acento acha "Elétrica"
    expect(nomes('del')).toEqual(['EMBALAGENS - Delivery', 'Entregador Delivery']) // a lei: "⌕ del" → os 2 do delivery
    const s = filterCategories(CATS, 'limp')[0]
    expect(s.cat.name.slice(s.matchStart, s.matchEnd)).toBe('Limp')
  })
  it('↑↓ navegam (presos nas pontas), ↵ escolhe o focado, esc fecha — a função que o componente USA', () => {
    const ids = ['d1', 'd2']
    expect(teclaDoCombobox({ key: 'ArrowDown', focusIdx: 0, linearIds: ids, podeCriar: false })).toEqual({ tipo: 'FOCO', focusIdx: 1 })
    expect(teclaDoCombobox({ key: 'ArrowDown', focusIdx: 1, linearIds: ids, podeCriar: false })).toEqual({ tipo: 'FOCO', focusIdx: 1 })
    expect(teclaDoCombobox({ key: 'ArrowUp', focusIdx: 0, linearIds: ids, podeCriar: false })).toEqual({ tipo: 'FOCO', focusIdx: 0 })
    expect(teclaDoCombobox({ key: 'Enter', focusIdx: 1, linearIds: ids, podeCriar: false })).toEqual({ tipo: 'ESCOLHER', id: 'd2' })
    expect(teclaDoCombobox({ key: 'Enter', focusIdx: 0, linearIds: ['__SUG__e1'], podeCriar: false })).toEqual({ tipo: 'ESCOLHER', id: 'e1' })
    expect(teclaDoCombobox({ key: 'Escape', focusIdx: 0, linearIds: ids, podeCriar: false })).toEqual({ tipo: 'FECHAR' })
    // ⭐ R176 (lei v4) — o combobox virou o ESCOLHEDOR (o `CategoryCombobox` é apelido dele): a MESMA função pura manda no teclado
    expect(ler('components/categoria/escolhedor.tsx')).toContain('const g = teclaDoCombobox({ key: e.key, focusIdx: Math.max(0, i), linearIds: ids,')
    expect(ler('components/transacoes/category-combobox.tsx')).toContain('export { Escolhedor as CategoryCombobox')
  })
  it('o contador "N de M" e os atalhos, como na lei', () => {
    expect(contadorDoCombobox(2, 46)).toBe('2 de 46 · ↑↓ navega · ↵ escolhe · esc fecha')
    // ⭐ R176 ③ — o rodapé do Escolhedor: N = o que a busca deixou no CATÁLOGO (os atalhos do topo não contam)
    expect(ler('components/categoria/escolhedor.tsx')).toContain('{contadorDoCombobox(achadasNoCatalogo(secoes), total)}')
  })
  it('o gatilho é um combobox de verdade (role + marca)', () => {
    const h = renderToStaticMarkup(<CategoryCombobox value={null} categorias={CATS} onChange={() => {}} dataTestId="combobox-categoria" placeholder="escolher…" />)
    expect(h).toContain('role="combobox"')
    expect(h).toContain('data-testid="combobox-categoria"')
  })
  it('⛔ o <select> nativo de categoria NÃO volta à mesa (fonte das 3 peças + o DOM da linha)', () => {
    for (const [n, src] of [['mesa', MESA], ['linha', LINHA], ['pílula', PILULA]] as const) {
      expect(src, n).not.toContain('<select')
      expect(src, n).toContain('<CategoryCombobox')
    }
    const l: LinhaDaCaixaDTO = { id: 'L1', tipo: 'DEBIT', valor: 79.62, data: '2026-12-11', descricao: 'Pagamento Boleto', conta: 'BANRISUL', sentido: 'SAIDA', estacao: 'CAIXA', palpite: null, categoriaDaConta: null, caso: null }
    const apoio: ApoioDaMesa = { empresaId: 'e', categorias: CATS.map((c) => ({ ...c, type: 'EXPENSE' })), frequentes: { EXPENSE: ['e1'], INCOME: [] }, abertas: [], cartoes: [], contratos: [], investimentos: [], linhasPorId: new Map([[l.id, l]]), quase: {} }
    const h = renderToStaticMarkup(<LinhaDaMesa l={l} apoio={apoio} par={null} desconhecido={false} ativa={false} ocupado={false} erro={null} pedeCategoria={false} onExecutar={() => {}} onFocar={() => {}} trocaPedida={null} />)
    expect(h).not.toContain('<select')
    // ⭐ R177 ② (lei v4) — a linha PENDENTE não pede categoria: o editor do cartão esquerdo MORREU (R173 ① revogado);
    // o Escolhedor da mesa vive no gesto DESPESA DIRETA (e no raro "outro…" da diferença)
    expect(h).not.toContain('data-testid="combobox-categoria"')
    expect(h).toContain('data-ok-botao') // ④ o OK mora NA LINHA
  })
})

describe('⭐⭐ prova 3 — R174 ②③ a linha NÃO FOGE', () => {
  it('o gesto: a resolvida fica NO LUGAR; a recarga em fundo (noutra ordem) não reordena; nova entra no FIM', () => {
    const inicio = ordemQueNaoFoge({ anterior: null, vivas: ['a', 'b', 'c'], feitas: new Set() })
    expect(inicio).toEqual(['a', 'b', 'c'])
    const depoisDoGesto = ordemQueNaoFoge({ anterior: inicio, vivas: ['a', 'c'], feitas: new Set(['b']) })
    expect(depoisDoGesto).toEqual(['a', 'b', 'c'])                    // a ordem do array NÃO muda
    const recarga = ordemQueNaoFoge({ anterior: depoisDoGesto, vivas: ['c', 'd', 'a'], feitas: new Set(['b']) })
    expect(recarga).toEqual(['a', 'b', 'c', 'd'])                      // o servidor mandou c,d,a — a tela segue a,b,c + d no fim
    const desfeita = ordemQueNaoFoge({ anterior: recarga, vivas: ['a', 'b', 'c', 'd'], feitas: new Set() })
    expect(desfeita).toEqual(['a', 'b', 'c', 'd'])                     // desfazer devolve a linha ao MESMO lugar
    expect(ordemQueNaoFoge({ anterior: null, vivas: ['d', 'a'], feitas: new Set(['b']) })).toEqual(['d', 'a']) // filtro do DONO reordena
  })
  it('a mesa USA a régua: a lista desenha `naTela` (vivas + FEITAS), e a FEITA tem desfazer e rastro NA LINHA', () => {
    expect(MESA).toContain('const ids = ordemQueNaoFoge({ anterior, vivas: fila.map((l) => l.id), feitas: new Set(feitasNoLugar.keys()) })')
    expect(MESA).toContain('return naTela[i]?.feita ? linhaFeita(l, i) : linha(l, i)')
    expect(MESA).toContain('data-feita-no-lugar')
    expect(MESA).toContain('data-desfazer-da-linha={l.id}')
    expect(MESA).toContain('rastro ✓')
    expect(MESA).toMatch(/if\s*\(\s*r\.saiuDaCaixa\s*\)\s*sairDaTela\(\[l\.id\], l\)/)
  })
  it('⛔ a faixa "FEITA" do TOPO não existe mais (nada se insere acima da lista num gesto)', () => {
    expect(MESA).not.toMatch(/const faixa\s*=/)
    expect(MESA).not.toContain('{faixa}')
    expect(MESA).not.toContain('ultimo?.familia')
  })
  it('⛔ ZERO salto: nenhum gesto rola a tela; o único rolar é o J (pedido pelo dono) e o ?abrir= da URL', () => {
    const gesto = corpo(MESA, 'const executarAgora = useCallback(')
    for (const rolar of ['scrollIntoView', 'scrollTo', 'scrollBy', 'window.scroll']) expect(gesto, rolar).not.toContain(rolar)
    expect(corpo(MESA, 'const desfazerFeito = useCallback(')).not.toContain('scroll')
    expect(MESA.split('scrollIntoView(').length - 1).toBe(2)
    expect(corpo(MESA, 'const irParaProxima = useCallback(')).toContain("scrollIntoView({ block: 'nearest' })")
  })
})

describe('⭐⭐ prova 4 — R174 ④⑤ o OK na linha e a ESTEIRA', () => {
  const t = (...f: boolean[]) => f.map((feita) => ({ feita }))
  it('J leva à próxima PENDENTE abaixo, pulando FEITAS, e volta ao topo no fim (circular)', () => {
    expect(proximaPendente(t(true, false, true, false), 1)).toBe(3)
    expect(proximaPendente(t(false, true, false, true), 2)).toBe(0)   // circular
    expect(proximaPendente(t(true, true), 0)).toBe(-1)                // nada pendente
    expect(proximaPendente(t(false, true, false), 2, 1, false)).toBe(-1) // o ↓ não dá a volta
    expect(proximaPendente(t(false, true, false), 2, -1, false)).toBe(0) // o ↑ pula a FEITA
  })
  it('a tecla J é a esteira, a mesa a USA, o botão "próxima ↓" está na FEITA e os atalhos estão no ⓘ', () => {
    expect(acaoDaTecla({ key: 'J' }, false)).toBe('proxima')
    expect(acaoDaTecla({ key: 'j' }, true)).toBeNull() // digitando no combobox, J é letra
    expect(MESA).toContain("else if (a === 'proxima' && modo === 'mesa') irParaProxima(ativa)")
    expect(MESA).toContain('data-proxima>próxima pendente ↓ · J</button>')
    expect(ATALHOS_DA_MESA.map(([k]) => k)).toEqual(expect.arrayContaining(['J', 'U', 'L', '↓ ↑']))
    expect(MESA).toContain('data-atalhos-info>ⓘ atalhos</span>')
  })
})

describe('⭐ prova 5 — o rastro continua em tudo (a categoria pelo gesto CATEGORIA, a porta única da v1)', () => {
  it('a categoria da DESPESA DIRETA grava pelo corpoDoGesto CATEGORIA (resolver = rastro)', () => {
    // ⭐ R177 ② (lei v4) — o combobox do cartão esquerdo (R173 ①) foi REVOGADO; a categoria chega PELA RESPOSTA:
    // a despesa direta escolhe no gesto, e ele sai pela porta única de sempre
    expect(LINHA).toContain("corpo: corpoDoGesto(apoio.empresaId, l.id, (l.sentido === 'ENTRADA' && validas.find((c) => c.id === categoria)?.dreGroup === 'RECEITA_BRUTA') ? 'RECEBIMENTO_VENDA' : 'CATEGORIA', {}, { categoryId: categoria })")
  })
})
