/**
 * ⭐⭐ R196 — A PELE DE CONTAS A PAGAR v2 SAI DA LEI POR TRANSFORMAÇÃO MECÂNICA (16/12/2026).
 *
 * Lê o <style> de `docs/cap-referencia-v2.1.html` (v2 fica em docs/ como história) e devolve o CSS que mora em `app/globals.css` entre os marcadores
 * `CAP2-LEI-INICIO` / `CAP2-LEI-FIM`. O guard (`__tests__/contas-pagar/cap2-pele-da-lei.test.ts`) roda ESTA função
 * de novo e exige o bloco idêntico — o CSS não tem como divergir da lei sem a suíte acusar.
 *
 * As mudanças são só mecânicas (as mesmas do Recebimentos v3):
 *  · os TOKENS não se copiam: a lei usa os da família, que já moram na raiz como `--rcb-*` (UMA paleta só);
 *    `var(--x)` vira `var(--rcb-x)` para todo token do `:root` da lei (variáveis locais `--glow`/`--i` ficam);
 *  · cada seletor ganha o escopo `[data-tela="contas-a-pagar"]`; `[data-theme=dark] X` vira `.dark <escopo> X`;
 *  · o `body` vira a raiz da tela, SEM padding/max-width (S24 — a largura é a do shell); reset e `html` saem;
 *  · `@media` e `@container` (v2.1: as zonas POR SEMANA e COMO VAMOS PAGAR medem a si mesmas) entram com o miolo escopado;
 *  · `@keyframes x` vira `cap2-x` (não colide com a família);
 *  · o que é do DDA (R200–R202, desligado — R200 ⑧) e os estados do ARQUIVO (`#selecao/#menu/#varrer`,
 *    `[data-estado]`, `.so-*`) não entram: na tela os estados são do clique, não do `#`.
 *  · ⭐ DOIS TEMAS NA RAIZ (guard `dois-temas-na-raiz`): a regra escura da lei (`[data-theme=dark] X{p:v}`) vira
 *    TOKEN da família — `--rcb-<x>-<p>` com o valor claro em `:root` e o escuro em `.dark` — e a regra clara de X
 *    passa a ler o token. Nenhum `.dark [data-tela]` nasce; os valores são os da lei.
 *  · L7 (contraste da casa): `.btn.off` usa `--rcb-ink3` (a tinta `ink4` sobre `sf3` reprova 2,2:1) — o MESMO
 *    ajuste do Recebimentos v3.
 */
/** ⭐ 24/12 (Recebimentos v4 · parte 2) — a MESMA transformação serve a outra tela: o que muda é só isto */
export interface OpcoesDaPele {
  escopo: string
  /** prefixo das animações renomeadas (`cap2-` / `rc4-`) */
  anim: string
  /** prefixo dos tokens que nascem das regras escuras (`--rcb-` / `--rcb4-`) */
  token: string
  /** parte de seletor que NÃO entra (DDA, estados do arquivo…) */
  fora: RegExp[]
  /** `[data-estado=X]` → atributo de clique na raiz da tela (`X` → `[data-X]`); ausente = a regra sai */
  estados?: string[]
}
const CAP: OpcoesDaPele = { escopo: '[data-tela="contas-a-pagar"]', anim: 'cap2-', token: '--rcb-', fora: [/\.dda\b|t-dda|\.tab \.dot|data-dda/, /data-estado|\.so-(selecao|menu|varrer)/] }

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


/** separa a lista de seletores SÓ nas vírgulas de fora — a de dentro de `:where(a,b)` é do argumento (v2.1) */
function virgulasDeFora(sel: string): string[] {
  const out: string[] = []
  let d = 0, i0 = 0
  for (let i = 0; i < sel.length; i++) {
    if (sel[i] === '(') d++
    else if (sel[i] === ')') d--
    else if (sel[i] === ',' && d === 0) { out.push(sel.slice(i0, i)); i0 = i + 1 }
  }
  out.push(sel.slice(i0))
  return out
}

function escopar(sel: string, o: OpcoesDaPele): string | null {
  const ESCOPO = o.escopo
  const partes = virgulasDeFora(sel).map((s) => s.trim()).filter(Boolean)
  const comEstado = partes.map((s) => {
    const m = s.match(/^\[data-estado=([\w-]+)\](?: (.*))?$/)
    if (!m || !o.estados) return s
    if (!o.estados.includes(m[1])) return ''
    const resto = m[2] ?? ''
    // o estado mora na RAIZ da tela: `[data-estado=x] body` = a própria raiz; `[data-estado=x] .a` = `<raiz>[data-x] .a`
    return resto === 'body' ? `@@${m[1]}` : `@@${m[1]} ${resto}`
  }).filter(Boolean)
  const vivas = comEstado.filter((s) => !o.fora.some((r) => r.test(s)))
  if (!vivas.length) return null
  return vivas.map((s) => {
    const est = s.match(/^@@([\w-]+)(?: (.*))?$/)
    if (est) return est[2] ? `${ESCOPO}[data-${est[1]}] ${est[2]}` : `${ESCOPO}[data-${est[1]}]`
    if (s === 'body') return ESCOPO
    // R196 ⑤ (v2.1): o normalizador da lei tem especificidade ZERO e assim fica — o escopo entra DENTRO do :where,
    // senão o atributo dá peso (0,1,0) e o normalizador passa a ganhar das utilitárias de um <button> da tela
    if (s.startsWith(':where(')) return `:where(${ESCOPO}) ${s}`
    if (s.startsWith('[data-theme=dark]')) return `.dark ${ESCOPO}${s.slice('[data-theme=dark]'.length)}`
    return `${ESCOPO} ${s}`
  }).join(',')
}

function trocarTokens(corpo: string, tokens: Set<string>, o: OpcoesDaPele = CAP, nomes: string[] = ['ntGrad', 'ntFloatA', 'ntFloatB', 'pulso', 'capIn', 'capUp', 'capW', 'capHoje']): string {
  const re = new RegExp(`\\b(${nomes.join('|')})\\b`, 'g')
  return corpo
    .replace(/var\(--([\w-]+)\)/g, (m, n: string) => (tokens.has(n) ? `var(--rcb-${n})` : m))
    .replace(/animation:([^;}]*)/g, (m) => m.replace(re, `${o.anim}$1`))
    .replace(/animation-name:\s*(\w+)/g, (_m, n) => `animation-name:${o.anim}${n}`)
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

/** as regras escuras da lei viram tokens: { 'lote': { background: [claro, escuro], 'box-shadow': [...] } } */
function tokensDoEscuro(css: string, tokens: Set<string>, o: OpcoesDaPele, nomes: string[]): Map<string, Map<string, [string, string]>> {
  const todos = blocos(css)
  const out = new Map<string, Map<string, [string, string]>>()
  for (const b of todos) {
    if (!b.sel.startsWith('[data-theme=dark] ') || b.sel.includes(',')) continue
    const alvo = b.sel.slice('[data-theme=dark] '.length)
    const claro = todos.find((x) => x.sel === alvo)
    if (!claro) continue
    const props = new Map<string, [string, string]>()
    for (const [, k, v] of b.corpo.matchAll(/([a-z-]+):([^;]+)/g)) {
      const vc = claro.corpo.match(new RegExp(`(?:^|;)${k}:([^;]+)`))?.[1]
      if (vc) props.set(k!, [trocarTokens(vc.trim(), tokens, o, nomes), trocarTokens(v!.trim(), tokens, o, nomes)])
    }
    out.set(alvo, props)
  }
  return out
}
const nomeDoToken = (o: OpcoesDaPele, sel: string, prop: string) => `${o.token}${sel.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '')}-${prop}`

function transformar(css: string, tokens: Set<string>, o: OpcoesDaPele, nomes: string[], escuro: Map<string, Map<string, [string, string]>> = new Map()): string[] {
  const out: string[] = []
  for (const b of blocos(css)) {
    if (b.sel === ':root' || b.sel === '[data-theme=dark]' || b.sel === '*' || b.sel === 'html') continue
    if (b.sel.startsWith('@keyframes')) {
      out.push(`${b.sel.replace(/@keyframes\s+(\w+)/, `@keyframes ${o.anim}$1`)}{${trocarTokens(b.corpo, tokens, o, nomes)}}`)
      continue
    }
    if (b.sel.startsWith('@media') || b.sel.startsWith('@container')) {
      const dentro = transformar(b.corpo, tokens, o, nomes, escuro)
      if (dentro.length) out.push(`${b.sel}{\n${dentro.join('\n')}\n}`)
      continue
    }
    if (b.sel.startsWith('[data-theme=dark] ') && escuro.has(b.sel.slice('[data-theme=dark] '.length))) continue // virou token
    const sel = escopar(b.sel, o)
    if (!sel) continue
    let corpo = trocarTokens(b.corpo, tokens, o, nomes)
    for (const [k] of escuro.get(b.sel) ?? []) corpo = corpo.replace(new RegExp(`(^|;)${k}:[^;]+`), `$1${k}:var(${nomeDoToken(o, b.sel, k)})`)
    if (b.sel === '.btn.off') corpo = corpo.replace('color:var(--rcb-ink4)', 'color:var(--rcb-ink3)')
    if (b.sel === 'body') corpo = corpo.replace(/padding:[^;]+;?/, '').replace(/max-width:[^;]+;?/, '').replace(/margin:0 auto;?/, '')
    // a fonte é a do app (next/font põe `--font-sans`), como no Recebimentos
    corpo = corpo.replace(/font-family:'Inter Display','Inter',sans-serif/g, 'font-family:var(--font-display,var(--font-sans,Inter)),sans-serif')
      .replace(/font-family:'Inter',/g, 'font-family:var(--font-sans,Inter),')
    if (!corpo.trim()) continue
    out.push(`${sel}{${corpo}}`)
  }
  return out
}

/** ⭐ a fábrica: o <style> da lei → o bloco escopado da tela (tokens da família, escuro em token, estados em atributo) */
export function cssDaLei(html: string, o: OpcoesDaPele): string {
  const css = html.slice(html.indexOf('<style>') + 7, html.indexOf('</style>'))
  const tokens = new Set(tokensDaLei(html).keys())
  // as animações renomeadas são as que a lei DECLARA (`@keyframes x`) — o CAP fica com a lista dele, byte a byte
  const nomes = o === CAP ? undefined : [...css.matchAll(/@keyframes\s+(\w+)/g)].map((m) => m[1])
  const nm = nomes ?? ['ntGrad', 'ntFloatA', 'ntFloatB', 'pulso', 'capIn', 'capUp', 'capW', 'capHoje']
  const escuro = tokensDoEscuro(css, tokens, o, nm)
  const claro: string[] = [], dark: string[] = []
  for (const [sel, props] of escuro) for (const [k, [vc, ve]] of props) { claro.push(`${nomeDoToken(o, sel, k)}:${vc}`); dark.push(`${nomeDoToken(o, sel, k)}:${ve}`) }
  const raiz = claro.length ? [`:root{${claro.join(';')}}`, `.dark{${dark.join(';')}}`] : []
  return [...raiz, ...transformar(css, tokens, o, nm, escuro)].join('\n')
}

/** o bloco que mora no globals.css, entre os marcadores — gerado SÓ por aqui */
export function cssDaLeiCap(html: string): string {
  return cssDaLei(html, CAP)
}

export const MARCA_INICIO = '/* CAP2-LEI-INICIO — gerado de docs/cap-referencia-v2.1.html por __tests__/_harness/pele-da-lei-cap.ts; NÃO editar à mão */'
export const MARCA_FIM = '/* CAP2-LEI-FIM */'
