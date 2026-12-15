// ⭐⭐ REGRA 12 (v3.1 fecho, 15/12) — NADA SE CRUZA, NADA É CORTADO, NENHUMA ROLAGEM LATERAL. Roda DENTRO do Chromium,
// sobre as caixas que o navegador DESENHA (getBoundingClientRect), nunca sobre o CSS (REGRA 3).
//   - cruzar = duas caixas de botão/link/selo/campo/texto que não são uma dentro da outra e se sobrepõem (> 2 px²);
//   - cortar = a caixa sai da tela, sai de um ancestral que corta (overflow hidden/clip), ou o texto não cabe nela
//     (scrollWidth > clientWidth) sem reticências declaradas. Dentro de um trilho que ROLA de lado (overflow-x
//     auto/scroll — as etapas no celular) o corte lateral é o desenho, não defeito;
//   - rolagem lateral = a página mais larga que a tela.
import type { Page } from 'playwright'

export interface Cruzamento { tipo: 'cruza' | 'corta' | 'rola'; a: string; b?: string }

export async function nadaSeCruza(p: Page, raizSel = '[data-tela="recebimentos"]'): Promise<Cruzamento[]> {
  return p.evaluate((raizSel) => {
    const out: Array<{ tipo: 'cruza' | 'corta' | 'rola'; a: string; b?: string }> = []
    const vw = window.innerWidth
    if (document.documentElement.scrollWidth > vw + 1) out.push({ tipo: 'rola', a: `página ${document.documentElement.scrollWidth}px > ${vw}px` })
    const raiz = document.querySelector(raizSel) ?? document.body
    const nome = (e: Element) => `${e.tagName.toLowerCase()}${typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\s+/).slice(0, 3).join('.') : ''}"${((e as HTMLElement).innerText ?? '').trim().replace(/\s+/g, ' ').slice(0, 28)}"`
    const visivel = (e: Element) => {
      const r = e.getBoundingClientRect(); const cs = getComputedStyle(e)
      return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.opacity !== '0'
    }
    const SEL = 'button, a, .pill, .hchip, .st, .fx, .sug, .meio, .opt, input, select, .kbd, .inf, .cnt, .gl'
    const caixas = new Set<Element>(raiz.querySelectorAll(SEL))
    // os textos "folha": elemento com texto próprio (nó de texto direto não vazio)
    for (const e of raiz.querySelectorAll('b, span, small, p, label, strong, h1, h2, div')) {
      if ([...e.childNodes].some((n) => n.nodeType === 3 && (n.textContent ?? '').trim())) caixas.add(e)
    }
    const lista = [...caixas].filter((e) => visivel(e) && !e.closest('.veil, .sr-only, [aria-hidden="true"], svg'))
    const rolaDeLado = (e: Element) => { for (let a = e.parentElement; a; a = a.parentElement) { const ox = getComputedStyle(a).overflowX; if (ox === 'auto' || ox === 'scroll') return a } return null }
    for (const e of lista) {
      const r = e.getBoundingClientRect()
      const trilho = rolaDeLado(e)
      if (!trilho && (r.left < -0.5 || r.right > vw + 0.5)) out.push({ tipo: 'corta', a: nome(e) + ' fora da tela' })
      for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) {
        const cs = getComputedStyle(a)
        if (a === trilho) break
        if (['hidden', 'clip'].includes(cs.overflowX) || ['hidden', 'clip'].includes(cs.overflowY)) {
          const ra = a.getBoundingClientRect()
          if (r.left < ra.left - 0.5 || r.right > ra.right + 0.5 || r.top < ra.top - 0.5 || r.bottom > ra.bottom + 0.5) { out.push({ tipo: 'corta', a: nome(e) + ' cortado por ' + nome(a) }); break }
        }
      }
      const cs = getComputedStyle(e)
      if (!(e instanceof HTMLInputElement) && !(e instanceof HTMLSelectElement) && (e as HTMLElement).scrollWidth > (e as HTMLElement).clientWidth + 1 && cs.overflowX !== 'visible' && cs.textOverflow !== 'ellipsis') out.push({ tipo: 'corta', a: nome(e) + ' texto não cabe' })
    }
    for (let i = 0; i < lista.length; i++) {
      const a = lista[i], ra = a.getBoundingClientRect()
      for (let j = i + 1; j < lista.length; j++) {
        const b = lista[j]
        if (a.contains(b) || b.contains(a)) continue
        const rb = b.getBoundingClientRect()
        const w = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left)
        const h = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top)
        if (w > 1 && h > 1 && w * h > 2) out.push({ tipo: 'cruza', a: nome(a), b: nome(b) })
      }
    }
    return out
  }, raizSel)
}
