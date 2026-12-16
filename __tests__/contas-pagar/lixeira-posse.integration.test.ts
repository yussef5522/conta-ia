/**
 * ⭐⭐ A LIXEIRA NÃO MOSTRA CONTA DE OUTRA EMPRESA (16/12) — o mini "três portas quebradas", PASSO 1.
 *
 * O dossiê de 15/12 apontou `lixeira.ts:158`: `bankAccountId IN (contas da empresa) OR bankAccountId IS NULL`.
 * Medido: esse filtro mora no AVISO DE PARECIDAS (`parecidasComARemovida`), que vai JUNTO na resposta da lista e a
 * tela desenha no quadro amarelo — descrição, valor e vencimento. Conta a pagar aberta nasce sem banco, então a
 * lixeira da empresa A listava, como "parecida", a conta viva da empresa B. A lista e o restaurar já eram presos
 * pelo `companyId` do registro da remoção; agora os dois perguntam a MESMA função (`ondeARemocaoDaEmpresa`).
 *
 * O caminho inteiro: o DELETE real grava a remoção, o GET real lista, o POST real restaura, o `getAuthContext`
 * REAL confere a posse (só o token é dublê) e a PÁGINA real, num Chromium, desenha o que a rota devolveu.
 */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest'

const sessao = vi.hoisted(() => ({ userId: '' }))
vi.mock('@/lib/auth', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  getAuthUser: async () => (sessao.userId ? { sub: sessao.userId, email: 'lixeira-posse@teste.local', name: 'dono', role: 'OWNER' } : null),
}))

import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium, type Browser } from 'playwright'
import { NextRequest } from 'next/server'
import { prisma } from '@/lib/db'
import { GET as listar } from '@/app/api/contas-a-pagar/removidas/route'
import { POST as restaurar } from '@/app/api/contas-a-pagar/removidas/restaurar/route'
import { DELETE as apagar } from '@/app/api/contas-a-pagar/[id]/route'
import { empacotarPagina, compilarCssDoApp, htmlDaPagina } from '../_harness/pagina-no-chromium'

const CNPJ_A = '16122026000101' // ⚠️ exclusivos deste arquivo
const CNPJ_B = '16122026000202'
const EMAIL_A = `lixeira-posse-a-${CNPJ_A}@teste.local`
const EMAIL_B = `lixeira-posse-b-${CNPJ_B}@teste.local`
const PERMS = ['transaction.view', 'transaction.create', 'transaction.delete']

const ids = {
  A: '', B: '', donoA: '', donoB: '',
  fornA: '', fornB: '', catA: '', catB: '',
  apagadaA: '', apagadaASemForn: '', apagadaB: '', vivaB: '',
  auditB: '', auditA: '', auditSemRamo: '',
}
const permsCriadas: string[] = []

async function limpar() {
  for (const cnpj of [CNPJ_A, CNPJ_B]) {
    const co = await prisma.company.findFirst({ where: { cnpj }, select: { id: true } })
    if (!co) continue
    await prisma.transaction.deleteMany({ where: { OR: [{ supplier: { companyId: co.id } }, { category: { companyId: co.id } }] } })
    await prisma.auditLog.deleteMany({ where: { companyId: co.id } })
    await prisma.supplier.deleteMany({ where: { companyId: co.id } })
    await prisma.category.deleteMany({ where: { companyId: co.id } })
    await prisma.userCompanyRole.deleteMany({ where: { companyId: co.id } })
    await prisma.role.deleteMany({ where: { companyId: co.id } })
    await prisma.userCompany.deleteMany({ where: { companyId: co.id } })
    await prisma.company.delete({ where: { id: co.id } })
  }
  await prisma.user.deleteMany({ where: { email: { in: [EMAIL_A, EMAIL_B] } } })
  if (permsCriadas.length) await prisma.permission.deleteMany({ where: { key: { in: permsCriadas } } })
}

async function empresaComDono(cnpj: string, email: string, nome: string) {
  const companyId = (await prisma.company.create({ data: { name: nome, cnpj }, select: { id: true } })).id
  const userId = (await prisma.user.create({ data: { email, name: nome, password: 'x' }, select: { id: true } })).id
  await prisma.userCompany.create({ data: { userId, companyId, role: 'OWNER' } })
  const roleId = (await prisma.role.create({ data: { companyId, name: 'Dono' }, select: { id: true } })).id
  for (const key of PERMS) {
    const p = await prisma.permission.findUnique({ where: { key }, select: { id: true } })
      ?? (permsCriadas.push(key), await prisma.permission.create({ data: { key, name: key, group: 'transaction' }, select: { id: true } }))
    await prisma.rolePermission.create({ data: { roleId, permissionId: p.id } })
  }
  await prisma.userCompanyRole.create({ data: { companyId, userId, roleId } })
  return { companyId, userId }
}

const VENC = new Date(Date.UTC(2026, 10, 20, 12))
const payable = async (data: { description: string; amount: number; supplierId?: string; categoryId?: string }) =>
  (await prisma.transaction.create({
    data: { ...data, type: 'DEBIT', date: VENC, dueDate: VENC, lifecycle: 'PAYABLE', status: 'PENDING', origin: 'MANUAL', bankAccountId: null },
    select: { id: true },
  })).id

const como = (userId: string) => { sessao.userId = userId }
const reqGet = (empresaId: string) => new NextRequest(`http://t/api/contas-a-pagar/removidas?empresaId=${empresaId}&dias=90`)
const reqPost = (body: unknown) => new NextRequest('http://t/api/contas-a-pagar/removidas/restaurar', { method: 'POST', body: JSON.stringify(body) })

interface Linha { auditId: string; idOriginal: string | null; descricao: string; parecidas: Array<{ id: string; descricao: string }> }
async function lixeiraDe(userId: string, empresaId: string): Promise<{ status: number; linhas: Linha[] }> {
  como(userId)
  const r = await listar(reqGet(empresaId))
  const j = (await r.json()) as { removidas?: Linha[] }
  return { status: r.status, linhas: j.removidas ?? [] }
}
const contas = (companyId: string) =>
  prisma.transaction.count({ where: { OR: [{ supplier: { companyId } }, { category: { companyId } }] } })

beforeAll(async () => {
  await limpar()
  const a = await empresaComDono(CNPJ_A, EMAIL_A, 'EMPRESA A LIXEIRA TESTE')
  const b = await empresaComDono(CNPJ_B, EMAIL_B, 'EMPRESA B LIXEIRA TESTE')
  Object.assign(ids, { A: a.companyId, donoA: a.userId, B: b.companyId, donoB: b.userId })
  ids.fornA = (await prisma.supplier.create({ data: { companyId: ids.A, razaoSocial: 'FORN A' }, select: { id: true } })).id
  ids.fornB = (await prisma.supplier.create({ data: { companyId: ids.B, razaoSocial: 'FORN B' }, select: { id: true } })).id
  ids.catA = (await prisma.category.create({ data: { companyId: ids.A, name: 'Despesa A', type: 'EXPENSE' }, select: { id: true } })).id
  ids.catB = (await prisma.category.create({ data: { companyId: ids.B, name: 'Despesa B', type: 'EXPENSE' }, select: { id: true } })).id

  // em B: uma conta SEM banco, com fornecedor de B, apagada pelo DELETE real · e uma conta VIVA sem banco nem fornecedor
  ids.apagadaB = await payable({ description: 'CONTA DE B APAGADA', amount: 777.77, supplierId: ids.fornB })
  ids.vivaB = await payable({ description: 'CONTA VIVA DE B', amount: 333.33, categoryId: ids.catB })
  // em A: uma apagada com fornecedor e uma apagada só com categoria (o retrato sem fornecedor — 13 das 18 em prod)
  ids.apagadaA = await payable({ description: 'CONTA DE A APAGADA', amount: 555.55, supplierId: ids.fornA })
  ids.apagadaASemForn = await payable({ description: 'CONTA DE A SEM FORNECEDOR', amount: 333.33, categoryId: ids.catA })

  como(ids.donoB)
  expect((await apagar(new NextRequest(`http://t/api/contas-a-pagar/${ids.apagadaB}`, { method: 'DELETE' }), { params: Promise.resolve({ id: ids.apagadaB }) })).status).toBe(200)
  como(ids.donoA)
  for (const id of [ids.apagadaA, ids.apagadaASemForn]) {
    expect((await apagar(new NextRequest(`http://t/api/contas-a-pagar/${id}`, { method: 'DELETE' }), { params: Promise.resolve({ id }) })).status).toBe(200)
  }
  ids.auditB = (await prisma.auditLog.findFirstOrThrow({ where: { entityId: ids.apagadaB, action: 'DELETE' }, select: { id: true } })).id
  ids.auditA = (await prisma.auditLog.findFirstOrThrow({ where: { entityId: ids.apagadaA, action: 'DELETE' }, select: { id: true } })).id
  // T5: um registro ANTIGO de A sem nenhum ramo de posse no retrato (só descrição e valor)
  ids.auditSemRamo = (await prisma.auditLog.create({
    data: { companyId: ids.A, userId: ids.donoA, userName: 'dono', userEmail: EMAIL_A, action: 'DELETE', entityType: 'Transaction', entityId: 'sem-ramo-lixeira-posse',
      metadata: JSON.stringify({ description: 'RETRATO SEM RAMO', amount: 12.34, source: 'contas-a-pagar DELETE' }) },
    select: { id: true },
  })).id
}, 60_000)
afterAll(limpar)

describe('PASSO 1 — a lixeira só mostra o que é da empresa', () => {
  it('T1 dono de A: a conta apagada de B não vem — nem como removida, nem como "parecida"', async () => {
    const { status, linhas } = await lixeiraDe(ids.donoA, ids.A)
    expect(status).toBe(200)
    expect(linhas.map((l) => l.idOriginal)).not.toContain(ids.apagadaB)
    const parecidas = linhas.flatMap((l) => l.parecidas.map((p) => p.id))
    expect(parecidas, 'a conta VIVA de B (sem banco, mesmo valor e vencimento) vazou como parecida na lixeira de A').not.toContain(ids.vivaB)
  })

  it('T1 dono de A pedindo a lixeira de B: 403, nada vem', async () => {
    const { status, linhas } = await lixeiraDe(ids.donoA, ids.B)
    expect(status).toBe(403)
    expect(linhas).toEqual([])
  })

  it('T2 dono de B: a conta apagada de B vem', async () => {
    const { status, linhas } = await lixeiraDe(ids.donoB, ids.B)
    expect(status).toBe(200)
    expect(linhas.map((l) => l.idOriginal)).toContain(ids.apagadaB)
  })

  it('T3 dono de A não perde nada: as duas apagadas sem banco vêm, e a parecida DE A ainda avisa', async () => {
    const vivaA = await payable({ description: 'CONTA VIVA DE A', amount: 333.33, categoryId: ids.catA })
    const { linhas } = await lixeiraDe(ids.donoA, ids.A)
    expect(linhas.map((l) => l.idOriginal)).toEqual(expect.arrayContaining([ids.apagadaA, ids.apagadaASemForn]))
    const daSemForn = linhas.find((l) => l.idOriginal === ids.apagadaASemForn)!
    expect(daSemForn.parecidas.map((p) => p.id), 'o aviso de duplicata da própria empresa sumiu junto').toContain(vivaA)
    await prisma.transaction.delete({ where: { id: vivaA } })
  })

  it('T4 POST restaurar como A num item de B: recusa (404) e nada é criado', async () => {
    const antesA = await contas(ids.A); const antesB = await contas(ids.B)
    como(ids.donoA)
    const r = await restaurar(reqPost({ empresaId: ids.A, auditId: ids.auditB }))
    expect([403, 404]).toContain(r.status)
    expect(await contas(ids.A)).toBe(antesA)
    expect(await contas(ids.B)).toBe(antesB)
  })

  it('T4 POST restaurar como A dizendo que é B: 403 e nada é criado', async () => {
    const antesB = await contas(ids.B)
    como(ids.donoA)
    const r = await restaurar(reqPost({ empresaId: ids.B, auditId: ids.auditB }))
    expect(r.status).toBe(403)
    expect(await contas(ids.B)).toBe(antesB)
  })

  it('T4 negativo: o dono de A restaura a SUA, e ela volta em A', async () => {
    const antesA = await contas(ids.A)
    como(ids.donoA)
    const r = await restaurar(reqPost({ empresaId: ids.A, auditId: ids.auditA }))
    expect(r.status).toBe(200)
    expect(await contas(ids.A)).toBe(antesA + 1)
  })

  it('T5 retrato sem nenhum ramo de posse: aparece SÓ na empresa do registro, nunca na outra', async () => {
    expect((await lixeiraDe(ids.donoA, ids.A)).linhas.map((l) => l.auditId)).toContain(ids.auditSemRamo)
    expect((await lixeiraDe(ids.donoB, ids.B)).linhas.map((l) => l.auditId)).not.toContain(ids.auditSemRamo)
  })
})

describe('PASSO 1 — na TELA, como o dono abre', () => {
  let dir = ''; let js = ''; let css = ''; let browser: Browser
  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), 'lixeira-posse-'))
    ;[js, css] = await Promise.all([empacotarPagina(dir, 'contas-a-pagar/removidas', { comEmpresa: true }), compilarCssDoApp()])
    browser = await chromium.launch()
  }, 120_000)
  afterAll(async () => { await browser?.close(); if (dir) rmSync(dir, { recursive: true, force: true }) })

  it('a lixeira de A, desenhada, não mostra nenhum texto das contas de B', async () => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
    const erros: string[] = []
    page.on('pageerror', (e) => erros.push(String(e)))
    await page.route('**/*', async (route) => {
      const u = new URL(route.request().url())
      const json = (b: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(b) })
      if (u.pathname === '/contas-a-pagar/removidas') return route.fulfill({ contentType: 'text/html', body: htmlDaPagina('pagina.js') })
      if (u.pathname === '/pagina.js') return route.fulfill({ contentType: 'application/javascript', body: js })
      if (u.pathname === '/app.css') return route.fulfill({ contentType: 'text/css', body: css })
      if (u.pathname === '/api/empresas') return json({ empresas: [{ id: ids.A, name: 'EMPRESA A', tradeName: null }] })
      if (u.pathname === '/api/empresas/atual') return json({ ok: true })
      if (u.pathname === '/api/contas-a-pagar/removidas') {
        // ⭐ a ROTA REAL responde, com o dono de A logado
        como(ids.donoA)
        const r = await listar(new NextRequest(`http://t${u.pathname}${u.search}`))
        return route.fulfill({ status: r.status, contentType: 'application/json', body: await r.text() })
      }
      return json({ erro: 'fora do teste' }, 503)
    })
    await page.goto(`http://tela.test/contas-a-pagar/removidas?empresaId=${ids.A}`)
    await page.waitForSelector('text=CONTA DE A SEM FORNECEDOR')
    const texto = await page.evaluate(() => document.body.innerText)
    expect(texto).toContain('CONTA DE A APAGADA')
    expect(texto, 'a conta viva de B apareceu no quadro "já existe conta parecida" da lixeira de A').not.toContain('CONTA VIVA DE B')
    expect(texto).not.toContain('CONTA DE B APAGADA')
    expect(erros).toEqual([])
    await page.close()
  }, 60_000)
})
