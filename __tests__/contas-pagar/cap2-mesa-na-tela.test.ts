/**
 * ⭐⭐⭐ CONTAS A PAGAR v2 — A MESA NA TELA (lei `docs/cap-referencia-v2.html`, R196–R204, 16/12/2026).
 *
 * A prova pergunta pra TELA, não pra lib: a PÁGINA REAL num Chromium, servida pelas ROTAS REAIS contra uma empresa de
 * teste (`_mesa-de-teste.ts`), relógio fixo na terça 15/12/2026. Os fatos são os dos pinos da lei:
 * Σ do herói = 3 cartões · radar fecha com os cartões · semana seg→dom · barra proporcional · no máximo 1 pílula por
 * linha e só nas pagas · zero aviso na linha · nota 1× · valor rose só na vencida · conta aberta com os 5 gestos por
 * extenso · barra de seleção com os 6 gestos e a régua · menu com 8 itens na ordem · varrer nos 3 estados · nenhum
 * data-dda desenhado — em 1440×900 e 390×844, claro e escuro, e sem estouro em 1280 e 1100.
 */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest'

const sessao = vi.hoisted(() => ({ userId: '' }))
vi.mock('@/lib/auth', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  getAuthUser: async () => (sessao.userId ? { sub: sessao.userId, email: 'mesa-v2@teste.local', name: 'dono', role: 'OWNER' } : null),
}))

import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium, type Browser, type Page } from 'playwright'
import { empacotarPagina, compilarCssDoApp } from '../_harness/pagina-no-chromium'
import { AGORA, semearMesa, limparMesa, servirMesa, type Mesa } from './_mesa-de-teste'

let mesa: Mesa
let dir = ''
let js = ''
let css = ''
let browser: Browser

const num = (s: string) => Number(s.replace(/[^\d,-]/g, '').replace(/\./g, '').replace(',', '.'))
const cent = (n: number) => Math.round(n * 100)

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(AGORA)
  mesa = await semearMesa()
  dir = mkdtempSync(join(tmpdir(), 'cap2-mesa-'))
  ;[js, css] = await Promise.all([empacotarPagina(dir, 'contas-a-pagar'), compilarCssDoApp()])
  browser = await chromium.launch()
}, 180_000)
afterAll(async () => {
  await browser?.close()
  if (dir) rmSync(dir, { recursive: true, force: true })
  await limparMesa()
  vi.useRealTimers()
})

async function abrir(o: { largura?: number; altura?: number; dark?: boolean; quem?: 'dono' | 'so_ve'; toque?: boolean; escreveNoVarrer?: boolean; url?: string; posts?: Array<{ path: string; body: unknown }> } = {}): Promise<{ page: Page; erros: string[] }> {
  const page = await browser.newPage({ viewport: { width: o.largura ?? 1440, height: o.altura ?? 900 }, reducedMotion: 'reduce', ...(o.toque ? { hasTouch: true, isMobile: true } : {}) })
  const erros: string[] = []
  page.on('pageerror', (e) => erros.push(String(e)))
  await page.clock.setFixedTime(AGORA)
  const quem = o.quem === 'so_ve' ? mesa.so_ve : mesa.dono
  await servirMesa(page, js, css, () => { sessao.userId = quem }, undefined, { dark: o.dark, escreveNoVarrer: o.escreveNoVarrer, posts: o.posts })
  await page.goto(`http://tela.test/contas-a-pagar${o.url ?? `?empresaId=${mesa.empresa}`}`)
  await page.waitForSelector('[data-grupo="PAGA"] [data-linha-da-lei]', { timeout: 30_000 })
  // no celular a zona dos meios nasce RECOLHIDA (REGRA 12): espera existir, não estar visível
  await page.waitForSelector('[data-zona="meio"] [data-caixa-do-meio="sem"]', { timeout: 30_000, state: 'attached' })
  return { page, erros }
}
const texto = (p: Page, sel: string) => p.locator(sel).first().innerText()

describe('R197 ② · R153 · R160 ① — os números do topo e do painel fecham (os fatos dos pinos)', () => {
  it('P1 — EM ABERTO = vencidas + hoje + a vencer, ao centavo, e a barra de 3 segmentos é proporcional', async () => {
    const { page, erros } = await abrir()
    const v = async (card: string) => num(await texto(page, `[data-card="${card}"] [data-valor-do-hero]`))
    const n = async (card: string) => num((await texto(page, `[data-card="${card}"] .km`)).split(' ')[0]!)
    const [ea, ve, ho, av] = [await v('EM ABERTO'), await v('VENCIDAS'), await v('VENCE HOJE'), await v('A VENCER')]
    expect(cent(ea)).toBe(cent(ve) + cent(ho) + cent(av))
    expect(await n('EM ABERTO')).toBe((await n('VENCIDAS')) + (await n('VENCE HOJE')) + (await n('A VENCER')))
    // os números da fixture (2 vencidas · 2 hoje · 5 a vencer)
    expect([cent(ve), cent(ho), cent(av)]).toEqual([cent(207 + 83.78), cent(5975.71 + 463.95), cent(3867.89 + 1024 + 2000 + 177 + 624)])
    const segs = await page.$$eval('[data-barra-em-aberto] i', (els) => els.map((e) => parseFloat((e as HTMLElement).style.width)))
    expect(segs.map((x) => Math.round(x * 10))).toEqual([ve, ho, av].map((x) => Math.round((x / ea) * 1000)))
    expect(await page.locator('[data-soma-nao-fecha]').count(), 'a trava do Σ acendeu sem defeito').toBe(0)
    expect(erros).toEqual([])
    await page.close()
  }, 60_000)

  it('P2 — o radar fecha com os cartões: vencidas + 14 dias + além = EM ABERTO; o dia de hoje é o card VENCE HOJE; régua única', async () => {
    const { page } = await abrir()
    const cols = await page.$$eval('[data-zona="dia"] [data-dia]', (els) => els.map((e) => ({ dia: e.getAttribute('data-dia')!, v: Number(e.getAttribute('data-v')), n: Number(e.getAttribute('data-n')), h: Number(e.getAttribute('data-h') ?? -1), hoje: e.hasAttribute('data-hoje') })))
    const soma = cols.reduce((s, c) => s + cent(c.v), 0)
    const n = cols.reduce((s, c) => s + c.n, 0)
    expect(soma).toBe(cent(num(await texto(page, '[data-card="EM ABERTO"] [data-valor-do-hero]'))))
    expect(n).toBe(num((await texto(page, '[data-card="EM ABERTO"] .km')).split(' ')[0]!))
    const hoje = cols.find((c) => c.hoje)!
    expect(hoje.dia).toBe('2026-12-15')
    expect(cent(hoje.v)).toBe(cent(num(await texto(page, '[data-card="VENCE HOJE"] [data-valor-do-hero]'))))
    expect(cols[0]!.dia, 'a coluna das vencidas abre a régua').toBe('vencidas')
    // ⭐ R153 ④⑤ — régua única: o maior valor é o teto (128 px); valor maior nunca fica mais baixo; R$ 0 sem barra
    const naRegua = cols.filter((c) => c.dia !== 'alem')
    const teto = Math.max(...naRegua.map((c) => c.v))
    for (const c of naRegua) {
      if (c.v === 0) expect(c.h, `${c.dia} R$ 0 tem barra`).toBe(0)
      else expect(c.h).toBe(Math.max(3, Math.round((128 * c.v) / teto)))
    }
    await page.close()
  }, 60_000)

  it('P3 — a semana é do CALENDÁRIO (seg → dom), a de hoje vem marcada e a soma das caixas = EM ABERTO; a barra é proporcional', async () => {
    const { page } = await abrir()
    const linhas = await page.$$eval('[data-zona="semana"] [data-caixa]', (els) => els.map((e) => ({
      id: e.getAttribute('data-caixa')!, n: e.querySelector('.n')!.textContent!, c: Number(e.querySelector('.c')!.textContent), m: e.querySelector('.m')!.textContent!,
      w: parseFloat((e.querySelector('.mbar i') as HTMLElement).style.width), on: e.classList.contains('on'),
    })))
    expect(linhas.map((l) => l.n)).toEqual(['ter 01 – dom 06', 'seg 07 – dom 13', 'seg 14 – dom 20 · hoje', 'seg 21 – dom 27', 'seg 28 – qui 31', 'janeiro →'])
    expect(linhas.find((l) => l.on)?.id).toBe(linhas[2]!.id)
    expect(linhas.reduce((s, l) => s + cent(num(l.m)), 0)).toBe(cent(num(await texto(page, '[data-card="EM ABERTO"] [data-valor-do-hero]'))))
    const max = Math.max(...linhas.map((l) => num(l.m)))
    for (const l of linhas) expect(Math.round(l.w)).toBe(Math.round((num(l.m) / max) * 100))
    await page.close()
  }, 60_000)

  it('R159 — como vamos pagar fecha com o EM ABERTO e o fato do caixa é dinheiro', async () => {
    const { page } = await abrir()
    const meios = await page.$$eval('[data-zona="meio"] [data-caixa-do-meio]', (els) => els.map((e) => ({ id: e.getAttribute('data-caixa-do-meio')!, c: Number(e.querySelector('.c')!.textContent), m: e.querySelector('.m')!.textContent! })))
    expect(meios.map((m) => m.id)).toEqual(['sem', 'boleto', 'pix', 'dinheiro', 'cartao'])
    expect(meios.reduce((s, m) => s + cent(num(m.m)), 0)).toBe(cent(num(await texto(page, '[data-card="EM ABERTO"] [data-valor-do-hero]'))))
    expect(await texto(page, '[data-pagas-no-caixa]')).toContain('no caixa em dez · 1 · 511,00')
    await page.close()
  }, 60_000)
})

describe('R198 — a linha calma', () => {
  it('no máximo 1 pílula por linha e só nas pagas · zero aviso · nota 1× · valor rose só na vencida · cabeçalho VENCE', async () => {
    const { page } = await abrir()
    const linhas = await page.$$eval('[data-linha-da-lei]', (els) => els.map((e) => {
      const valor = e.querySelector('[data-valor-da-linha]') as HTMLElement
      return {
        estado: e.getAttribute('data-estado')!, pilulas: e.querySelectorAll('.pill').length, txt: (e as HTMLElement).innerText,
        nf: ((e as HTMLElement).innerText.match(/NF \d+/g) ?? []).length, cor: getComputedStyle(valor).color,
      }
    }))
    expect(linhas.length).toBe(12)
    const rose = getRose(await page.evaluate(() => getComputedStyle(document.querySelector('[data-tela="contas-a-pagar"]')!).getPropertyValue('--rcb-ros').trim()))
    for (const l of linhas) {
      expect(l.pilulas, `${l.estado}: pílula fora da lei`).toBe(l.estado === 'PAGA' ? 1 : 0)
      expect(l.txt, 'aviso na linha (R196 ③)').not.toMatch(/⚠|meio ⌄|dar nome|sem banco|aberta\b/)
      expect(l.nf, 'a nota aparece 1× na linha').toBeLessThanOrEqual(1)
      expect(l.txt, 'o valor perdeu o sinal (R198 ③)').not.toMatch(/− \d/)
      if (l.estado === 'VENCIDA') expect(l.cor).toBe(rose)
      else expect(l.cor).not.toBe(rose)
    }
    const cab = await page.$$eval('[data-cabecalho-da-lei] [data-ordenar]', (els) => els.map((e) => e.textContent!.trim()))
    expect(cab).toEqual(['Favorecido', 'Vence', 'Pagamento', 'Categoria', 'Conta de saída', 'Valor'])
    // R198 ② — a caixa de marcar à ESQUERDA (antes do favorecido)
    const ordem = await page.$eval('[data-linha-da-lei]', (e) => [...e.children].map((c) => (c as HTMLElement).dataset.inv ?? c.className))
    expect(ordem[0]).toBe('D-ck')
    // ⛔ R200 ⑧ — DDA desligado: nada dele se desenha
    expect(await page.locator('[data-dda]').count()).toBe(0)
    expect(await page.locator('body').innerText()).not.toMatch(/boletos novos|DDA/i)
    await page.close()
  }, 60_000)

  it('R199 — a conta aberta: NOTA · RASTRO e os 5 gestos por extenso (editar · efetivar · agendar · duplicar · excluir)', async () => {
    const { page } = await abrir()
    await page.click(`[data-linha-da-lei="${mesa.contas.hoje1}"] .who`)
    const det = page.locator(`[data-acordeao="${mesa.contas.hoje1}"]`)
    await det.waitFor()
    expect(await det.locator('.kl').allInnerTexts()).toEqual(['NOTA', 'RASTRO'])
    expect(await det.locator('.dacts .tb2').allInnerTexts()).toEqual(['editar', 'efetivar com banco', 'agendar repetição', 'duplicar', 'excluir'])
    await page.locator(`[data-acordeao="${mesa.contas.hoje1}"] [data-historia] .rt`).first().waitFor()
    expect(await page.locator(`[data-linha-da-lei="${mesa.contas.hoje1}"] [data-inv="D-paga"]`).innerText()).toContain('paga')
    await page.close()
  }, 60_000)
})

describe('R204 — os três estados da mesa', () => {
  it('① a barra de seleção: quantas · quanto · a régua do caixa · os 6 gestos (marcar o grupo VENCE HOJE)', async () => {
    const { page } = await abrir()
    await page.click('[data-marcar-grupo="VENCE_HOJE"]')
    const lote = page.locator('[data-testid="bulk-actions-bar"]')
    await lote.waitFor()
    await expect.poll(() => lote.locator('.lt').innerText()).toBe('2 contas · R$ 6.439,66')
    expect(await page.locator('[data-tela="contas-a-pagar"]').getAttribute('class')).toContain('com-lote')
    expect((await lote.locator('[data-testid="regua-do-caixa"]').textContent())!.replace(/\s+/g, ' ')).toMatch(/saldo hoje (− )?[\d.]+,\d{2}\s*pagando fica (− )?[\d.]+,\d{2}|a apurar/)
    expect(await lote.locator('button').evaluateAll((bs) => bs.map((b) => b.getAttribute('data-testid'))))
      .toEqual(['bulk-mark-paid', 'bulk-declarar-conta', 'bulk-mudar-categoria', 'bulk-exportar', 'bulk-delete', 'bulk-clear'])
    // a linha marcada ganha a lavagem índigo
    expect(await page.locator(`[data-linha-da-lei="${mesa.contas.hoje1}"]`).getAttribute('class')).toContain('marcada')
    await page.close()
  }, 60_000)

  it('② o menu ⋯: os 8 itens na ordem, ícone de traço, zero emoji, EXCLUIR separado; na paga troca por "marcar como não paga"', async () => {
    const { page } = await abrir()
    await page.click(`[data-testid="row-actions-${mesa.contas.venc2}"]`)
    const menu = page.locator(`[data-testid="menu-da-conta-${mesa.contas.venc2}"]`)
    await menu.waitFor()
    expect(await menu.locator('.mi').allInnerTexts()).toEqual(['editar', 'marcar como paga', 'procurar no extrato', 'efetivar com banco', 'histórico da conta', 'agendar repetição', 'duplicar', 'excluir'])
    expect(await menu.locator('.mi svg').count()).toBe(8)
    expect(await menu.locator('hr').count()).toBe(1)
    expect(await menu.locator('.mi.dng').innerText()).toBe('excluir')
    expect(await menu.innerText()).not.toMatch(/\p{Extended_Pictographic}/u)
    await page.keyboard.press('Escape')
    await page.click(`[data-testid="row-actions-${mesa.contas.paga1}"]`)
    const pagaMenu = await page.locator(`[data-testid="menu-da-conta-${mesa.contas.paga1}"] .mi`).allInnerTexts()
    expect(pagaMenu).toContain('marcar como não paga')
    expect(pagaMenu).not.toContain('marcar como paga')
    expect(pagaMenu).not.toContain('efetivar com banco')
    await page.close()
  }, 60_000)

  it('③ o varrer: abre DENTRO da mesa, a pílula some, os 3 estados (sugestão · livre · feita) e o contador vivo', async () => {
    const posts: Array<{ path: string; body: unknown }> = []
    const { page } = await abrir({ escreveNoVarrer: true, posts })
    const pilula = page.locator('[data-banner-sem-categoria]')
    const rotulo = (await pilula.textContent())!.replace(/\s+/g, ' ').trim()
    expect(rotulo).toMatch(/^\d+ sem categoria · [\d.]+,\d{2} · varrer$/)
    const antes = num(rotulo.split(' ')[0]!)
    await pilula.click()
    const v = page.locator('[data-painel-varrer]')
    await v.waitFor()
    expect(await page.locator('[data-banner-sem-categoria]').count(), 'a pílula-porta some com o varrer aberto').toBe(0)
    expect(await page.$eval('[data-painel-varrer]', (e) => !!e.closest('#lista-da-lei')), 'o varrer mora DENTRO da mesa').toBe(true)
    await v.locator('[data-varrer="sug"]').first().waitFor()
    expect(await v.locator('[data-varrer="livre"]').count()).toBeGreaterThan(0)
    expect(await v.locator('[data-foco="nome"] .n').innerText()).toBe(String(antes))
    // o 1º gesto: aceitar a sugestão → a linha vira FEITA com os 3 gestos de depois; o contador cai 1
    await v.locator('[data-varrer="sug"] [data-testid="sugestao"]').first().click()
    await v.locator('[data-varrer="feita"]').first().waitFor()
    const feita = v.locator('[data-varrer="feita"]').first()
    expect(await feita.locator('[data-testid="lembrar-regra"]').count()).toBe(1)
    expect(await feita.locator('[data-testid="desfazer-varrer"]').count()).toBe(1)
    await expect.poll(() => v.locator('[data-foco="nome"] .n').innerText()).toBe(String(antes - 1))
    expect(posts.some((p) => /varrer$/.test(p.path) && (p.body as { acao?: string }).acao === 'dar')).toBe(true)
    // desfaz (o banco de teste volta como estava)
    await feita.locator('[data-testid="desfazer-varrer"]').click()
    await expect.poll(() => v.locator('[data-foco="nome"] .n').innerText()).toBe(String(antes))
    // ⛔ sem caixa âmbar: o varrer é a pele da família (fundo sf2)
    expect(await v.evaluate((e) => getComputedStyle(e).backgroundColor)).toBe(await page.evaluate(() => {
      const d = document.createElement('div'); d.style.background = 'var(--rcb-sf2)'; document.querySelector('[data-tela="contas-a-pagar"]')!.appendChild(d)
      const c = getComputedStyle(d).backgroundColor; d.remove(); return c
    }))
    await page.close()
  }, 90_000)
})

describe('R203 — celular, URL, papel e miudezas', () => {
  for (const [w, h] of [[1440, 900], [390, 844]] as const) {
    for (const dark of [false, true]) {
      it(`REGRA 12 — ${w}×${h} ${dark ? 'escuro' : 'claro'}: a mesma tela, sem estouro, cada gesto 1× por linha, nada depende de hover`, async () => {
        const { page, erros } = await abrir({ largura: w, altura: h, dark, toque: w < 1000 })
        expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), 'a página estoura na horizontal').toBeLessThanOrEqual(0)
        const porLinha = await page.$$eval('[data-linha-da-lei]', (els) => els.map((e) => ({
          menu: e.querySelectorAll('[data-inv="D-menu"]').length, ck: e.querySelectorAll('[data-inv="D-ck"]').length,
          menuVisivel: !!(e.querySelector('[data-inv="D-menu"]') as HTMLElement)?.offsetParent,
        })))
        for (const l of porLinha) { expect(l.menu).toBe(1); expect(l.ck).toBe(1); expect(l.menuVisivel, 'o ⋯ depende de hover').toBe(true) }
        // os mesmos objetos: herói + 4 cartões, o painel de 3 zonas, a mesa, embaixo
        expect(await page.locator('[data-card]').count()).toBe(5)
        expect(await page.locator('[data-zona]').count()).toBe(3)
        expect(await page.locator('#lista-da-lei').count()).toBe(1)
        if (dark) {
          const fundo = await page.$eval('[data-tela="contas-a-pagar"] .mesa', (e) => getComputedStyle(e).backgroundColor)
          expect(fundo, 'o escuro não trocou o cartão (tokens)').not.toBe('rgb(255, 255, 255)')
        }
        expect(erros).toEqual([])
        await page.close()
      }, 60_000)
    }
  }

  for (const w of [1280, 1100]) {
    it(`sem estouro em ${w}`, async () => {
      const { page } = await abrir({ largura: w })
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
      await page.close()
    }, 60_000)
  }

  it('② a URL GRAVA aba e meio (F5 não perde) e o mês fora do corrente', async () => {
    const { page } = await abrir()
    await page.click('[data-aba="VENCIDA"]')
    await page.click('[data-zona="meio"] [data-caixa-do-meio="pix"]')
    await expect.poll(() => page.evaluate(() => location.search)).toContain('escopo=VENCIDA')
    await expect.poll(() => page.evaluate(() => location.search)).toContain('meio=pix')
    await page.click('[data-mes-anterior]')
    await expect.poll(() => page.evaluate(() => location.search)).toContain('mes=2026-11')
    await page.reload()
    await page.waitForSelector('[data-abas] [aria-selected="true"]')
    expect(await page.getAttribute('[data-abas] [aria-selected="true"]', 'data-aba')).toBe('VENCIDA')
    expect(await page.getAttribute('[data-caixa-do-meio="pix"]', 'aria-pressed')).toBe('true')
    expect(await page.getAttribute('[data-mes]', 'data-mes')).toBe('2026-11')
    await page.close()
  }, 60_000)

  it('⑦ quem só pode ver não enxerga botão de escrita', async () => {
    const { page } = await abrir({ quem: 'so_ve' })
    await page.waitForTimeout(300)
    for (const sel of ['[data-testid="nova-conta-menu"]', '[aria-label="Importar Excel"]', '[data-testid^="row-meio-"]', '[data-dar-nome]']) {
      expect(await page.locator(sel).count(), sel).toBe(0)
    }
    await page.click(`[data-testid="row-actions-${mesa.contas.venc1}"]`)
    const itens = await page.locator(`[data-testid="menu-da-conta-${mesa.contas.venc1}"] .mi`).allInnerTexts()
    expect(itens).toEqual(['procurar no extrato', 'histórico da conta'])
    await page.keyboard.press('Escape')
    await page.click('[data-marcar-grupo="VENCIDA"]')
    await page.locator('[data-testid="bulk-actions-bar"]').waitFor()
    expect(await page.locator('[data-testid="bulk-actions-bar"] button').evaluateAll((bs) => bs.map((b) => b.getAttribute('data-testid')))).toEqual(['bulk-exportar', 'bulk-clear'])
    await page.close()
  }, 60_000)

  it('⑧ o CSV da seleção leva TODAS as marcadas (pelo servidor, no corpo)', async () => {
    const posts: Array<{ path: string; body: unknown }> = []
    const { page } = await abrir({ posts })
    await page.click('[data-selecionar-todas-do-filtro]')
    await page.locator('[data-testid="bulk-actions-bar"]').waitFor()
    await page.click('[data-testid="bulk-exportar"]')
    await expect.poll(() => posts.filter((p) => p.path.endsWith('/contas-pagar/export')).length).toBe(1)
    const ids = (posts.find((p) => p.path.endsWith('/contas-pagar/export'))!.body as { transactionIds: string[] }).transactionIds
    expect(new Set(ids)).toEqual(new Set(Object.entries(mesa.contas).filter(([k]) => k !== 'daOutra').map(([, v]) => v))) // as contas DESTA empresa
    await page.close()
  }, 60_000)

  it('③ o teclado: J/K anda, X marca, / vai pra busca', async () => {
    const { page } = await abrir()
    await page.keyboard.press('j')
    const primeiro = await page.$eval('[data-linha-da-lei]', (e) => e.getAttribute('data-linha-da-lei'))
    await expect.poll(() => page.locator(`[data-linha-da-lei="${primeiro}"]`).getAttribute('class')).toContain('foco')
    await page.keyboard.press('j')
    const segundo = await page.$$eval('[data-linha-da-lei]', (es) => es[1]!.getAttribute('data-linha-da-lei'))
    await expect.poll(() => page.locator(`[data-linha-da-lei="${segundo}"]`).getAttribute('class')).toContain('foco')
    await page.keyboard.press('x')
    await page.locator('[data-testid="bulk-actions-bar"]').waitFor()
    expect(await page.locator('[data-testid="bulk-actions-bar"] .lt').innerText()).toMatch(/^1 conta ·/)
    await page.keyboard.press('k')
    await expect.poll(() => page.locator(`[data-linha-da-lei="${primeiro}"]`).getAttribute('class')).toContain('foco')
    await page.keyboard.press('/')
    expect(await page.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.testid)).toBe('filter-q')
    await page.close()
  }, 60_000)
})

describe('R204 ④ — os diálogos só trocam de PELE (layout e campos 1:1)', () => {
  it('editar · marcar como paga · efetivar · excluir: abrem pela linha e vestem a pele da família', async () => {
    const { page } = await abrir()
    const casos: Array<[string, string]> = [['row-action-edit', 'edit-save'], ['row-action-mark-paid', 'mark-paid-confirm'], ['row-action-efetivar', ''], ['row-action-delete', '']]
    for (const [gesto, confirma] of casos) {
      await page.click(`[data-testid="row-actions-${mesa.contas.venc1}"]`)
      await page.click(`[data-testid="${gesto}"]`)
      const d = page.locator('[role="dialog"][data-pele-dialogo], [role="alertdialog"][data-pele-dialogo]')
      await d.waitFor()
      expect(await d.getAttribute('data-tela')).toBe('contas-a-pagar')
      const classes = await d.locator('button.btn').evaluateAll((bs) => bs.map((b) => b.className))
      expect(classes.some((c) => /\bbtn ghost\b/.test(c)), `${gesto}: o cancelar da família`).toBe(true)
      expect(classes.some((c) => /\bbtn (pri|go|ros)\b/.test(c)), `${gesto}: o confirmar da família`).toBe(true)
      if (confirma) expect(await d.locator(`[data-testid="${confirma}"]`).getAttribute('class')).toMatch(/\bbtn (pri|go)\b/)
      const campo = d.locator('input:not([type=file])').first()
      if (await campo.count()) expect(await campo.evaluate((e) => getComputedStyle(e).borderTopLeftRadius)).toBe('9px')
      await page.keyboard.press('Escape')
      await d.waitFor({ state: 'detached' })
    }
    await page.close()
  }, 90_000)
})

describe('R203 ⑥ — a tela OBEDECE o seletor global de empresa', () => {
  it('trocou no seletor (o contexto, sem trocar a URL) → a mesa vira a da outra empresa, a seleção zera e a URL acompanha', async () => {
    const dir6 = mkdtempSync(join(tmpdir(), 'cap2-seletor-'))
    const js6 = await empacotarPagina(dir6, 'contas-a-pagar', { seletorDeTeste: true })
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
    const chamadas: URL[] = []
    await page.clock.setFixedTime(AGORA)
    await servirMesa(page, js6, css, () => { sessao.userId = mesa.dono }, chamadas)
    await page.goto(`http://tela.test/contas-a-pagar?empresaId=${mesa.empresa}`)
    await page.waitForSelector(`[data-linha-da-lei="${mesa.contas.venc1}"]`, { timeout: 30_000 })
    await page.click(`[data-selecionar="${mesa.contas.venc1}"]`)
    await page.locator('[data-testid="bulk-actions-bar"]').waitFor()
    const antes = chamadas.length
    await page.evaluate((id) => { (window as unknown as { __trocarPara: string }).__trocarPara = id }, mesa.outra)
    await page.click('#trocar-empresa')
    await page.waitForSelector(`[data-linha-da-lei="${mesa.contas.daOutra}"]`, { timeout: 30_000 })
    expect(await page.locator(`[data-linha-da-lei="${mesa.contas.venc1}"]`).count(), 'a mesa ficou na empresa velha').toBe(0)
    expect(await page.locator('[data-testid="bulk-actions-bar"]').count(), 'a seleção não zerou').toBe(0)
    const depois = chamadas.slice(antes).filter((u) => u.pathname === '/api/contas-a-pagar')
    expect(depois.length).toBeGreaterThan(0)
    expect(new Set(depois.map((u) => u.searchParams.get('empresaId')))).toEqual(new Set([mesa.outra]))
    await expect.poll(() => page.evaluate(() => new URLSearchParams(location.search).get('empresaId'))).toBe(mesa.outra)
    await page.close()
    rmSync(dir6, { recursive: true, force: true })
  }, 90_000)
})

/** a cor computada do token rose (o navegador devolve rgb) */
function getRose(hex: string): string {
  const h = hex.replace('#', '')
  return `rgb(${parseInt(h.slice(0, 2), 16)}, ${parseInt(h.slice(2, 4), 16)}, ${parseInt(h.slice(4, 6), 16)})`
}
