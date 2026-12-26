/**
 * ⭐⭐⭐ RECEBIMENTOS v3 — A FILA NA TELA REAL (lei docs/recebimentos-referencia-v3.html · R178 R183 R186 R187 R188 R189).
 *
 * ⛔ REGRA 3: não é grep. A PÁGINA REAL roda num Chromium (harness `__tests__/_harness/pagina-no-chromium.ts`, CSS real
 * do app), servida pela FILA REAL de 13/12 (23 notas — `_fila-real.ts`). O roteador é um dublê que CONTA navegações.
 * Com `RECEBIMENTOS_PNG_DIR` no ambiente, grava os screenshots (claro e escuro) pro relatório.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium, type Browser, type Page } from 'playwright'
import { empacotarPagina, compilarCssDoApp, htmlDaPagina } from '../_harness/pagina-no-chromium'
import { filaReal } from './_fila-real'
import { censoDaProsa, entreKpisELista } from './_censo-da-prosa'
import { nadaSeCruza } from './_nada-se-cruza'
import { chaveDoNaoEPar } from '@/lib/stock/recebimentos/natureza'

const BASE = 'http://tela.test'
const EMP = 'emp-rcb'
const ROTA = `/empresas/${EMP}/estoque/recebimentos`
let dir = ''
let css = ''
let js = ''
let browser: Browser

/** os POSTs que a tela mandou (o gesto se prova pelo CORPO que sai, não pelo botão) */
let posts: Array<{ path: string; body: Record<string, unknown> }> = []
async function abrir(opts: { dark?: boolean; largura?: number; naoEPar?: ReadonlySet<string>; toque?: boolean } = {}): Promise<Page> {
  posts = []
  const page = await browser.newPage({ viewport: { width: opts.largura ?? 1280, height: 900 }, ...(opts.toque ? { hasTouch: true, isMobile: true } : {}) })
  const erros: string[] = []
  page.on('pageerror', (e) => erros.push(String(e)))
  await page.route('**/*', async (route) => {
    const u = new URL(route.request().url())
    const json = (b: unknown) => route.fulfill({ contentType: 'application/json', body: JSON.stringify(b) })
    if (u.pathname === ROTA) return route.fulfill({ contentType: 'text/html', body: htmlDaPagina('pagina.js').replace('<script>window.__nav=[]</script>', `<script>window.__nav=[];window.__params={id:'${EMP}'};${opts.dark ? "document.documentElement.classList.add('dark')" : ''}</script>`) })
    if (u.pathname === '/pagina.js') return route.fulfill({ contentType: 'application/javascript', body: js })
    if (u.pathname === '/app.css') return route.fulfill({ contentType: 'text/css', body: css })
    if (route.request().method() === 'POST' && u.pathname.endsWith('/arquivo')) { posts.push({ path: u.pathname, body: JSON.parse(route.request().postData() ?? '{}') }); return json({ ok: true }) }
    if (u.pathname === `/api/empresas/${EMP}/estoque/recebimentos`) return json({ recebimentos: filaReal('2026-12-13', opts.naoEPar) })
    if (u.pathname === `/api/empresas/${EMP}/estoque/entrada-manual`) return json({ entradas: [] })
    if (u.pathname === `/api/empresas/${EMP}/estoque/vencimento`) return json({ pendentes: [], porNota: [] })
    if (u.pathname === `/api/empresas/${EMP}/estoque/notas-sem-vencimento`) return json({ notas: [] })
    return route.fulfill({ status: 503, contentType: 'application/json', body: '{"erro":"fora do teste"}' })
  })
  await page.goto(`${BASE}${ROTA}`)
  await page.waitForSelector('[data-testid="lista-da-fila"] [data-linha]')
  await page.waitForTimeout(900) // o count-up R158 termina
  expect(erros).toEqual([])
  return page
}
const ids = (p: Page) => p.$$eval('[data-testid="lista-da-fila"] [data-linha]', (els) => els.map((e) => e.getAttribute('data-linha')))
const contador = (p: Page, aba: string) => p.$eval(`[data-aba="${aba}"] .n`, (e) => Number(e.textContent))

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'rcb-'))
  js = await empacotarPagina(dir, 'empresas/[id]/estoque/recebimentos')
  css = await compilarCssDoApp()
  browser = await chromium.launch()
}, 120_000)
afterAll(async () => { await browser?.close(); rmSync(dir, { recursive: true, force: true }) })

describe('a fila real de 13/12 na tela', () => {
  it('R186 ③ ordem declarada: PRONTAS primeiro (mais velhas antes), depois ITEM NOVO, depois NÃO É COMPRA com o par colado', async () => {
    const p = await abrir()
    const lista = await ids(p)
    expect(lista[0]).toBe('OESA1') // a pronta mais velha
    const estados = await p.$$eval('[data-linha]', (els) => els.map((e) => e.getAttribute('data-estado')))
    const primeiraNova = estados.indexOf('ITEM_NOVO'), primeiraNao = estados.indexOf('NAO_E_COMPRA')
    expect(estados.slice(0, primeiraNova).every((e) => e === 'PRONTA')).toBe(true)
    expect(primeiraNao).toBeGreaterThan(primeiraNova)
    expect(lista.indexOf('FRIGD')).toBe(lista.indexOf('FRIGV') + 1) // o par anda junto
    await p.close()
  })

  // ⭐ v4 · parte 2 — R235 ① ③: a aba "a caminho" nasce (a CIA1, só resumo com a Ciência aceita, sai de "item novo")
  it('contadores vivos: fila 23 · não é compra 5 (3 devoluções + 2 vendas que elas anulam) · a caminho 1 · pra depois 0 (R235 ①)', async () => {
    const p = await abrir()
    expect(await contador(p, 'fila')).toBe(23)
    expect(await contador(p, 'nao')).toBe(5)
    expect(await contador(p, 'caminho')).toBe(1)
    expect(await contador(p, 'depois')).toBe(0)
    expect((await contador(p, 'prontas')) + (await contador(p, 'novo')) + (await contador(p, 'caminho')) + (await contador(p, 'nao'))).toBe(23)
    await p.close()
  })

  it('R183 o chip de prazo SÓ com ≤ 30 dias: aparece na PLAST (18 dias, até 31/12) e em nenhuma outra', async () => {
    const p = await abrir()
    const chips = await p.$$eval('[data-testid="chip-prazo"]', (els) => els.map((e) => [e.closest('[data-linha]')?.getAttribute('data-linha'), e.textContent]))
    expect(chips).toEqual([['PLAST', 'SEFAZ até 31/12 · 18d']])
    await p.close()
  })

  const ABAS = ['fila', 'prontas', 'novo', 'caminho', 'nao', 'depois', 'arquivadas', 'recebidas'] as const

  // ⭐ v4 · parte 2 — R231: a tela tem 4 andares (cartões → PAINEL → mesa); fora o painel, entre os KPIs e a lista segue não existindo nada
  it('⛔⛔ R190 ① + R231 — entre os KPIs e a lista só o PAINEL, aba por aba, no desktop E no celular (o cartão "Devolução na fila" morreu)', async () => {
    for (const largura of [1280, 390]) {
      const p = await abrir({ largura })
      expect(await p.evaluate(() => { const k = document.querySelector('[data-testid="kpis"]')!, pn = document.querySelector('[data-testid="painel"]')!, f = document.querySelector('[data-testid="fila"]')!
        return !!(k.compareDocumentPosition(pn) & Node.DOCUMENT_POSITION_FOLLOWING) && !!(pn.compareDocumentPosition(f) & Node.DOCUMENT_POSITION_FOLLOWING) })).toBe(true)
      for (const aba of ABAS) {
        await p.click(`[data-aba="${aba}"]`)
        expect({ largura, aba, meio: await entreKpisELista(p) }).toEqual({ largura, aba, meio: [] })
      }
      expect(!!(await p.$('[data-pergunta-do-sistema]')), '[data-pergunta-do-sistema]').toBe(false)
      expect(await p.evaluate(() => document.body.innerText.includes('Devolução na fila'))).toBe(false)
      await p.close()
    }
  })

  it('⛔⛔ R190 ③ — nenhum texto corrido passa de 8 palavras fora do ⓘ, em nenhuma aba, nos dois viewports (nome de fornecedor é dado)', async () => {
    for (const largura of [1280, 390]) {
      const p = await abrir({ largura })
      for (const aba of ABAS) {
        await p.click(`[data-aba="${aba}"]`)
        const frases = await censoDaProsa(p)
        expect(frases, `${largura}px · aba ${aba}: ${JSON.stringify(frases)}`).toEqual([])
      }
      // o "ver" da SEFAZ também é tela (v4 · R232 ①: mora na pílula do topo)
      await p.click('[data-testid="pilula-sefaz"]')
      const ver = await censoDaProsa(p)
      expect(ver, `${largura}px · ver SEFAZ: ${JSON.stringify(ver)}`).toEqual([])
      await p.close()
    }
  })

  it('R191 ① — 1 selo por linha, lista FECHADA, em língua de gente: nada de tpNF/CFOP na fila; remessa segue na linha de compra', async () => {
    const p = await abrir()
    // v4 · R236 ③ — o selo mora na coluna PRONTIDÃO (`.prn`); o resto do texto vive no `.x4/.x5` (some no aperto), com &nbsp;
    const selos = async (id: string) => p.$$eval(`[data-linha="${id}"] .prn .pill`, (els) => els.map((e) => (e.textContent ?? '').replace(/\u00a0/g, ' ')))
    expect(await selos('ODERICH')).toEqual(['devolução · compra de 05/10 já recebida'])
    expect(await selos('FRIGV')).toEqual(['par provável · devolução de 30/11'])
    expect(await selos('FRIGD')).toEqual(['devolução · mesmo valor'])
    expect(await selos('SPALV')).toEqual(['par provado · devolução de 08/12'])
    expect(await selos('SPALD')).toEqual(['devolução · venda de 04/12'])
    expect(await selos('OESA1')).toContain('remessa 5949')
    const tudo = await p.$eval('[data-testid="lista-da-fila"]', (e) => (e as HTMLElement).innerText)
    expect(tudo).not.toMatch(/tpNF|CFOP/)
    await p.close()
  })

  it('R191 ② — par = 1 botão "arquivar o par" (o provável manda a confirmação explícita); somem "é par?", "abrir →" e "ver a proposta"; a linha abre com clique', async () => {
    const p = await abrir()
    expect(await p.$$eval('[data-arquivar-par]', (els) => els.map((e) => [e.getAttribute('data-arquivar-par'), e.textContent]))).toEqual([['FRIGD', 'arquivar o par'], ['SPALD', 'arquivar o par']])
    const tela = await p.evaluate(() => document.body.innerText)
    for (const morto of ['é par?', 'sim, é par', 'ver a proposta', 'abrir']) expect(tela).not.toContain(morto)
    await p.click('[data-arquivar-par="FRIGD"]')
    await p.click('[data-arquivar-par="SPALD"]')
    expect(posts.map((x) => x.body)).toEqual([
      { acao: 'ARQUIVAR_PAR', parNfeId: 'FRIGV', confirmoQueEPar: true }, // provável: o clique É a confirmação
      { acao: 'ARQUIVAR_PAR', parNfeId: 'SPALV', confirmoQueEPar: false },
    ])
    // a devolução abre com clique (como as outras)
    await Promise.all([p.waitForURL('**/estoque/recebimentos/FRIGD'), p.click('[data-linha="FRIGD"] .who')])
    await p.close()
  })

  it('R191 ③ — "não é par" mora no ⋯ das DUAS linhas e grava; com o fato gravado a venda volta pra compra, a devolução fica "devolução", e o ⋯ oferece o desfazer', async () => {
    const p = await abrir()
    await p.click('[data-linha="FRIGV"] [data-inv="E35"]') // v4 · R236 ①: o ⋯ da linha calma
    await p.click('[data-nao-e-par="FRIGV"]')
    expect(posts.map((x) => [x.path.split('/').at(-2), x.body])).toEqual([['FRIGV', { acao: 'NAO_E_PAR', parNfeId: 'FRIGD' }]])
    await p.close()
    const q = await abrir({ naoEPar: new Set([chaveDoNaoEPar('FRIGV', 'FRIGD')]) })
    expect(await q.$eval('[data-linha="FRIGV"]', (e) => e.getAttribute('data-estado'))).not.toBe('NAO_E_COMPRA')
    expect(await q.$$eval('[data-linha="FRIGD"] .prn .pill', (els) => els.map((e) => e.textContent))).toEqual(['devolução'])
    expect(!!(await q.$('[data-arquivar-par="FRIGD"]')), '[data-arquivar-par="FRIGD"]').toBe(false)
    await q.click('[data-linha="FRIGD"] [data-inv="E35"]')
    await q.click('[data-e-par="FRIGD"]')
    expect(posts.map((x) => x.body)).toEqual([{ acao: 'DESFAZER_NAO_E_PAR', parNfeId: 'FRIGV' }])
    await q.close()
  })

  it('E5 (v2.1) — o menu ⋯ é a peça da família: cada item ocupa a largura útil do menu (a área de clique é a linha)', async () => {
    const p = await abrir()
    await p.click('[data-linha="FRIGV"] [data-inv="E35"]')
    const mi = await p.$eval('.menu[role="menu"]', (m) => { const s = getComputedStyle(m); const util = m.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight); return [...m.querySelectorAll('.mi')].map((e) => ({ t: (e.textContent ?? '').trim(), w: e.getBoundingClientRect().width, util })) })
    expect(mi.length).toBeGreaterThan(1)
    for (const i of mi) expect(Math.abs(i.w - i.util), `${i.t}: ${i.w} × ${i.util}`).toBeLessThanOrEqual(0.5)
    await p.close()
  })

  it('R191 ④ — Oderich: "ver a compra" abre o recibo da compra; o ⋯ tem "arquivar" (gesto humano, só a devolução)', async () => {
    const p = await abrir()
    expect(await p.$eval('[data-ver-a-compra="ODERICH"]', (e) => e.getAttribute('href'))).toBe('/empresas/emp-rcb/estoque/recibos/c-orig-oderich')
    await p.click('[data-linha="ODERICH"] [data-inv="E35"]')
    await p.click('[data-arquivar-devolucao="ODERICH"]')
    expect(posts.map((x) => x.body)).toEqual([{ acao: 'ARQUIVAR_DEVOLUCAO_DE_COMPRA' }])
    await p.close()
  })

  // ⭐ v4 · parte 2 — R233 ②: os cartões são PRONTAS · ITEM NOVO · RECEBIDAS · ARQUIVADAS; NÃO É COMPRA e A CAMINHO moram na aba
  // e no GRUPO (cada fato uma casa só) — e o número do grupo é o da aba (A6: a mesma função)
  it('⛔ R194 ① + R233 ② — o número do cartão é o número da aba que ele abre; NÃO É COMPRA e A CAMINHO moram na aba e no grupo; nada some', async () => {
    const p = await abrir()
    const km = (rot: string) => p.$$eval('.kpi', (els, r) => (els.find((e) => e.textContent?.includes(r)) as HTMLElement | undefined)?.innerText ?? '', rot)
    expect(await km('PRONTAS')).toContain(`${await contador(p, 'prontas')} notas`)
    expect(await km('ITEM NOVO')).toContain(`${await contador(p, 'novo')} notas`)
    expect(await km('NÃO É COMPRA')).toBe('')
    expect(await p.$eval('[data-grupo="nao"]', (e) => Number(e.getAttribute('data-n')))).toBe(await contador(p, 'nao'))
    expect(await p.$eval('[data-grupo="caminho"]', (e) => Number(e.getAttribute('data-n')))).toBe(await contador(p, 'caminho'))
    expect(await km('ARQUIVADAS')).toContain(`${await contador(p, 'arquivadas')} notas`)
    expect(await km('RECEBIDAS')).toContain(`${await contador(p, 'recebidas')} entradas`)
    await p.click('[data-aba="recebidas"]')
    expect(await p.$$eval('[data-recebida]', (els) => els.length)).toBe(3) // 2 NF-e + 1 entrada manual: as 3 que o cartão conta
    // v4 · parte 4 (R246 ①) — a entrada manual diz o que é embaixo do nome (o selo "recebida" deu lugar à história)
    expect(await p.$eval('[data-recebida="M1"] [data-selo="manual"]', (e) => e.textContent)).toBe('entrada manual')
    await p.close()
  })

  it('R194 ② — o cabeçalho diz o que a coluna mostra em cada aba (ITENS com número nas duas)', async () => {
    const p = await abrir()
    const th = () => p.$eval('[data-cabecalho]', (e) => [...e.children].map((c) => c.textContent).filter(Boolean))
    expect(await th()).toEqual(['Fornecedor', 'Emissão', 'Itens', 'Valor', 'Espera', 'Boleto', 'Prontidão']) // v4 · R236 ①: a coluna BOLETO
    await p.click('[data-aba="arquivadas"]')
    expect(await th()).toEqual(['Fornecedor', 'Emissão', 'Itens', 'Valor', 'Prazo SEFAZ', 'Manifestação']) // v4 · R246 ②: o motivo é o GRUPO
    expect(await p.$eval('[data-arquivada="A1"] .num.r', (e) => e.textContent)).toBe('3')
    await p.click('[data-aba="recebidas"]')
    expect(await th()).toEqual(['Fornecedor', 'Emissão', 'Itens', 'Valor', 'Hora', 'História']) // v4 · R246 ①: o DIA é o grupo
    expect(await p.$eval('[data-recebida="R1"] .num.r', (e) => e.textContent)).toBe('6')
    await p.close()
  })

  // ⭐ v4 · parte 2 — R232 + R249 ①: o cartão SEFAZ saiu; tudo o que ele dizia mora na PÍLULA do topo e no "ver" dela
  it('R232 + R249 ① — a SEFAZ é a pílula do topo (baixou · rejeitadas); o "ver" traz consultas · recusadas · aguardando · as rejeitadas com o motivo em palavras (código no title); Esc fecha', async () => {
    for (const largura of [1280, 390]) {
      const p = await abrir({ largura })
      expect(!!(await p.$('[data-testid="saude-sefaz"]')), 'o cartão SEFAZ antigo').toBe(false)
      const pil = await p.$eval('[data-testid="pilula-sefaz"]', (e) => (e as HTMLElement).innerText.replace(/\s+/g, ' ').trim())
      expect(pil).toMatch(/^SEFAZ · baixou 23:00/)
      expect(pil).toContain('2 rejeitadas')
      await p.click('[data-testid="pilula-sefaz"]')
      const ver = await p.$eval('[data-testid="sefaz-ver"]', (e) => (e as HTMLElement).innerText.replace(/\s+/g, ' '))
      expect(ver).toContain('21 consultas em 24h')
      expect(ver).toContain('11 recusadas')
      expect(ver).toContain('1 aguardando envio')
      const rej = await p.$$eval('[data-testid="sefaz-ver"] .psr', (els) => els.map((e) => [(e as HTMLElement).innerText.replace(/\s+/g, ' ').trim(), e.getAttribute('title')?.split(' · ')[0]]))
      expect(rej).toEqual([['confirmação fora do prazo 14/12', 'cStat 596'], ['confirmação arquivo recusado 19/11', 'cStat 999']])
      await p.keyboard.press('Escape')
      expect(await p.$eval('[data-testid="sefaz-ver"]', (e) => getComputedStyle(e).display)).toBe('none')
      await p.close()
    }
  })

  it('⛔ A1 (v3.1 fecho) — selo nunca quebra em 2 linhas; com ~1000 px de conteúdo (a barra lateral real) o "ver a compra" vira só a seta, com title', async () => {
    for (const largura of [1280, 1000]) {
      const p = await abrir({ largura })
      await p.click('[data-aba="nao"]')
      const linhas = await p.$$eval('.crow .prn .pill', (els) => els.map((e) => [e.textContent, [...new Set([...e.getClientRects()].map((r) => Math.round(r.top)))].length]).filter(([, n]) => (n as number) > 1))
      expect(linhas, `${largura}px`).toEqual([])
      const vc = await p.$eval('[data-ver-a-compra="ODERICH"]', (e) => ({ txt: (e as HTMLElement).innerText.trim(), title: e.getAttribute('title') }))
      expect(vc.title).toBe('ver a compra')
      // v4 · R236 ① ④: o gesto mora na coluna própria (166 px) — o "ver a compra" cabe com o texto; o selo corta no `.x5`
      const r = await nadaSeCruza(p)
      expect(r, `${largura}px: ${JSON.stringify(r.slice(0, 6))}`).toEqual([])
      await p.close()
    }
  })

  it('A4 — nas abas arquivadas e recebidas o seletor "prontas primeiro" some', async () => {
    const p = await abrir()
    expect(!!(await p.$('[data-testid="ordem"]'))).toBe(true)
    for (const aba of ['arquivadas', 'recebidas']) { await p.click(`[data-aba="${aba}"]`); expect(!!(await p.$('[data-testid="ordem"]')), aba).toBe(false) }
    await p.close()
  })

  it('⛔⛔ C1/C7/C8 (celular 360/390/414, toque) — nada se cruza em nenhuma aba; "arquivar o par" no pé do grupo, largura inteira; sem dica de teclado nem contorno de foco', async () => {
    for (const largura of [360, 390, 414]) {
      const p = await abrir({ largura, toque: true })
      for (const aba of ABAS) {
        await p.click(`[data-aba="${aba}"]`)
        const r = await nadaSeCruza(p)
        expect(r, `${largura}px · ${aba}: ${JSON.stringify(r.slice(0, 6))}`).toEqual([])
      }
      await p.click('[data-aba="nao"]')
      const elo = await p.$eval('[data-arquivar-par="FRIGD"]', (e) => { const r = e.getBoundingClientRect(); const g = e.parentElement!.getBoundingClientRect(); const ultima = [...e.parentElement!.querySelectorAll('.crow')].pop()!.getBoundingClientRect(); return { abaixo: r.top >= ultima.bottom - 1, larga: r.width >= g.width - 20 } })
      expect(elo).toEqual({ abaixo: true, larga: true })
      expect(await p.$$eval('.kbd, .dicas-teclado', (els) => els.filter((e) => e.getBoundingClientRect().width > 0).length)).toBe(0)
      expect(await p.$eval('.crow.foco', (e) => getComputedStyle(e).boxShadow)).toBe('none') // v4: a linha é a `.crow` (R236)
      await p.close()
    }
  }, 300_000)

  it('R189 a busca não pula: filtra 250 ms depois, foco fica no campo, URL sem navegar, a lista não encolhe', async () => {
    const p = await abrir()
    const campo = p.locator('input[aria-label="buscar"]') // v4 · R235 ④: a busca da mesa (fornecedor, CNPJ, chave ou NF)
    // ⚠️ (14/12, v3.1) sem o cartão do par a barra da fila subiu: rola até o campo ficar 60px abaixo do topo (visível —
    // o navegador não rola pra focar) e o y0 se mede DEPOIS do foco; o que a lei proíbe é a tela pular ENQUANTO filtra
    await p.evaluate(() => window.scrollTo(0, Math.round(document.querySelector('input[aria-label="buscar"]')!.getBoundingClientRect().top + window.scrollY - 60)))
    const h0 = await p.$eval('[data-testid="lista-da-fila"]', (e) => e.getBoundingClientRect().height)
    await campo.focus()
    const y0 = await p.evaluate(() => Math.round(window.scrollY))
    expect(y0).toBeGreaterThan(0)
    await campo.pressSequentially('oesa', { delay: 40 })
    expect(await ids(p)).toHaveLength(23) // ainda não filtrou (a pausa é depois da ÚLTIMA tecla)
    await p.waitForTimeout(400)
    expect(await ids(p)).toEqual(['OESA1', 'OESA2', 'OESA3', 'OESA4', 'OESA5'])
    expect(await p.evaluate(() => document.activeElement?.getAttribute('aria-label'))).toBe('buscar')
    expect(await p.evaluate(() => Math.round(window.scrollY))).toBe(y0)
    expect(await p.$eval('[data-testid="lista-da-fila"]', (e) => e.getBoundingClientRect().height)).toBeGreaterThanOrEqual(h0 - 1)
    expect(await p.evaluate(() => new URL(window.location.href).searchParams.get('q'))).toBe('oesa')
    expect(await p.evaluate(() => (window as unknown as { __nav: unknown[] }).__nav.length)).toBe(0)
    await p.close()
  })

  it('R186 ② teclado: J desce o foco (visível), K sobe', async () => {
    const p = await abrir()
    await p.keyboard.press('j'); await p.keyboard.press('j')
    expect(await p.$eval('.crow.foco', (e) => e.getAttribute('data-linha'))).toBe((await ids(p))[2]) // v4: a linha é a `.crow`
    await p.keyboard.press('k')
    expect(await p.$eval('.crow.foco', (e) => e.getAttribute('data-linha'))).toBe((await ids(p))[1])
    await p.close()
  })

  it('R188 a pele: sem rolagem horizontal a 1280px · nenhum peso acima de 700 · tokens nos DOIS temas', async () => {
    const claro = await abrir()
    expect(await claro.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1280)
    const pesos = await claro.evaluate(() => [...document.querySelectorAll('[data-tela="recebimentos"] *')].map((e) => Number(getComputedStyle(e).fontWeight)))
    expect(Math.max(...pesos)).toBeLessThanOrEqual(700)
    const fundoClaro = await claro.$eval('[data-testid="fila"]', (e) => getComputedStyle(e).backgroundColor)
    if (process.env.RECEBIMENTOS_PNG_DIR) await claro.screenshot({ path: join(process.env.RECEBIMENTOS_PNG_DIR, 'fila-claro.png'), fullPage: true })
    await claro.close()
    const escuro = await abrir({ dark: true })
    const fundoEscuro = await escuro.$eval('[data-testid="fila"]', (e) => getComputedStyle(e).backgroundColor)
    expect(fundoClaro).toBe('rgb(255, 255, 255)') // --sf claro da lei
    expect(fundoEscuro).toBe('rgb(20, 24, 39)') // --sf escuro da lei (#141827)
    if (process.env.RECEBIMENTOS_PNG_DIR) await escuro.screenshot({ path: join(process.env.RECEBIMENTOS_PNG_DIR, 'fila-escuro.png'), fullPage: true })
    await escuro.close()
  })

  it('Parte 7.1 — RECEBIDAS é a MESMA lista densa (busca por fornecedor, chave ou NF) e ARQUIVADAS mostra a hora real da manifestação', async () => {
    const p = await abrir()
    await p.click('[data-aba="recebidas"]')
    expect(await p.$$eval('[data-recebida]', (els) => els.length)).toBe(3)
    expect(await p.$eval('[data-recebida="R1"] a', (e) => e.getAttribute('href'))).toBe('/empresas/emp-rcb/estoque/recibos/c1')
    if (process.env.RECEBIMENTOS_PNG_DIR) await p.screenshot({ path: join(process.env.RECEBIMENTOS_PNG_DIR, 'recebidas-claro.png'), fullPage: false })
    await p.click('[data-aba="arquivadas"]')
    expect(await p.$eval('[data-arquivada="A3"]', (e) => e.textContent)).toContain('operação não realizada · sai às 00:15')
    expect(await p.$eval('[data-arquivada="A1"]', (e) => e.textContent)).toContain('venceu há 14d') // v4 · R246 ②: "venceu há Nd", em cinza
    if (process.env.RECEBIMENTOS_PNG_DIR) await p.screenshot({ path: join(process.env.RECEBIMENTOS_PNG_DIR, 'arquivadas-claro.png'), fullPage: false })
    await p.close()
  })

  // 📸 v3.1 — as fotos pro pente do dono (só com RECEBIMENTOS_PNG_DIR): 1280 e 390, claro e escuro
  const VARIANTES = [...[1280, 390].flatMap((largura) => [false, true].map((dark) => ({ largura, dark, sufixo: `${largura}-${dark ? 'escuro' : 'claro'}` }))), { largura: 360, dark: false, sufixo: '360-claro' }]

  it.skipIf(!process.env.RECEBIMENTOS_PNG_DIR)('📸 fotos da fila v3.1', async () => {
    const dir = process.env.RECEBIMENTOS_PNG_DIR!
    for (const v of VARIANTES) {
      const p = await abrir({ largura: v.largura, dark: v.dark, toque: v.largura < 640 })
      await p.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
      await p.screenshot({ path: join(dir, `fila-fim-${v.sufixo}.png`), fullPage: true })
      for (const aba of ['nao', 'arquivadas', 'recebidas'] as const) {
        await p.click(`[data-aba="${aba}"]`)
        await p.waitForTimeout(150)
        await p.screenshot({ path: join(dir, `fila-${aba === 'nao' ? 'nao-e-compra' : aba}-${v.sufixo}.png`), fullPage: true })
      }
      await p.close()
    }
  }, 300_000)
})
