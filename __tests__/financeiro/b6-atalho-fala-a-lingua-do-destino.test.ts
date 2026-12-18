/**
 * ⛔⛔ B6 — O ATALHO FALA A LÍNGUA DO DESTINO (18/12/2026, conserto do Financeiro).
 *
 * Quatro atalhos mandavam o filtro com um NOME que o destino não lê — o clique chegava sem filtro nenhum:
 *   · Fluxo de caixa › vencido  → Contas a Pagar SEM aba          (agora `escopo=VENCIDA`)
 *   · Relatórios, drill-down    → Contas a Pagar com `search=`     (agora `q=`)
 *   · Despesas                  → Movimentações com `categoria=`   (agora `categoryId` + `inicio`/`fim` da tela)
 *   · Fluxo de caixa › extrato  → Movimentações com `busca=`       (agora `q=`)
 *
 * ⭐ GUARD EM TABELA: pra cada atalho, a página de DESTINO (a real, empacotada no Chromium) é aberta no endereço que a
 * origem gera, e o teste olha o pedido que ELA faz à própria API — o parâmetro tem que estar lá com o valor. É o
 * "o destino LÊ esse nome" medido no comportamento, não no texto.
 * As origens montam o endereço pelo construtor do destino (`linkDasContasAPagar`, `buildTransacoesURLParams`) ou
 * por função exportada (`buildContasPagarHref`); o USO de cada uma é conferido no arquivo sem comentário.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { mkdtempSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium, type Browser } from 'playwright'
import { empacotarPagina, compilarCssDoApp, htmlDaPagina } from '../_harness/pagina-no-chromium'
import { linkDasContasAPagar } from '@/lib/contas-pagar/link-da-tela'
import { buildTransacoesURLParams } from '@/lib/transacoes/url-filters'
import { buildContasPagarHref } from '@/components/relatorios/drill-down/TransacaoDrillDownModal'

const EMP = 'cmb6empresa000000000000001'
const CAT = 'cmb6categoria00000000000001'
let dir = '', css = ''
const js: Record<'contas-a-pagar' | 'transacoes', string> = { 'contas-a-pagar': '', transacoes: '' }
let browser: Browser

const semComentario = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1')
const ler = (p: string) => semComentario(readFileSync(join(process.cwd(), p), 'utf-8'))

interface Atalho {
  nome: string
  /** o endereço que a origem gera — pela MESMA função que o componente chama */
  href: () => string
  /** a prova de USO: a origem chama essa função no href (arquivo sem comentário) */
  uso: { arquivo: string; re: RegExp } | null
  destino: 'contas-a-pagar' | 'transacoes'
  /** a API que o destino chama e os parâmetros que TÊM de chegar nela */
  api: string
  espera: Record<string, string>
}
const ATALHOS: Atalho[] = [
  {
    nome: 'Fluxo de caixa › vencido → Contas a Pagar (aba vencidas)',
    href: () => linkDasContasAPagar(EMP, 'VENCIDA'),
    uso: { arquivo: 'components/fluxo-caixa/painel-vencido.tsx', re: /href=\{linkDasContasAPagar\(empresaId,\s*'VENCIDA'\)\}/ },
    destino: 'contas-a-pagar', api: '/api/contas-a-pagar', espera: { escopo: 'VENCIDA' },
  },
  {
    nome: 'Relatórios, drill-down → Contas a Pagar (busca pelo favorecido)',
    href: () => buildContasPagarHref(EMP, { favorecido: 'GALLAS', bucketDate: '2026-12-10T12:00:00.000Z' } as never),
    uso: null, // a função exportada É a origem (o modal chama ela)
    destino: 'contas-a-pagar', api: '/api/contas-a-pagar', espera: { q: 'GALLAS', dataDe: '2026-12-09', dataAte: '2026-12-11' },
  },
  {
    nome: 'Despesas → Movimentações (categoria + período da tela)',
    href: () => `/transacoes?${buildTransacoesURLParams({ empresaId: EMP, categoryId: CAT, inicio: '2026-12-01', fim: '2026-12-15' })}`,
    uso: { arquivo: 'app/(dashboard)/empresas/[id]/despesas/despesas-client.tsx', re: /buildTransacoesURLParams\(\{\s*empresaId,\s*categoryId,\s*inicio:\s*periodo\.inicio,\s*fim:\s*periodo\.fim\s*\}\)/ },
    destino: 'transacoes', api: '/api/transacoes', espera: { categoryId: CAT, inicio: '2026-12-01', fim: '2026-12-15' },
  },
  {
    nome: 'Fluxo de caixa › extrato → Movimentações (busca pela descrição)',
    href: () => `/transacoes?${buildTransacoesURLParams({ q: 'PIX ENVIADO GALLAS' })}&empresaId=${EMP}`,
    uso: { arquivo: 'components/fluxo-caixa/tela-v1.tsx', re: /href=\{`\/transacoes\?\$\{buildTransacoesURLParams\(\{\s*q:\s*l\.descricao\s*\}\)\}`\}/ },
    destino: 'transacoes', api: '/api/transacoes', espera: { q: 'PIX ENVIADO GALLAS' },
  },
]

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'b6-atalhos-'))
  ;[js['contas-a-pagar'], js.transacoes, css] = await Promise.all([
    empacotarPagina(dir, 'contas-a-pagar'), empacotarPagina(dir, 'transacoes'), compilarCssDoApp(),
  ])
  browser = await chromium.launch()
}, 180_000)
afterAll(async () => { await browser?.close(); if (dir) rmSync(dir, { recursive: true, force: true }) })

describe('⛔⛔ B6 — pra cada atalho com parâmetro, o destino LÊ esse nome', () => {
  for (const a of ATALHOS) {
    it(a.nome, async () => {
      if (a.uso) expect(ler(a.uso.arquivo), `a origem não usa mais o construtor (${a.uso.arquivo})`).toMatch(a.uso.re)
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
      const pedidos: URL[] = []
      await page.route('**/*', async (route) => {
        const u = new URL(route.request().url())
        if (u.pathname === `/${a.destino}`) return route.fulfill({ contentType: 'text/html', body: htmlDaPagina('pagina.js') })
        if (u.pathname === '/pagina.js') return route.fulfill({ contentType: 'application/javascript', body: js[a.destino] })
        if (u.pathname === '/app.css') return route.fulfill({ contentType: 'text/css', body: css })
        if (u.pathname === a.api) pedidos.push(u)
        if (u.pathname === '/api/empresas') return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ empresas: [{ id: EMP, name: 'Empresa B6', tradeName: null }] }) })
        return route.fulfill({ status: 503, contentType: 'application/json', body: '{"erro":"fora do teste"}' })
      })
      await page.goto(`http://tela.test${a.href()}`)
      const chegou = () => pedidos.some((u) => Object.entries(a.espera).every(([k, v]) => u.searchParams.get(k) === v))
      await expect.poll(chegou, { timeout: 15_000, message: `o destino não pediu ${JSON.stringify(a.espera)} — pedidos: ${pedidos.map((u) => u.search).join(' | ')}` }).toBe(true)
      await page.close()
    }, 60_000)
  }
})
