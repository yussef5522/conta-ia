/**
 * ⭐⭐ E8 (emenda v2.1, 16/12/2026) — "QUE PRODUTO É ESTE?" COM CARA DE BOTÃO (a foto do dono, 16/12 11:50).
 *
 * O defeito: no passo da embalagem ("A nota veio em PCT, você controla em KG. Quantas KG tem 1 PCT?") o "voltar" e o
 * "Usar (1 PCT = 1 KG)" eram TEXTO PURO, e as abas "Buscar existente | Criar novo" não diziam qual estava ativa.
 * A causa (medida): o reset `[data-tela="recebimentos"] button{background:none;border:0;padding:0…}` da pele v3
 * (00760b91, 14/12) pesava (0,1,1) e ganhava das utilitárias (0,1,0) de todo <button> dentro da tela — o diálogo é
 * um overlay INLINE (não é portal), então mora dentro do escopo.
 *
 * A prova pergunta pra TELA (a página real num Chromium, o CSS real do app), nos 2 tamanhos:
 *  · "Usar" tem fundo e é o ÚNICO principal do diálogo; "voltar" tem borda ou fundo; a aba ativa ≠ a inativa;
 *  · o DETECTOR DE BOTÃO PELADO (button visível · fundo transparente · sem imagem de fundo · sem borda · sem sublinhado,
 *    fora os só-ícone e os `.lk` que a lei desenha como link) roda nos 3 passos do diálogo e no editor de parcelas;
 *  · o clique em "Usar" fecha o diálogo e a linha passa a dizer o produto escolhido (estado da tela; a gravação é a
 *    do confirmar, que este arquivo não dispara).
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium, type Browser, type Page, type Locator } from 'playwright'
import { empacotarPagina, compilarCssDoApp, htmlDaPagina } from '../_harness/pagina-no-chromium'
import { filaReal } from './_fila-real'

const BASE = 'http://tela.test'
const EMP = 'emp-e8'
const NOTA = 'PCT1'
let dir = '', css = '', js = ''
let browser: Browser

const item = (p: Record<string, unknown>) => ({ ncm: '', cfop: '5102', destino: null, sugestao: { nome: 'x', unidade: 'KG', categoria: 'MATERIA_PRIMA' }, uTrib: 'PCT', correcaoAnterior: null, sugestaoDeUnidade: null, fatorNota: null, catalogo: [], historicoDeCusto: [], provaDaNota: null, vUnTrib: null, ...p })
const CENA = {
  modoTeste: false, nfeId: NOTA, chave: 'x', fornecedor: { nome: 'DISTRIBUIDORA DE TESTE LTDA', cnpj: '16122026000808', uf: 'RS', jaCadastrado: true },
  dataEmissao: '2026-12-10T12:00:00.000Z', valorNota: 120, temItens: true, renegociada: false, motivoRenegociacao: null, fornecedorNoFinanceiro: true,
  duplicatas: [{ nDup: '001', valor: 120, dVenc: '2027-01-10T00:00:00.000Z', jaEnviada: false }],
  duplicatasXml: [{ nDup: '001', valor: 120, dVenc: '2027-01-10T00:00:00.000Z' }],
  itens: [item({ nfeItemId: 'k1', xProd: 'FARINHA DE TRIGO TIPO 1 PCT', cProd: 'FT01', uCom: 'PCT', qCom: 10, vUnCom: 12, vProd: 120, mapeado: null })],
  pagamentoSugerido: { supplierId: null, categoria: null, meio: null, jaEscolhida: null },
}
const EXISTENTES = [{ id: 'farinha', nome: 'Farinha de trigo', unidadeControle: 'KG', categoria: 'MATERIA_PRIMA', saldo: 4 }]

async function abrir(largura: number, dark = false): Promise<Page> {
  const page = await browser.newPage({ viewport: { width: largura, height: 900 }, ...(largura < 640 ? { hasTouch: true, isMobile: true } : {}) })
  const erros: string[] = []
  page.on('pageerror', (e) => erros.push(String(e)))
  const rota = `/empresas/${EMP}/estoque/recebimentos/${NOTA}`
  await page.route('**/*', async (route) => {
    const u = new URL(route.request().url())
    const json = (b: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(b) })
    if (u.pathname === rota) return route.fulfill({ contentType: 'text/html', body: htmlDaPagina('pagina.js').replace('<script>window.__nav=[]</script>', `<script>window.__nav=[];window.__params={id:'${EMP}',nfeId:'${NOTA}'};${dark ? "document.documentElement.classList.add('dark');" : ''}</script>`) })
    if (u.pathname === '/pagina.js') return route.fulfill({ contentType: 'application/javascript', body: js })
    if (u.pathname === '/app.css') return route.fulfill({ contentType: 'text/css', body: css })
    if (u.pathname === `/api/empresas/${EMP}/estoque/recebimentos/${NOTA}`) return json({ conference: CENA, itensExistentes: EXISTENTES, podeEnviarBoletos: true })
    if (u.pathname === `/api/empresas/${EMP}/estoque/recebimentos`) return json({ recebimentos: filaReal() })
    if (u.pathname === `/api/empresas/${EMP}/categorias`) return json({ categorias: [] })
    return route.fulfill({ status: 503, contentType: 'application/json', body: '{"erro":"fora do teste"}' })
  })
  await page.goto(`${BASE}${rota}`)
  await page.waitForSelector('[data-testid="nota-aberta"]')
  expect(erros).toEqual([])
  return page
}

/** o detector: <button> visível sem NENHUMA cara de botão (fora só-ícone e o link da lei) */
async function pelados(raiz: Locator): Promise<string[]> {
  return raiz.evaluate((el) => [...el.querySelectorAll('button')].filter((b) => {
    const r = b.getBoundingClientRect()
    if (r.width === 0 || r.height === 0) return false
    if (!(b.textContent ?? '').trim() || b.classList.contains('lk')) return false
    const s = getComputedStyle(b)
    const transparente = /rgba\(0, 0, 0, 0\)|transparent/.test(s.backgroundColor) && s.backgroundImage === 'none'
    const semBorda = ['Top', 'Right', 'Bottom', 'Left'].every((l) => parseFloat(s.getPropertyValue(`border-${l.toLowerCase()}-width`)) === 0 || s.getPropertyValue(`border-${l.toLowerCase()}-style`) === 'none')
    const semSublinhado = !s.textDecorationLine.includes('underline')
    return transparente && semBorda && semSublinhado
  }).map((b) => (b.textContent ?? '').trim()))
}
const temFundo = (l: Locator) => l.evaluate((b) => { const s = getComputedStyle(b); return !(/rgba\(0, 0, 0, 0\)|transparent/.test(s.backgroundColor) && s.backgroundImage === 'none') })
const temBordaOuFundo = (l: Locator) => l.evaluate((b) => {
  const s = getComputedStyle(b)
  return !(/rgba\(0, 0, 0, 0\)|transparent/.test(s.backgroundColor) && s.backgroundImage === 'none') || parseFloat(s.borderTopWidth) > 0
})
const pele = (l: Locator) => l.evaluate((b) => { const s = getComputedStyle(b); return `${s.backgroundColor}|${s.backgroundImage}|${s.color}` })

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'e8-pelado-'))
  js = await empacotarPagina(dir, 'empresas/[id]/estoque/recebimentos/[nfeId]')
  css = await compilarCssDoApp()
  browser = await chromium.launch()
}, 120_000)
afterAll(async () => { await browser?.close(); rmSync(dir, { recursive: true, force: true }) })

// ⭐ v4 · parte 3 (R239 ②, 24/12): o "Que produto é este?" abre NA LINHA (`[data-que-produto-aberto]`), não em janela —
// as abas são "sugestões | todos do estoque", criar novo mora ao lado (sem aba), e o editor de parcelas abre NA TELA.
describe('E8 — o "Que produto é este?" tem cara de botão (1440 e 390)', () => {
  for (const largura of [1440, 390]) {
    it(`${largura}: abas, "voltar" e "usar" vestidos; nenhum botão pelado nos 3 passos; usar fecha e a linha diz o produto`, async () => {
      const page = await abrir(largura)
      await page.locator('button:visible', { hasText: 'Que produto é este?' }).first().click()
      const dlg = page.locator('[data-que-produto-aberto]')
      await dlg.waitFor()

      // passo 1 — as abas: a ativa difere da inativa
      const sug = dlg.locator('[data-aba-do-mapear="sugestoes"]'), todos = dlg.locator('[data-aba-do-mapear="buscar"]')
      await todos.click()
      expect(await pele(todos), 'a aba ativa tem a mesma cara da inativa').not.toBe(await pele(sug))
      expect(await pelados(dlg), 'botão pelado no passo "buscar": ' + JSON.stringify(await pelados(dlg))).toEqual([])

      // passo 2 — a embalagem (PCT → KG)
      await dlg.locator('button', { hasText: 'Farinha de trigo' }).click()
      const usar = dlg.locator('[data-mapear-usar]'), voltar = dlg.locator('[data-mapear-voltar]')
      await usar.waitFor()
      expect(await usar.innerText()).toMatch(/^usar \(1 PCT = [\d,.]+ KG\)$/)
      expect(await temFundo(usar), '"usar" sem fundo').toBe(true)
      expect(await temBordaOuFundo(voltar), '"voltar" sem borda nem fundo').toBe(true)
      expect(await pelados(dlg), 'botão pelado no passo da embalagem').toEqual([])

      // passo 3 — criar novo (as opções de unidade: a ativa ≠ a inativa)
      await voltar.click()
      const opcs = dlg.locator('.novo4 .opc')
      expect(await opcs.count()).toBe(3)
      const peles = await Promise.all([0, 1, 2].map((i) => opcs.nth(i).evaluate((b) => `${b.getAttribute('aria-pressed')}|${getComputedStyle(b).backgroundColor}`)))
      expect(new Set(peles.map((x) => x.split('|')[1])).size, 'a unidade ativa tem a cara da inativa').toBe(2)
      expect(await pelados(dlg), 'botão pelado no passo "criar"').toEqual([])

      // o clique em usar (estado da tela)
      await dlg.locator('button', { hasText: 'Farinha de trigo' }).click()
      await dlg.locator('[data-mapear-usar]').click()
      await expect.poll(() => page.locator('[data-que-produto-aberto]').count()).toBe(0)
      expect(await page.locator('[data-testid="nota-aberta"]').innerText()).toContain('Farinha de trigo')
      await page.close()
    }, 90_000)
  }

  it('o editor de parcelas (aberto NA TELA da nota) também não tem botão pelado', async () => {
    const page = await abrir(1440)
    await page.locator('button:visible', { hasText: /ajustar parcelas/i }).first().click()
    const dlg = page.locator('[data-editor-parcelas]')
    await dlg.waitFor()
    expect(await page.locator('.fixed.inset-0').count(), 'o editor voltou a abrir em janela').toBe(0)
    expect(await dlg.locator('button:visible').count()).toBeGreaterThan(0)
    expect(await pelados(dlg)).toEqual([])
    await page.close()
  }, 60_000)

  it('escuro: as abas se distinguem e o "usar" tem fundo', async () => {
    const page = await abrir(1440, true)
    await page.locator('button:visible', { hasText: 'Que produto é este?' }).first().click()
    const dlg = page.locator('[data-que-produto-aberto]')
    await dlg.locator('[data-aba-do-mapear="buscar"]').click()
    expect(await pele(dlg.locator('[data-aba-do-mapear="buscar"]'))).not.toBe(await pele(dlg.locator('[data-aba-do-mapear="sugestoes"]')))
    await dlg.locator('button', { hasText: 'Farinha de trigo' }).click()
    expect(await temFundo(dlg.locator('[data-mapear-usar]'))).toBe(true)
    expect(await pelados(dlg)).toEqual([])
    await page.close()
  }, 60_000)
})
