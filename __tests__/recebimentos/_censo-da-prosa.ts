// ⭐⭐ R190 ③ (lei docs/recebimentos-referencia-v3.html · emenda v3.1, 14/12) — O CENSO DA PROSA, no DOM REAL.
//
// "Nas telas de Recebimentos nenhum texto corrido passa de 8 palavras fora do ⓘ." Roda DENTRO do Chromium, sobre o
// que o navegador DESENHA (innerText — o `title` do ⓘ não é texto da tela), nunca sobre o código-fonte (REGRA 3).
//   - bloco = elemento cujo conteúdo não tem outro bloco dentro (o "parágrafo" que o olho lê);
//   - texto corrido = o trecho entre separadores de fato ("·", "|", quebra de linha) — "33 notas · 27 não é minha"
//     são dois fatos, não uma frase;
//   - palavra = token com letra ou dígito;
//   - DADO não é texto: nome de fornecedor/produto (`.who`), opção de seletor e o que a tela marca `data-dado`.
import type { Page } from 'playwright'

export interface FraseLonga { texto: string; palavras: number; onde: string }

export async function censoDaProsa(p: Page, max = 8, raizSel = '[data-tela="recebimentos"]'): Promise<FraseLonga[]> {
  return p.evaluate(([max, raizSel]) => {
    const raiz = document.querySelector(raizSel) ?? document.body
    const ehBloco = (e: Element) => !['inline', 'contents'].includes(getComputedStyle(e).display)
    const dado = (e: Element) => !!e.closest('.who, option, select, [data-dado], script, style')
    const visivel = (e: Element) => { const r = (e as HTMLElement).getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden' }
    // ⭐ (14/12, achado da REGRA 11) o texto se agrupa pelo BLOCO MAIS PRÓXIMO de cada nó de texto — um parágrafo com
    // um <span display:block> dentro continua sendo parágrafo (a 1ª versão pulava o bloco que tinha filho em bloco, e o
    // preview antigo do "corrigir esta nota" passava verde)
    const grupos = new Map<Element, string[]>()
    const w = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT)
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const t = n.textContent ?? ''
      if (!t.trim()) continue
      let b = n.parentElement
      while (b && b !== raiz && !ehBloco(b)) b = b.parentElement
      if (!b || dado(b) || !visivel(b)) continue
      if (n.parentElement && dado(n.parentElement)) continue
      grupos.set(b, [...(grupos.get(b) ?? []), t])
    }
    const out: Array<{ texto: string; palavras: number; onde: string }> = []
    for (const [e, partes] of grupos) {
      for (const trecho of partes.join('').split(/[·|\n]/)) {
        const palavras = trecho.split(/\s+/).filter((x) => /[\p{L}\p{N}]/u.test(x)).length
        if (palavras > max) out.push({ texto: trecho.trim().replace(/\s+/g, ' '), palavras, onde: `${e.tagName.toLowerCase()}${typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\s+/).join('.') : ''}` })
      }
    }
    return out
  }, [max, raizSel] as const)
}

/** R190 ① — entre os KPIs e a lista NÃO EXISTE NADA: o vizinho seguinte dos KPIs É a lista (estrutural, não por distância). */
export async function entreKpisELista(p: Page): Promise<string[]> {
  return p.evaluate(() => {
    const k = document.querySelector('[data-testid="kpis"]')
    const f = document.querySelector('[data-testid="fila"]')
    if (!k || !f) return ['(sem KPIs ou sem lista)']
    const meio: string[] = []
    // sobe até o ancestral comum e lista TUDO que mora entre os dois na ordem do documento
    const todos = [...document.querySelectorAll('[data-tela="recebimentos"] *')]
    const i = todos.indexOf(k), j = todos.indexOf(f)
    // ⭐ v4 · parte 2 (R231 — a tela em 4 andares): o PAINEL mora entre os cartões e a mesa, por lei; o resto segue proibido
    const painel = document.querySelector('[data-testid="painel"]')
    for (const e of todos.slice(i + 1, j)) {
      if (k.contains(e)) continue
      if (painel && (painel === e || painel.contains(e))) continue
      const r = (e as HTMLElement).getBoundingClientRect()
      if (r.width > 0 && r.height > 0) meio.push(`${e.tagName.toLowerCase()}.${String((e as HTMLElement).className)}: ${(e as HTMLElement).innerText?.slice(0, 60)}`)
    }
    return meio
  })
}
