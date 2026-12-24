/**
 * ⭐⭐ SPRINT "CONSERTO ÚNICO" (22/12/2026) — A1 + A2 NA TELA REAL (Chromium + CSS real, a mesma página da lei v3).
 * O caso: nota 2085 do fornecedor 08.850.740 — a linha "ESPONJA DE LOUCA ALKLIN" (item novo) mapeada na tela pra
 * "ESPONJA DE LOUCA LIMPAKI" (costuma 1,65 · 6 compras). Antes: a tela julgava com a régua vazia da carga, não perguntava,
 * e o servidor devolvia 422 sem botão pra responder (3 × em 22/12).
 * A1 — mapear pra item existente BUSCA a régua do item (`…/regua`): a linha pergunta (conta âmbar · "veio assim" ·
 *      status "embalagem" · barra "falta embalagem"); "veio assim" destrava e vai no corpo do confirmar.
 * A2 — o 422 de embalagem ACENDE a linha acusada com a mesma pergunta, mesmo que a régua da tela não pergunte.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium, type Browser, type Page } from 'playwright'
import { empacotarPagina, compilarCssDoApp, htmlDaPagina } from '../_harness/pagina-no-chromium'
import { filaReal } from './_fila-real'

const BASE = 'http://tela.test'
const EMP = 'emp-a1'
let dir = '', css = '', js = ''
let browser: Browser

const item = (p: Record<string, unknown>) => ({ ncm: '', cfop: '5102', destino: null, sugestao: { nome: 'x', unidade: 'UN', categoria: 'LIMPEZA' }, uTrib: 'UN', correcaoAnterior: null, sugestaoDeUnidade: null, fatorNota: null, catalogo: [], historicoDeCusto: [], provaDaNota: null, vUnTrib: null, ...p })
const pagamento = { supplierId: 's1', categoria: { categoryId: 'cat-limp', nome: 'Material de Limpeza', fonte: 'HISTORIA', regraId: null }, meio: null, jaEscolhida: null }
const nota = (nfeId: string, itens: unknown[]) => ({
  modoTeste: false, nfeId, chave: 'x', fornecedor: { nome: 'ALA DISTRIBUIDORA', cnpj: '08850740000129', uf: 'RS', jaCadastrado: true },
  dataEmissao: '2026-12-19T21:47:00.000Z', valorNota: 3.6, temItens: true, duplicatas: [], renegociada: false, motivoRenegociacao: null, duplicatasXml: [], fornecedorNoFinanceiro: true,
  itens, pagamentoSugerido: pagamento,
})
const CENAS: Record<string, unknown> = {
  // a linha nova, sem item: o dono mapeia na tela
  ALKLIN: nota('ALKLIN', [item({ nfeItemId: 'a1', xProd: 'ESPONJA DE LOUCA ALKLIN DUPLA FA', cProd: '14105', uCom: 'UND', qCom: 4, vUnCom: 0.9, vProd: 3.6, mapeado: null })]),
  // a linha já mapeada na carga e SEM pergunta na régua da tela — o servidor acusa no confirmar (A2)
  ACUSADA: nota('ACUSADA', [item({ nfeItemId: 'b1', xProd: 'ALCOOL ARAUCARIA 46 1LT', cProd: '13314', uCom: 'UN', qCom: 4, vUnCom: 6.99, vProd: 27.96,
    mapeado: { itemId: 'alcool', nome: 'alcool', unidadeControle: 'UN', fatorConversao: 1 }, catalogo: [{ unidadeNota: 'UN', fator: 1, estado: 'CONFIRMADA', ultimaConferencia: '2026-12-01', origem: 'CONFERENCIA' }], historicoDeCusto: [6.99, 6.99, 6.99] })]),
}
const EXISTENTES = [{ id: 'limpaki', nome: 'ESPONJA DE LOUCA LIMPAKI MULTI', unidadeControle: 'UN', categoria: 'LIMPEZA', saldo: 12 }]
const REGUA_LIMPAKI = { catalogo: [], historicoDeCusto: [1.65, 1.65, 1.65, 1.65, 1.65, 1.65], custoConfirmado: null }

async function abrir(nota: string, opts: { confirmar?: (n: number) => { status: number; body: unknown }; largura?: number; toque?: boolean } = {}) {
  const page: Page = await browser.newPage({ viewport: { width: opts.largura ?? 1280, height: 900 }, ...(opts.toque ? { hasTouch: true, isMobile: true } : {}) })
  const posts: any[] = []
  const reguas: string[] = []
  const erros: string[] = []
  page.on('pageerror', (e) => erros.push(String(e)))
  const rota = `/empresas/${EMP}/estoque/recebimentos/${nota}`
  await page.route('**/*', async (route) => {
    const u = new URL(route.request().url())
    const json = (b: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(b) })
    if (u.pathname === rota) return route.fulfill({ contentType: 'text/html', body: htmlDaPagina('pagina.js').replace('<script>window.__nav=[]</script>', `<script>window.__nav=[];window.__params={id:'${EMP}',nfeId:'${nota}'};</script>`) })
    if (u.pathname === '/pagina.js') return route.fulfill({ contentType: 'application/javascript', body: js })
    if (u.pathname === '/app.css') return route.fulfill({ contentType: 'text/css', body: css })
    if (u.pathname === `/api/empresas/${EMP}/estoque/recebimentos/${nota}`) return json({ conference: CENAS[nota], itensExistentes: EXISTENTES, podeEnviarBoletos: true })
    if (u.pathname === `/api/empresas/${EMP}/estoque/recebimentos/${nota}/regua`) { reguas.push(u.search); return json({ regua: REGUA_LIMPAKI }) }
    if (u.pathname === `/api/empresas/${EMP}/estoque/recebimentos`) return json({ recebimentos: filaReal() })
    if (u.pathname === `/api/empresas/${EMP}/categorias`) return json({ categorias: [{ id: 'cat-limp', name: 'Material de Limpeza', type: 'EXPENSE', color: '#10b981' }] })
    if (u.pathname.endsWith('/confirmar')) {
      posts.push(route.request().postDataJSON())
      const r = opts.confirmar?.(posts.length) ?? { status: 200, body: { ok: true, resultado: { movimentos: 1 } } }
      return json(r.body, r.status)
    }
    return route.fulfill({ status: 503, contentType: 'application/json', body: '{"erro":"fora do teste"}' })
  })
  await page.goto(`${BASE}${rota}`)
  await page.waitForSelector('[data-testid="nota-aberta"]')
  await page.waitForTimeout(300)
  expect(erros).toEqual([])
  return { page, posts, reguas }
}
const faltas = (p: Page) => p.$$eval('[data-testid="faltas"] .fx', (els) => els.map((e) => e.textContent))
const fecharPagamento = async (p: Page) => {
  await p.click('[data-porta="SEM_DATA"]')
  await p.click('[data-testid="categoria-da-nota"] button')
  await p.click('text=Material de Limpeza >> nth=-1')
}

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'rcb-a1-'))
  js = await empacotarPagina(dir, 'empresas/[id]/estoque/recebimentos/[nfeId]')
  css = await compilarCssDoApp()
  browser = await chromium.launch()
}, 120_000)
afterAll(async () => { await browser?.close(); rmSync(dir, { recursive: true, force: true }) })

describe('A1 — a linha recém-mapeada pergunta com a régua do item escolhido', () => {
  it('ESPONJA ALKLIN → LIMPAKI: busca a régua, mostra a conta âmbar, "veio assim", status "embalagem", falta "embalagem"; responder destrava e viaja no confirmar', async () => {
    const { page, posts, reguas } = await abrir('ALKLIN')
    await page.click('[data-que-produto="a1"]')
    await page.click('text=ESPONJA DE LOUCA LIMPAKI MULTI')
    await page.click('[data-mapear-usar]')
    await expect.poll(() => reguas.length).toBe(1)
    expect(reguas[0]).toBe('?nfeItemId=a1&itemId=limpaki')
    await page.waitForSelector('[data-item="a1"] [data-status="embalagem"]')
    // v4 · parte 3 (R240 ②): fora da faixa a linha do preço é a sentinela de hoje, na pele da lei (âmbar `dl4 fx`)
    expect(await page.$$eval('[data-item="a1"] .wn small', (els) => els.map((e) => (e as HTMLElement).innerText.replace(/\s+/g, ' ').trim()).join(' · '))).toBe('cód. 14105 · R$ 0,90/UND · R$ 0,90/UN costuma R$ 1,65 · −45%')
    expect(await page.$eval('[data-item="a1"] [data-sentinela="FORA"]', (e) => e.className)).toBe('dl4 fx')
    expect(await page.$eval('[data-item="a1"] [data-embalagem]', (e) => e.getAttribute('data-embalagem'))).toBe('pendente')
    expect(!!(await page.$('[data-item="a1"] [data-testid="veio-assim"]'))).toBe(true)
    expect(!!(await page.$('[data-item="a1"] [data-testid="outra-embalagem"]'))).toBe(true)
    await fecharPagamento(page)
    expect(await faltas(page)).toEqual(['embalagem'])
    expect(await page.$eval('[data-testid="confirmar-recebimento"]', (e) => (e as HTMLButtonElement).disabled)).toBe(true)

    await page.click('[data-item="a1"] [data-testid="veio-assim"]')
    expect(!!(await page.$('[data-item="a1"] [data-status="embalagem"]'))).toBe(false)
    await expect.poll(() => page.$eval('[data-testid="confirmar-recebimento"]', (e) => (e as HTMLButtonElement).disabled)).toBe(false)
    await page.click('[data-testid="confirmar-recebimento"]')
    await expect.poll(() => posts.length).toBe(1)
    expect(posts[0].itens[0]).toMatchObject({ nfeItemId: 'a1', embalagemRespondida: true, mapeado: { itemId: 'limpaki', novo: false } })
    await page.close()
  })

  it('o lado são: "Criar novo" (item sem história) não busca régua e não pergunta', async () => {
    const { page, reguas } = await abrir('ALKLIN')
    await page.click('[data-que-produto="a1"]')
    // v4 · parte 3 (R239 ②): "criar novo" mora ao lado das sugestões, NA LINHA (não há mais aba)
    await page.click('[data-mapear-usar-novo]')
    await page.waitForTimeout(300)
    expect(await page.$eval('[data-testid="mapeados"]', (e) => e.textContent)).toBe('1/1 mapeado') // o gesto aconteceu
    expect(reguas).toEqual([])
    expect(!!(await page.$('[data-item="a1"] [data-status="embalagem"]'))).toBe(false)
    await page.close()
  })
})

describe('A2 — o 422 de embalagem nunca deixa a tela cega', () => {
  it('a linha que a régua da tela não acusa, o servidor acusa: o 422 acende a linha com "veio assim"; respondida, o 2º confirmar leva a resposta', async () => {
    const { page, posts } = await abrir('ACUSADA', {
      confirmar: (n) => n === 1
        ? { status: 422, body: { erro: 'Confira a embalagem: ALCOOL ARAUCARIA 46 1LT.', codigo: 'PERGUNTA_DE_EMBALAGEM', linhas: [{ nfeItemId: 'b1', xProd: 'ALCOOL ARAUCARIA 46 1LT', estado: 'SENTINELA' }] } }
        : { status: 200, body: { ok: true, resultado: { movimentos: 1 } } },
    })
    expect(!!(await page.$('[data-item="b1"] [data-status="embalagem"]'))).toBe(false)
    await fecharPagamento(page)
    await expect.poll(() => page.$eval('[data-testid="confirmar-recebimento"]', (e) => (e as HTMLButtonElement).disabled)).toBe(false)
    await page.click('[data-testid="confirmar-recebimento"]')
    await expect.poll(() => posts.length).toBe(1)
    await page.waitForSelector('[data-item="b1"] [data-status="embalagem"]')
    expect(!!(await page.$('[data-item="b1"] [data-testid="veio-assim"]'))).toBe(true)
    expect(await faltas(page)).toEqual(['embalagem'])
    await page.click('[data-item="b1"] [data-testid="veio-assim"]')
    await expect.poll(() => page.$eval('[data-testid="confirmar-recebimento"]', (e) => (e as HTMLButtonElement).disabled)).toBe(false)
    await page.click('[data-testid="confirmar-recebimento"]')
    await expect.poll(() => posts.length).toBe(2)
    expect(posts[1].itens[0]).toMatchObject({ nfeItemId: 'b1', embalagemRespondida: true })
    await page.close()
  })
})
