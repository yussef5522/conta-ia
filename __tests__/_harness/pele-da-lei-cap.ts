/**
 * ⭐⭐ R196 — A PELE DE CONTAS A PAGAR v2 SAI DA LEI POR TRANSFORMAÇÃO MECÂNICA (16/12/2026).
 *
 * Lê o <style> de `docs/cap-referencia-v2.html` e devolve o CSS que mora em `app/globals.css` entre os marcadores
 * `CAP2-LEI-INICIO` / `CAP2-LEI-FIM`. O guard (`__tests__/contas-pagar/cap2-pele-da-lei.test.ts`) roda ESTA função
 * de novo e exige o bloco idêntico — o CSS não tem como divergir da lei sem a suíte acusar.
 *
 * As mudanças são só mecânicas (as mesmas do Recebimentos v3):
 *  · os TOKENS não se copiam: a lei usa os da família, que já moram na raiz como `--rcb-*` (UMA paleta só);
 *    `var(--x)` vira `var(--rcb-x)` para todo token do `:root` da lei (variáveis locais `--glow`/`--i` ficam);
 *  · cada seletor ganha o escopo `[data-tela="contas-a-pagar"]`; `[data-theme=dark] X` vira `.dark <escopo> X`;
 *  · o `body` vira a raiz da tela, SEM padding/max-width (S24 — a largura é a do shell); reset e `html` saem;
 *  · `@keyframes x` vira `cap2-x` (não colide com a família);
 *  · o que é do DDA (R200–R202, desligado — R200 ⑧) e os estados do ARQUIVO (`#selecao/#menu/#varrer`,
 *    `[data-estado]`, `.so-*`) não entram: na tela os estados são do clique, não do `#`.
 */
const ESCOPO = '[data-tela="contas-a-pagar"]'

function blocos(css: string): Array<{ sel: string; corpo: string }> {
  const out: Array<{ sel: string; corpo: string }> = []
  let i = 0
  while (i < css.length) {
    const a = css.indexOf('{', i)
    if (a < 0) break
    const sel = css.slice(i, a).replace(/\/\*[\s\S]*?\*\//g, '').trim()
    let d = 1, j = a + 1
    while (j < css.length && d > 0) { if (css[j] === '{') d++; else if (css[j] === '}') d--; j++ }
    out.push({ sel, corpo: css.slice(a + 1, j - 1) })
    i = j
  }
  return out
}

const EH_DDA = /\.dda\b|t-dda|\.tab \.dot|data-dda/
const EH_ESTADO_DO_ARQUIVO = /data-estado|\.so-(selecao|menu|varrer)/

function escopar(sel: string): string | null {
  const partes = sel.split(',').map((s) => s.trim()).filter(Boolean)
  const vivas = partes.filter((s) => !EH_DDA.test(s) && !EH_ESTADO_DO_ARQUIVO.test(s))
  if (!vivas.length) return null
  return vivas.map((s) => {
    if (s === 'body') return ESCOPO
    if (s.startsWith('[data-theme=dark]')) return `.dark ${ESCOPO}${s.slice('[data-theme=dark]'.length)}`
    return `${ESCOPO} ${s}`
  }).join(',')
}

function trocarTokens(corpo: string, tokens: Set<string>): string {
  return corpo
    .replace(/var\(--([\w-]+)\)/g, (m, n: string) => (tokens.has(n) ? `var(--rcb-${n})` : m))
    .replace(/animation:([^;}]*)/g, (m) => m.replace(/\b(ntGrad|ntFloatA|ntFloatB|pulso|capIn|capUp|capW|capHoje)\b/g, 'cap2-$1'))
    .replace(/animation-name:\s*(\w+)/g, (_m, n) => `animation-name:cap2-${n}`)
}

export function tokensDaLei(html: string): Map<string, string> {
  const css = html.slice(html.indexOf('<style>') + 7, html.indexOf('</style>'))
  const root = blocos(css).find((b) => b.sel === ':root')!
  return new Map([...root.corpo.matchAll(/--([\w-]+):([^;]+)/g)].map((m) => [m[1], m[2].trim()]))
}
export function tokensEscurosDaLei(html: string): Map<string, string> {
  const css = html.slice(html.indexOf('<style>') + 7, html.indexOf('</style>'))
  const dk = blocos(css).find((b) => b.sel === '[data-theme=dark]')!
  return new Map([...dk.corpo.matchAll(/--([\w-]+):([^;]+)/g)].map((m) => [m[1], m[2].trim()]))
}

function transformar(css: string, tokens: Set<string>): string[] {
  const out: string[] = []
  for (const b of blocos(css)) {
    if (b.sel === ':root' || b.sel === '[data-theme=dark]' || b.sel === '*' || b.sel === 'html') continue
    if (b.sel.startsWith('@keyframes')) {
      out.push(`${b.sel.replace(/@keyframes\s+(\w+)/, '@keyframes cap2-$1')}{${trocarTokens(b.corpo, tokens)}}`)
      continue
    }
    if (b.sel.startsWith('@media')) {
      const dentro = transformar(b.corpo, tokens)
      if (dentro.length) out.push(`${b.sel}{\n${dentro.join('\n')}\n}`)
      continue
    }
    const sel = escopar(b.sel)
    if (!sel) continue
    let corpo = trocarTokens(b.corpo, tokens)
    if (b.sel === 'body') corpo = corpo.replace(/padding:[^;]+;?/, '').replace(/max-width:[^;]+;?/, '').replace(/margin:0 auto;?/, '')
    // a fonte é a do app (next/font põe `--font-sans`), como no Recebimentos
    corpo = corpo.replace(/font-family:'Inter Display','Inter',sans-serif/g, 'font-family:var(--font-display,var(--font-sans,Inter)),sans-serif')
      .replace(/font-family:'Inter',/g, 'font-family:var(--font-sans,Inter),')
    if (!corpo.trim()) continue
    out.push(`${sel}{${corpo}}`)
  }
  return out
}

/** o bloco que mora no globals.css, entre os marcadores — gerado SÓ por aqui */
export function cssDaLeiCap(html: string): string {
  const css = html.slice(html.indexOf('<style>') + 7, html.indexOf('</style>'))
  const tokens = new Set(tokensDaLei(html).keys())
  return transformar(css, tokens).join('\n')
}

export const MARCA_INICIO = '/* CAP2-LEI-INICIO — gerado de docs/cap-referencia-v2.html por __tests__/_harness/pele-da-lei-cap.ts; NÃO editar à mão */'
export const MARCA_FIM = '/* CAP2-LEI-FIM */'
