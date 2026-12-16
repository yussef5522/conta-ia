/**
 * ⭐⭐ OS LINKS DO PAINEL PRA CONTAS A PAGAR (16/12) — o mini "três portas quebradas", PASSO 2.
 *
 * O radar da mesa ("Vencem hoje") e a fita do dia ("conta paga") montavam `/empresas/:id/contas-a-pagar?escopo=…`:
 * rota que não existe (404), e a página de verdade (`/contas-a-pagar?empresaId=`) nem lia `?escopo=`.
 * A prova é de 2 lados e segue o dedo do dono: o MONTADOR real gera o href → a rota existe no `app/` → a PÁGINA
 * real, num Chromium, abre NA ABA pedida e pede os dados DA EMPRESA pedida. E o guard de família varre o repo.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium, type Browser } from 'playwright'
import { empacotarPagina, compilarCssDoApp, htmlDaPagina } from '../_harness/pagina-no-chromium'
import { rotaExiste } from '../_harness/rotas-do-app'
import { montarRadar } from '@/lib/balance/radar-da-mesa'
import { montarFita } from '@/lib/balance/fita-do-dia'
import { escopoDaUrl } from '@/lib/contas-pagar/link-da-tela'

const EMP = 'cmq17yapb00gnrndlh33sctbo'
const BASE = 'http://tela.test'

const hrefDoRadar = () => montarRadar({
  empresaId: EMP, venceHoje: { quantas: 2, total: 150 }, itensNegativos: 0, aguardandoConferencia: 0,
  cardapio: { semFicha: 0, cobertura: 1 }, importacao: { diasQuePedemAcao: 0, diaMaisAntigo: null }, compras: null,
}).find((l) => l.id === 'vence-hoje')!.href!
const hrefDaFita = () => montarFita({
  empresaId: EMP, lotesConcluidos: [], lotesConferidos: [], vendasImportadas: [], avisos: [],
  contasPagas: [{ id: 'c1', descricao: 'LUZ', valor: 90, quando: new Date(Date.UTC(2026, 11, 10, 15)) }],
  hora: () => '12:00',
} as Parameters<typeof montarFita>[0]).find((e) => e.tipo === 'CONTA_PAGA')!.href!

describe('PASSO 2 — o montador aponta pra rota que existe', () => {
  it('radar "Vencem hoje" → /contas-a-pagar da empresa, aba VENCE_HOJE', () => {
    const h = hrefDoRadar()
    expect(rotaExiste(h), `${h} não é rota de tela (404 no clique)`).toBe(true)
    const u = new URL(h, BASE)
    expect(u.searchParams.get('empresaId')).toBe(EMP)
    expect(u.searchParams.get('escopo')).toBe('VENCE_HOJE')
  })
  it('fita "conta paga" → /contas-a-pagar da empresa, aba PAGA', () => {
    const h = hrefDaFita()
    expect(rotaExiste(h), `${h} não é rota de tela (404 no clique)`).toBe(true)
    const u = new URL(h, BASE)
    expect(u.searchParams.get('empresaId')).toBe(EMP)
    expect(u.searchParams.get('escopo')).toBe('PAGA')
  })
  it('a lista é FECHADA: fora dela não vira aba', () => {
    for (const e of ['VENCIDA', 'VENCE_HOJE', 'A_PAGAR', 'PAGA']) expect(escopoDaUrl(e)).toBe(e)
    for (const e of ['PAGA_CONCILIADA', 'vence_hoje', 'TODAS', '', 'xpto', null]) expect(escopoDaUrl(e)).toBeUndefined()
  })
})

describe('PASSO 2 — o dono clica e a tela abre na aba e na empresa pedidas', () => {
  let dir = ''; let js = ''; let css = ''; let browser: Browser
  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), 'link-do-painel-'))
    ;[js, css] = await Promise.all([empacotarPagina(dir, 'contas-a-pagar'), compilarCssDoApp()])
    browser = await chromium.launch()
  }, 120_000)
  afterAll(async () => { await browser?.close(); if (dir) rmSync(dir, { recursive: true, force: true }) })

  /** navega até o href como o dono; só existe tela onde o `app/` tem page.tsx (o resto é 404, como em prod) */
  async function abrir(href: string) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
    const empresasPedidas = new Set<string>()
    const erros: string[] = []
    page.on('pageerror', (e) => erros.push(String(e)))
    await page.route('**/*', async (route) => {
      const u = new URL(route.request().url())
      const json = (b: unknown) => route.fulfill({ contentType: 'application/json', body: JSON.stringify(b) })
      if (u.pathname === '/pagina.js') return route.fulfill({ contentType: 'application/javascript', body: js })
      if (u.pathname === '/app.css') return route.fulfill({ contentType: 'text/css', body: css })
      if (!u.pathname.startsWith('/api/')) {
        // ⛔ a única tela empacotada é a de /contas-a-pagar: outra rota que exista não serve de prova
        if (u.pathname === '/contas-a-pagar' && rotaExiste(u.pathname)) return route.fulfill({ contentType: 'text/html', body: htmlDaPagina('pagina.js') })
        return route.fulfill({ status: 404, contentType: 'text/html', body: '<h1>404</h1>' })
      }
      const emp = u.searchParams.get('empresaId'); if (emp) empresasPedidas.add(emp)
      if (u.pathname === '/api/contas-a-pagar' && u.searchParams.get('soLinhas')) return json({ items: [], paginacao: { total: 0, totalValor: 0, page: 1, limit: 100, totalPages: 0 } })
      if (u.pathname === '/api/contas-a-pagar') {
        return json({
          items: [], paginacao: { total: 3, page: 1, limit: 1, totalPages: 3 },
          kpis: { totalPagas: 90, countPagas: 1, totalPendente: 300, countPendente: 3, totalVenceHoje: 150, countVenceHoje: 2, countPagasConciliadas: 0, countPagasNoCaixa: 0, countPagasAguardando: 1, totalVencido: 0, countVencido: 0 },
          medidasDoTempo: {}, saldoCaixa: null,
        })
      }
      if (u.pathname.startsWith('/api/contas-bancarias')) return json([])
      return route.fulfill({ status: 503, contentType: 'application/json', body: '{"erro":"fora do teste"}' })
    })
    const r = await page.goto(`${BASE}${href}`)
    return { page, status: r?.status() ?? 0, empresasPedidas, erros }
  }
  const abaAtiva = (p: import('playwright').Page) =>
    p.waitForSelector('[data-abas] [aria-selected="true"]', { timeout: 15_000 }).then((e) => e.getAttribute('data-aba'))

  for (const [nome, href, aba] of [
    ['radar "Vencem hoje"', hrefDoRadar, 'VENCE_HOJE'],
    ['fita "conta paga"', hrefDaFita, 'PAGA'],
  ] as const) {
    it(`${nome}: a rota responde e a tela abre na aba ${aba}, na empresa pedida`, async () => {
      const { page, status, empresasPedidas, erros } = await abrir(href())
      expect(status, `o clique em ${href()} dá ${status}`).toBe(200)
      expect(await abaAtiva(page)).toBe(aba)
      expect([...empresasPedidas]).toEqual([EMP])
      expect(erros).toEqual([])
      await page.close()
    }, 60_000)
  }

  it('escopo fora da lista: a tela abre em Todas', async () => {
    const { page, status } = await abrir(`/contas-a-pagar?empresaId=${EMP}&escopo=PAGA_SEM_VINCULO`)
    expect(status).toBe(200)
    expect(await abaAtiva(page)).toBe('TODAS')
    await page.close()
  }, 60_000)
})

/**
 * ⛔ GUARD DE FAMÍLIA — nenhum href interno aponta pra Contas a Pagar por rota que não existe.
 * Estrutural: lê cada literal (string ou template) de `app/`, `components/`, `lib/` SEM comentário; o que cita
 * `/contas-a-pagar` ou `/contas-pagar` (fora de `/api/`) tem que ser caminho ABSOLUTO — prefixo variável
 * (`${base}/contas-a-pagar`) não se prova, então monte por `linkDasContasAPagar` — e cair numa page.tsx real.
 */
describe('PASSO 2.3 — guard de família', () => {
  function fontes(dir: string, out: string[] = []): string[] {
    for (const n of readdirSync(join(process.cwd(), dir))) {
      const rel = `${dir}/${n}`
      if (n === 'node_modules' || n.startsWith('.') || n === '__tests__') continue
      if (statSync(join(process.cwd(), rel)).isDirectory()) fontes(rel, out)
      else if (/\.tsx?$/.test(n) && !/\.test\.tsx?$/.test(n)) out.push(rel)
    }
    return out
  }
  const semComentario = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1')
  /** os literais do arquivo; `${…}` vira `:p` (com chaves aninhadas) */
  function literais(src: string): string[] {
    const out: string[] = []
    for (let i = 0; i < src.length; i++) {
      const q = src[i]
      if (q !== '"' && q !== "'" && q !== '`') continue
      let j = i + 1; let s = ''
      while (j < src.length && src[j] !== q) {
        if (src[j] === '\\') { s += src[j + 1] ?? ''; j += 2; continue }
        if (q === '`' && src[j] === '$' && src[j + 1] === '{') {
          let d = 1; j += 2
          while (j < src.length && d > 0) { if (src[j] === '{') d++; else if (src[j] === '}') d--; j++ }
          s += ':p'; continue
        }
        if (q !== '`' && src[j] === '\n') break
        s += src[j]; j++
      }
      out.push(s); i = j
    }
    return out
  }
  const ARQS = fontes('app').concat(fontes('components'), fontes('lib'))

  it('sanidade: a varredura vê o repo e acha os links conhecidos', () => {
    expect(ARQS.length).toBeGreaterThan(500)
    const todos = ARQS.flatMap((f) => literais(semComentario(readFileSync(f, 'utf8'))))
    expect(todos.filter((l) => /\/contas-a-pagar\b/.test(l) && !l.includes('/api/')).length).toBeGreaterThan(5)
  })

  it('⛔ (16/12, carona do sprint v2) os links do PAINEL — fita e radar — só apontam pra rota de tela que existe', () => {
    // `${base}` = `/empresas/${id}` nesses montadores: cada `${base}/…` vira `/empresas/:p/…` e tem que cair numa page.tsx
    const ruins: string[] = []
    let vistos = 0
    for (const f of ['lib/balance/fita-do-dia.ts', 'lib/balance/radar-da-mesa.ts']) {
      const src = semComentario(readFileSync(f, 'utf8'))
      expect(src, `${f}: o base mudou — o guard precisa reler`).toMatch(/const base = `\/empresas\/\$\{[a-z]\.empresaId\}`/)
      // só o que o montador compõe a partir do `base` (`${base}/…`) — a data `${dia}/${mes}` não é link
      for (const m of src.matchAll(/`\$\{base\}(\/[^`]*)`/g)) {
        vistos++
        const caminho = `/empresas/x${m[1]!.split('?')[0]!.replace(/\$\{[^}]*\}/g, 'x')}`
        if (!rotaExiste(caminho)) ruins.push(`${f}: ${m[0]}`)
      }
    }
    expect(vistos, 'sanidade: a varredura achou os links do painel').toBeGreaterThan(3)
    expect(ruins, 'link do painel pra rota que não existe = 404 no clique do dono').toEqual([])
  })

  it('⛔ todo href pra Contas a Pagar é absoluto e cai numa page.tsx real', () => {
    const ruins: string[] = []
    for (const f of ARQS) {
      for (const l of literais(semComentario(readFileSync(f, 'utf8')))) {
        // só HREF: começa em `/` ou num prefixo variável (`${…}/…`); `@/lib/contas-pagar/x` é caminho de módulo
        if (!/\/contas-(a-)?pagar\b/.test(l) || l.includes('/api/') || !/^(\/|:p)/.test(l)) continue
        // `${…}` grudado num segmento (`/contas-a-pagar${qs}`) é a query, não um segmento
        const caminho = l.split('?')[0].replace(/([^/]):p.*$/, '$1')
        if (/\s/.test(caminho)) continue
        if (!caminho.startsWith('/') || !rotaExiste(caminho)) ruins.push(`${f}: ${l}`)
      }
    }
    expect(ruins, 'link pra rota que não existe = 404 no clique do dono').toEqual([])
  })
})
