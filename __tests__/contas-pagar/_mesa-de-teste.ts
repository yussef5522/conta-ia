/**
 * ⭐ (16/12) A MESA REAL NUM CHROMIUM — o harness das provas da Contas a Pagar v2.
 *
 * Semeia uma empresa de TESTE (CNPJ exclusivo deste arquivo) com contas em todos os estados, e serve ao navegador as
 * ROTAS REAIS da tela (`GET` de `app/api/**`, o dono autenticado pelo dublê do token que o arquivo de teste monta).
 * Escrita no navegador é 405 (a prova é de LEITURA da tela). O relógio é fixo no passado (terça 15/12/2026, 12h BRT)
 * dos DOIS lados: o servidor pelo `vi.setSystemTime` do arquivo; o navegador pelo `page.clock`.
 */
import type { Page, Route } from 'playwright'
import { NextRequest } from 'next/server'
import { prisma } from '@/lib/db'
import { GET as getEmpresas } from '@/app/api/empresas/route'
import { GET as getLista } from '@/app/api/contas-a-pagar/route'
import { GET as getIds } from '@/app/api/contas-a-pagar/ids/route'
import { GET as getRadar } from '@/app/api/empresas/[id]/contas-pagar/radar/route'
import { GET as getAging } from '@/app/api/empresas/[id]/contas-pagar/aging/route'
import { GET as getVarrer, POST as postVarrer } from '@/app/api/empresas/[id]/contas-pagar/varrer/route'
import { GET as getRecorrencia } from '@/app/api/empresas/[id]/contas-pagar/recorrencia/route'
import { GET as getHistoria } from '@/app/api/empresas/[id]/contas-pagar/[transactionId]/historia/route'
import { GET as getCategorias } from '@/app/api/empresas/[id]/categorias/route'
import { GET as getContas } from '@/app/api/contas-bancarias/route'
import { GET as getMe } from '@/app/api/empresas/[id]/me/route'
import { GET as getVisoes } from '@/app/api/saved-views/route'
import { htmlDaPagina } from '../_harness/pagina-no-chromium'

export const AGORA = new Date('2026-12-15T15:00:00.000Z') // terça 15/12/2026 12:00 BRT
export const CNPJ_MESA = '16122026000303' // ⚠️ exclusivo deste harness
export const CNPJ_OUTRA = '16122026000404' // a 2ª empresa do MESMO dono (R203 ⑥: o seletor global)
export const EMAIL_DONO = `mesa-v2-dono-${CNPJ_MESA}@teste.local`
export const EMAIL_VE = `mesa-v2-ve-${CNPJ_MESA}@teste.local`

export interface Mesa { empresa: string; outra: string; dono: string; so_ve: string; contas: Record<string, string> }

const d = (iso: string) => new Date(`${iso}T12:00:00.000Z`)

export async function limparMesa() {
  for (const cnpj of [CNPJ_MESA, CNPJ_OUTRA]) await limparEmpresa(cnpj)
  await prisma.user.deleteMany({ where: { email: { in: [EMAIL_DONO, EMAIL_VE] } } })
}
async function limparEmpresa(cnpj: string) {
  const co = await prisma.company.findFirst({ where: { cnpj }, select: { id: true } })
  if (co) {
    const bancos = (await prisma.bankAccount.findMany({ where: { companyId: co.id }, select: { id: true } })).map((b) => b.id)
    const ramos = { OR: [{ supplier: { companyId: co.id } }, { category: { companyId: co.id } }, { bankAccountId: { in: bancos } }] }
    await prisma.transaction.updateMany({ where: ramos, data: { reconciledWithId: null } })
    await prisma.transaction.deleteMany({ where: ramos })
    await prisma.auditLog.deleteMany({ where: { companyId: co.id } })
    await prisma.savedView.deleteMany({ where: { empresaId: co.id } })
    await prisma.supplier.deleteMany({ where: { companyId: co.id } })
    await prisma.category.deleteMany({ where: { companyId: co.id } })
    await prisma.bankAccountOpeningEvent.deleteMany({ where: { bankAccountId: { in: bancos } } }).catch(() => {})
    await prisma.bankAccount.deleteMany({ where: { companyId: co.id } })
    await prisma.userCompanyRole.deleteMany({ where: { companyId: co.id } })
    await prisma.role.deleteMany({ where: { companyId: co.id } })
    await prisma.userCompany.deleteMany({ where: { companyId: co.id } })
    await prisma.company.delete({ where: { id: co.id } })
  }
}

async function permissao(key: string) {
  return (await prisma.permission.findUnique({ where: { key }, select: { id: true } }))
    ?? prisma.permission.create({ data: { key, name: key, group: 'teste' }, select: { id: true } })
}

/** a empresa de teste: 2 vencidas · 2 de hoje · 3 a vencer · 3 pagas (conciliada · no caixa · aguardando) */
export async function semearMesa(): Promise<Mesa> {
  await limparMesa()
  const empresa = (await prisma.company.create({ data: { name: 'MESA V2 TESTE', cnpj: CNPJ_MESA }, select: { id: true } })).id
  const papel = async (email: string, nome: string, perms: string[]) => {
    const userId = (await prisma.user.create({ data: { email, name: nome, password: 'x' }, select: { id: true } })).id
    await prisma.userCompany.create({ data: { userId, companyId: empresa, role: nome === 'dono' ? 'OWNER' : 'VIEWER' } })
    const roleId = (await prisma.role.create({ data: { companyId: empresa, name: nome }, select: { id: true } })).id
    for (const k of perms) await prisma.rolePermission.create({ data: { roleId, permissionId: (await permissao(k)).id } })
    await prisma.userCompanyRole.create({ data: { companyId: empresa, userId, roleId } })
    return userId
  }
  const dono = await papel(EMAIL_DONO, 'dono', ['*'])
  const so_ve = await papel(EMAIL_VE, 'so-ve', ['*.view'])

  const stone = (await prisma.bankAccount.create({ data: { companyId: empresa, name: 'Stone', bankCode: '197', balance: 0 }, select: { id: true } })).id
  const cofre = (await prisma.bankAccount.create({ data: { companyId: empresa, name: 'caixa loja/cofre', accountType: 'CASH', balance: 0 }, select: { id: true } })).id
  const mp = (await prisma.category.create({ data: { companyId: empresa, name: 'Matéria-Prima – Alimentos', type: 'EXPENSE' }, select: { id: true } })).id
  const aluguel = (await prisma.category.create({ data: { companyId: empresa, name: 'Aluguel', type: 'EXPENSE' }, select: { id: true } })).id
  const forn = async (razaoSocial: string) => (await prisma.supplier.create({ data: { companyId: empresa, razaoSocial }, select: { id: true } })).id
  const fruta = await forn('CIA DA FRUTA COMERCIO LTDA')
  const box = await forn('BOX PAPER EMBALAGENS LTDA')
  const gallas = await forn('ABATEDOURO GALLAS LTDA')
  const novo = await forn('FORNECEDOR NOVO LTDA')

  const aberta = async (x: { v: number; venc: string; supplierId?: string; categoryId?: string; meio?: string; nota?: string; desc: string }) =>
    (await prisma.transaction.create({
      data: { type: 'DEBIT', lifecycle: 'PAYABLE', status: 'PENDING', origin: 'MANUAL', amount: x.v, description: x.desc, date: d(x.venc), dueDate: d(x.venc),
        supplierId: x.supplierId ?? null, categoryId: x.categoryId ?? null, meioPlanejado: x.meio ?? null, numeroNota: x.nota ?? null },
      select: { id: true },
    })).id
  const paga = async (x: { v: number; venc: string; pago: string; banco: string; supplierId?: string; categoryId?: string; desc: string; nota?: string }) =>
    (await prisma.transaction.create({
      data: { type: 'DEBIT', lifecycle: 'EFFECTED', status: 'RECONCILED', origin: 'MANUAL', amount: x.v, description: x.desc, date: d(x.pago), dueDate: d(x.venc), paymentDate: d(x.pago),
        bankAccountId: x.banco, supplierId: x.supplierId ?? null, categoryId: x.categoryId ?? null, numeroNota: x.nota ?? null },
      select: { id: true },
    })).id

  const contas: Record<string, string> = {
    venc1: await aberta({ v: 207, venc: '2026-12-14', supplierId: fruta, categoryId: mp, meio: 'pix', nota: '1218', desc: 'CIA DA FRUTA — NF 1218 (parcela 001)' }),
    venc2: await aberta({ v: 83.78, venc: '2026-12-10', supplierId: gallas, desc: 'GALLAS — NF 2058 (parcela R01)', nota: '2058' }),
    hoje1: await aberta({ v: 5975.71, venc: '2026-12-15', supplierId: box, meio: 'boleto', nota: '7146', desc: 'BOX PAPER — NF 7146 (parcela 001)' }),
    hoje2: await aberta({ v: 463.95, venc: '2026-12-15', supplierId: fruta, categoryId: mp, desc: 'CIA DA FRUTA — NF 1222' }),
    av1: await aberta({ v: 3867.89, venc: '2026-12-16', supplierId: gallas, desc: 'GALLAS — NF 293187 (parcela 001)', nota: '293187' }),
    av2: await aberta({ v: 1024, venc: '2026-12-22', supplierId: box, categoryId: mp, meio: 'pix', desc: 'BOX PAPER — NF 7150' }),
    av3: await aberta({ v: 2000, venc: '2027-01-05', supplierId: fruta, categoryId: aluguel, desc: 'aluguel janeiro' }),
    av4: await aberta({ v: 177, venc: '2026-12-18', supplierId: fruta, desc: 'CIA DA FRUTA — NF 1214', nota: '1214' }),
    av5: await aberta({ v: 624, venc: '2026-12-23', supplierId: novo, desc: 'FORNECEDOR NOVO — NF 130', nota: '130' }),
    paga1: await paga({ v: 511, venc: '2026-12-15', pago: '2026-12-15', banco: cofre, categoryId: aluguel, desc: 'entregadores delivery' }),
    paga2: await paga({ v: 3017.46, venc: '2026-12-14', pago: '2026-12-14', banco: stone, supplierId: gallas, categoryId: mp, desc: 'GALLAS — NF 1761446', nota: '1761446' }),
    paga3: await paga({ v: 300, venc: '2026-12-12', pago: '2026-12-12', banco: stone, supplierId: box, categoryId: mp, desc: 'BOX PAPER — NF 7100' }),
  }
  // a conciliada: o débito do extrato casado com a paga2 (R156 — CONCILIADA = tem vínculo com o extrato)
  const extrato = (await prisma.transaction.create({
    data: { type: 'DEBIT', lifecycle: 'EFFECTED', status: 'RECONCILED', origin: 'OFX', amount: 3017.46, description: 'PIX ENVIADO GALLAS', date: d('2026-12-14'), bankAccountId: stone },
    select: { id: true },
  })).id
  await prisma.transaction.update({ where: { id: contas.paga2 }, data: { reconciledWithId: extrato } })
  // ⭐ R203 ⑥ — a 2ª empresa do MESMO dono, com uma conta que só existe nela
  const outra = (await prisma.company.create({ data: { name: 'MESA V2 OUTRA', cnpj: CNPJ_OUTRA }, select: { id: true } })).id
  await prisma.userCompany.create({ data: { userId: dono, companyId: outra, role: 'OWNER' } })
  const roleOutra = (await prisma.role.create({ data: { companyId: outra, name: 'dono' }, select: { id: true } })).id
  await prisma.rolePermission.create({ data: { roleId: roleOutra, permissionId: (await permissao('*')).id } })
  await prisma.userCompanyRole.create({ data: { companyId: outra, userId: dono, roleId: roleOutra } })
  const fornOutra = (await prisma.supplier.create({ data: { companyId: outra, razaoSocial: 'FORNECEDOR DA OUTRA LTDA' }, select: { id: true } })).id
  contas.daOutra = (await prisma.transaction.create({
    data: { type: 'DEBIT', lifecycle: 'PAYABLE', status: 'PENDING', origin: 'MANUAL', amount: 99.9, description: 'CONTA DA OUTRA', date: d('2026-12-20'), dueDate: d('2026-12-20'), supplierId: fornOutra },
    select: { id: true },
  })).id
  return { empresa, outra, dono, so_ve, contas }
}

type H = (req: NextRequest, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>
const ROTAS: Array<[RegExp, H, string[]]> = [
  [/^\/api\/empresas$/, getEmpresas as unknown as H, []],
  [/^\/api\/contas-a-pagar$/, getLista as unknown as H, []],
  [/^\/api\/contas-a-pagar\/ids$/, getIds as unknown as H, []],
  [/^\/api\/empresas\/([^/]+)\/contas-pagar\/radar$/, getRadar as unknown as H, ['id']],
  [/^\/api\/empresas\/([^/]+)\/contas-pagar\/aging$/, getAging as unknown as H, ['id']],
  [/^\/api\/empresas\/([^/]+)\/contas-pagar\/varrer$/, getVarrer as unknown as H, ['id']],
  [/^\/api\/empresas\/([^/]+)\/contas-pagar\/recorrencia$/, getRecorrencia as unknown as H, ['id']],
  [/^\/api\/empresas\/([^/]+)\/contas-pagar\/([^/]+)\/historia$/, getHistoria as unknown as H, ['id', 'transactionId']],
  [/^\/api\/empresas\/([^/]+)\/categorias$/, getCategorias as unknown as H, ['id']],
  [/^\/api\/contas-bancarias$/, getContas as unknown as H, []],
  [/^\/api\/empresas\/([^/]+)\/me$/, getMe as unknown as H, ['id']],
  [/^\/api\/saved-views$/, getVisoes as unknown as H, []],
]

/** serve o pacote da página + as rotas REAIS; escrita = 405 (a prova é de leitura) */
export async function servirMesa(page: Page, js: string, css: string, quem: () => void, chamadas?: URL[], o: { dark?: boolean; escreveNoVarrer?: boolean; posts?: Array<{ path: string; body: unknown }> } = {}) {
  await page.route('**/*', async (route: Route) => {
    const req = route.request()
    const u = new URL(req.url())
    if (u.pathname === '/contas-a-pagar') return route.fulfill({ contentType: 'text/html', body: o.dark ? htmlDaPagina('pagina.js').replace('<html>', '<html class="dark">') : htmlDaPagina('pagina.js') })
    if (u.pathname === '/pagina.js') return route.fulfill({ contentType: 'application/javascript', body: js })
    if (u.pathname === '/app.css') return route.fulfill({ contentType: 'text/css', body: css })
    if (!u.pathname.startsWith('/api/')) return route.fulfill({ status: 404, body: '' })
    chamadas?.push(u)
    if (req.method() !== 'GET') {
      o.posts?.push({ path: u.pathname, body: req.postDataJSON() })
      // o VARRER pode gravar NO BANCO DE TESTE quando a prova pede o estado "feita" (R204 ③)
      if (o.escreveNoVarrer && /\/contas-pagar\/varrer$/.test(u.pathname)) {
        quem()
        const r = await postVarrer(new NextRequest(`http://t${u.pathname}`, { method: 'POST', body: req.postData() ?? '' }), { params: Promise.resolve({ id: u.pathname.split('/')[3]! }) })
        return route.fulfill({ status: r.status, contentType: 'application/json', body: await r.text() })
      }
      return route.fulfill({ status: 405, contentType: 'application/json', body: '{"erro":"só leitura"}' })
    }
    for (const [re, h, nomes] of ROTAS) {
      const m = u.pathname.match(re)
      if (!m) continue
      quem()
      const params = Object.fromEntries(nomes.map((n, i) => [n, m[i + 1]!]))
      const r = await h(new NextRequest(`http://t${u.pathname}${u.search}`), { params: Promise.resolve(params) })
      return route.fulfill({ status: r.status, contentType: 'application/json', body: await r.text() })
    }
    return route.fulfill({ status: 503, contentType: 'application/json', body: '{"erro":"fora do teste"}' })
  })
}
