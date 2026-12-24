/**
 * ⭐⭐⭐ R230 ④ + R245 ① (v4 · parte 3, 24/12/2026) — A NOTA ABERTA É UM DOM SÓ: CADA PEÇA TEM CASA NAS DUAS LARGURAS.
 *
 * O checklist do sprint (`~/Downloads/recebimentos-v4-parte3/checklist.md`, peças 74–139 do inventário) vira esta prova:
 * a página real (Chromium + CSS real), a 1440 e a 390 (toque), faz os gestos que acendem cada peça e exige cada uma
 * VISÍVEL (caixa > 0, dentro da tela). Antes, no celular, faltavam: trocar o produto · catálogo de embalagens · a dica
 * "Da última vez" · a sugestão de fator · a unidade de entrada · a divergência · o status · as dicas da linha · o efeito
 * no item. "Peça que some no celular" = vermelho aqui (REGRA 11: reposto e visto).
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium, type Browser, type Page } from 'playwright'
import { empacotarPagina, compilarCssDoApp, htmlDaPagina } from '../_harness/pagina-no-chromium'
import { filaReal } from './_fila-real'
import { nadaSeCruza } from './_nada-se-cruza'

const EMP = 'emp-pecas', NOTA = 'PECAS'
let dir = '', css = '', js = ''
let browser: Browser
const C = (u: string, f: number, estado = 'CONFIRMADA') => ({ unidadeNota: u, fator: f, estado, ultimaConferencia: '2026-12-01', origem: 'CONFERENCIA' })
const item = (p: Record<string, unknown>) => ({ ncm: '', cfop: '5102', destino: null, uTrib: null, correcaoAnterior: null, sugestaoDeUnidade: null, fatorNota: null, catalogo: [], historicoDeCusto: [], custoConfirmado: null, provaDaNota: null, vUnTrib: null, sugestao: { nome: 'x', unidade: 'UN', categoria: 'MATERIA_PRIMA' }, ...p })
const NOTA_DATA = {
  modoTeste: false, nfeId: NOTA, chave: '43261211222333000144550010000020851000000001', fornecedor: { nome: 'ATACADO PECAS LTDA', cnpj: '11222333000144', uf: 'RS', jaCadastrado: false },
  dataEmissao: '2026-12-19T12:00:00.000Z', valorNota: 205.2, temItens: true, renegociada: true, motivoRenegociacao: 'prazo combinado', fornecedorNoFinanceiro: false,
  duplicatas: [{ nDup: '001', valor: 205.2, dVenc: '2027-01-10T00:00:00.000Z', jaEnviada: false }], duplicatasXml: [{ nDup: '001', valor: 205.2, dVenc: '2027-01-02T00:00:00.000Z' }],
  itens: [
    // o molho: unidade da nota ≠ do item, catálogo herdado a confirmar, a dica "Da última vez", a sugestão de fator pela nota
    item({ nfeItemId: 'm1', xProd: 'MOLHO TOMATE PIZZA 1,01KG', cProd: '103180', uCom: 'UN', qCom: 1, vUnCom: 40.16, vProd: 40.16, fatorNota: 1.01, sugestaoDeUnidade: 'Da última vez você conferiu 1 UN = 1,01 KG',
      mapeado: { itemId: 'molho', nome: 'Molho de tomate', unidadeControle: 'KG', fatorConversao: 12.12 }, catalogo: [C('UN', 12.12, 'A_CONFIRMAR'), C('UN', 1.01, 'A_CONFIRMAR')], historicoDeCusto: [3.3, 3.31, 3.4] }),
    // o ovo: 12 cartelas → a divergência com as 2 leituras, o motivo e a foto
    item({ nfeItemId: 'o1', xProd: 'OVOS CARTELA 30UN', cProd: 'OV', uCom: 'UN', qCom: 12, vUnCom: 12, vProd: 144, mapeado: { itemId: 'ovo', nome: 'Ovo', unidadeControle: 'UN', fatorConversao: 1 }, catalogo: [C('UN', 1)], historicoDeCusto: [12, 12.5] }),
    // o sem mapa: a sugestão forte do motor (B1)
    item({ nfeItemId: 's1', xProd: 'SAL REFINADO CISNE 1KG', cProd: 'S1', uCom: 'KG', qCom: 5, vUnCom: 2, vProd: 10, mapeado: null }),
    // o sem mapa sem sugestão: o botão de hoje
    item({ nfeItemId: 'x1', xProd: 'FILME PVC 28CM', cProd: 'F1', uCom: 'UN', qCom: 1, vUnCom: 11.04, vProd: 11.04, mapeado: null }),
  ],
  pagamentoSugerido: { supplierId: null, categoria: null, meio: null, jaEscolhida: null },
}
const EXIST = [
  { id: 'sal', nome: 'SAL REFINADO', unidadeControle: 'KG', categoria: 'MATERIA_PRIMA', saldo: 2 },
  { id: 'ovo', nome: 'Ovo', unidadeControle: 'UN', categoria: 'MATERIA_PRIMA', saldo: -3 },
]

async function abrir(largura: number, dark = false): Promise<Page> {
  const page = await browser.newPage({ viewport: { width: largura, height: 900 }, ...(largura < 640 ? { hasTouch: true, isMobile: true } : {}) })
  const erros: string[] = []
  page.on('pageerror', (e) => erros.push(String(e)))
  const fila = filaReal('2026-12-22'); fila.fila = [{ ...fila.fila[3], id: NOTA }, ...fila.fila]
  const rota = `/empresas/${EMP}/estoque/recebimentos/${NOTA}`
  await page.route('**/*', async (route) => {
    const u = new URL(route.request().url())
    const json = (b: unknown) => route.fulfill({ contentType: 'application/json', body: JSON.stringify(b) })
    if (u.pathname === rota) return route.fulfill({ contentType: 'text/html', body: htmlDaPagina('p.js').replace('<script>window.__nav=[]</script>', `<script>window.__nav=[];window.__params={id:'${EMP}',nfeId:'${NOTA}'};${dark ? "document.documentElement.classList.add('dark');" : ''}</script>`) })
    if (u.pathname === '/p.js') return route.fulfill({ contentType: 'application/javascript', body: js })
    if (u.pathname === '/app.css') return route.fulfill({ contentType: 'text/css', body: css })
    if (u.pathname === `/api/empresas/${EMP}/estoque/recebimentos/${NOTA}`) return json({ conference: NOTA_DATA, itensExistentes: EXIST, podeEnviarBoletos: true })
    if (u.pathname === `/api/empresas/${EMP}/estoque/recebimentos`) return json({ recebimentos: fila })
    if (u.pathname === `/api/empresas/${EMP}/categorias`) return json({ categorias: [] })
    if (u.pathname.endsWith('/que-produto')) return json({ sugestoes: u.searchParams.get('nfeItemId') === 's1' ? [{ itemId: 'sal', nome: 'SAL REFINADO', unidadeControle: 'KG', pontos: 120, motivos: ['EAN', 'NOME'] }] : [] })
    if (u.pathname.endsWith('/reunitizar')) return json({ preview: { unidadeControle: 'UN', unidadeNova: 'KG', antes: { saldo: 3, valor: 36 }, depois: { saldo: 3 }, plano: { converte: [1], jaEstaCerto: [], naoSeiConverter: [] }, fichas: [], bloqueios: [] } })
    return route.fulfill({ status: 503, contentType: 'application/json', body: '{}' })
  })
  await page.goto(`http://tela.test${rota}`)
  await page.waitForSelector('[data-testid="nota-aberta"]')
  await page.waitForTimeout(500)
  expect(erros).toEqual([])
  return page
}

/** a peça existe E é visível (caixa > 0) E cabe na tela */
async function visivel(p: Page, sel: string): Promise<boolean> {
  return p.evaluate((s) => [...document.querySelectorAll(s)].some((e) => {
    const r = e.getBoundingClientRect(); const c = getComputedStyle(e)
    return r.width > 0 && r.height > 0 && c.visibility !== 'hidden' && r.left >= -0.5 && r.right <= window.innerWidth + 0.5
  }), sel)
}
async function faltando(p: Page, sels: string[]): Promise<string[]> {
  const out: string[] = []
  for (const s of sels) if (!(await visivel(p, s))) out.push(s)
  return out
}

/** o roteiro: as peças de cada momento da nota (checklist 0-C). Mesmo roteiro nas duas larguras. */
export async function pecasQueFaltam(p: Page): Promise<string[]> {
  const out: string[] = []
  // a cabeça, a esteira, a linha calma de cada estado
  out.push(...await faltando(p, ['.nh-name', '[data-testid="selo-nota-real"]', '.nh-meta', '.nh-val', '[data-testid="etapa-itens"]', '.steps .nav .volta',
    '[data-item="m1"] .who b', '[data-item="m1"] [data-preco]', '[data-trocar-produto="m1"]', '[data-item="m1"] [data-testid="seletor-embalagem"]',
    '[data-item="m1"] [data-testid="veio-assim"]', '[data-item="m1"] [data-testid="outra-embalagem"]', '[data-item="m1"] .eq .inf', '[data-item="m1"] [data-sugestao-fator]',
    '[data-item="m1"] input[aria-label^="quantidade recebida"]', '[data-item="m1"] .qr select', '[data-item="m1"] .dv', '[data-item="m1"] .stt .pill',
    '[data-item="s1"] [data-usar-sugestao]', '[data-item="s1"] [data-que-produto]', '[data-item="x1"] [data-que-produto]', '[data-item="x1"] .stt .pill',
    '[data-testid="porta-do-pagamento"]', '[data-testid="categoria-da-nota"]', '[data-meio]',
    '[data-testid="boletos-da-nota"]', '.brow input[type=checkbox]', '[data-cadastrar-financeiro]', '[data-nota-diz]', '[data-marcados]',
    '[data-testid="mapeados"]', '[data-testid="faltas"]', '[data-testid="fecha-ao-centavo"]', '[data-testid="ao-confirmar"]', '[data-testid="confirmar-recebimento"]', '.fa .btn.ros', '.fa .prox']).then((x) => x.map((s) => `inicial: ${s}`)))
  // o catálogo de embalagens (antes era só desktop)
  await p.locator('[data-item="m1"] [data-testid="seletor-embalagem"] >> visible=true').click()
  out.push(...(await faltando(p, ['[data-item="m1"] .dd [role="option"]'])).map((s) => `catálogo: ${s}`))
  await p.keyboard.press('Escape'); await p.mouse.click(2, 2)
  // a unidade de entrada trocada: a dica "entra como" e o efeito no item
  await p.locator('[data-item="o1"] .qr select >> visible=true').selectOption('KG')
  await p.waitForTimeout(300)
  out.push(...(await faltando(p, ['[data-dica="entrada"]', '[data-dica="efeito"]'])).map((s) => `unidade: ${s}`))
  await p.locator('[data-item="o1"] .qr select >> visible=true').selectOption('UN')
  // a divergência: as 2 leituras, o motivo e a foto; a barra acende o motivo FORA do grupo FALTA
  const q = p.locator('[data-item="o1"] input[aria-label^="quantidade recebida"] >> visible=true')
  await q.fill('360'); await q.blur()
  out.push(...(await faltando(p, ['[data-divergencia="o1"] [data-ajuste-qtd]', '[data-divergencia="o1"] [data-motivo="FALTOU"]', '[data-divergencia="o1"] [data-foto]', '[data-testid="avisos"]'])).map((s) => `divergência: ${s}`))
  // "Que produto é este?" NA LINHA: sugestões · todos · busca · criar novo · equipamento
  await p.locator('[data-item="x1"] [data-que-produto] >> visible=true').click()
  out.push(...(await faltando(p, ['[data-que-produto-aberto]', '[data-aba-do-mapear="sugestoes"]', '[data-aba-do-mapear="buscar"]', '[data-busca-produto]', '.novo4 .opc', '[data-mapear-usar-novo]'])).map((s) => `que produto: ${s}`))
  await p.locator('[data-aba-do-mapear="buscar"] >> visible=true').click()
  out.push(...(await faltando(p, ['[data-candidato="SAL REFINADO"]'])).map((s) => `que produto: ${s}`))
  await p.locator('[data-que-produto-aberto] select >> visible=true').selectOption({ index: (await p.locator('[data-que-produto-aberto] select option').count()) - 1 })
  out.push(...(await faltando(p, ['[data-registrar-equipamento]'])).map((s) => `que produto: ${s}`))
  await p.locator('[data-registrar-equipamento] >> visible=true').click()
  out.push(...(await faltando(p, ['[data-equipamento="x1"]'])).map((s) => `equipamento: ${s}`))
  // ajustar parcelas NA TELA
  await p.locator('[data-ajustar-parcelas] >> visible=true').click()
  out.push(...(await faltando(p, ['[data-editor-parcelas]', '[data-salvar-combinado]'])).map((s) => `parcelas: ${s}`))
  return out
}

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'rcb4-pecas-'))
  js = await empacotarPagina(dir, 'empresas/[id]/estoque/recebimentos/[nfeId]')
  css = await compilarCssDoApp()
  browser = await chromium.launch()
}, 120_000)
afterAll(async () => { await browser?.close(); rmSync(dir, { recursive: true, force: true }) })

describe('0-C — cada peça da nota aberta tem casa no computador E no celular (um DOM só)', () => {
  for (const largura of [1440, 1280, 1024, 390, 360]) for (const dark of [false, true]) {
    it(`${largura} ${dark ? 'escuro' : 'claro'}: nenhuma peça falta; nada se cruza depois de todos os gestos`, async () => {
      const p = await abrir(largura, dark)
      expect(await pecasQueFaltam(p)).toEqual([])
      if (largura < 640) expect(await nadaSeCruza(p)).toEqual([])
      else expect(await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
      await p.close()
    }, 90_000)
  }
})

describe('R239 ③ — a sugestão NUNCA vale sem o clique', () => {
  it('a linha com sugestão forte continua "mapear", a barra cobra e o confirmar fica travado até o "usar ↵"', async () => {
    const p = await abrir(1440)
    // as sugestões chegam (a rota respondeu) — e a linha CONTINUA sem produto: a sugestão só aparece
    await p.waitForFunction(() => !!document.querySelector('[data-item="s1"] [data-usar-sugestao], [data-item="s1"] [data-trocar-produto]'))
    await p.waitForTimeout(400)
    expect(await p.$eval('[data-item="s1"]', (e) => e.getAttribute('data-linha')), 'a sugestão mapeou a linha sozinha').toBe('mapear')
    expect(await p.$$eval('[data-item="s1"] [data-usar-sugestao]', (els) => els.length)).toBe(1)
    expect(await p.$eval('[data-testid="mapeados"]', (e) => e.textContent)).toBe('2/4 mapeados')
    expect(await p.$eval('[data-testid="faltas"]', (e) => e.textContent)).toContain('mapear 2 itens')
    await p.click('[data-item="s1"] [data-usar-sugestao]')
    expect(await p.$eval('[data-item="s1"]', (e) => e.getAttribute('data-linha'))).not.toBe('mapear')
    expect(await p.$eval('[data-testid="mapeados"]', (e) => e.textContent)).toBe('3/4 mapeados')
    await p.close()
  }, 60_000)
})
