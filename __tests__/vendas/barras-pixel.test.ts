/**
 * ⭐⭐⭐ A PROVA DE PIXEL (emenda v1.1 da lei — P-1 e P-3 da Vendas 1.1).
 *
 * Renderiza O MESMO componente de prod (`BarrasDoPeriodo`) com o CSS de prod (vendas.module.css +
 * os tokens `--vnd-*` do globals.css) num CHROMIUM de verdade e MEDE:
 *   P-1 · 3 dias de valor conhecido (10k < 16k < 32k) → alturas na ordem e na PROPORÇÃO exatas
 *         (linear, base zero); e os 30 dias reais de novembro → altura ∝ valor do balão.
 *   P-3 · o balão SÓ COM O VALOR e INTEIRO (sem corte) nos dias 1, 15 e no mais alto do mês, no
 *         computador (1280px) e no celular (390px).
 * As capturas ficam em `$VENDAS_PIXEL_DIR` quando a variável existe (prova pro relatório).
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { chromium, type Browser } from 'playwright'
import { BarrasDoPeriodo, type BarraDoDia } from '@/components/vendas/barras-do-periodo'
import { montarDias } from '@/lib/vendas/dia-a-dia'
import { EXTRATO_NOV } from '@/lib/vendas/__tests__/fixtures/cacula-nov'

const R = (p: string) => join(process.cwd(), p)
const CSS = readFileSync(R('app/(dashboard)/empresas/[id]/vendas/vendas.module.css'), 'utf8')
const GLOBALS = readFileSync(R('app/globals.css'), 'utf8')
const TOKENS = (GLOBALS.match(/:root \{[^}]*--vnd-[^}]*\}/) ?? [''])[0]
/** o CSS module com as classes SEM hash: o mapa `s` é a identidade */
const S = new Proxy({}, { get: (_t, k) => String(k) }) as Record<string, string>
const cent = (n: number) => n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const k = (n: number | null) => (n == null ? '' : `${Math.round(n / 100) / 10}k`)

const pagina = (dias: BarraDoDia[], hov: string | null, largura: number) => `<!doctype html><html><head><meta charset="utf-8">
<style>${TOKENS}\nbody{margin:0;font-family:sans-serif;background:#fff}\n${CSS}</style></head>
<body><div id="tela" style="width:${largura}px;box-sizing:border-box;padding:16px"><div class="card" id="card">
${renderToStaticMarkup(createElement(BarrasDoPeriodo, { dias, s: S, hov, aberto: null, onHover: () => {}, onAbrir: () => {}, cent, k }))}
</div></div></body></html>`

const barra = (dia: string, v: number | null, extra: Partial<BarraDoDia> = {}): BarraDoDia => ({
  dia, diaDaSemana: new Date(`${dia}T12:00:00Z`).getUTCDay(), noGrafico: v, estimado: false, rateioDoBloco: null, recorde: false, hoje: false, pedeImport: false, ...extra,
})

let browser: Browser
beforeAll(async () => { browser = await chromium.launch() }, 60_000)
afterAll(async () => { await browser?.close() })

async function medir(dias: BarraDoDia[], hov: string | null, largura: number, foto?: string) {
  const page = await browser.newPage({ viewport: { width: largura, height: 400 } })
  await page.setContent(pagina(dias, hov, largura))
  const alturas = await page.$$eval('button[data-dia]', (bs) => bs.map((b) => ({ dia: b.getAttribute('data-dia')!, h: b.getBoundingClientRect().height })))
  const balao = await page.$eval('[data-testid="balao"]', (el) => {
    const r = el.getBoundingClientRect(); const c = document.getElementById('card')!.getBoundingClientRect()
    return { texto: el.textContent, top: r.top, left: r.left, right: r.right, bottom: r.bottom, cardLeft: c.left, cardRight: c.right, vw: window.innerWidth }
  }).catch(() => null)
  if (foto && process.env.VENDAS_PIXEL_DIR) await page.screenshot({ path: join(process.env.VENDAS_PIXEL_DIR, foto) })
  await page.close()
  return { alturas, balao }
}

describe('P-1 — altura é proporção sagrada (linear, base zero), medida em pixel', () => {
  it('⭐ 10k < 16k < 32k → alturas na ordem e na proporção exatas', async () => {
    const dias = [barra('2026-11-03', 10000), barra('2026-11-04', 16000), barra('2026-11-05', 32000)]
    const { alturas } = await medir(dias, null, 600)
    const [a, b, c] = alturas.map((x) => x.h)
    expect(a).toBeLessThan(b)
    expect(b).toBeLessThan(c)
    expect(Math.abs(a / c - 10000 / 32000)).toBeLessThan(0.01)
    expect(Math.abs(b / c - 16000 / 32000)).toBeLessThan(0.01)
  }, 60_000)

  it('⭐ os 30 dias REAIS de novembro: toda altura ∝ o valor do balão (a régua da lib)', async () => {
    const dias = montarDias({ de: '2026-11-01', ate: '2026-11-30', pdv: new Map(), extrato: EXTRATO_NOV, hoje: '2026-12-08', moduleInicio: '2026-08-01' })
    const { alturas } = await medir(dias, null, 1280)
    const max = Math.max(...dias.map((x) => x.noGrafico ?? 0))
    const hMax = Math.max(...alturas.map((x) => x.h))
    for (const x of dias) {
      const h = alturas.find((y) => y.dia === x.dia)!.h
      expect(Math.abs(h - ((x.noGrafico ?? 0) / max) * hMax), x.dia).toBeLessThan(1)
    }
    // o caso que o dono viu: 08/11 (16.370,89 + a parte do bloco) nunca menor que 06/11
    const h = (dia: string) => alturas.find((y) => y.dia === dia)!.h
    expect(h('2026-11-08')).toBeGreaterThan(h('2026-11-06'))
  }, 60_000)
})

describe('P-3 — o balão: só o valor, inteiro, nos dias 1, 15 e no mais alto', () => {
  const dias = montarDias({ de: '2026-11-01', ate: '2026-11-30', pdv: new Map(), extrato: EXTRATO_NOV, hoje: '2026-12-08', moduleInicio: '2026-08-01' })
  const maisAlto = dias.reduce((a, x) => ((x.noGrafico ?? 0) > (a.noGrafico ?? 0) ? x : a)).dia
  for (const largura of [1280, 390]) {
    for (const dia of ['2026-11-01', '2026-11-15', maisAlto]) {
      it(`${largura}px · ${dia}`, async () => {
        const { balao } = await medir(dias, dia, largura, `balao-${largura}-${dia}.png`)
        expect(balao, 'o balão existe').not.toBeNull()
        // v1.4: o NOME DO DIA por extenso + o valor, sem data numérica; ~ só com parte de bloco (LEI DO FATO)
        const DIA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'][new Date(`${dia}T12:00:00Z`).getUTCDay()]
        expect(balao!.texto, 'o nome do dia + o valor, sem data').toMatch(new RegExp(`^${DIA} · R\\$ [\\d.]+,\\d{2}( ~)?$`))
        expect(balao!.texto).not.toMatch(/\d{2}\/\d{2}/)
        const x = dias.find((y) => y.dia === dia)!
        expect(balao!.texto!.endsWith(' ~'), '~ ⇔ parte de bloco').toBe(x.rateioDoBloco != null)
        expect(balao!.top, 'não corta em cima').toBeGreaterThanOrEqual(0)
        expect(balao!.left, 'não corta à esquerda').toBeGreaterThanOrEqual(balao!.cardLeft - 0.5)
        expect(balao!.right, 'não corta à direita').toBeLessThanOrEqual(balao!.cardRight + 0.5)
        expect(balao!.right).toBeLessThanOrEqual(balao!.vw)
      }, 60_000)
    }
  }
})
