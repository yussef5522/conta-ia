/**
 * ⭐⭐⭐ RECEBIMENTOS v3 — A NOTA ABERTA NA TELA REAL (lei docs/recebimentos-referencia-v3.html · R179 R184 R185 R186 R188).
 * As cenas da lei com dado REAL: OESA (o molho 103180 — na tela real NÃO aparece "confere": a sentinela acusa, R179 ②,
 * e o catálogo herdado pergunta, R179 ①) · PLAST (0/2, nada mapeado → a barra diz o que falta e o botão não fica verde)
 * · BRAVO (4 boletos no XML → "Boletos da nota", Parte 7.2). REGRA 3: Chromium + CSS real; o POST do confirmar é CONTADO.
 * Com `RECEBIMENTOS_PNG_DIR` grava os screenshots.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium, type Browser, type Page } from 'playwright'
import { empacotarPagina, compilarCssDoApp, htmlDaPagina } from '../_harness/pagina-no-chromium'
import { filaReal } from './_fila-real'
import { censoDaProsa } from './_censo-da-prosa'
import { nadaSeCruza } from './_nada-se-cruza'

const BASE = 'http://tela.test'
const EMP = 'emp-rcb'
let dir = '', css = '', js = ''
let browser: Browser

const item = (p: Record<string, unknown>) => ({ ncm: '', cfop: '5102', destino: null, sugestao: { nome: 'x', unidade: 'UN', categoria: 'MATERIA_PRIMA' }, uTrib: 'UN', correcaoAnterior: null, sugestaoDeUnidade: null, fatorNota: null, catalogo: [], historicoDeCusto: [], provaDaNota: null, vUnTrib: null, ...p })
const CENAS: Record<string, unknown> = {
  OESA1: {
    modoTeste: false, nfeId: 'OESA1', chave: 'x', fornecedor: { nome: 'OESA COMERCIO E REPRESENTACOES SA', cnpj: '81611931001019', uf: 'RS', jaCadastrado: true },
    dataEmissao: '2026-10-24T12:00:00.000Z', valorNota: 40.16, temItens: true, duplicatas: [], renegociada: false, motivoRenegociacao: null, duplicatasXml: [], fornecedorNoFinanceiro: true,
    itens: [item({ nfeItemId: 'm1', xProd: 'MOLHO TOMATE PIZZA 1,01KG', cProd: '103180', uCom: 'UN', qCom: 1, vUnCom: 40.16, vProd: 40.16, cfop: '5949', uTrib: 'UN',
      mapeado: { itemId: 'molho', nome: 'Molho de tomate', unidadeControle: 'KG', fatorConversao: 1.01 },
      catalogo: [{ unidadeNota: 'UN', fator: 12.12, estado: 'A_CONFIRMAR', ultimaConferencia: '2026-08-28', origem: 'LEGADO' }, { unidadeNota: 'UN', fator: 1.01, estado: 'A_CONFIRMAR', ultimaConferencia: '2026-11-06', origem: 'LEGADO' }],
      historicoDeCusto: [5.703, 5.703, 7.1412] })],
    pagamentoSugerido: { supplierId: 's1', categoria: { categoryId: 'cat-mp', nome: 'Matéria-Prima - Alimentos', fonte: 'HISTORIA', regraId: null }, meio: { meio: 'cartao', fonte: 'HISTORIA' }, jaEscolhida: null },
  },
  PLAST: {
    modoTeste: false, nfeId: 'PLAST', chave: 'x', fornecedor: { nome: 'PLAST MAIS SOCIEDADE UNIPESSOAL FILIAL LTDA', cnpj: '55384032000200', uf: 'SP', jaCadastrado: false },
    dataEmissao: '2026-10-02T12:00:00.000Z', valorNota: 589, temItens: true, duplicatas: [], renegociada: false, motivoRenegociacao: null, duplicatasXml: [], fornecedorNoFinanceiro: false,
    itens: [
      item({ nfeItemId: 'p1', xProd: 'FOLHAS PLASTICAS 15X15CM 500 UNIDADES', cProd: 'HAMB049', uCom: 'UN', qCom: 30, vUnCom: 9, vProd: 270, mapeado: null }),
      item({ nfeItemId: 'p2', xProd: 'FOLHAS PLASTICAS 20X20CM 500 UNIDADES - BIFE XIS', cProd: 'HAMB050', uCom: 'UN', qCom: 30, vUnCom: 10.64, vProd: 319, mapeado: null }),
    ],
    pagamentoSugerido: { supplierId: null, categoria: null, meio: null, jaEscolhida: null },
  },
  // a nota que veio só como resumo (CIA DA FRUTA 14,99 — 0 itens no XML): sem caixa, sem parágrafo
  CIA1: {
    modoTeste: false, nfeId: 'CIA1', chave: 'x', fornecedor: { nome: 'CIA DA FRUTA COMERCIO DE FRUTAS', cnpj: '12345678000188', uf: 'RS', jaCadastrado: true },
    dataEmissao: '2026-12-12T12:00:00.000Z', valorNota: 14.99, temItens: false, duplicatas: [], renegociada: false, motivoRenegociacao: null, duplicatasXml: [], fornecedorNoFinanceiro: true,
    itens: [], pagamentoSugerido: { supplierId: null, categoria: null, meio: null, jaEscolhida: null },
  },
  BRAVO: {
    modoTeste: false, nfeId: 'BRAVO', chave: 'x', fornecedor: { nome: 'BRAVO BAGS COMERCIO DE MOCHILAS', cnpj: '12345678000199', uf: 'SC', jaCadastrado: true },
    dataEmissao: '2026-12-08T12:00:00.000Z', valorNota: 4348.49, temItens: true, renegociada: false, motivoRenegociacao: null, fornecedorNoFinanceiro: true,
    duplicatas: [1, 2, 3, 4].map((i) => ({ nDup: `00${i}`, valor: i < 4 ? 1087.12 : 1087.13, dVenc: ['2027-01-06', '2027-02-03', '2027-03-03', '2027-03-31'][i - 1] + 'T00:00:00.000Z', jaEnviada: false })),
    duplicatasXml: [1, 2, 3, 4].map((i) => ({ nDup: `00${i}`, valor: i < 4 ? 1087.12 : 1087.13, dVenc: ['2027-01-06', '2027-02-03', '2027-03-03', '2027-03-31'][i - 1] + 'T00:00:00.000Z' })),
    itens: [item({ nfeItemId: 'b1', xProd: 'BOLSA TERMICA ENTREGA 45L', cProd: 'BT45', uCom: 'UN', qCom: 20, vUnCom: 217.42, vProd: 4348.49, mapeado: { itemId: 'bolsa', nome: 'Bolsa térmica', unidadeControle: 'UN', fatorConversao: 1 }, catalogo: [{ unidadeNota: 'UN', fator: 1, estado: 'CONFIRMADA', ultimaConferencia: '2026-11-02', origem: 'CONFERENCIA' }] })],
    pagamentoSugerido: { supplierId: 's2', categoria: null, meio: null, jaEscolhida: null },
  },
}

async function abrir(nota: string, opts: { dark?: boolean; largura?: number; toque?: boolean } = {}): Promise<{ page: Page; posts: unknown[] }> {
  const page = await browser.newPage({ viewport: { width: opts.largura ?? 1280, height: 900 }, ...(opts.toque ? { hasTouch: true, isMobile: true } : {}) })
  const posts: unknown[] = []
  const erros: string[] = []
  page.on('pageerror', (e) => erros.push(String(e)))
  const rota = `/empresas/${EMP}/estoque/recebimentos/${nota}`
  await page.route('**/*', async (route) => {
    const u = new URL(route.request().url())
    const json = (b: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(b) })
    if (u.pathname === rota) return route.fulfill({ contentType: 'text/html', body: htmlDaPagina('pagina.js').replace('<script>window.__nav=[]</script>', `<script>window.__nav=[];window.__params={id:'${EMP}',nfeId:'${nota}'};${opts.dark ? "document.documentElement.classList.add('dark')" : ''}</script>`) })
    if (u.pathname === '/pagina.js') return route.fulfill({ contentType: 'application/javascript', body: js })
    if (u.pathname === '/app.css') return route.fulfill({ contentType: 'text/css', body: css })
    if (u.pathname === `/api/empresas/${EMP}/estoque/recebimentos/${nota}`) return json({ conference: CENAS[nota], itensExistentes: [], podeEnviarBoletos: true })
    if (u.pathname === `/api/empresas/${EMP}/estoque/recebimentos`) return json({ recebimentos: filaReal() })
    if (u.pathname === `/api/empresas/${EMP}/categorias`) return json({ categorias: [{ id: 'cat-mp', name: 'Matéria-Prima - Alimentos', type: 'EXPENSE', color: '#10b981' }, { id: 'cat-emb', name: 'Embalagens - Delivery', type: 'EXPENSE', color: '#6366f1' }] })
    if (u.pathname.endsWith('/confirmar')) { posts.push(route.request().postDataJSON()); return json({ ok: true, resultado: { movimentos: 1 } }) }
    return route.fulfill({ status: 503, contentType: 'application/json', body: '{"erro":"fora do teste"}' })
  })
  await page.goto(`${BASE}${rota}`)
  await page.waitForSelector('[data-testid="nota-aberta"]')
  await page.waitForTimeout(500)
  expect(erros).toEqual([])
  return { page, posts }
}
const png = async (p: Page, nome: string) => { if (process.env.RECEBIMENTOS_PNG_DIR) await p.screenshot({ path: join(process.env.RECEBIMENTOS_PNG_DIR, nome), fullPage: true }) }

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'rcb-nota-'))
  js = await empacotarPagina(dir, 'empresas/[id]/estoque/recebimentos/[nfeId]')
  css = await compilarCssDoApp()
  browser = await chromium.launch()
}, 120_000)
afterAll(async () => { await browser?.close(); rmSync(dir, { recursive: true, force: true }) })

describe('a nota aberta na pele v3', () => {
  it('OESA: o molho NÃO aparece como "confere" — a sentinela acusa (R$ 39,76/KG contra 5,70) e o catálogo herdado PERGUNTA; o botão não fica verde até responder', async () => {
    const { page, posts } = await abrir('OESA1')
    // ⭐ R192 ① (v3.1) — a conta é NÚMERO na linha do item, em âmbar: nenhuma caixa, nenhuma frase
    expect(!!(await page.$('[data-testid="dica-embalagem"]')), '[data-testid="dica-embalagem"]').toBe(false)
    // v4 · parte 3 (R240 ②): a linha do preço é a 2ª linha do item; fora da faixa, a sentinela de hoje em âmbar (`dl4 fx`)
    expect(await page.$$eval('[data-item="m1"] .wn small', (els) => els.map((e) => (e as HTMLElement).innerText.replace(/\s+/g, ' ').trim()).join(' · '))).toBe('cód. 103180 · R$ 40,16/UN · R$ 39,76/KG costuma R$ 5,70 · 7×')
    expect(await page.$eval('[data-item="m1"] [data-sentinela="FORA"]', (e) => e.className)).toBe('dl4 fx')
    // ② a resposta mora no campo "1 UN = [1,01] KG": contorno âmbar + "veio assim" + "outra embalagem"
    expect(await page.$eval('[data-item="m1"] [data-embalagem]', (e) => e.getAttribute('data-embalagem'))).toBe('pendente')
    expect(await page.$eval('[data-testid="seletor-embalagem"]', (e) => e.className)).toContain('sent')
    expect(!!(await page.$('[data-testid="veio-assim"]')), '[data-testid="veio-assim"]').toBe(true)
    expect(!!(await page.$('[data-testid="outra-embalagem"]')), '[data-testid="outra-embalagem"]').toBe(true)
    // ③ status "embalagem" (irmão do "mapear"), barra "falta embalagem", etapa "1 · ITENS · 1 embalagem"
    expect(await page.$eval('[data-item="m1"] [data-status]', (e) => e.textContent)).toBe('embalagem')
    expect(!!(await page.$('[data-item="m1"] .p-ver')), '[data-item="m1"] .p-ver').toBe(false)
    expect(await page.$$eval('[data-testid="faltas"] .fx', (els) => els.map((e) => e.textContent))).toEqual(['embalagem', 'como vai ser paga', 'categoria'])
    expect(await page.$eval('[data-testid="etapa-itens"]', (e) => (e as HTMLElement).innerText.replace(/\s+/g, ' ').trim())).toBe('1 · ITENS · 1 embalagem')
    expect(await page.$eval('[data-testid="confirmar-recebimento"]', (e) => (e as HTMLButtonElement).disabled)).toBe(true)
    // R193 — a faixa "Nota real — Confirmar grava…" não existe; o selo "nota real" aparece 1 vez, com a frase no ⓘ
    expect(!!(await page.$('[data-testid="aviso-do-modo"]')), '[data-testid="aviso-do-modo"]').toBe(false)
    expect(await page.evaluate(() => document.body.innerText.includes('Confirmar grava'))).toBe(false)
    expect(await page.$$eval('[data-testid="selo-nota-real"]', (els) => els.map((e) => e.querySelector('[title]')?.getAttribute('title')))).toEqual(['Confirmar grava a entrada no estoque.'])
    // a sugestão de categoria é só MARCADA: não vale sem clique
    expect(await page.$eval('[data-testid="sugestao-categoria"]', (e) => e.textContent)).toContain('Matéria-Prima - Alimentos')
    expect(await page.$eval('[data-testid="faltas"]', (e) => e.textContent)).toContain('categoria')
    await png(page, 'nota-oesa-claro.png')
    // responde a embalagem, escolhe "sem data" e a categoria (1 clique) → verde; ⌘↵ confirma com tudo no corpo
    await page.click('[data-testid="veio-assim"]')
    expect(!!(await page.$('[data-item="m1"] [data-status="embalagem"]')), '[data-item="m1"] [data-status="embalagem"]').toBe(false) // respondida: a linha deixa de pedir
    await page.click('[data-porta="SEM_DATA"]')
    await page.click('[data-testid="categoria-da-nota"] button')
    await page.click('text=Matéria-Prima - Alimentos >> nth=-1')
    await expect.poll(() => page.$eval('[data-testid="confirmar-recebimento"]', (e) => (e as HTMLButtonElement).disabled)).toBe(false)
    expect(await page.$eval('[data-testid="ao-confirmar"]', (e) => e.textContent)).toMatch(/estoque\s*\+1,01 KG.*conta a pagar\s*R\$ 40,16 · sem data.*SEFAZ\s*confirmação/)
    await page.keyboard.press('Meta+Enter')
    await expect.poll(() => posts.length).toBe(1)
    expect(posts[0]).toMatchObject({ itens: [{ embalagemRespondida: true }], pagamento: { semDataDefinirDepois: true }, classificacao: { categoryId: 'cat-mp', fonteCategoria: 'HISTORIA' } })
    await page.close()
  })

  it('PLAST: 0/2 mapeados → a barra diz o que falta (mapear 2 itens · como vai ser paga · categoria) e o botão NUNCA fica verde; header com fornecedor novo + chip do prazo SEFAZ (31/12)', async () => {
    const { page } = await abrir('PLAST')
    expect(await page.$eval('[data-testid="mapeados"]', (e) => e.textContent)).toBe('0/2 mapeados')
    expect(await page.$eval('[data-testid="faltas"]', (e) => e.textContent)).toBe('faltamapear 2 itenscomo vai ser pagacategoria')
    expect(await page.$eval('[data-testid="confirmar-recebimento"]', (e) => e.textContent)).toBe('Mapeie os 2 itens pra confirmar')
    expect(await page.$eval('[data-testid="cabeca-da-nota"]', (e) => e.textContent)).toContain('fornecedor novo')
    expect(await page.$eval('[data-testid="chip-prazo-nota"]', (e) => e.textContent)).toBe('SEFAZ até 31/12 · 18d')
    // as parcelas: data nasce VAZIA; a prova fecha só com o valor do XML (589,00)
    await page.click('[data-porta="VENCIMENTO"]')
    expect(await page.$eval('[data-parcela="0"] input[type="date"]', (e) => (e as HTMLInputElement).value)).toBe('')
    expect(await page.$eval('[data-testid="prova-parcelas"]', (e) => e.textContent)).toContain('parcelas R$ 589,00 = nota R$ 589,00')
    await page.fill('[data-parcela="0"] input[inputmode="decimal"]', '589,20')
    expect(await page.$eval('[data-testid="prova-parcelas"]', (e) => e.textContent)).toContain('sobra R$ 0,20')
    await page.fill('[data-parcela="0"] input[inputmode="decimal"]', '589,00')
    await png(page, 'nota-plast-claro.png')
    await page.close()
  })

  it('BRAVO: "Boletos da nota" na pele v3 com as 4 parcelas do XML; tema escuro pinta a nota com o --sf escuro da lei', async () => {
    const { page } = await abrir('BRAVO')
    expect(!!(await page.$('[data-testid="boletos-da-nota"]')), '[data-testid="boletos-da-nota"]').toBe(true)
    // v4 · parte 3: o título é o da lei ("Boletos da nota"); quantas parcelas diz o rodapé (m de n marcados)
    expect(await page.$eval('[data-testid="boletos-da-nota"] .bt', (e) => e.textContent)).toContain('Boletos da nota')
    expect(await page.$$eval('[data-testid="boletos-da-nota"] .brow', (els) => els.length)).toBe(4)
    expect(await page.$eval('[data-marcados]', (e) => e.textContent)).toBe('4 de 4 marcados · R$ 4.348,49')
    await png(page, 'boletos-da-nota-claro.png')
    await page.close()
    const { page: escuro } = await abrir('BRAVO', { dark: true })
    expect(await escuro.$eval('[data-testid="nota-aberta"]', (e) => getComputedStyle(e).backgroundColor)).toBe('rgb(20, 24, 39)')
    await png(escuro, 'boletos-da-nota-escuro.png')
    await escuro.close()
  })

  it('⛔⛔ R190 ③ + R192 + R193 — a nota não tem caixa, faixa nem frase: nenhum texto corrido passa de 8 palavras fora do ⓘ (OESA · PLAST · BRAVO, desktop E celular)', async () => {
    for (const largura of [1280, 390]) {
      for (const nota of ['OESA1', 'PLAST', 'BRAVO', 'CIA1']) {
        const { page } = await abrir(nota, { largura })
        const frases = await censoDaProsa(page)
        expect(frases, `${largura}px · ${nota}: ${JSON.stringify(frases)}`).toEqual([])
        expect(!!(await page.$('[data-testid="aviso-do-modo"]')), '[data-testid="aviso-do-modo"]').toBe(false)
        expect(!!(await page.$('[data-testid="dica-embalagem"]')), '[data-testid="dica-embalagem"]').toBe(false)
        await page.close()
      }
    }
  })

  it('R192 no celular (v4 · parte 3: UM DOM SÓ) — a mesma linha, a mesma pergunta no mesmo campo; "veio assim" responde e destrava', async () => {
    const { page } = await abrir('OESA1', { largura: 390 })
    expect(await page.$eval('[data-item="m1"] [data-embalagem]', (e) => e.getAttribute('data-embalagem'))).toBe('pendente')
    expect(await page.$eval('[data-item="m1"]', (e) => (e as HTMLElement).innerText.replace(/\s+/g, ' '))).toContain('costuma R$ 5,70 · 7×')
    await page.click('[data-item="m1"] [data-testid="veio-assim"]')
    expect(await page.$eval('[data-item="m1"] [data-embalagem]', (e) => e.getAttribute('data-embalagem'))).toBe('ok')
    await page.close()
  })

  it('⛔⛔ C1 (v3.1 fecho, REGRA 12) — celular 360/390/414: nada se cruza, nada é cortado, nenhuma rolagem lateral (OESA · PLAST · BRAVO · só resumo)', async () => {
    for (const largura of [360, 390, 414]) {
      for (const nota of ['OESA1', 'PLAST', 'BRAVO', 'CIA1']) {
        const { page } = await abrir(nota, { largura, toque: true })
        const r = await nadaSeCruza(page)
        expect(r, `${largura}px · ${nota}: ${JSON.stringify(r.slice(0, 6))}`).toEqual([])
        await page.close()
      }
    }
  }, 300_000)

  it('C2–C5 + C8 (celular) — "voltar" e "N de M" numa linha própria; etapas numa linha só; portas empilhadas; barra: confirmar largura inteira ANTES do recusar; sem dica de teclado no toque', async () => {
    const { page } = await abrir('OESA1', { largura: 390, toque: true })
    const top = (sel: string) => page.$eval(sel, (e) => Math.round(e.getBoundingClientRect().top))
    expect(await top('.steps .nav')).toBeLessThan(await top('[data-testid="etapa-itens"]'))
    const etapas = await page.$$eval('.st-trilho .st', (els) => [...new Set(els.map((e) => Math.round(e.getBoundingClientRect().top)))].length)
    expect(etapas).toBe(1)
    const portas = await page.$$eval('.opt', (els) => els.map((e) => Math.round(e.getBoundingClientRect().top)))
    expect(new Set(portas).size).toBe(portas.length) // uma por linha
    const conf = await page.$eval('[data-testid="confirmar-recebimento"]', (e) => { const r = e.getBoundingClientRect(); return { top: r.top, w: r.width, pai: e.parentElement!.getBoundingClientRect().width } })
    const rec = await page.$eval('.fa .btn.ros', (e) => e.getBoundingClientRect().top)
    expect(conf.w).toBeGreaterThan(conf.pai - 2)
    expect(rec).toBeGreaterThan(conf.top)
    expect(await page.$$eval('.kbd', (els) => els.filter((e) => e.getBoundingClientRect().width > 0).length)).toBe(0)
    // ⚠️ com pendência o confirmar nem desenha o ⌘↵ — a prova do toque vale com o botão VERDE (o ⌘↵ existe e some)
    await page.click('[data-item="m1"] [data-testid="veio-assim"]')
    await page.click('[data-porta="SEM_DATA"]')
    await page.click('[data-testid="categoria-da-nota"] button')
    await page.click('text=Matéria-Prima - Alimentos >> nth=-1')
    await expect.poll(() => page.$eval('[data-testid="confirmar-recebimento"]', (e) => (e as HTMLButtonElement).disabled)).toBe(false)
    expect(await page.$$eval('[data-testid="confirmar-recebimento"] .kbd', (els) => els.length)).toBe(1)
    expect(await page.$$eval('.kbd', (els) => els.filter((e) => e.getBoundingClientRect().width > 0).length)).toBe(0)
    await page.close()
  })

  it('C6 (v4 · parte 3) — no cartão do item (celular) "veio assim" e "outra embalagem" são BOTÕES; "outra embalagem" abre o catálogo com o campo; "nota 1 UN" e a divergência com vírgula', async () => {
    const { page } = await abrir('OESA1', { largura: 390, toque: true })
    expect(await page.$eval('[data-item="m1"] [data-testid="veio-assim"]', (e) => e.tagName)).toBe('BUTTON')
    expect(await page.$eval('[data-item="m1"] [data-testid="outra-embalagem"]', (e) => e.tagName)).toBe('BUTTON')
    expect(await page.$eval('[data-item="m1"] .qm', (e) => (e as HTMLElement).innerText.trim())).toBe('nota 1 UN ·')
    expect(await page.$eval('[data-item="m1"] .dv', (e) => (e as HTMLElement).innerText.trim())).toBe('0,00 KG')
    await page.click('[data-item="m1"] [data-testid="outra-embalagem"]')
    expect(await page.evaluate(() => document.activeElement?.getAttribute('data-testid'))).toBe('outra-embalagem-valor')
    await page.close()
  })

  it('⭐ B — com o custo já confirmado (39,50) a sentinela NÃO pergunta de novo, mas o número âmbar continua', async () => {
    const base = CENAS.OESA1 as { itens: Array<Record<string, unknown>> }
    CENAS.OESA_CONF = { ...base, nfeId: 'OESA_CONF', itens: [{ ...base.itens[0], custoConfirmado: 39.5, catalogo: [{ unidadeNota: 'UN', fator: 1.01, estado: 'CONFIRMADA', ultimaConferencia: '2026-12-10', origem: 'CONFERENCIA' }] }] }
    const { page } = await abrir('OESA_CONF')
    expect(await page.$eval('[data-item="m1"] [data-sentinela="FORA"]', (e) => e.textContent)).toBe('R$ 39,76/KG')
    expect(await page.$eval('[data-item="m1"] [data-embalagem]', (e) => e.getAttribute('data-embalagem'))).toBe('ok')
    expect(!!(await page.$('[data-item="m1"] [data-status="embalagem"]'))).toBe(false)
    expect(await page.$$eval('[data-testid="faltas"] .fx', (els) => els.map((e) => e.textContent))).not.toContain('embalagem')
    await page.close()
  })

  it('A2 + A3 (desktop) — QTD RECEBIDA "1,01 KG ▾" e divergência "0,00 KG"; a prova "fecha ao centavo" aparece mesmo com pendência', async () => {
    const { page } = await abrir('OESA1')
    expect(await page.$eval('[data-item="m1"] select.inp.un', (e) => (e as HTMLSelectElement).value)).toBe('KG')
    expect(await page.$eval('[data-item="m1"] .r.zero', (e) => e.textContent)).toBe('0,00 KG')
    expect(await page.$eval('[data-testid="fecha-ao-centavo"]', (e) => (e as HTMLElement).innerText.replace(/\s+/g, ' ').trim())).toBe('itens R$ 40,16 = nota R$ 40,16 · fecha ao centavo')
    expect(await page.$$eval('[data-testid="faltas"] .fx', (els) => els.length)).toBeGreaterThan(0)
    await page.close()
  })

  it('R188: sem rolagem horizontal a 1280px e nenhum peso acima de 700 na nota', async () => {
    const { page } = await abrir('OESA1')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1280)
    const pesos = await page.evaluate(() => [...document.querySelectorAll('[data-tela="recebimentos"] *')].map((e) => Number(getComputedStyle(e).fontWeight)))
    expect(Math.max(...pesos)).toBeLessThanOrEqual(700)
    await page.close()
  })

  // 📸 v3.1 — as fotos pro pente do dono (só com RECEBIMENTOS_PNG_DIR): 1280 e 390, claro e escuro
  const VARIANTES = [...[1280, 390].flatMap((largura) => [false, true].map((dark) => ({ largura, dark, sufixo: `${largura}-${dark ? 'escuro' : 'claro'}` }))), { largura: 360, dark: false, sufixo: '360-claro' }]

  it.skipIf(!process.env.RECEBIMENTOS_PNG_DIR)('📸 fotos da nota v3.1 (OESA · PLAST · boletos da nota)', async () => {
    const dir = process.env.RECEBIMENTOS_PNG_DIR!
    for (const v of VARIANTES) {
      for (const [nota, nome] of [['OESA1', 'nota-oesa'], ['PLAST', 'nota-plast'], ['BRAVO', 'boletos-da-nota']] as const) {
        const { page } = await abrir(nota, { largura: v.largura, dark: v.dark, toque: v.largura < 640 })
        await page.screenshot({ path: join(dir, `${nome}-${v.sufixo}.png`), fullPage: true })
        await page.close()
      }
    }
  }, 300_000)
})
