/**
 * ⭐⭐⭐ R96–R98 — A LISTA DA LEI v5 (30/11/2026). Banco de TESTE, pela ROTA REAL da lista e do lote
 * (só a autenticação é simulada). Provas da emenda, uma a uma:
 *  1. "Todas" = vencidas no topo … pagas no FIM, e dentro de cada grupo a ordem da lei
 *     (vencidas = maior atraso; hoje/a vencer = mais próximas; pagas = MAIS RECENTES).
 *  2. grupo com 300+ contas abre INTEIRO por rolagem contínua (lotes), sem página e sem repetir.
 *  3. a conta de cada aba = a régua da tela (as medidas dos cartões) = o total do grupo.
 *  4. o atalho "7d" do período = a aba antiga "A vencer 7d" (mesmas contas).
 *  5. paga SEM conta de saída: a linha oferece "declarar", e o clique (o MESMO corpo) conclui —
 *     ganha a conta e entra no DRE realizado.
 */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { prisma } from '@/lib/db'
import { diaEmBrasilia } from '@/lib/datas/relogio-de-brasilia'
import { getSavedView } from '../saved-views'
import { lerQuandoVence } from '../quando-vence'
import {
  gruposDaAba, ordemDoGrupo, periodoDoAtalho, linhaDaLei, corpoDoDeclarar, contagemDasAbas, aindaTem,
  LOTE_DA_ROLAGEM, statusNoGrupo, type Grupo, type LinhaFonte,
} from '../lista-da-lei'
import { computeDreResult } from '@/app/api/empresas/[id]/dre/route'

const CNPJ = '30112921000258' // ⚠️ exclusivo deste arquivo
const EMAIL = 'lista-v5@teste.local'
let ctxAuth: unknown = null
vi.mock('@/lib/auth/rbac', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/auth/rbac')>()
  return { ...actual, getAuthContext: async () => ctxAuth }
})
const lista = await import('@/app/api/contas-a-pagar/route')
const lote = await import('@/app/api/empresas/[id]/contas-pagar/bulk/route')

async function limpar() {
  const co = await prisma.company.findFirst({ where: { cnpj: CNPJ }, select: { id: true } })
  if (!co) return
  const contas = (await prisma.bankAccount.findMany({ where: { companyId: co.id }, select: { id: true } })).map((c) => c.id)
  await prisma.auditLog.deleteMany({ where: { companyId: co.id } })
  const w = { OR: [{ bankAccountId: { in: contas } }, { supplier: { companyId: co.id } }, { category: { companyId: co.id } }] }
  await prisma.transaction.updateMany({ where: w, data: { reconciledWithId: null } })
  await prisma.transaction.deleteMany({ where: w })
  await prisma.company.delete({ where: { id: co.id } }).catch(() => {})
  await prisma.user.deleteMany({ where: { email: EMAIL } })
}

const hoje = diaEmBrasilia(new Date())
const dia = (d: number) => new Date(Date.parse(`${hoje}T00:00:00Z`) + d * 86_400_000)
let companyId = '', banco = '', cat = '', sup = '', torta = ''

beforeAll(async () => {
  await limpar()
  companyId = (await prisma.company.create({ data: { name: 'lista v5', cnpj: CNPJ }, select: { id: true } })).id
  const user = await prisma.user.create({ data: { email: EMAIL, name: 'dono', password: 'x' }, select: { id: true } })
  ctxAuth = { user: { id: user.id, name: 'dono', email: EMAIL }, company: { id: companyId }, role: { id: 'r', name: 'OWNER', isSystemDefault: true }, permissions: ['*'], requirePermission: () => {} }
  banco = (await prisma.bankAccount.create({ data: { companyId, name: 'banrisul', bankCode: '041', balance: 0, accountType: 'CHECKING' }, select: { id: true } })).id
  cat = (await prisma.category.create({ data: { companyId, name: 'Energia Elétrica', type: 'EXPENSE', dreGroup: 'DESPESAS_ADMINISTRATIVAS' }, select: { id: true } })).id
  sup = (await prisma.supplier.create({ data: { companyId, razaoSocial: 'CEEE EQUATORIAL' }, select: { id: true } })).id
  const base = { type: 'DEBIT', lifecycle: 'PAYABLE', status: 'PENDING', origin: 'MANUAL', supplierId: sup, categoryId: cat }
  const abertas = [
    { amount: 10, dueDate: dia(-3) }, { amount: 11, dueDate: dia(-20) }, { amount: 12, dueDate: dia(-10) }, // vencidas
    { amount: 13, dueDate: dia(0) }, // hoje
    { amount: 14, dueDate: dia(30) }, { amount: 15, dueDate: dia(2) }, { amount: 16, dueDate: dia(5) }, // a vencer
  ]
  for (const a of abertas) await prisma.transaction.create({ data: { ...base, description: `CEEE EQUATORIAL — conta ${a.amount}`, date: a.dueDate, ...a } as never })
  // 320 a vencer depois da 2ª semana (o grupo de 300+)
  await prisma.transaction.createMany({
    data: Array.from({ length: 320 }, (_, k) => ({ ...base, amount: 1, description: `lote ${k}`, date: dia(40 + (k % 50)), dueDate: dia(40 + (k % 50)) })) as never,
  })
  // pagas do mês (horas diferentes do MESMO dia → a mais recente é a das 15h)
  for (const [h, v] of [[9, 21], [15, 23], [12, 22]] as const) {
    await prisma.transaction.create({ data: { ...base, lifecycle: 'EFFECTED', status: 'RECONCILED', bankAccountId: banco, amount: v, description: `paga ${v}`, date: dia(-1), dueDate: dia(-1), paymentDate: new Date(`${hoje}T${String(h).padStart(2, '0')}:00:00Z`) } as never })
  }
  // a torta: paga SEM conta de saída (a de 651,00)
  torta = (await prisma.transaction.create({ data: { ...base, amount: 651, description: 'conta de 651', date: dia(0), dueDate: dia(-4), paymentDate: new Date(`${hoje}T10:00:00Z`), status: 'RECONCILED' } as never, select: { id: true } })).id
})
afterAll(limpar)

type Resp = { items: Array<LinhaFonte & { id: string; amount: number; dueDate: string | null; paymentDate: string | null }>; paginacao: { total: number; totalValor: number }; medidasDoTempo?: Record<string, { contagem: number; total: number }>; kpis?: { countPagas: number; totalPagas: number } }
async function get(qs: Record<string, string>): Promise<Resp> {
  const u = new URL('http://localhost:3000/api/contas-a-pagar')
  for (const [k, v] of Object.entries({ empresaId: companyId, ...qs })) u.searchParams.set(k, v)
  const r = await lista.GET(new NextRequest(u))
  expect(r.status).toBe(200)
  return r.json()
}
// ⭐ o grupo pede EXATAMENTE como a tela pede: status do filtro (padrão "Pendentes") pela regra `statusNoGrupo`
const grupo = (g: Grupo, extra: Record<string, string> = {}, page = 1) => {
  const st = statusNoGrupo(g, 'PENDING')
  return get({ escopo: g, ...(st ? { status: st } : {}), ordem: 'lei', soLinhas: '1', page: String(page), limit: String(LOTE_DA_ROLAGEM), ...extra })
}

describe('⭐⭐⭐ R97 — um clique abre tudo na mesma tela', () => {
  it('"Todas" = vencidas no TOPO e pagas no FIM; dentro: maior atraso · mais próximas · MAIS RECENTES', async () => {
    expect(gruposDaAba('TODAS')).toEqual(['VENCIDA', 'VENCE_HOJE', 'A_PAGAR', 'PAGA'])
    const venc = await grupo('VENCIDA')
    expect(venc.items.map((i) => i.amount)).toEqual([11, 12, 10]) // −20d, −10d, −3d
    const hj = await grupo('VENCE_HOJE')
    expect(hj.items.map((i) => i.amount)).toEqual([13])
    const av = await grupo('A_PAGAR')
    expect(av.items.slice(0, 3).map((i) => i.amount)).toEqual([15, 16, 14]) // +2d, +5d, +30d
    const pg = await grupo('PAGA')
    expect(pg.items.map((i) => i.amount)).toEqual([23, 22, 651, 21]) // 15h, 12h, 10h, 9h
    expect(ordemDoGrupo('PAGA')[0]).toEqual({ paymentDate: 'desc' })
  })

  it('grupo com 300+ contas abre INTEIRO por rolagem contínua — lotes até acabar, sem repetir nem pular', async () => {
    const ids = new Set<string>()
    let page = 1, total = 0
    for (;;) {
      const r = await grupo('A_PAGAR', {}, page)
      total = r.paginacao.total
      for (const i of r.items) ids.add(i.id)
      if (!aindaTem(ids.size, total) || r.items.length === 0) break
      page++
    }
    expect(total).toBe(323)
    expect(ids.size).toBe(323)
    expect(page).toBe(Math.ceil(323 / LOTE_DA_ROLAGEM))
  })
})

describe('⭐⭐⭐ R96 — o filtro mora na mesa da tabela', () => {
  it('a conta de cada aba = a régua da tela (cartões) = o total do grupo aberto', async () => {
    const m = await get({ limit: '1' })
    const abas = contagemDasAbas(m.medidasDoTempo as never, { contagem: m.kpis!.countPagas, total: m.kpis!.totalPagas })
    expect(abas).toMatchObject({ VENCIDA: 3, VENCE_HOJE: 1, A_PAGAR: 323, PAGA: 4 })
    for (const g of ['VENCIDA', 'VENCE_HOJE', 'A_PAGAR', 'PAGA'] as const) expect((await grupo(g)).paginacao.total, g).toBe(abas[g])
  })

  it('o atalho "7d" do período = a aba antiga "A vencer 7d" (mesma porta, mesmas contas)', async () => {
    const antiga = getSavedView('a-vencer-7d').buildFilters(new Date())
    const atalho = periodoDoAtalho('7d')
    expect(atalho).toEqual({ dataDe: antiga.dataDe, dataAte: antiga.dataAte })
    const velha = await get({ dataDe: antiga.dataDe, dataAte: antiga.dataAte, status: antiga.status, dataField: 'dueDate', limit: '500' })
    // a aba velha era só PENDENTES → os 3 grupos em aberto com o atalho dão EXATAMENTE as mesmas contas
    const pendentesNovas = new Set<string>()
    for (const g of ['VENCIDA', 'VENCE_HOJE', 'A_PAGAR'] as const) for (const i of (await grupo(g, { dataDe: atalho.dataDe, dataAte: atalho.dataAte })).items) pendentesNovas.add(i.id)
    expect([...pendentesNovas].sort()).toEqual(velha.items.map((i) => i.id).sort())
    expect(velha.items.map((i) => i.amount).sort((a, b) => a - b)).toEqual([13, 15, 16])
  })
})

const iso = (d: number) => dia(d).toISOString().slice(0, 10)
describe('⭐⭐⭐ R160③④ — os 4 cards são SOBERANOS (lei docs/cap-referencia-v1-7.html)', () => {
  it('filtro de período/status/busca/sem-categoria/meio/recorte na mesa: os cards (número, contagem e RÓTULO) NÃO mudam', async () => {
    const limpo = await get({ limit: '1' })
    const sujos: Array<Record<string, string>> = [
      { dataDe: hoje, dataAte: iso(4), dataField: 'dueDate' },
      { status: 'PENDING', vencidasOnly: 'true' }, // (a busca `q` usa mode insensitive, só Postgres: coberta pelo teste puro da base)
      { semCategoria: 'true', meio: 'pix' },
      { escopo: 'A_PAGAR', dataDe: iso(1), dataAte: iso(3) },
    ]
    for (const f of sujos) {
      const r = await get({ limit: '1', ...f })
      expect(r.medidasDoTempo, JSON.stringify(f)).toEqual(limpo.medidasDoTempo)
      expect(r.kpis, JSON.stringify(f)).toEqual(limpo.kpis)
    }
    // e a lista (a MESA) obedece o filtro: o período de hoje a +4 dias tem só 13 e 15
    const mesa = await get({ dataDe: hoje, dataAte: iso(4), dataField: 'dueDate', status: 'PENDING', limit: '50' })
    expect(mesa.items.map((i) => i.amount).sort((a, b) => a - b)).toEqual([13, 15])
    // o rótulo é o FIXO da lei — nunca a janela do filtro
    const m = limpo.medidasDoTempo as unknown as Record<string, { rotulo: string }>
    expect(m.VENCIDA.rotulo).toBe('VENCIDAS')
    expect(m.A_PAGAR.rotulo).toBe('A VENCER · a partir de amanhã')
    expect(m.VENCE_HOJE.rotulo).toMatch(/^VENCE HOJE · [a-zá]{3} \d{2}\/\d{2}$/)
  })

  it('④ A TRAVA FECHA ao centavo: vencidas + hoje + a vencer (cards) ≡ Σ das semanas CIVIS do mês + meses seguintes (+ antes/sem data)', async () => {
    const r = await get({ limit: '1', dataDe: hoje, dataAte: hoje })
    const m = r.medidasDoTempo as Record<string, { contagem: number; total: number }>
    const cards = { n: m.VENCIDA.contagem + m.VENCE_HOJE.contagem + m.A_PAGAR.contagem, v: Math.round((m.VENCIDA.total + m.VENCE_HOJE.total + m.A_PAGAR.total) * 100) / 100 }
    const q = await lerQuandoVence(prisma, companyId, hoje)
    expect(q.total).toEqual(cards)
    // as caixas do mês são CIVIS: começam no dia 1 ou numa SEGUNDA, terminam num DOMINGO ou no último dia
    const [a, mm] = hoje.split('-').map(Number)
    const ultimo = new Date(Date.UTC(a, mm, 0)).toISOString().slice(0, 10)
    const dow = (d: string) => new Date(`${d}T12:00:00Z`).getUTCDay()
    for (const c of q.caixas.filter((x) => /^S\d$/.test(x.id))) {
      expect(c.de!.endsWith('-01') || dow(c.de!) === 1, `${c.rotulo} começa`).toBe(true)
      expect(c.ate === ultimo || dow(c.ate!) === 0, `${c.rotulo} termina`).toBe(true)
    }
  })
})

describe('⭐⭐⭐ R98 — a linha da lei, e o "declarar" que conclui', () => {
  it('paga SEM conta de saída: a linha oferece declarar, o aviso aparece 1×; o clique (corpo da linha) grava e entra no DRE', async () => {
    const pg = await grupo('PAGA')
    const linha = pg.items.find((i) => i.id === torta)!
    const l = linhaDaLei(linha)
    expect(l).toMatchObject({ estado: 'PAGA', declarar: true, avisosSemBanco: 1, favorecido: 'CEEE EQUATORIAL', descricao: 'conta de 651' })
    expect(l.pagamento).toBe(`${hoje.slice(8, 10)}/${hoje.slice(5, 7)}`)

    const dre = async () => {
      const ini = new Date(`${hoje.slice(0, 7)}-01T00:00:00Z`), fim = new Date(`${hoje}T23:59:59Z`)
      const r = await computeDreResult(companyId, { startDate: ini, endDate: fim, regime: 'cash', view: 'realizado', searchRange: { start: ini, end: fim }, comparison: undefined })
      return Math.round(Math.abs(r.totals.lucroLiquido ?? 0) * 100) / 100
    }
    const antes = await dre()
    const req = new NextRequest(new URL(`http://localhost:3000/api/empresas/${companyId}/contas-pagar/bulk`), {
      method: 'POST', body: JSON.stringify(corpoDoDeclarar(torta, banco)), headers: { 'content-type': 'application/json' },
    })
    const r = await lote.POST(req, { params: Promise.resolve({ id: companyId }) })
    expect(r.status).toBe(200)
    expect((await r.json()).success).toBe(1)
    const depois = await prisma.transaction.findUniqueOrThrow({ where: { id: torta }, select: { bankAccountId: true, lifecycle: true } })
    expect(depois).toMatchObject({ bankAccountId: banco, lifecycle: 'EFFECTED' })
    expect(Math.round((await dre() - antes) * 100) / 100).toBe(651)
    const l2 = linhaDaLei((await grupo('PAGA')).items.find((i) => i.id === torta)!)
    expect(l2).toMatchObject({ declarar: false, avisosSemBanco: 0, contaDeSaida: { tipo: 'conta', nome: 'banrisul', confere: true } })
  })
})
