/**
 * ⭐⭐ SPRINT "CONSERTOS DO RAIO-X" (23/12/2026) — A2: a pergunta do resíduo NA TELA REAL (Chromium + CSS real).
 * Antes: a rota devolvia 422 sem `code`, a tela nunca casava e mostrava ~55 palavras em rosa, sem o botão.
 * Agora: "resíduo R$ X,XX" em âmbar, uma linha por item · ⓘ com a explicação de hoje, inteira · "confirmar com ajuste do
 * resíduo" reenvia o MESMO gesto com `confirmouResiduo`. O corpo do 409 sai do TRADUTOR REAL (`respostaDeErroDoEstoque`).
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { mkdtempSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium, type Browser, type Page } from 'playwright'
import { empacotarPagina, compilarCssDoApp, htmlDaPagina } from '../_harness/pagina-no-chromium'
import { filaReal } from './_fila-real'
import { censoDaProsa } from './_censo-da-prosa'
import { respostaDeErroDoEstoque } from '@/lib/stock/erro-da-tela'
import { MovementInvalidError } from '@/lib/stock/movement'
import { avaliarEntrada, frasePergunta } from '@/lib/stock/entrada-cruza-o-zero'

const BASE = 'http://tela.test'
const EMP = 'emp-res'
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


// o 409 que a rota manda — montado pelo tradutor de verdade, com a frase de verdade
const frase = (nome: string, saldoAntes: number, valorAntes: number, q: number, v: number) => frasePergunta(avaliarEntrada({ saldoAntes, valorAntes, qtdDaEntrada: q, valorDaEntrada: v }), nome, 'UN')
const residuos = [
  { itemId: 'alcool', item: 'alcool', residuo: -40, explicacao: frase('alcool', -10, -100, 4, 60) },
  { itemId: 'oleo', item: 'OLEO DE SOJA DE UM NOME MUITO COMPRIDO PRA CORTAR NA LINHA', residuo: -30, explicacao: frase('OLEO DE SOJA DE UM NOME MUITO COMPRIDO PRA CORTAR NA LINHA', -4, -50, 5, 20) },
]
const { status: STATUS_409, ...CORPO_409 } = respostaDeErroDoEstoque(new MovementInvalidError(residuos[0]!.explicacao, { itemId: 'alcool', nome: 'alcool', saldoDepois: 0, valorDepois: -40, code: 'RESIDUO_AO_CRUZAR_O_ZERO', residuo: -40, residuos }))!

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'rcb-res-'))
  js = await empacotarPagina(dir, 'empresas/[id]/estoque/recebimentos/[nfeId]')
  css = await compilarCssDoApp()
  browser = await chromium.launch()
}, 120_000)
afterAll(async () => { await browser?.close(); rmSync(dir, { recursive: true, force: true }) })

for (const largura of [1440, 390]) {
  describe(`A2 — o resíduo vira pergunta com número e botão (${largura})`, () => {
    it('409 do resíduo → uma linha por item "resíduo R$ X,XX" em âmbar, ⓘ com a frase inteira, sem rosa; o botão reenvia com confirmouResiduo e fecha', async () => {
      expect(STATUS_409).toBe(409)
      const { page, posts } = await abrir('ACUSADA', {
        largura, toque: largura < 640,
        confirmar: (n) => n === 1 ? { status: STATUS_409, body: CORPO_409 } : { status: 200, body: { ok: true, resultado: { movimentos: 1 } } },
      })
      await fecharPagamento(page)
      await expect.poll(() => page.$eval('[data-testid="confirmar-recebimento"]', (e) => (e as HTMLButtonElement).disabled)).toBe(false)
      await page.click('[data-testid="confirmar-recebimento"]')
      await page.waitForSelector('[data-testid="pergunta-residuo"]')
      // ⭐ R249 ② (v4 · parte 3) — o resíduo mora NA BARRA: um "falta" por item, com o valor; a frase inteira no ⓘ do grupo
      const linhas = await page.$$eval('[data-residuo-item]', (els) => els.map((e) => ({
        id: e.getAttribute('data-residuo-item'), txt: (e as HTMLElement).innerText.replace(/\s+/g, ' '), cls: e.className,
      })))
      expect(linhas).toEqual([
        { id: 'alcool', txt: 'alcool · resíduo R$ 40,00', cls: 'fx miss' },
        { id: 'oleo', txt: `${residuos[1]!.item} · resíduo R$ 30,00`, cls: 'fx miss' },
      ])
      const inf = await page.$eval('[data-testid="pergunta-residuo"] .inf', (e) => e.getAttribute('title'))
      expect(inf).toBe(`${residuos[0]!.explicacao} · ${residuos[1]!.explicacao}`)
      // PINO DA LEI (emenda 23/12, A): o selo é o do pino, com o número no lugar de X,XX
      const pino = readFileSync(join(process.cwd(), 'docs/recebimentos-referencia-v3.html'), 'utf8').match(/residuo-linha: "([^"]+)"/)?.[1]
      expect(pino).toBe('resíduo R$ X,XX')
      expect(linhas[0]!.txt).toContain(pino!.replace('X,XX', '40,00'))
      // o "ao confirmar" ganha o ajuste (só estoque) e o botão é o da lei
      expect(await page.$eval('[data-ajuste-residuo]', (e) => (e as HTMLElement).innerText.replace(/\s+/g, ' '))).toBe('ajuste R$ 70,00')
      // ⛔ as ~55 palavras não moram mais na tela (nem em rosa, nem no bloco âmbar)
      expect(await page.$('.pill.p-ros[role="alert"]')).toBeNull()
      expect(await censoDaProsa(page)).toEqual([])
      // REGRA 12 — nada passa da tela
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
      await page.click('[data-testid="confirmar-com-o-ajuste"]')
      await expect.poll(() => posts.length).toBe(2)
      expect(posts[0].confirmouResiduo).toBeUndefined()
      expect(posts[1].confirmouResiduo).toBe(true)
      await page.close()
    })
  })
}
