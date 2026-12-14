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

const BASE = 'http://tela.test'
const EMP = 'emp-rcb'
let dir = '', css = '', js = ''
let browser: Browser
const RECIBO = {
  conferenceId: 'c1', nfeId: 'n1', chave: '43261212345678000199550010000012341000012345', nNF: '1234', status: 'CONFIRMADA', divergente: false,
  confirmadoEm: '2026-11-01T13:00:00.000Z', fornecedor: { nome: 'ITALAC ALIMENTOS', cnpj: '11222333000144' }, valorEntrada: 50, vNF: 50,
  itens: [{ xProd: 'CREME DE LEITE 200G', itemNome: 'Creme de leite', itemId: 'i1', qtdNota: 10, qtdRecebida: 10, unidadeNota: 'UN', divergencia: false, motivo: null, temFoto: false, quantidade: 10, custoUnitario: 5, custoTotal: 50 }],
  parcelas: [], conferidoPor: 'Dono',
  linhaDoTempo: [
    { em: '2026-11-01T13:00:00.000Z', tipo: 'CONFERENCIA', texto: 'nota conferida e recebida', quem: 'Dono' },
    { em: '2026-11-01T13:00:01.000Z', tipo: 'MOVIMENTO', texto: 'entrada · Creme de leite +10 · R$ 50,00', quem: null },
    { em: '2026-11-01T13:00:05.000Z', tipo: 'SEFAZ', texto: 'SEFAZ · Confirmação · registrada', quem: null },
  ],
  corrigiveis: [{ movimentoId: 'm1', xProd: 'CREME DE LEITE 200G', itemNome: 'Creme de leite', quantidade: 10, custoUnitario: 5, fatorEfetivo: 1, unidadeNota: 'UN' }],
}
beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'rcb-recibo-'))
  js = await empacotarPagina(dir, 'empresas/[id]/estoque/recibos/[conferenceId]')
  css = await compilarCssDoApp()
  browser = await chromium.launch()
}, 120_000)
afterAll(async () => { await browser?.close(); rmSync(dir, { recursive: true, force: true }) })

describe('o recibo na pele v3', () => {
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
    await page.waitForSelector('[data-testid="linha-do-tempo"]')
    expect(await page.$$eval('[data-testid="linha-do-tempo"] li', (els) => els.length)).toBe(3)
    await page.click('[data-testid="corrigir-esta-nota"] button:has-text("corrigir")')
    expect(await page.$eval('[data-testid="aplicar-correcao"]', (e) => (e as HTMLButtonElement).disabled)).toBe(true) // sem preview, não aplica
    await page.fill('[data-testid="fator-certo"]', '0,2')
    await page.click('text=ver o efeito')
    await page.waitForSelector('[data-testid="preview-correcao"]')
    expect(await page.$eval('[data-testid="preview-correcao"]', (e) => e.getAttribute('data-caso'))).toBe('ANTERIOR')
    expect(await page.$eval('[data-testid="preview-correcao"]', (e) => e.textContent)).toContain('o saldo de hoje não muda')
    expect(chamadas).toEqual([{ acao: 'PREVIEW', linhas: [{ movimentoId: 'm1', fatorNovo: 0.2 }] }])
    if (process.env.RECEBIMENTOS_PNG_DIR) await page.screenshot({ path: join(process.env.RECEBIMENTOS_PNG_DIR, 'recibo-corrigir-claro.png'), fullPage: true })
    await page.close()
  })
})
