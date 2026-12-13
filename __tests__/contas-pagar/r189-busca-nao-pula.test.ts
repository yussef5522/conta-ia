/**
 * ⭐⭐⭐ R189 (13/12/2026) — A BUSCA NÃO PULA · A SELEÇÃO NÃO SE ESCONDE — contas a pagar.
 *
 * O defeito real (print do dono, 13/12 17:04, /contas-a-pagar): a cada letra na busca a tela recarregava e voltava
 * pro topo; e "144 selecionadas" com 11 linhas na tela (Excluir/marcar pagas agiriam no invisível).
 *
 * A causa (medida, não achada):
 *   ① `page.tsx` trocava a tela INTEIRA pelo esqueleto em todo refetch (`loading && <PayableSkeleton/>` ·
 *     `!loading && (…)`): o campo da busca DESMONTAVA (foco perdido), a página encolhia e a rolagem ia pro topo;
 *   ② o efeito da URL dependia de `filters` (não da busca assentada) e fazia `router.replace` a CADA tecla;
 *   ③ a seleção atravessava busca/filtro por desenho, e a barra contava/agia em ids fora da vista.
 *
 * ⛔ REGRA 3: isto NÃO é grep. A PÁGINA REAL (`app/(dashboard)/contas-a-pagar/page.tsx` e tudo que ela importa)
 * é empacotada (esbuild) e roda num Chromium de verdade (Playwright); só o `next/navigation` vira um dublê que
 * CONTA navegações, e a rede é um servidor falso que CONTA requisições. Medimos rolagem, foco, URL, requisições,
 * o contador da barra e o CORPO que o "Excluir" manda.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { createRequire } from 'node:module'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium, type Browser, type Page, type Request } from 'playwright'
import { podarSelecao, temSelecao } from '@/lib/contas-pagar/selecao-na-vista'

const ROOT = process.cwd()
const BASE = 'http://mesa.test'
const EMP = 'emp-r189'

/** 144 contas a vencer (o print), 11 delas "pizza" */
const LINHAS = Array.from({ length: 144 }, (_, i) => ({
  id: `c${String(i).padStart(3, '0')}`,
  description: i < 11 ? `PIZZA FORNECEDOR ${i}` : `CONTA COMUM ${i}`,
  amount: 100 + i,
  dueDate: '2027-01-20T00:00:00.000Z', paymentDate: null, status: 'PENDING', notes: null,
  category: { id: 'cat1', name: 'Insumos', color: '#999' }, supplier: null, employee: null, bankAccount: null,
  origin: 'MANUAL',
}))
const casa = (q: string | null) => (l: (typeof LINHAS)[number]) => !q || l.description.toLowerCase().includes(q.toLowerCase())

let dir = ''
let bundle = ''
/** o CSS REAL do app (Tailwind + `app/globals.css`) — sem ele `bg-background` não pinta e o contraste mediria o nada */
let css = ''
let browser: Browser

async function empacotar(): Promise<string> {
  const { build } = createRequire(join(ROOT, 'package.json'))('esbuild') as typeof import('esbuild')
  const out = join(dir, 'pagina.js')
  await build({
    stdin: {
      contents: `import React from 'react';import {createRoot} from 'react-dom/client';import Page from './app/(dashboard)/contas-a-pagar/page';createRoot(document.getElementById('r')).render(React.createElement(Page));`,
      resolveDir: ROOT, loader: 'tsx',
    },
    bundle: true, outfile: out, format: 'iife', jsx: 'automatic', loader: { '.css': 'empty' }, logLevel: 'error',
    define: { 'process.env.NODE_ENV': '"production"' },
    plugins: [{
      name: 'dubles-do-next',
      setup(b) {
        b.onResolve({ filter: /^next\/(navigation|link|dynamic|image)$/ }, (a) => ({ path: a.path, namespace: 'duble' }))
        b.onLoad({ filter: /.*/, namespace: 'duble' }, (a) => ({
          loader: 'tsx', resolveDir: ROOT,
          contents: ({
            // o dublê do roteador CONTA toda navegação (push/replace/refresh) — o R189 exige zero por tecla
            'next/navigation': `export const useSearchParams=()=>new URLSearchParams(window.location.search);export const usePathname=()=>window.location.pathname;export const useParams=()=>({});export const useRouter=()=>({push:(u)=>window.__nav.push(['push',u]),replace:(u)=>window.__nav.push(['replace',u]),refresh:()=>window.__nav.push(['refresh']),back(){},forward(){},prefetch(){}});export const redirect=()=>{};export const notFound=()=>{};`,
            'next/link': `import React from 'react';export default React.forwardRef(function L({href,children,prefetch,scroll,replace,...p},r){return React.createElement('a',{href:typeof href==='string'?href:'#',ref:r,...p},children)})`,
            'next/dynamic': `import React from 'react';export default function d(f){const C=React.lazy(()=>f().then(m=>({default:m.default??m})));return (p)=>React.createElement(React.Suspense,{fallback:null},React.createElement(C,p))}`,
            'next/image': `import React from 'react';export default (p)=>React.createElement('img',p)`,
          } as Record<string, string>)[a.path],
        }))
        b.onResolve({ filter: /^@\// }, (a) => b.resolve('./' + a.path.slice(2), { resolveDir: ROOT, kind: a.kind }))
      },
    }],
  })
  return readFileSync(out, 'utf8')
}

async function compilarCss(): Promise<string> {
  const req = createRequire(join(ROOT, 'package.json'))
  const postcss = req('postcss') as typeof import('postcss').default
  const tailwind = req('tailwindcss') as (c: { config: string }) => import('postcss').AcceptedPlugin
  const de = join(ROOT, 'app/globals.css')
  const r = await postcss([tailwind({ config: join(ROOT, 'tailwind.config.ts') })]).process(readFileSync(de, 'utf8'), { from: de })
  return r.css
}

interface Sessao { page: Page; api: URL[]; bulk: unknown[]; erros: string[] }

async function abrir(): Promise<Sessao> {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  const api: URL[] = []
  const bulk: unknown[] = []
  const erros: string[] = []
  page.on('pageerror', (e) => erros.push(String(e)))
  await page.route('**/*', async (route) => {
    const req: Request = route.request()
    const u = new URL(req.url())
    if (u.pathname === '/contas-a-pagar') {
      return route.fulfill({ contentType: 'text/html', body: `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="/app.css"><script>window.__nav=[]</script></head><body><div id="r"></div><script src="/pagina.js"></script></body></html>` })
    }
    if (u.pathname === '/pagina.js') return route.fulfill({ contentType: 'application/javascript', body: bundle })
    if (u.pathname === '/app.css') return route.fulfill({ contentType: 'text/css', body: css })
    if (!u.pathname.startsWith('/api/')) return route.fulfill({ status: 404, body: '' })
    api.push(u)
    const json = (b: unknown) => route.fulfill({ contentType: 'application/json', body: JSON.stringify(b) })
    const q = u.searchParams.get('q')
    const escopo = u.searchParams.get('escopo')
    const doGrupo = escopo === 'A_PAGAR' || !escopo ? LINHAS.filter(casa(q)) : []
    if (u.pathname === '/api/contas-a-pagar' && u.searchParams.get('soLinhas')) {
      return json({ items: doGrupo, paginacao: { total: doGrupo.length, totalValor: doGrupo.reduce((s, l) => s + l.amount, 0), page: 1, limit: 100, totalPages: 1 } })
    }
    if (u.pathname === '/api/contas-a-pagar') {
      const n = LINHAS.filter(casa(q)).length
      return json({
        items: [], paginacao: { total: n, page: 1, limit: 1, totalPages: n },
        kpis: { totalPagas: 0, countPagas: 0, totalPendente: n * 100, countPendente: n, totalVenceHoje: 0, countVenceHoje: 0, countPagasConciliadas: 0, countPagasNoCaixa: 0, countPagasAguardando: 0, totalVencido: 0, countVencido: 0 },
        medidasDoTempo: {}, saldoCaixa: null,
      })
    }
    if (u.pathname === '/api/contas-a-pagar/ids') {
      return json({ pares: doGrupo.map((l) => ({ id: l.id, amount: l.amount })), totalNoFiltro: doGrupo.length, truncado: false, foraDoTeto: 0, teto: 5000 })
    }
    if (u.pathname.endsWith('/contas-pagar/bulk')) { bulk.push(req.postDataJSON()); return json({ ok: true, afetadas: 0 }) }
    if (u.pathname.startsWith('/api/contas-bancarias')) return json([])
    // o resto da tela (radar, aging, varrer, visões…) fica FORA do teste: responde 503 e a página segue sem eles
    return route.fulfill({ status: 503, contentType: 'application/json', body: '{"erro":"fora do teste"}' })
  })
  await page.goto(`${BASE}/contas-a-pagar?empresaId=${EMP}`)
  await page.waitForSelector('[data-testid="filter-q"]')
  await page.waitForSelector('[data-grupo="A_PAGAR"] [data-marcar-grupo]')
  await page.waitForTimeout(400)
  return { page, api, bulk, erros }
}

const scrollY = (p: Page) => p.evaluate(() => Math.round(window.scrollY))
const focoNaBusca = (p: Page) => p.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset?.testid === 'filter-q')
const navegacoes = (p: Page) => p.evaluate(() => (window as unknown as { __nav: unknown[] }).__nav.length)

/** desce a página até a busca ficar no meio da tela (rolagem > 0 — senão "não rolou" não prova nada) */
async function descerAteABusca(p: Page) {
  await p.evaluate(() => document.querySelector<HTMLElement>('[data-testid="filter-q"]')!.scrollIntoView({ block: 'start' }))
  await p.waitForTimeout(100)
  expect(await scrollY(p)).toBeGreaterThan(50)
}

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'r189-'))
  ;[bundle, css] = await Promise.all([empacotar(), compilarCss()])
  browser = await chromium.launch()
}, 120_000)
afterAll(async () => {
  await browser?.close()
  if (dir) rmSync(dir, { recursive: true, force: true })
})

describe('⭐ R189 ③ — a poda da seleção (a regra pura)', () => {
  it('seleção ∩ vista; nada saiu → o MESMO objeto; vazio não poda', () => {
    const sel = { a: true, b: true, c: true, d: false }
    expect(podarSelecao(sel, new Set(['a', 'c', 'x']))).toEqual({ a: true, c: true })
    const igual = { a: true }
    expect(podarSelecao(igual, new Set(['a', 'b']))).toBe(igual)
    expect(temSelecao({})).toBe(false)
    expect(temSelecao({ a: false })).toBe(false)
  })
})

describe('⭐ R189 ①②③ — digitar 5 letras NÃO pula (a página real num Chromium)', () => {
  it('rolagem igual, foco no campo, ZERO navegação, a lista filtra UMA vez depois da pausa, a URL guarda a busca', async () => {
    const { page, api, erros } = await abrir()
    await descerAteABusca(page)
    const antes = await scrollY(page)
    const apiAntes = api.length
    await page.click('[data-testid="filter-q"]')
    await page.keyboard.type('pizza', { delay: 60 })
    // durante a digitação: nada se mexe
    expect(await scrollY(page)).toBe(antes)
    expect(await focoNaBusca(page)).toBe(true)
    await page.waitForTimeout(900)

    expect(await scrollY(page)).toBe(antes)
    expect(await focoNaBusca(page)).toBe(true)
    expect(await navegacoes(page)).toBe(0)
    // a lista leu o recorte UMA vez, só com a busca assentada (nunca "p", "pi", "piz", "pizz")
    const depois = api.slice(apiAntes).filter((u) => u.pathname === '/api/contas-a-pagar')
    const qs = new Set(depois.map((u) => u.searchParams.get('q')))
    expect([...qs]).toEqual(['pizza'])
    expect(depois.filter((u) => !u.searchParams.get('soLinhas')).length).toBe(1)
    // a URL guarda a busca (link/voltar), sem navegação
    expect(new URL(page.url()).searchParams.get('q')).toBe('pizza')
    // a lista filtrou NO LUGAR
    await expect.poll(() => page.locator('[data-grupo="A_PAGAR"] [data-contagem-do-grupo]').innerText()).toContain('· 11 ·')
    expect(erros).toEqual([])
    await page.close()
  }, 60_000)

  it('Esc e ✕ limpam a busca sem rolar e sem tirar o foco', async () => {
    const { page } = await abrir()
    await descerAteABusca(page)
    const antes = await scrollY(page)
    await page.click('[data-testid="filter-q"]')
    await page.keyboard.type('pizza')
    await page.waitForTimeout(500)
    await page.keyboard.press('Escape')
    await page.waitForTimeout(500)
    expect(await page.inputValue('[data-testid="filter-q"]')).toBe('')
    expect(await scrollY(page)).toBe(antes)
    await page.keyboard.type('pizza')
    await page.waitForTimeout(500)
    await page.click('[data-testid="filter-q-limpar"]')
    await page.waitForTimeout(500)
    expect(await page.inputValue('[data-testid="filter-q"]')).toBe('')
    expect(await focoNaBusca(page)).toBe(true)
    expect(await scrollY(page)).toBe(antes)
    expect(await navegacoes(page)).toBe(0)
    await page.close()
  }, 60_000)

  it('⑤ trocar o chip de estado (aba) não joga pro topo e não navega', async () => {
    const { page } = await abrir()
    await descerAteABusca(page)
    const antes = await scrollY(page)
    // ⚠️ clique pelo DOM: o `page.click` do Playwright ROLA até o alvo antes de clicar (sem CSS a fileira de abas
    // quebra pra cima da busca) — mediria a rolagem do robô, não a da tela
    await page.evaluate(() => document.querySelector<HTMLButtonElement>('[data-aba="A_PAGAR"]')!.click())
    await page.waitForTimeout(700)
    expect(await scrollY(page)).toBeGreaterThan(50)
    expect(Math.abs((await scrollY(page)) - antes)).toBeLessThan(5)
    expect(await navegacoes(page)).toBe(0)
    await page.close()
  }, 60_000)
})

describe('⭐ R189 ③ — a SELEÇÃO não se esconde (o caso do print: 144 marcadas, 11 na tela)', () => {
  it('marcar o grupo (144) → buscar "pizza" → a barra conta 11 e o Excluir manda SÓ as 11 visíveis', async () => {
    const { page, bulk } = await abrir()
    await page.click('[data-grupo="A_PAGAR"] [data-marcar-grupo]')
    await expect.poll(() => page.locator('[data-testid="bulk-actions-bar"]').innerText()).toMatch(/\b144\b/)
    await page.fill('[data-testid="filter-q"]', 'pizza')
    await expect.poll(() => page.locator('[data-grupo="A_PAGAR"] [data-contagem-do-grupo]').innerText()).toContain('· 11 ·')
    await expect.poll(() => page.locator('[data-testid="bulk-actions-bar"]').innerText(), { timeout: 5000 }).toMatch(/\b11\b/)
    expect(await page.locator('[data-testid="bulk-actions-bar"]').innerText()).not.toMatch(/\b144\b/)

    await page.click('[data-testid="bulk-delete"]')
    await page.getByRole('alertdialog').or(page.getByRole('dialog')).getByRole('button', { name: /excluir/i }).last().click()
    await expect.poll(() => bulk.length).toBe(1)
    const corpo = bulk[0] as { action: string; transactionIds: string[] }
    expect(corpo.action).toBe('delete')
    expect([...corpo.transactionIds].sort()).toEqual(LINHAS.slice(0, 11).map((l) => l.id).sort())
    await page.close()
  }, 60_000)

  it('o "marcar pagas" também só enxerga o visível (o diálogo recebe 11)', async () => {
    const { page } = await abrir()
    await page.click('[data-grupo="A_PAGAR"] [data-marcar-grupo]')
    await expect.poll(() => page.locator('[data-testid="bulk-actions-bar"]').innerText()).toMatch(/\b144\b/)
    await page.fill('[data-testid="filter-q"]', 'pizza')
    await expect.poll(() => page.locator('[data-testid="bulk-actions-bar"]').innerText(), { timeout: 5000 }).toMatch(/\b11\b/)
    await page.click('[data-testid="bulk-mark-paid"]')
    const dialogo = page.getByRole('dialog').or(page.getByRole('alertdialog'))
    await expect.poll(() => dialogo.innerText()).toMatch(/\b11\b/)
    expect(await dialogo.innerText()).not.toMatch(/\b144\b/)
    await page.close()
  }, 60_000)
})

describe('⭐ R189 ③ — os botões da barra se LEEM (nunca claro no claro)', () => {
  /** contraste WCAG entre duas cores rgb */
  const lum = (r: number, g: number, b: number) => {
    const c = [r, g, b].map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4 })
    return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!
  }
  const contraste = (a: number[], b: number[]) => { const [x, y] = [lum(a[0]!, a[1]!, a[2]!), lum(b[0]!, b[1]!, b[2]!)].sort((m, n) => n - m); return (x! + 0.05) / (y! + 0.05) }
  const rgb = (s: string) => (s.match(/[\d.]+/g) ?? []).map(Number)

  it('declarar conta · mudar categoria · exportar: tinta branca sobre vidro na barra ESCURA — habilitado e desabilitado', async () => {
    const { page } = await abrir()
    await page.click('[data-grupo="A_PAGAR"] [data-marcar-grupo]')
    await page.waitForSelector('[data-testid="bulk-exportar"]')
    for (const id of ['bulk-declarar-conta', 'bulk-mudar-categoria', 'bulk-exportar']) {
      for (const desabilitado of [false, true]) {
        const cor = await page.evaluate(([tid, dis]) => {
          const el = document.querySelector<HTMLButtonElement>(`[data-testid="${tid}"]`)!
          el.disabled = dis as boolean
          const cs = getComputedStyle(el)
          return { tinta: cs.color, fundo: cs.backgroundColor, opac: cs.opacity }
        }, [id, desabilitado] as const)
        // o vidro (branco .14) sobre o fundo mais CLARO do gradiente da barra (#1B2341) → a cor efetiva atrás do texto
        const [fr, fg, fb, fa = 1] = rgb(cor.fundo)
        const base = [0x1b, 0x23, 0x41]
        const atras = [0, 1, 2].map((i) => [fr, fg, fb][i]! * fa + base[i]! * (1 - fa))
        const [tr, tg, tb] = rgb(cor.tinta)
        const op = Number(cor.opac)
        const texto = [0, 1, 2].map((i) => [tr, tg, tb][i]! * op + atras[i]! * (1 - op))
        expect(contraste(texto, atras), `${id} desabilitado=${desabilitado}`).toBeGreaterThan(4.5)
      }
    }
    await page.close()
  }, 60_000)
})
