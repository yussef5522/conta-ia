/**
 * ⛔⛔ CONSERTO DO FINANCEIRO (18/12/2026) — B3 e B4, provados NA TELA (Chromium, componentes REAIS do app).
 *
 * B3 — Retiradas: *"Já mandadas pro perfil pessoal (N)"* mostrava o TAMANHO DA PÁGINA (50) com 156 no banco
 *      (17/12). O N agora é o `total` que `GET /api/empresas/:id/pontes` já devolve.
 * B4 — Dashboard: *"movimentações"* apontava pra `/empresas/:id/transacoes` (não existe). ⭐ Guard: TODO href que
 *      a Mesa do Dashboard (com o payload REAL de `/api/empresas/:id/mesa`) e a página do Dashboard desenham
 *      resolve numa rota que existe (page.tsx do app ou redirect do next.config).
 *      ⚠️ O "ver tudo" do radar (`/empresas/:id/avisos`) fica DECLARADO como pendente: o sininho só abre por estado
 *      local, e o dono decide o caminho (não se inventa tela).
 */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest'

const sessao = vi.hoisted(() => ({ userId: '' }))
vi.mock('@/lib/auth', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  getAuthUser: async () => (sessao.userId ? { sub: sessao.userId, email: 'atalhos@teste.local', name: 'dono', role: 'OWNER' } : null),
}))

import { mkdtempSync, rmSync, readdirSync, statSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { NextRequest } from 'next/server'
import { chromium, type Browser, type Page } from 'playwright'
import { empacotarComponente, compilarCssDoApp, htmlDaPagina } from '../_harness/pagina-no-chromium'
import { prisma } from '@/lib/db'
import { GET as getMesa } from '@/app/api/empresas/[id]/mesa/route'
import { GET as getPontes } from '@/app/api/empresas/[id]/pontes/route'

const AGORA = new Date('2026-12-15T15:00:00.000Z')
const P = `atalhos-${Date.now()}-${process.pid}`
const ids = { empresa: '', dono: '', papel: '', banco: '', forn: '', txs: [] as string[] }
let dir = '', jsMesa = '', jsRetiradas = '', css = ''
let browser: Browser

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(AGORA)
  const cnpj = `${Date.now()}`.slice(-14).padStart(14, '3')
  ids.empresa = (await prisma.company.create({ data: { name: `${P}`, cnpj }, select: { id: true } })).id
  ids.dono = (await prisma.user.create({ data: { name: 'dono', email: `${P}@teste.local`, password: 'x' }, select: { id: true } })).id
  ids.papel = (await prisma.role.create({ data: { companyId: ids.empresa, name: `${P}-dono` }, select: { id: true } })).id
  const tudo = (await prisma.permission.findUnique({ where: { key: '*' }, select: { id: true } }))
    ?? (await prisma.permission.create({ data: { key: '*', name: '*', group: 'teste' }, select: { id: true } }))
  await prisma.rolePermission.create({ data: { roleId: ids.papel, permissionId: tudo.id } })
  await prisma.userCompanyRole.create({ data: { companyId: ids.empresa, userId: ids.dono, roleId: ids.papel } })
  await prisma.userCompany.create({ data: { companyId: ids.empresa, userId: ids.dono, role: 'OWNER' } })
  ids.banco = (await prisma.bankAccount.create({ data: { companyId: ids.empresa, name: 'Stone', bankCode: '197', balance: 0 }, select: { id: true } })).id
  ids.forn = (await prisma.supplier.create({ data: { companyId: ids.empresa, razaoSocial: `${P} FORN` }, select: { id: true } })).id
  const d = (s: string) => new Date(`${s}T12:00:00.000Z`)
  // a mesa com o que acende os módulos: contas vencendo HOJE e na semana (radar + contas 7 dias), um dia de caixa
  for (const [v, dia] of [[500, '2026-12-15'], [320, '2026-12-17'], [90, '2026-12-10']] as const) {
    ids.txs.push((await prisma.transaction.create({ data: { type: 'DEBIT', lifecycle: 'PAYABLE', status: 'PENDING', origin: 'MANUAL', amount: v, description: `${P} conta ${dia}`, date: d(dia), dueDate: d(dia), supplierId: ids.forn }, select: { id: true } })).id)
  }
  for (const [t, v, dia] of [['CREDIT', 1500, '2026-12-14'], ['DEBIT', 400, '2026-12-15']] as const) {
    ids.txs.push((await prisma.transaction.create({ data: { type: t, lifecycle: 'EFFECTED', status: 'RECONCILED', origin: 'OFX', amount: v, description: `${P} ${t}`, date: d(dia), bankAccountId: ids.banco }, select: { id: true } })).id)
  }
  dir = mkdtempSync(join(tmpdir(), 'atalhos-'))
  ;[jsMesa, jsRetiradas, css] = await Promise.all([
    empacotarComponente(dir, 'app/(dashboard)/dashboard/_components/MesaDeOperacoes', 'MesaDeOperacoes'),
    empacotarComponente(dir, 'components/withdrawals/RetiradasConcluidas', 'RetiradasConcluidas'),
    compilarCssDoApp(),
  ])
  browser = await chromium.launch()
}, 240_000)

afterAll(async () => {
  await browser?.close()
  if (dir) rmSync(dir, { recursive: true, force: true })
  vi.useRealTimers()
  await prisma.transaction.deleteMany({ where: { id: { in: ids.txs } } }).catch(() => {})
  await prisma.supplier.deleteMany({ where: { id: ids.forn } }).catch(() => {})
  await prisma.bankAccount.deleteMany({ where: { id: ids.banco } }).catch(() => {})
  await prisma.userCompanyRole.deleteMany({ where: { companyId: ids.empresa } }).catch(() => {})
  await prisma.userCompany.deleteMany({ where: { companyId: ids.empresa } }).catch(() => {})
  await prisma.role.deleteMany({ where: { id: ids.papel } }).catch(() => {})
  await prisma.user.deleteMany({ where: { id: ids.dono } }).catch(() => {})
  await prisma.company.deleteMany({ where: { id: ids.empresa } }).catch(() => {})
})

async function montar(js: string, props: Record<string, unknown>, largura: number, api: (u: URL) => Promise<{ status: number; body: string }>): Promise<{ page: Page; erros: string[] }> {
  const page = await browser.newPage({ viewport: { width: largura, height: 900 }, reducedMotion: 'reduce', ...(largura < 640 ? { hasTouch: true, isMobile: true } : {}) })
  const erros: string[] = []
  page.on('pageerror', (e) => erros.push(String(e)))
  await page.clock.setFixedTime(AGORA)
  await page.route('**/*', async (route) => {
    const u = new URL(route.request().url())
    if (u.pathname === '/tela') return route.fulfill({ contentType: 'text/html', body: htmlDaPagina('c.js').replace('<script>window.__nav=[]</script>', `<script>window.__nav=[];window.__props=${JSON.stringify(props)}</script>`) })
    if (u.pathname === '/c.js') return route.fulfill({ contentType: 'application/javascript', body: js })
    if (u.pathname === '/app.css') return route.fulfill({ contentType: 'text/css', body: css })
    const r = await api(u)
    return route.fulfill({ status: r.status, contentType: 'application/json', body: r.body })
  })
  await page.goto('http://tela.test/tela')
  return { page, erros }
}

// ── as rotas que EXISTEM: page.tsx do app (grupos `(x)` somem do endereço) + os redirects do next.config ──
function rotasDoApp(): RegExp[] {
  const raiz = join(process.cwd(), 'app')
  const out: RegExp[] = []
  const andar = (d: string) => {
    for (const e of readdirSync(d)) {
      const p = join(d, e)
      if (statSync(p).isDirectory()) { if (e !== 'api') andar(p) } else if (e === 'page.tsx') {
        const segs = p.slice(raiz.length + 1).split('/').slice(0, -1).filter((s) => !/^\(.*\)$/.test(s))
        const re = segs.map((s) => (/^\[\[?\.\.\./.test(s) ? '.*' : /^\[.*\]$/.test(s) ? '[^/]+' : s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))).join('/')
        out.push(new RegExp(`^/${re}/?$`))
      }
    }
  }
  andar(raiz)
  const cfg = readFileSync(join(process.cwd(), 'next.config.mjs'), 'utf-8')
  for (const m of cfg.matchAll(/source:\s*'([^']+)'/g)) {
    if (m[1] === '/:path*') continue
    out.push(new RegExp(`^${m[1].replace(/:[a-zA-Z]+\*/g, '.*').replace(/:[a-zA-Z]+/g, '[^/]+')}/?$`))
  }
  return out
}
/** ⚠️ PENDENTE DE DECISÃO DO DONO (18/12) — não é exceção eterna: sai daqui quando o caminho for escolhido */
const PENDENTE_DE_DECISAO: Record<string, string> = {
  '/empresas/:id/avisos': 'B4 — "ver tudo" do radar: o sininho só abre por estado local; o dono escolhe como (18/12)',
}

describe('⛔⛔ B4 — todo href do Dashboard resolve numa rota que existe', () => {
  it('⛔⛔ a Mesa (payload REAL da rota) e a página: nenhum link pra rota inexistente', async () => {
    const { page, erros } = await montar(jsMesa, { empresaId: ids.empresa }, 1440, async (u) => {
      if (u.pathname === `/api/empresas/${ids.empresa}/mesa`) {
        sessao.userId = ids.dono
        const r = await getMesa(new NextRequest(`http://t${u.pathname}${u.search}`), { params: Promise.resolve({ id: ids.empresa }) })
        return { status: r.status, body: await r.text() }
      }
      return { status: 503, body: '{"erro":"fora do teste"}' }
    })
    await page.waitForSelector('a[href]', { timeout: 45_000 })
    const hrefs = [...new Set(await page.$$eval('a[href]', (as) => as.map((a) => a.getAttribute('href') ?? '')))]
    await page.close()
    expect(erros).toEqual([])
    expect(hrefs.length, 'a mesa não desenhou link nenhum — o guard não provaria nada').toBeGreaterThan(3)
    expect(hrefs, 'o atalho "movimentações" vai pra rota do item do menu').toContain(`/transacoes?empresaId=${ids.empresa}`)

    // + os links FIXOS da página do Dashboard (servidor; os da Mesa acima são os do payload real)
    const pag = readFileSync(join(process.cwd(), 'app/(dashboard)/dashboard/page.tsx'), 'utf-8')
    for (const m of pag.matchAll(/href=\{?[`'"]([^`'"]+)[`'"]/g)) hrefs.push(m[1].replace(/\$\{[^}]+\}/g, ids.empresa))

    const rotas = rotasDoApp()
    const pendentes = Object.keys(PENDENTE_DE_DECISAO).map((k) => k.replace(':id', ids.empresa))
    const mortos = hrefs
      .filter((h) => h.startsWith('/'))
      .map((h) => h.split(/[?#]/)[0])
      .filter((p) => !rotas.some((re) => re.test(p)))
      .filter((p) => !pendentes.includes(p))
    expect(mortos, 'link do Dashboard pra rota que não existe').toEqual([])
  }, 120_000)
})

describe('⛔⛔ B3 — "Já mandadas pro perfil pessoal (N)": N é o TOTAL, não o tamanho da página', () => {
  it('⭐ o contrato: GET /api/empresas/:id/pontes devolve `total` (a rota REAL)', async () => {
    sessao.userId = ids.dono
    const r = await getPontes(new NextRequest(`http://t/api/empresas/${ids.empresa}/pontes?pageSize=50`), { params: Promise.resolve({ id: ids.empresa }) })
    const j = await r.json()
    expect(r.status).toBe(200)
    expect(typeof j.total, 'a rota parou de devolver o total').toBe('number')
  })

  for (const largura of [1440, 390]) {
    it(`⛔⛔ ${largura}: 50 na página, 156 no banco → a tela diz (156)`, async () => {
      const pontes = Array.from({ length: 50 }, (_, i) => ({ id: `p${i}`, kind: 'PRO_LABORE', amount: 100 + i, date: '2026-12-01T12:00:00.000Z', pjDescription: `PIX ${i}`, pjBankAccountName: 'Stone', profileName: 'Y. M.' }))
      const { page, erros } = await montar(jsRetiradas, { empresaId: ids.empresa }, largura, async (u) =>
        u.pathname === `/api/empresas/${ids.empresa}/pontes` ? { status: 200, body: JSON.stringify({ bridges: pontes, total: 156, page: 1, pageSize: 50 }) } : { status: 503, body: '{}' })
      await page.waitForSelector('h2', { timeout: 30_000 })
      const titulo = await page.locator('h2').first().innerText()
      expect(titulo).toMatch(/^Já mandadas pro perfil pessoal/)
      expect(titulo.match(/\((\d+)\)\s*$/)?.[1], 'o contador do título').toBe('156')
      expect(erros).toEqual([])
      await page.close()
    }, 60_000)
  }
})
