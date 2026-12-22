/**
 * ⭐⭐ SPRINT "CONSERTO ÚNICO" (22/12/2026) — PARTE B: a diferença acima do teto ganha porta (decisão 3 do dono).
 * Lei: `docs/mesa-emenda-referencia-v4.html` § EMENDA 22/12 (os pinos B2/B2-ok/B3 são lidos do arquivo).
 * O caso real: I., saída 475,38 × conta 417,00 (venceu 15/12, paga 19/12) — 58,38 = 14,0% da conta, acima do teto
 * de 47,54. Antes: a frase "…acima do teto de segurança — ou falta uma nota, ou é baixa parcial, ou não é isso" e
 * nenhuma porta. A LINHA DA MESA REAL num Chromium (o clique na pill, o OK que acende, o corpo do gesto).
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { mkdtempSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium, type Browser, type Page } from 'playwright'
import { empacotarComponente, compilarCssDoApp } from '../_harness/pagina-no-chromium'
import { quasePalpitesPorNome } from '@/lib/conciliacao/quase-palpite'
import { avaliarDiferenca } from '@/lib/conciliacao/regua-da-diferenca'
import { portaDaDiferenca } from '@/lib/conciliacao/diferenca-financeira'
import type { ContaAberta } from '@/lib/conciliacao/mesa-extras'

const LEI = readFileSync(join(process.cwd(), 'docs/mesa-emenda-referencia-v4.html'), 'utf8')
const pino = (nome: string) => LEI.match(new RegExp(`${nome}: "([^"]+)"`))?.[1]
let dir = '', css = '', js = ''
let browser: Browser

const conta = (valor: number, vencimento: string): ContaAberta => ({ id: 'ialf', tipo: 'PAGAR', descricao: 'IALF MANUTENCAO', fornecedor: 'IALF MANUTENCAO', valor, vencimento, origem: 'MANUAL', categoria: 'Manutenção Equipamentos', categoriaId: 'manut' })
const linha = (valor: number, data: string) => ({ id: 'l1', tipo: 'DEBIT', valor, data, descricao: 'IALF MANUTENCAO - Pagamento', conta: 'stone', sentido: 'SAIDA', estacao: 'CAIXA', palpite: null, categoriaDaConta: null, caso: null })

async function abrirCasamento(valorLinha: number, valorConta: number) {
  const c = conta(valorConta, '2026-12-15')
  const l = linha(valorLinha, '2026-12-19')
  const quase = { l1: quasePalpitesPorNome({ descricao: l.descricao, valor: valorLinha, data: l.data, sentido: 'SAIDA' }, [c]) }
  const page: Page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const erros: string[] = []
  page.on('pageerror', (e) => erros.push(String(e)))
  await page.addInitScript(`
    window.__exec = [];
    window.__props = {
      l: ${JSON.stringify(l)},
      apoio: { empresaId: 'e1', categorias: [{ id: 'manut', name: 'Manutenção Equipamentos', type: 'EXPENSE', dreGroup: 'DESPESAS_OPERACIONAIS' }],
        frequentes: { EXPENSE: ['manut'], INCOME: [] }, abertas: [${JSON.stringify(c)}], cartoes: [], contratos: [], investimentos: [],
        linhasPorId: new Map([['l1', ${JSON.stringify(l)}]]), quase: ${JSON.stringify(quase)} },
      par: null, desconhecido: false, ativa: true, ocupado: false, erro: null, pedeCategoria: false,
      onExecutar: (g) => window.__exec.push(g), onFocar: () => {}, trocaPedida: null, quasePedido: { n: 1, seq: 1 },
    };`)
  await page.route('**/*', async (route) => {
    const u = new URL(route.request().url())
    if (u.pathname === '/') return route.fulfill({ contentType: 'text/html', body: `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="/app.css"></head><body><div id="r"></div><script src="/c.js"></script></body></html>` })
    if (u.pathname === '/c.js') return route.fulfill({ contentType: 'application/javascript; charset=utf-8', body: js })
    if (u.pathname === '/app.css') return route.fulfill({ contentType: 'text/css', body: css })
    return route.fulfill({ status: 503, body: '{}' })
  })
  await page.goto('http://tela.test/')
  await page.waitForTimeout(1500)
  if (!(await page.$('[data-casamento="ialf"]'))) throw new Error(`sem casamento · erros=${erros.join(' | ')} · corpo=${(await page.evaluate(() => document.body.innerText)).slice(0, 400)}`)
  expect(erros).toEqual([])
  return page
}
const texto = (p: Page, sel: string) => p.$eval(sel, (e) => (e as HTMLElement).innerText.replace(/\s+/g, ' ').trim())
const okAceso = (p: Page) => p.$eval('[data-ok-botao]', (e) => !(e as HTMLButtonElement).disabled)
const legendaDoOk = (p: Page) => p.$eval('[data-ok-botao]', (e) => (e.nextElementSibling as HTMLElement).innerText.trim())

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'mesa-b-'))
  js = await empacotarComponente(dir, 'components/conciliacao/mesa/linha-da-mesa', 'LinhaDaMesa')
  css = await compilarCssDoApp()
  browser = await chromium.launch()
}, 120_000)
afterAll(async () => { await browser?.close(); rmSync(dir, { recursive: true, force: true }) })

describe('B — a régua (lib): as faixas de hoje iguais, a faixa nova, a recusa em número', () => {
  it('475,38 × 417,00 = 14,0% da conta → ACIMA_DO_TETO (pergunta); 260 × 207 = 25,6% → ACIMA_DO_TETO; 60% → RECUSA; dentro do teto como hoje', () => {
    expect(avaliarDiferenca(475.38, 58.38)).toMatchObject({ degrau: 'ACIMA_DO_TETO', tetoDoGesto: 47.54, pctDaConta: 14, frase: 'diferença +58,38 · 14,0% da conta', podeFechar: false })
    expect(avaliarDiferenca(475.38, 58.38, true).podeFechar).toBe(true)
    expect(avaliarDiferenca(260, 53)).toMatchObject({ degrau: 'ACIMA_DO_TETO', pctDaConta: 25.6, frase: 'diferença +53,00 · 25,6% da conta' })
    expect(avaliarDiferenca(320, 120)).toMatchObject({ degrau: 'RECUSA', podeFechar: false, frase: 'diferença +120,00 · 60,0% da conta' })
    expect(avaliarDiferenca(320, 120, true).podeFechar).toBe(false)
    // B1 — iguais a hoje
    expect(avaliarDiferenca(417.02, 0.02).degrau).toBe('FECHA')
    expect(avaliarDiferenca(440, 23).degrau).toBe('OFERECE')
    expect(avaliarDiferenca(460, 43).degrau).toBe('PERGUNTA')
    // B4 — "baixa parcial" não sai em nenhuma frase da régua
    for (const [v, d] of [[475.38, 58.38], [320, 120], [260, 53], [100, -60]] as const) expect(avaliarDiferenca(v, d).frase).not.toMatch(/baixa parcial|teto de segurança/)
  })
  it('o servidor aceita a faixa nova SÓ nomeada (o número bate, o sinal confere) e lança o filho; acima de 50% recusa mesmo nomeada', () => {
    expect(portaDaDiferenca({ valorDaLinha: 475.38, somaMarcada: 417, sentido: 'SAIDA' })).toMatchObject({ ok: false })
    expect(portaDaDiferenca({ valorDaLinha: 475.38, somaMarcada: 417, sentido: 'SAIDA', diferencaAceita: 58.38, motivo: 'JUROS' }))
      .toMatchObject({ ok: true, lancar: { diferenca: 58.38, motivo: 'JUROS' } })
    expect(portaDaDiferenca({ valorDaLinha: 475.38, somaMarcada: 417, sentido: 'SAIDA', diferencaAceita: 58.38, motivo: 'DESCONTO' })).toMatchObject({ ok: false })
    expect(portaDaDiferenca({ valorDaLinha: 320, somaMarcada: 200, sentido: 'SAIDA', diferencaAceita: 120, motivo: 'JUROS' })).toEqual({ ok: false, erro: 'diferença +120,00 · 60,0% da conta' })
  })
})

describe('B — o cartão CASAR CONTA na tela real (1440)', () => {
  it('B2 · 475,38 × 417,00: o número em âmbar no lugar da frase, as pills, NADA marcado, OK apagado; juros de atraso → OK acende com "confirmar +58,38" e o gesto leva a diferença', async () => {
    const p = await abrirCasamento(475.38, 417)
    expect(pino('faixa-nova')).toBe('diferença +58,38 · 14,0% da conta')
    expect(pino('ok-da-faixa-nova')).toBe('confirmar +58,38')
    expect(await texto(p, '[data-diferenca-em-numero="ACIMA_DO_TETO"]')).toBe(pino('faixa-nova'))
    expect(await texto(p, '[data-porque]')).toBe('POR QUE PAGOU 58,38 A MAIS?')
    expect(await p.$$eval('[data-pills-do-motivo] [data-motivo]', (els) => els.map((e) => e.getAttribute('data-motivo')))).toEqual(['DESCONTO', 'JUROS', 'MULTA', 'TARIFA', 'OUTRO'])
    expect(await p.$$eval('[data-pills-do-motivo] [data-motivo]', (els) => els.filter((e) => (e.textContent ?? '').startsWith('✓')).length)).toBe(0)
    expect(await okAceso(p)).toBe(false)
    expect(await legendaDoOk(p)).toBe(pino('ok-da-faixa-nova'))
    expect(await p.evaluate(() => /baixa parcial|teto de segurança/.test(document.body.innerText))).toBe(false)
    await p.click('[data-motivo="JUROS"]')
    await expect.poll(() => okAceso(p)).toBe(true)
    expect(await legendaDoOk(p)).toBe('confirmar +58,38')
    await p.click('[data-ok-botao]')
    const g = await p.evaluate(() => (window as any).__exec[0])
    expect(g.corpo).toMatchObject({ diferencaAceita: 58.38, motivoDaDiferenca: 'JUROS' })
    await p.close()
  })

  it('B2 · 260,00 × 207,00 (25,6%): pergunta igual', async () => {
    const p = await abrirCasamento(260, 207)
    expect(await texto(p, '[data-diferenca-em-numero="ACIMA_DO_TETO"]')).toBe('diferença +53,00 · 25,6% da conta')
    expect(await p.$$('[data-pills-do-motivo] [data-motivo]')).toHaveLength(5)
    await p.close()
  })

  it('B3 · 60% da conta: recusa — o número e as DUAS portas (trocar conta → · casar com mais contas →), sem pill, OK apagado; a porta abre a busca', async () => {
    const p = await abrirCasamento(320, 200)
    expect(await texto(p, '[data-diferenca-em-numero="RECUSA"]')).toBe('diferença +120,00 · 60,0% da conta')
    expect(LEI).toContain('porta-1: "trocar conta →" · porta-2: "casar com mais contas →"')
    expect(await texto(p, '[data-portas-da-recusa]')).toBe('trocar conta → casar com mais contas →')
    expect(await p.$$('[data-pills-do-motivo]')).toHaveLength(0)
    expect(await okAceso(p)).toBe(false)
    expect(await p.evaluate(() => /baixa parcial|teto de segurança/.test(document.body.innerText))).toBe(false)
    await p.click('[data-porta-mais-contas]')
    await p.waitForSelector('[data-lista-contas]')
    expect(await p.$$('[data-casamento]')).toHaveLength(0)
    await p.close()
  })

  it('B1 · o lado são: dentro do teto fica IGUAL a hoje (juros pré-marcado pelo atraso, sem o número da faixa nova, legenda "confirmar")', async () => {
    const p = await abrirCasamento(440, 417)
    expect(await p.$$('[data-diferenca-em-numero]')).toHaveLength(0)
    expect(await texto(p, '[data-motivo="JUROS"]')).toMatch(/^✓ juros de atraso/)
    expect(await okAceso(p)).toBe(true)
    expect(await legendaDoOk(p)).toBe('confirmar')
    await p.close()
  })
})
