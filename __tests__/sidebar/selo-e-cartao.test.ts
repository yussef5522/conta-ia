/**
 * ⛔⛔⛔ O SELO DO MENU É O NÚMERO DO CARTÃO DA TELA (18/12/2026 — conserto do Financeiro, B1).
 *
 * **Medido em 17/12:** a tela de Contas a Pagar dizia **VENCIDAS 30** e o selo do menu **81**. O selo tinha
 * régua própria (`dueDate < now` num TIMESTAMP, servidor em UTC) somada a *"vencendo em 3 dias"*; a tela
 * conta pelo DIA DO BRASIL (`whereDoStatus`). Às 23h30 de Brasília já é amanhã em UTC — a conta que vence
 * HOJE virava "vencida" no selo e "vence hoje" na tela.
 *
 * ⭐ O teste pergunta pras ROTAS (`/api/dashboard/badges` × `/api/contas-a-pagar` × `/api/contas-a-receber`),
 * com o relógio forjado às 23h30 de Brasília — nunca pra lib. Banco de teste real.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { NextRequest } from 'next/server'
import { prisma } from '@/lib/db'
import { signToken, COOKIE_NAME } from '@/lib/auth'

const P = `selo-cartao-${Date.now()}-${process.pid}`
/** ⭐ 09/12/2026 23:30 em Brasília = 10/12 02:30 UTC — o "hoje" do Brasil é 09/12 */
const AGORA = new Date('2026-12-10T02:30:00.000Z')
const ids = { empresa: '', dono: '', papel: '', forn: '', cli: '', txs: [] as string[] }
let tk = ''

const { GET: badges } = await import('@/app/api/dashboard/badges/route')
const { GET: contasAPagar } = await import('@/app/api/contas-a-pagar/route')
const { GET: contasAReceber } = await import('@/app/api/contas-a-receber/route')

function req(url: string) {
  return new NextRequest(`http://localhost${url}`, { headers: { cookie: `${COOKIE_NAME}=${tk}` } })
}

beforeAll(async () => {
  const cnpj = `${Date.now()}`.slice(-14).padStart(14, '6')
  ids.empresa = (await prisma.company.create({ data: { name: `${P}`, cnpj }, select: { id: true } })).id
  ids.dono = (await prisma.user.create({ data: { name: 'dono', email: `${P}@dev.local`, password: 'x' }, select: { id: true } })).id
  ids.papel = (await prisma.role.create({ data: { companyId: ids.empresa, name: `${P}-dono` }, select: { id: true } })).id
  const tudo = (await prisma.permission.findUnique({ where: { key: '*' }, select: { id: true } }))
    ?? (await prisma.permission.create({ data: { key: '*', name: '*', group: 'teste' }, select: { id: true } }))
  await prisma.rolePermission.create({ data: { roleId: ids.papel, permissionId: tudo.id } })
  await prisma.userCompanyRole.create({ data: { companyId: ids.empresa, userId: ids.dono, roleId: ids.papel } })
  await prisma.userCompany.create({ data: { companyId: ids.empresa, userId: ids.dono, role: 'OWNER' } })
  tk = await signToken({ sub: ids.dono, email: `${P}@dev.local`, name: 'dono', role: 'USER' } as never)
  ids.forn = (await prisma.supplier.create({ data: { companyId: ids.empresa, razaoSocial: `${P} FORN` }, select: { id: true } })).id
  ids.cli = (await prisma.customer.create({ data: { companyId: ids.empresa, razaoSocial: `${P} CLI` }, select: { id: true } })).id
  /** vencimento gravado ao meio-dia UTC (o formato das contas da casa) */
  const conta = async (lifecycle: 'PAYABLE' | 'RECEIVABLE', dia: string) => {
    const d = new Date(`${dia}T12:00:00.000Z`)
    const t = await prisma.transaction.create({
      data: {
        type: lifecycle === 'PAYABLE' ? 'DEBIT' : 'CREDIT', lifecycle, status: 'PENDING', origin: 'MANUAL', amount: 100,
        description: `${P} ${lifecycle} ${dia}`, date: d, dueDate: d,
        ...(lifecycle === 'PAYABLE' ? { supplierId: ids.forn } : { customerId: ids.cli }),
      },
      select: { id: true },
    })
    ids.txs.push(t.id)
  }
  // a pagar: 2 vencidas (07 e 08/12) · 2 que vencem HOJE (09/12) · 1 em 2 dias (11/12)
  for (const d of ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-09', '2026-12-11']) await conta('PAYABLE', d)
  // a receber: 1 atrasada (08/12) · 1 de hoje (09/12) · 1 em 2 dias (11/12)
  for (const d of ['2026-12-08', '2026-12-09', '2026-12-11']) await conta('RECEIVABLE', d)
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(AGORA)
})

afterAll(async () => {
  vi.useRealTimers()
  await prisma.transaction.deleteMany({ where: { id: { in: ids.txs } } }).catch(() => {})
  await prisma.supplier.deleteMany({ where: { id: ids.forn } }).catch(() => {})
  await prisma.customer.deleteMany({ where: { id: ids.cli } }).catch(() => {})
  await prisma.userCompanyRole.deleteMany({ where: { companyId: ids.empresa } }).catch(() => {})
  await prisma.userCompany.deleteMany({ where: { companyId: ids.empresa } }).catch(() => {})
  await prisma.role.deleteMany({ where: { id: ids.papel } }).catch(() => {})
  await prisma.user.deleteMany({ where: { id: ids.dono } }).catch(() => {})
  await prisma.company.deleteMany({ where: { id: ids.empresa } }).catch(() => {})
})

describe('⛔⛔ às 23h30 de Brasília, o selo do menu == o cartão da tela', () => {
  it('⛔⛔ Contas a Pagar: selo == cartão VENCIDAS (e as de HOJE não entram)', async () => {
    const selo = await (await badges(req(`/api/dashboard/badges?empresaId=${ids.empresa}`))).json()
    const tela = await (await contasAPagar(req(`/api/contas-a-pagar?empresaId=${ids.empresa}&limit=1`))).json()
    expect(tela.kpis.countVencido, 'o cartão da tela').toBe(2)
    expect(tela.kpis.countVenceHoje, 'as de hoje têm cartão próprio').toBe(2)
    expect(selo.contasAPagar.vencidas, 'o selo do menu').toBe(tela.kpis.countVencido)
  })

  it('⛔⛔ Contas a Receber: selo == cartão ATRASADAS', async () => {
    const selo = await (await badges(req(`/api/dashboard/badges?empresaId=${ids.empresa}`))).json()
    const tela = await (await contasAReceber(req(`/api/contas-a-receber?empresaId=${ids.empresa}&status=PENDING`))).json()
    expect(tela.kpis.countVencido, 'o cartão ATRASADAS da tela').toBe(1)
    expect(selo.contasAReceber.vencidas, 'o selo do menu').toBe(tela.kpis.countVencido)
  })

  it('⛔ a sidebar mostra SÓ o número do cartão (sem somar outra régua)', async () => {
    const src = readFileSync(join(process.cwd(), 'components/sidebar/global-sidebar.tsx'), 'utf-8')
      .replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
    expect(src).toMatch(/const apBadge = badges\?\.contasAPagar\?\.vencidas \?\? 0/)
    expect(src).toMatch(/const arBadge = badges\?\.contasAReceber\?\.vencidas \?\? 0/)
    expect(src, 'a soma com o "3 dias" voltou').not.toMatch(/vencendoEm3Dias/)
  })
})

describe('⛔⛔ DONO ÚNICO — a rota do selo não tem régua própria de vencimento', () => {
  const rota = readFileSync(join(process.cwd(), 'app/api/dashboard/badges/route.ts'), 'utf-8')
    .replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1')
  it('⛔ nenhum where de vencimento/ciclo de vida no arquivo (sem comentário)', () => {
    for (const proibido of [/\bdueDate\b/, /\blifecycle\b/, /\blt:\s*now\b/, /\bin3Days\b/]) {
      expect(rota, `régua própria no selo: ${proibido}`).not.toMatch(proibido)
    }
  })
  it('⭐ e os dois selos USAM as funções das telas', () => {
    expect(rota).toMatch(/prisma\.transaction\.count\(\{\s*where:\s*whereDoCartaoEmAberto\(empresaId,\s*'VENCIDA',\s*now\)/)
    expect(rota).toMatch(/prisma\.transaction\.count\(\{\s*where:\s*whereDoCartaoAtrasadas\(empresaId,\s*now\)/)
  })
})
