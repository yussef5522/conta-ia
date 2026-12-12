/**
 * ⭐⭐⭐ R176 (12/12/2026, lei `docs/mesa-emenda-referencia-v4.html`) — O ESCOLHEDOR DE CATEGORIA, a régua PURA.
 *
 * "Tá bem bagunçado — cara de sistema fraco. Estuda quem resolve e coloca num lugar só." (pente do dono, 01:12)
 * Os prints: TRÊS interfaces de categoria na mesma tela e os popovers abrindo DESGARRADOS no canto.
 * Padrão dos líderes (Polaris · Spectrum · shadcn): combobox é UM componente, popover ANCORADO no ativador, gaveta
 * de baixo no celular; "popup não ancorado" é defeito catalogado.
 *
 * Aqui mora o que o componente (`components/categoria/escolhedor.tsx`) USA e a suíte executa sem DOM:
 *  ② `posicaoDoEscolhedor` — colado no gatilho, flip pra cima quando falta espaço, largura ≥ gatilho, gaveta no estreito
 *  ③④ `secoesDoEscolhedor` — a ORDEM única (✨ sugestão marcada de onde veio → frequentes · recentes → grupos da DRE),
 *     e o conteúdo IDÊNTICO em toda porta: o que muda por contexto é SÓ a sugestão do topo.
 */
import { filterCategories, groupCategories, groupColor, type CategoryLite, type ScoredCategory } from '@/lib/transacoes/category-search'

// ─────────────────────────────── ② a ANCORAGEM ───────────────────────────────

/** abaixo disto o Escolhedor vira GAVETA DE BAIXO (bottom sheet) — popover apertado é bagunça */
export const GAVETA_ABAIXO_DE = 640
/** o respiro entre o gatilho e o painel, e entre o painel e a borda da tela */
export const FOLGA_DO_GATILHO = 4
export const MARGEM_DA_TELA = 8
/** a largura mínima do painel (o gatilho maior manda) e a altura máxima desejada */
export const LARGURA_DO_PAINEL = 320
export const ALTURA_DO_PAINEL = 380

export type Retangulo = { top: number; bottom: number; left: number; width: number }
export type PosicaoDoEscolhedor =
  | { modo: 'GAVETA' }
  | { modo: 'ANCORADO'; lado: 'BAIXO' | 'CIMA'; top: number; left: number; width: number; maxHeight: number }

/**
 * ⭐⭐ R176 ② — o painel abre COLADO no gatilho. Embaixo quando cabe (ou quando embaixo tem mais espaço que em cima);
 * senão em cima. A largura nunca é menor que o gatilho; o painel nunca sai da tela (desliza pra dentro).
 * ⛔ O desgarrado-no-canto: um painel posicionado sem gatilho medido (0,0) — aqui não existe saída sem o retângulo.
 */
export function posicaoDoEscolhedor(e: {
  gatilho: Retangulo
  tela: { w: number; h: number }
  painel?: { largura?: number; altura?: number }
}): PosicaoDoEscolhedor {
  if (e.tela.w < GAVETA_ABAIXO_DE) return { modo: 'GAVETA' }
  const largura = Math.min(Math.max(e.gatilho.width, e.painel?.largura ?? LARGURA_DO_PAINEL), e.tela.w - 2 * MARGEM_DA_TELA)
  const altura = e.painel?.altura ?? ALTURA_DO_PAINEL
  const left = Math.max(MARGEM_DA_TELA, Math.min(e.gatilho.left, e.tela.w - largura - MARGEM_DA_TELA))
  const abaixo = e.tela.h - e.gatilho.bottom - FOLGA_DO_GATILHO - MARGEM_DA_TELA
  const acima = e.gatilho.top - FOLGA_DO_GATILHO - MARGEM_DA_TELA
  if (abaixo >= altura || abaixo >= acima) {
    return { modo: 'ANCORADO', lado: 'BAIXO', top: e.gatilho.bottom + FOLGA_DO_GATILHO, left, width: largura, maxHeight: Math.max(0, Math.min(altura, abaixo)) }
  }
  const h = Math.max(0, Math.min(altura, acima))
  return { modo: 'ANCORADO', lado: 'CIMA', top: e.gatilho.top - FOLGA_DO_GATILHO - h, left, width: largura, maxHeight: h }
}

// ─────────────────────────────── ③④ as SEÇÕES ───────────────────────────────

/** ✨ a sugestão SEMPRE diz de onde veio */
export type FonteDaSugestao = 'IA' | 'REGRA_DO_FORNECEDOR' | 'FREQUENTE'
export const ROTULO_DA_FONTE: Readonly<Record<FonteDaSugestao, string>> = {
  IA: 'da IA',
  REGRA_DO_FORNECEDOR: 'da regra do fornecedor',
  FREQUENTE: 'frequente',
}
export type SugestaoDoEscolhedor = { categoryId: string; fonte: FonteDaSugestao }

export type SecaoDoEscolhedor<T extends CategoryLite> =
  | { tipo: 'SUGESTAO'; chave: 'sugestao'; rotulo: string; itens: ScoredCategory<T>[] }
  | { tipo: 'RECENTES'; chave: 'recentes'; rotulo: string; itens: ScoredCategory<T>[] }
  | { tipo: 'GRUPO'; chave: string; rotulo: string; cor: string; itens: ScoredCategory<T>[] }

export const ROTULO_DA_SUGESTAO = (f: FonteDaSugestao) => `✨ SUGESTÃO · ${ROTULO_DA_FONTE[f]}`
export const ROTULO_DOS_RECENTES = 'FREQUENTES · RECENTES'
/** quantas recentes o topo mostra (as mesmas em toda porta — lidas do mesmo lugar) */
export const RECENTES_NO_TOPO = 4

const inteira = <T extends CategoryLite>(cat: T): ScoredCategory<T> => ({ cat, score: 0, matchStart: -1, matchEnd: -1 })

/**
 * ⭐⭐ R176 ③④ — A ORDEM é UMA: ✨ sugestão → frequentes · recentes → os grupos da DRE (cabeçalho + bolinha de cor).
 * Com busca, só os grupos (o que a busca achou, com destaque). O catálogo é o MESMO em toda porta; só a sugestão muda.
 * As seções do topo são ATALHOS: a categoria continua no grupo dela (o catálogo não encolhe).
 */
export function secoesDoEscolhedor<T extends CategoryLite>(e: {
  categorias: readonly T[]
  busca: string
  sugestao?: SugestaoDoEscolhedor | null
  recentes?: readonly string[]
}): SecaoDoEscolhedor<T>[] {
  const porId = new Map(e.categorias.map((c) => [c.id, c]))
  const out: SecaoDoEscolhedor<T>[] = []
  if (!e.busca.trim()) {
    const sug = e.sugestao ? porId.get(e.sugestao.categoryId) : undefined
    if (sug && e.sugestao) out.push({ tipo: 'SUGESTAO', chave: 'sugestao', rotulo: ROTULO_DA_SUGESTAO(e.sugestao.fonte), itens: [inteira(sug)] })
    const rec = (e.recentes ?? []).filter((id) => id !== sug?.id).map((id) => porId.get(id)).filter((c): c is T => !!c).slice(0, RECENTES_NO_TOPO)
    if (rec.length) out.push({ tipo: 'RECENTES', chave: 'recentes', rotulo: ROTULO_DOS_RECENTES, itens: rec.map(inteira) })
  }
  for (const g of groupCategories(filterCategories([...e.categorias], e.busca))) {
    out.push({ tipo: 'GRUPO', chave: g.key, rotulo: g.label.toUpperCase(), cor: groupColor(g.key), itens: g.items })
  }
  return out
}

/** a ordem do teclado (↑↓): cada item de cada seção, na ordem desenhada (o mesmo id pode aparecer no atalho e no grupo) */
export function idsDoTeclado<T extends CategoryLite>(secoes: readonly SecaoDoEscolhedor<T>[]): string[] {
  return secoes.flatMap((s) => s.itens.map((i) => `${s.chave}:${i.cat.id}`))
}
/** o id da categoria por trás de uma chave do teclado */
export const categoriaDaChave = (chave: string) => chave.slice(chave.indexOf(':') + 1)

/** quantas categorias a busca deixou (o "N" do rodapé "N de M") — conta o CATÁLOGO, nunca os atalhos */
export function achadasNoCatalogo<T extends CategoryLite>(secoes: readonly SecaoDoEscolhedor<T>[]): number {
  return secoes.filter((s) => s.tipo === 'GRUPO').reduce((n, s) => n + s.itens.length, 0)
}

// ─────────────────────────────── as RECENTES (as mesmas em toda porta) ───────────────────────────────

/** guarda a escolhida no topo das recentes (sem repetir, no máximo `max`) — puro; o componente persiste por navegador */
export function lembrarRecente(recentes: readonly string[], id: string, max = 12): string[] {
  return [id, ...recentes.filter((x) => x !== id)].slice(0, max)
}
export const CHAVE_DAS_RECENTES = 'conta-ia:escolhedor:recentes'
