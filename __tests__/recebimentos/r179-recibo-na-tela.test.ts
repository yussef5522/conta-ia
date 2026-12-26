/**
 * ⭐ Parte 7.1 + R179 ④ — o RECIBO na tela real: a linha do tempo e o "corrigir esta nota" com o PREVIEW antes do
 * clique (lei docs/recebimentos-referencia-v3.html). REGRA 3: Chromium + CSS real; o POST do APLICAR só sai depois do preview.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium, type Browser } from 'playwright'
import { empacotarPagina, compilarCssDoApp, htmlDaPagina } from '../_harness/pagina-no-chromium'
import { censoDaProsa } from './_censo-da-prosa'

const BASE = 'http://tela.test'
const EMP = 'emp-rcb'
let dir = '', css = '', js = ''
let browser: Browser
const RECIBO = {
  conferenceId: 'c1', nfeId: 'n1', chave: '43261212345678000199550010000012341000012345', nNF: '1234', status: 'CONFIRMADA', divergente: false,
  confirmadoEm: '2026-11-01T13:00:00.000Z', fornecedor: { nome: 'ITALAC ALIMENTOS', cnpj: '11222333000144' }, valorEntrada: 50, vNF: 50,
  itens: [{ xProd: 'CREME DE LEITE 200G', itemNome: 'Creme de leite', itemId: 'i1', qtdNota: 10, qtdRecebida: 10, unidadeNota: 'UN', divergencia: false, motivo: null, temFoto: false, quantidade: 10, custoUnitario: 5, custoTotal: 50, unidadeControle: 'KG', preco: null }],
  // v4 · parte 4 — o recibo conta a história (a mesma função dos 3 pontos da aba)
  historia: {
    estoque: { estado: 'ENTROU', valor: 50, itens: 1, unico: { itemId: 'i1', quantidade: 10, custoUnitario: 5 } },
    conta: { estado: 'SEM_CONTA', parcelas: 0, apagadas: 0, valor: 0, vencimentos: [], valores: [], abertas: [] },
    banco: { estado: 'SEM_PARCELA', conciliadas: 0, de: 0, semLinha: 0, valorConciliado: 0, valor: 0, juros: 0, contas: [], dias: [] },
    fechouAteBanco: false,
  },
  uf: 'RS', boletosNoXml: 0, temXml: true, xmlCompleto: true,
  parcelas: [], conferidoPor: 'Dono',
  linhaDoTempo: [
    { em: '2026-11-01T13:00:00.000Z', tipo: 'CONFERENCIA', texto: 'nota conferida e recebida', quem: 'Dono' },
    { em: '2026-11-01T13:00:01.000Z', tipo: 'MOVIMENTO', texto: 'entrada · Creme de leite +10 · R$ 50,00', quem: null },
    { em: '2026-11-01T13:00:05.000Z', tipo: 'SEFAZ', texto: 'SEFAZ · Confirmação · registrada', quem: null },
  ],
  corrigiveis: [{ movimentoId: 'm1', xProd: 'CREME DE LEITE 200G', itemNome: 'Creme de leite', unidadeControle: 'KG', quantidade: 10, custoUnitario: 5, fatorEfetivo: 1, unidadeNota: 'UN' }],
}
beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'rcb-recibo-'))
  js = await empacotarPagina(dir, 'empresas/[id]/estoque/recibos/[conferenceId]')
  css = await compilarCssDoApp()
  browser = await chromium.launch()
}, 120_000)
afterAll(async () => { await browser?.close(); rmSync(dir, { recursive: true, force: true }) })

describe('o recibo (pele v4, parte 4) — o corrigir de hoje abre pelo rodapé', () => {
  it('linha do tempo + "corrigir esta nota": o preview diz o caso (ANTERIOR à contagem: saldo de hoje mantido) ANTES do aplicar', async () => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
    const chamadas: Array<{ acao: string }> = []
    const rota = `/empresas/${EMP}/estoque/recibos/c1`
    await page.route('**/*', async (route) => {
      const u = new URL(route.request().url())
      const json = (b: unknown) => route.fulfill({ contentType: 'application/json', body: JSON.stringify(b) })
      if (u.pathname === rota) return route.fulfill({ contentType: 'text/html', body: htmlDaPagina('pagina.js').replace('<script>window.__nav=[]</script>', `<script>window.__nav=[];window.__params={id:'${EMP}',conferenceId:'c1'}</script>`) })
      if (u.pathname === '/pagina.js') return route.fulfill({ contentType: 'application/javascript', body: js })
      if (u.pathname === '/app.css') return route.fulfill({ contentType: 'text/css', body: css })
      if (u.pathname === `/api/empresas/${EMP}/estoque/recibos/c1`) return json({ recibo: RECIBO })
      if (u.pathname.endsWith('/corrigir')) {
        const b = route.request().postDataJSON(); chamadas.push(b)
        return json(b.acao === 'PREVIEW'
          ? { preview: [{ movimentoId: 'm1', caso: 'ANTERIOR', contagemEm: '2026-11-10T13:00:00.000Z', fatorAntigo: 1, fatorNovo: 0.2, quantidadeAntes: 10, quantidadeDepois: 2, custoUnitarioAntes: 5, custoUnitarioDepois: 25, saldo: { antes: 2, depois: 2 }, custoMedio: { antes: 5, depois: 25 } }] }
          : { feito: [] })
      }
      return route.fulfill({ status: 503, contentType: 'application/json', body: '{}' })
    })
    await page.goto(`${BASE}${rota}`)
    await page.waitForSelector('[data-testid="historia-da-nota"]')
    // v4 · parte 4 (R243 ①) — a linha do tempo virou as estações: cada evento mora na dele (o clique mostra)
    const eventos: Record<string, number> = {}
    for (const k of ['nota', 'recebimento', 'estoque']) {
      await page.click(`[data-etapa="${k}"]`)
      eventos[k] = await page.$$eval(`[data-eventos="${k}"] > span`, (els) => els.length)
    }
    expect(eventos).toEqual({ nota: 1, recebimento: 1, estoque: 1 })
    await page.click('[data-inv="R147a"]')
    expect(await page.$eval('[data-testid="aplicar-correcao"]', (e) => (e as HTMLButtonElement).disabled)).toBe(true) // sem preview, não aplica
    await page.fill('[data-testid="fator-certo"]', '0,2')
    await page.click('text=ver o efeito')
    await page.waitForSelector('[data-testid="preview-correcao"]')
    expect(await page.$eval('[data-testid="preview-correcao"]', (e) => e.getAttribute('data-caso'))).toBe('ANTERIOR')
    // ⭐ R195 (v3.1) — número em selos, antes → depois; a contagem que segura o saldo é um selo. Nenhum parágrafo.
    expect(await page.$$eval('[data-testid="preview-correcao"] .pill', (els) => els.map((e) => (e as HTMLElement).innerText.replace(/\s+/g, ' ').trim())))
      .toEqual(['entrada 10 → 2 KG', 'custo R$ 5,00 → R$ 25,00/KG', 'saldo hoje 2 KG', 'contagem de 10/11'])
    expect(await page.evaluate(() => document.body.innerText.includes('quando o fator (a embalagem) entrou errado'))).toBe(false)
    expect(chamadas).toEqual([{ acao: 'PREVIEW', linhas: [{ movimentoId: 'm1', fatorNovo: 0.2 }] }])
    if (process.env.RECEBIMENTOS_PNG_DIR) await page.screenshot({ path: join(process.env.RECEBIMENTOS_PNG_DIR, 'recibo-corrigir-claro.png'), fullPage: true })
    await page.close()
  })

  /** o recibo com o preview aberto: `prev` é o que o servidor devolve */
  async function comPreview(largura: number, prev: Record<string, unknown>, dark = false) {
    const page = await browser.newPage({ viewport: { width: largura, height: 900 } })
    const rota = `/empresas/${EMP}/estoque/recibos/c1`
    await page.route('**/*', async (route) => {
      const u = new URL(route.request().url())
      const json = (b: unknown) => route.fulfill({ contentType: 'application/json', body: JSON.stringify(b) })
      if (u.pathname === rota) return route.fulfill({ contentType: 'text/html', body: htmlDaPagina('pagina.js').replace('<script>window.__nav=[]</script>', `<script>window.__nav=[];window.__params={id:'${EMP}',conferenceId:'c1'};${dark ? "document.documentElement.classList.add('dark')" : ''}</script>`) })
      if (u.pathname === '/pagina.js') return route.fulfill({ contentType: 'application/javascript', body: js })
      if (u.pathname === '/app.css') return route.fulfill({ contentType: 'text/css', body: css })
      if (u.pathname === `/api/empresas/${EMP}/estoque/recibos/c1`) return json({ recibo: RECIBO })
      if (u.pathname.endsWith('/corrigir')) return json({ preview: [prev] })
      return route.fulfill({ status: 503, contentType: 'application/json', body: '{}' })
    })
    await page.goto(`${BASE}${rota}`)
    await page.waitForSelector('[data-testid="historia-da-nota"]')
    await page.click('[data-inv="R147a"]')
    await page.fill('[data-testid="fator-certo"]', '0,2')
    await page.click('text=ver o efeito')
    await page.waitForSelector('[data-testid="preview-correcao"]')
    return page
  }
  const POSTERIOR = { movimentoId: 'm1', caso: 'POSTERIOR', contagemEm: null, fatorAntigo: 1, fatorNovo: 0.2, quantidadeAntes: 10, quantidadeDepois: 2, custoUnitarioAntes: 5, custoUnitarioDepois: 25, saldo: { antes: 12, depois: 4 }, custoMedio: { antes: 5, depois: 9 }, compensacao: null }

  it('R195 — quando o saldo muda, o selo diz "saldo hoje 12 → 4 KG" (e não há selo de contagem)', async () => {
    const page = await comPreview(1280, POSTERIOR)
    expect(await page.$$eval('[data-testid="preview-correcao"] .pill', (els) => els.map((e) => (e as HTMLElement).innerText.replace(/\s+/g, ' ').trim())))
      .toEqual(['entrada 10 → 2 KG', 'custo R$ 5,00 → R$ 25,00/KG', 'saldo hoje 12 → 4 KG'])
    await page.close()
  })

  it('⛔ R190 ③ — o recibo com o corrigir aberto: nenhum texto corrido passa de 8 palavras fora do ⓘ (desktop E celular)', async () => {
    for (const largura of [1280, 390]) {
      const page = await comPreview(largura, POSTERIOR)
      const frases = await censoDaProsa(page, 8, 'body')
      expect(frases, `${largura}px · recibo: ${JSON.stringify(frases)}`).toEqual([])
      await page.close()
    }
  })

  // 📸 v3.1 — as fotos pro pente do dono (só com RECEBIMENTOS_PNG_DIR): 1280 e 390, claro e escuro
  const VARIANTES = [...[1280, 390].flatMap((largura) => [false, true].map((dark) => ({ largura, dark, sufixo: `${largura}-${dark ? 'escuro' : 'claro'}` }))), { largura: 360, dark: false, sufixo: '360-claro' }]

  it.skipIf(!process.env.RECEBIMENTOS_PNG_DIR)('📸 fotos do recibo com o corrigir v3.1', async () => {
    for (const v of VARIANTES) {
      const page = await comPreview(v.largura, { ...POSTERIOR, caso: 'ANTERIOR', contagemEm: '2026-11-10T13:00:00.000Z', saldo: { antes: 2, depois: 2 } }, v.dark)
      await page.screenshot({ path: join(process.env.RECEBIMENTOS_PNG_DIR!, `recibo-corrigir-${v.sufixo}.png`), fullPage: true })
      await page.close()
    }
  }, 300_000)
})
