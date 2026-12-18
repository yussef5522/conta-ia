/**
 * ⛔⛔⛔ "PROCURAR NO EXTRATO" CHEGA NA LINHA (18/12/2026 — conserto do Financeiro, B5).
 *
 * **A porta pintada:** a Contas a Pagar manda `/conciliacao?conta=<id>` (`ListaDaLei.tsx`), a página da
 * Conciliação só lia `empresaId/abrir/vista`, e a mesa não repassava nada à API — a caixa abria como sempre,
 * sem nada a ver com o clique (dossiê 17/12, `mesa-de-dois-livros.tsx:172` e `:548-552`).
 *
 * ⭐ GUARD DE 2 LADOS, NAVEGANDO (Chromium de verdade, rotas REAIS contra o banco de teste):
 *   lado 1 — na Contas a Pagar o botão existe e aponta pra `?conta=`;
 *   lado 2 — a Conciliação aberta NESSE endereço chega com a linha candidata EM FOCO, em 1440 (mesa) e 390 (turbo).
 * ⚠️ A linha-alvo NÃO é a primeira da mesa (há duas iscas antes): foco "por acaso" no índice 0 não prova nada.
 */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest'

const sessao = vi.hoisted(() => ({ userId: '' }))
vi.mock('@/lib/auth', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  getAuthUser: async () => (sessao.userId ? { sub: sessao.userId, email: 'b5@teste.local', name: 'dono', role: 'OWNER' } : null),
}))

import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { NextRequest } from 'next/server'
import { chromium, type Browser, type Page, type Route } from 'playwright'
import { empacotarPagina, compilarCssDoApp, htmlDaPagina } from '../_harness/pagina-no-chromium'
import { servirMesa } from '../contas-pagar/_mesa-de-teste'
import { prisma } from '@/lib/db'
import { GET as getEmpresas } from '@/app/api/empresas/route'
import { GET as getCaixa } from '@/app/api/conciliacao/caixa/route'
import { GET as getMesa } from '@/app/api/conciliacao/mesa/route'
import { GET as getConciliadas } from '@/app/api/conciliacao/conciliadas/route'

const AGORA = new Date('2026-12-15T15:00:00.000Z') // terça 15/12/2026 12:00 BRT
const P = `b5-extrato-${Date.now()}-${process.pid}`
const ids = { empresa: '', dono: '', papel: '', banco: '', forn: '', conta: '', alvo: '', iscas: [] as string[] }
let dir = '', jsCap = '', jsConc = '', css = ''
let browser: Browser

type H = (r: NextRequest, c: { params: Promise<Record<string, string>> }) => Promise<Response>
const ROTAS_DA_CONCILIACAO: Array<[RegExp, H]> = [
  [/^\/api\/empresas$/, getEmpresas as unknown as H],
  [/^\/api\/conciliacao\/caixa$/, getCaixa as unknown as H],
  [/^\/api\/conciliacao\/mesa$/, getMesa as unknown as H],
  [/^\/api\/conciliacao\/conciliadas$/, getConciliadas as unknown as H],
]

async function servirConciliacao(page: Page) {
  await page.route('**/*', async (route: Route) => {
    const req = route.request()
    const u = new URL(req.url())
    if (u.pathname === '/conciliacao') return route.fulfill({ contentType: 'text/html', body: htmlDaPagina('pagina.js') })
    if (u.pathname === '/pagina.js') return route.fulfill({ contentType: 'application/javascript', body: jsConc })
    if (u.pathname === '/app.css') return route.fulfill({ contentType: 'text/css', body: css })
    if (req.method() !== 'GET') return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' })
    for (const [re, h] of ROTAS_DA_CONCILIACAO) {
      if (!re.test(u.pathname)) continue
      sessao.userId = ids.dono
      const r = await h(new NextRequest(`http://t${u.pathname}${u.search}`), { params: Promise.resolve({}) })
      return route.fulfill({ status: r.status, contentType: 'application/json', body: await r.text() })
    }
    return route.fulfill({ status: 503, contentType: 'application/json', body: '{"erro":"fora do teste"}' })
  })
}

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(AGORA)
  const cnpj = `${Date.now()}`.slice(-14).padStart(14, '4')
  ids.empresa = (await prisma.company.create({ data: { name: `${P} EMPRESA`, cnpj }, select: { id: true } })).id
  ids.dono = (await prisma.user.create({ data: { name: 'dono', email: `${P}@teste.local`, password: 'x' }, select: { id: true } })).id
  ids.papel = (await prisma.role.create({ data: { companyId: ids.empresa, name: `${P}-dono` }, select: { id: true } })).id
  const tudo = (await prisma.permission.findUnique({ where: { key: '*' }, select: { id: true } }))
    ?? (await prisma.permission.create({ data: { key: '*', name: '*', group: 'teste' }, select: { id: true } }))
  await prisma.rolePermission.create({ data: { roleId: ids.papel, permissionId: tudo.id } })
  await prisma.userCompanyRole.create({ data: { companyId: ids.empresa, userId: ids.dono, roleId: ids.papel } })
  await prisma.userCompany.create({ data: { companyId: ids.empresa, userId: ids.dono, role: 'OWNER' } })
  ids.banco = (await prisma.bankAccount.create({ data: { companyId: ids.empresa, name: 'Stone', bankCode: '197', balance: 0 }, select: { id: true } })).id
  ids.forn = (await prisma.supplier.create({ data: { companyId: ids.empresa, razaoSocial: `${P} GALLAS LTDA` }, select: { id: true } })).id
  const d = (s: string) => new Date(`${s}T12:00:00.000Z`)
  ids.conta = (await prisma.transaction.create({
    data: { type: 'DEBIT', lifecycle: 'PAYABLE', status: 'PENDING', origin: 'MANUAL', amount: 3867.89, description: `${P} GALLAS — NF 293187`, date: d('2026-12-16'), dueDate: d('2026-12-16'), supplierId: ids.forn },
    select: { id: true },
  })).id
  const linha = async (type: 'DEBIT' | 'CREDIT', v: number, dia: string, desc: string) =>
    (await prisma.transaction.create({
      data: { type, lifecycle: 'EFFECTED', status: 'PENDING', origin: 'OFX', amount: v, description: desc, date: d(dia), bankAccountId: ids.banco },
      select: { id: true },
    })).id
  // as iscas vêm ANTES da alvo na mesa (mais recentes / outras) — foco no índice 0 não prova nada
  ids.iscas.push(await linha('DEBIT', 51.3, '2026-12-15', 'TARIFA PACOTE SERVICOS'))
  ids.iscas.push(await linha('CREDIT', 120, '2026-12-15', 'PIX RECEBIDO CLIENTE'))
  ids.alvo = await linha('DEBIT', 3867.89, '2026-12-14', 'PAGAMENTO BOLETO GALLAS')

  dir = mkdtempSync(join(tmpdir(), 'b5-extrato-'))
  ;[jsCap, jsConc, css] = await Promise.all([
    empacotarPagina(dir, 'contas-a-pagar'),
    empacotarPagina(dir, 'conciliacao', { comEmpresa: true }),
    compilarCssDoApp(),
  ])
  browser = await chromium.launch()
}, 240_000)

afterAll(async () => {
  await browser?.close()
  if (dir) rmSync(dir, { recursive: true, force: true })
  vi.useRealTimers()
  await prisma.transaction.updateMany({ where: { id: { in: [ids.alvo, ...ids.iscas, ids.conta] } }, data: { reconciledWithId: null } }).catch(() => {})
  await prisma.transaction.deleteMany({ where: { id: { in: [ids.alvo, ...ids.iscas, ids.conta] } } }).catch(() => {})
  await prisma.supplier.deleteMany({ where: { id: ids.forn } }).catch(() => {})
  await prisma.bankAccount.deleteMany({ where: { id: ids.banco } }).catch(() => {})
  await prisma.userCompanyRole.deleteMany({ where: { companyId: ids.empresa } }).catch(() => {})
  await prisma.userCompany.deleteMany({ where: { companyId: ids.empresa } }).catch(() => {})
  await prisma.role.deleteMany({ where: { id: ids.papel } }).catch(() => {})
  await prisma.user.deleteMany({ where: { id: ids.dono } }).catch(() => {})
  await prisma.company.deleteMany({ where: { id: ids.empresa } }).catch(() => {})
})

async function hrefDoBotao(): Promise<string> {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
  await page.clock.setFixedTime(AGORA)
  await servirMesa(page, jsCap, css, () => { sessao.userId = ids.dono })
  await page.goto(`http://tela.test/contas-a-pagar?empresaId=${ids.empresa}`)
  const botao = page.locator(`[data-testid="row-procurar-extrato-${ids.conta}"]`)
  await botao.waitFor({ state: 'attached', timeout: 30_000 })
  const href = (await botao.getAttribute('href')) ?? ''
  await page.close()
  return href
}

describe('⛔⛔ B5 — "procurar no extrato": o botão existe E o destino chega com a linha em foco', () => {
  let href = ''
  it('lado 1 — na Contas a Pagar, a linha da conta tem o botão apontando pra Conciliação com `?conta=`', async () => {
    href = await hrefDoBotao()
    expect(href).toBe(`/conciliacao?conta=${ids.conta}`)
  }, 90_000)

  for (const largura of [1440, 390]) {
    it(`lado 2 (${largura}) — a Conciliação aberta nesse endereço chega com a linha candidata em foco`, async () => {
      if (!href) href = await hrefDoBotao()
      const page = await browser.newPage({ viewport: { width: largura, height: 900 }, reducedMotion: 'reduce', ...(largura < 640 ? { hasTouch: true, isMobile: true } : {}) })
      const erros: string[] = []
      page.on('pageerror', (e) => erros.push(String(e)))
      await page.clock.setFixedTime(AGORA)
      // o seletor global já tem a empresa (como em prod: o link da Contas a Pagar não leva `empresaId`)
      await page.addInitScript((e) => { try { window.localStorage.setItem('caixaos:empresa-context:current', e) } catch { /* */ } }, ids.empresa)
      await servirConciliacao(page)
      await page.goto(`http://tela.test${href}${href.includes('empresaId') ? '' : `&empresaId=${ids.empresa}`}`)
      if (largura >= 640) {
        await page.waitForSelector(`[data-linha-mesa="${ids.alvo}"]`, { timeout: 45_000 })
        const primeira = await page.locator('[data-linha-mesa]').first().getAttribute('data-linha-mesa')
        expect(primeira, 'a alvo é a 1ª da mesa — a prova de foco ficaria trivial').not.toBe(ids.alvo)
        // o foco da mesa = o contorno verde na linha ATIVA
        await expect.poll(() => page.evaluate((id) => {
          const el = document.querySelector(`[data-linha-mesa="${id}"]`)
          let p: HTMLElement | null = el as HTMLElement | null
          while (p && !(p.style && p.style.outline)) p = p.parentElement
          return p?.style.outline ?? ''
        }, ids.alvo), { timeout: 10_000 }).toMatch(/solid.*2px|2px.*solid/)
        const caixa = await page.locator(`[data-linha-mesa="${ids.alvo}"]`).boundingBox()
        expect(caixa && caixa.y >= 0 && caixa.y < 900, 'a linha apontada ficou fora da vista').toBe(true)
      } else {
        // celular: o modo TURBO mostra UM cartão por vez — tem que ser o da alvo
        await page.waitForSelector('[data-turbo]', { timeout: 45_000 })
        await expect.poll(() => page.locator(`[data-turbo] [data-linha-mesa="${ids.alvo}"]`).count(), { timeout: 10_000 }).toBe(1)
      }
      expect(erros).toEqual([])
      await page.close()
    }, 120_000)
  }
})
