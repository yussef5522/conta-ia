// ⛔⛔⛔ TELA DE DINHEIRO EXIGE CHAVE DE DINHEIRO (06/09/2026).
//
// **INCIDENTE:** a conta do tablet da cozinha (`EXECUTOR_PRODUCAO`, uma chave só:
// `stock.executar`) abriu o `/dashboard` e viu **31 valores em reais** — saldo total,
// por banco, receita, despesa, fluxo de 6 meses. Iguais aos do dono.
//
// ⚠️ A SIDEBAR ESCONDIA e as APIs devolviam 403. A página server monta os dados por caminho
// PRÓPRIO — outra porta. É a régua que o dono ditou: *"cada página de dado sensível exige a
// chave do dado, não só a sidebar esconder o link"*.
//
//
// Este arquivo tem DUAS metades: a decisão (executada) e a COBERTURA — que desde 18/12 também é
// EXECUTADA (rotas e páginas de servidor chamadas de verdade, banco de teste real) + um varredor.

import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest'
import { readFileSync, readdirSync, statSync, existsSync } from 'fs'
import { join } from 'path'
import { NextRequest } from 'next/server'
import { prisma } from '@/lib/db'
import { signToken, COOKIE_NAME } from '@/lib/auth'
import { CURRENT_EMPRESA_COOKIE } from '@/lib/auth/current-empresa-cookie'
import { podeVerFinanceiro, telaInicialDe, ehChaveDeDinheiro } from '@/lib/auth/pode-ver-financeiro'
import { DEFAULT_ROLES, expandPermissions } from '@/lib/auth/permissions'

const EMPRESA = 'empresa-1'
const chavesDo = (papel: keyof typeof DEFAULT_ROLES) => expandPermissions([...DEFAULT_ROLES[papel].permissions])

describe('⛔⛔ a régua: chave de dinheiro abre tela de dinheiro', () => {
  it('⛔⛔ o TABLET (só stock.executar) NÃO vê financeiro — era o furo', () => {
    const tablet = chavesDo('EXECUTOR_PRODUCAO')
    expect(tablet).toEqual(['stock.executar'])
    expect(podeVerFinanceiro(tablet)).toBe(false)
  })

  it('⛔⛔ e a tela inicial dele é a COZINHA, não o dashboard', () => {
    expect(telaInicialDe(chavesDo('EXECUTOR_PRODUCAO'), EMPRESA)).toBe(`/cozinha/${EMPRESA}`)
  })

  it('⛔ nenhum papel de ESTOQUE vê financeiro — a fronteira do dono, na classe', () => {
    for (const papel of ['GERENTE_ESTOQUE', 'OPERADOR_ESTOQUE', 'LEITURA_ESTOQUE', 'EXECUTOR_PRODUCAO'] as const) {
      expect(podeVerFinanceiro(chavesDo(papel)), `${papel} vê financeiro`).toBe(false)
      expect(telaInicialDe(chavesDo(papel), EMPRESA), `${papel} caiu no dashboard`).not.toBeNull()
    }
  })

  it('⭐ e quem TEM dinheiro segue pro dashboard, como sempre', () => {
    for (const papel of ['OWNER', 'ADMIN', 'ACCOUNTANT', 'FINANCIAL', 'VIEWER'] as const) {
      expect(podeVerFinanceiro(chavesDo(papel)), `${papel} perdeu o dashboard`).toBe(true)
      expect(telaInicialDe(chavesDo(papel), EMPRESA)).toBeNull()
    }
  })

  it('⛔⛔ O GUARD ANTIGO deixava o tablet passar — é o red deste fix', () => {
    // a fórmula que estava no dashboard desde 30/08:
    const antigo = (ks: string[]) => {
      const c = new Set(ks)
      return !c.has('transaction.view') && !c.has('*') && c.has('stock.view')
    }
    // ⛔ pro tablet ela responde FALSE ("não é só estoque") → seguia pro dashboard
    expect(antigo(chavesDo('EXECUTOR_PRODUCAO'))).toBe(false)
    // ⭐ a régua nova responde certo
    expect(podeVerFinanceiro(chavesDo('EXECUTOR_PRODUCAO'))).toBe(false)
  })

  it('⭐ a régua é pelo DADO, não pelo papel: chave nova de estoque nasce sem ver', () => {
    expect(podeVerFinanceiro(['stock.qualquer_coisa_nova'])).toBe(false)
    expect(podeVerFinanceiro(['producao.executar', 'stock.view'])).toBe(false)
    // e chave nova de dinheiro é reconhecida pelo RECURSO, sem lista de ações
    expect(ehChaveDeDinheiro('transaction.acao_que_nao_existe_ainda')).toBe(true)
    expect(ehChaveDeDinheiro('dre.export')).toBe(true)
    expect(ehChaveDeDinheiro('stock.manage')).toBe(false)
  })

  it('⚠️ conjunto VAZIO não vê nada — e sem empresa vai pro dashboard (empty state honesto)', () => {
    expect(podeVerFinanceiro([])).toBe(false)
    // ⛔ mandar pra uma cozinha que não existe seria trocar o problema por tela quebrada
    expect(telaInicialDe([], null)).toBeNull()
  })

  it('⭐ o VIEWER (`*.view`) conta como financeiro — ele alcança transaction.view', () => {
    expect(ehChaveDeDinheiro('*.view')).toBe(true)
    expect(podeVerFinanceiro(['*.view'])).toBe(true)
  })
})

// ───────────────────────────────────────────────────────────────────────────────────
// ⛔⛔ A COBERTURA, REESCRITA PRA PROVAR USO (18/12/2026 — conserto do Financeiro, A6).
// ───────────────────────────────────────────────────────────────────────────────────
//
// ⚠️ O guard anterior aceitava a MENÇÃO `resolveEmpresaAccess` como trava: a Despesas chamava a porta
// SEM chave e com a empresa do COOKIE (carregando a do URL) — e passava verde. *Menção, não uso.*
// Agora são três partes:
//   (1) a LISTA FECHADA página/rota de dinheiro × chave;
//   (2) cada uma é EXECUTADA: membro SÓ-ESTOQUE → recusa (com a chave certa no 403); OWNER → passa;
//   (3) o VARREDOR: página server nova sob empresas/[id]/ ou rota nova em app/api/empresas/[id]/** sem a
//       trava, e fora das exceções COM MOTIVO, é vermelho.

const P = `acesso-fin-${Date.now()}-${process.pid}`
const cookiesDoTeste = new Map<string, string>()
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (n: string) => (cookiesDoTeste.has(n) ? { name: n, value: cookiesDoTeste.get(n) } : undefined),
    set: () => {}, delete: () => {}, has: (n: string) => cookiesDoTeste.has(n), getAll: () => [],
  }),
  headers: async () => new Headers(),
}))
class NaoAchou extends Error { constructor() { super('NOT_FOUND') } }
class Desviou extends Error { constructor(public destino: string) { super(`REDIRECT ${destino}`) } }
vi.mock('next/navigation', () => ({
  notFound: () => { throw new NaoAchou() },
  redirect: (d: string) => { throw new Desviou(d) },
  permanentRedirect: (d: string) => { throw new Desviou(d) },
}))
vi.mock('next/cache', () => ({
  unstable_cache: (fn: (...a: unknown[]) => unknown) => fn,
  revalidateTag: () => {}, revalidatePath: () => {}, unstable_noStore: () => {},
}))

type Rota = (req: NextRequest, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>
type Pagina = (p: { params: Promise<Record<string, string>>; searchParams: Promise<Record<string, string>> }) => Promise<unknown>

const ids = { a: '', b: '', dono: '', estoque: '', misto: '', conta: '', tx: '', cat: '', papeis: [] as string[] }
const tk: Record<'dono' | 'estoque' | 'misto', string> = { dono: '', estoque: '', misto: '' }

async function permissao(key: string) {
  return (await prisma.permission.findUnique({ where: { key }, select: { id: true } }))
    ?? prisma.permission.create({ data: { key, name: key, group: 'teste' }, select: { id: true } })
}
async function papel(userId: string, companyId: string, perms: string[]) {
  const roleId = (await prisma.role.create({ data: { companyId, name: `${P}-${userId.slice(-6)}-${perms.join(',')}` }, select: { id: true } })).id
  ids.papeis.push(roleId)
  for (const k of perms) await prisma.rolePermission.create({ data: { roleId, permissionId: (await permissao(k)).id } })
  await prisma.userCompanyRole.create({ data: { companyId, userId, roleId } })
  await prisma.userCompany.create({ data: { userId, companyId, role: perms.includes('*') ? 'OWNER' : 'VIEWER' } })
}
const SO_ESTOQUE = ['stock.view', 'stock.manage']

function req(url: string, token: string, method = 'GET', body?: unknown) {
  return new NextRequest(`http://localhost${url}`, {
    method, headers: { cookie: `${COOKIE_NAME}=${token}`, 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}
const prm = (o: Record<string, string>) => ({ params: Promise.resolve(o) })

/** (1) A LISTA FECHADA DAS ROTAS — rota · verbo → chave (a do gesto equivalente de Contas a Pagar/Movimentações) */
interface CasoDeRota { rota: string; verbo: 'GET' | 'POST' | 'PATCH' | 'DELETE'; chave: string; chamar: (t: string) => Promise<Response> }
const ROTAS: CasoDeRota[] = []
/** (1) A LISTA FECHADA DAS PÁGINAS de servidor do Financeiro — página → chave */
interface CasoDePagina { pagina: string; chave: string; abrir: (quem: 'dono' | 'estoque' | 'misto') => Promise<unknown> }
const PAGINAS: CasoDePagina[] = []

/** o que a página devolve quando NEGA: ForbiddenState/NoAccessState, ou `notFound()`/`redirect` lançados */
type Veredito = { nega: boolean; como: string; chave?: string }
let ForbiddenState: unknown, NoAccessState: unknown
async function veredito(abrir: () => Promise<unknown>): Promise<Veredito> {
  try {
    const el = (await abrir()) as { type?: unknown; props?: { permission?: string } } | null
    if (el?.type === ForbiddenState) return { nega: true, como: 'ForbiddenState', chave: el?.props?.permission }
    if (el?.type === NoAccessState) return { nega: true, como: 'NoAccessState' }
    return { nega: false, como: 'renderizou' }
  } catch (e) {
    if (e instanceof NaoAchou) return { nega: true, como: 'notFound' }
    if (e instanceof Desviou) return { nega: true, como: `redirect ${e.destino}` }
    throw e
  }
}

beforeAll(async () => {
  process.env.CREDIT_CARD_PJ_ENABLED = 'true'
  ;({ ForbiddenState, NoAccessState } = await import('@/components/empresa/empty-empresa-state'))
  const cnpj = (n: number) => `${Date.now()}${n}`.slice(-14).padStart(14, '7')
  ids.a = (await prisma.company.create({ data: { name: `${P} A`, cnpj: cnpj(1) }, select: { id: true } })).id
  ids.b = (await prisma.company.create({ data: { name: `${P} B`, cnpj: cnpj(2) }, select: { id: true } })).id
  const usuario = async (s: string) => (await prisma.user.create({ data: { name: `T ${s}`, email: `${P}-${s}@dev.local`, password: 'x' }, select: { id: true } })).id
  ids.dono = await usuario('dono'); ids.estoque = await usuario('estoque'); ids.misto = await usuario('misto')
  await papel(ids.dono, ids.a, ['*'])
  await papel(ids.estoque, ids.a, SO_ESTOQUE)
  // ⭐ o MISTO tem dinheiro na B e só estoque na A — o caso do URL × cookie (A1/A2): cookie na B, URL na A
  await papel(ids.misto, ids.a, SO_ESTOQUE)
  await papel(ids.misto, ids.b, ['*'])
  for (const q of ['dono', 'estoque', 'misto'] as const) {
    const sub = ids[q]
    tk[q] = await signToken({ sub, email: `${P}-${q}@dev.local`, name: q, role: 'USER' } as never)
  }
  ids.conta = (await prisma.bankAccount.create({ data: { companyId: ids.a, name: `${P} banco`, bankCode: '001', balance: 0 }, select: { id: true } })).id
  ids.cat = (await prisma.category.create({ data: { companyId: ids.a, name: `${P} cat`, type: 'EXPENSE' }, select: { id: true } })).id
  ids.tx = (await prisma.transaction.create({
    data: { type: 'DEBIT', lifecycle: 'EFFECTED', status: 'PENDING', origin: 'OFX', amount: 10, description: `${P} linha`, date: new Date('2026-12-01T12:00:00Z'), bankAccountId: ids.conta },
    select: { id: true },
  })).id

  // ── as rotas, importadas DEPOIS dos mocks ──
  type M = Record<string, Rota>
  const lista = (await import('@/app/api/empresas/[id]/cartoes/route')) as unknown as M
  const cartao = (await import('@/app/api/empresas/[id]/cartoes/[cardId]/route')) as unknown as M
  const carteira = (await import('@/app/api/empresas/[id]/cartoes/carteira/route')) as unknown as M
  const pend = (await import('@/app/api/empresas/[id]/cartoes/pagamentos-pendentes/route')) as unknown as M
  const fila = (await import('@/app/api/empresas/[id]/cartoes/review-queue/route')) as unknown as M
  const casar = (await import('@/app/api/empresas/[id]/cartoes/[cardId]/casar-pagamento/route')) as unknown as M
  const prev = (await import('@/app/api/empresas/[id]/cartoes/[cardId]/importar-fatura/preview/route')) as unknown as M
  const conf = (await import('@/app/api/empresas/[id]/cartoes/[cardId]/importar-fatura/confirm/route')) as unknown as M
  const parcelas = (await import('@/app/api/empresas/[id]/emprestimos/parcelas-do-mes/route')) as unknown as M
  const lote = (await import('@/app/api/transacoes/lote/route')) as unknown as M
  const loteStatus = (await import('@/app/api/transacoes/lote/status/route')) as unknown as M
  const A = () => ids.a, CARD = 'c' + 'x'.repeat(24)
  const base = (s: string) => `/api/empresas/${A()}/cartoes${s}`
  ROTAS.push(
    { rota: 'cartoes', verbo: 'GET', chave: 'transaction.view', chamar: (t) => lista.GET(req(base(''), t), prm({ id: A() })) },
    { rota: 'cartoes', verbo: 'POST', chave: 'transaction.create', chamar: (t) => lista.POST(req(base(''), t, 'POST', {}), prm({ id: A() })) },
    { rota: 'cartoes/[cardId]', verbo: 'GET', chave: 'transaction.view', chamar: (t) => cartao.GET(req(base(`/${CARD}`), t), prm({ id: A(), cardId: CARD })) },
    { rota: 'cartoes/[cardId]', verbo: 'PATCH', chave: 'transaction.update', chamar: (t) => cartao.PATCH(req(base(`/${CARD}`), t, 'PATCH', {}), prm({ id: A(), cardId: CARD })) },
    { rota: 'cartoes/[cardId]', verbo: 'DELETE', chave: 'transaction.delete', chamar: (t) => cartao.DELETE(req(base(`/${CARD}`), t, 'DELETE'), prm({ id: A(), cardId: CARD })) },
    { rota: 'cartoes/carteira', verbo: 'GET', chave: 'transaction.view', chamar: (t) => carteira.GET(req(base('/carteira'), t), prm({ id: A() })) },
    { rota: 'cartoes/pagamentos-pendentes', verbo: 'GET', chave: 'transaction.view', chamar: (t) => pend.GET(req(base('/pagamentos-pendentes'), t), prm({ id: A() })) },
    { rota: 'cartoes/review-queue', verbo: 'GET', chave: 'transaction.view', chamar: (t) => fila.GET(req(base('/review-queue'), t), prm({ id: A() })) },
    { rota: 'cartoes/[cardId]/casar-pagamento', verbo: 'POST', chave: 'transaction.update', chamar: (t) => casar.POST(req(base(`/${CARD}/casar-pagamento`), t, 'POST', {}), prm({ id: A(), cardId: CARD })) },
    { rota: 'cartoes/[cardId]/casar-pagamento', verbo: 'DELETE', chave: 'transaction.update', chamar: (t) => casar.DELETE(req(base(`/${CARD}/casar-pagamento`), t, 'DELETE', {}), prm({ id: A(), cardId: CARD })) },
    { rota: 'cartoes/[cardId]/importar-fatura/preview', verbo: 'POST', chave: 'transaction.create', chamar: (t) => prev.POST(req(base(`/${CARD}/importar-fatura/preview`), t, 'POST', {}), prm({ id: A(), cardId: CARD })) },
    { rota: 'cartoes/[cardId]/importar-fatura/confirm', verbo: 'POST', chave: 'transaction.create', chamar: (t) => conf.POST(req(base(`/${CARD}/importar-fatura/confirm`), t, 'POST', {}), prm({ id: A(), cardId: CARD })) },
    { rota: 'emprestimos/parcelas-do-mes', verbo: 'GET', chave: 'transaction.view', chamar: (t) => parcelas.GET(req(`/api/empresas/${A()}/emprestimos/parcelas-do-mes`, t), prm({ id: A() })) },
    { rota: '/api/transacoes/lote', verbo: 'PATCH', chave: 'transaction.update', chamar: (t) => lote.PATCH(req('/api/transacoes/lote', t, 'PATCH', { transactionIds: [ids.tx], categoryId: ids.cat }), prm({})) },
    { rota: '/api/transacoes/lote/status', verbo: 'PATCH', chave: 'transaction.update', chamar: (t) => loteStatus.PATCH(req('/api/transacoes/lote/status', t, 'PATCH', { transactionIds: [ids.tx], status: 'PENDING' }), prm({})) },
  )

  // ── as páginas ──
  /** ⚠️ import LITERAL (o vite não resolve `@/` dentro de template) — a chave do mapa é o caminho da página */
  const MODULOS: Record<string, () => Promise<unknown>> = {
    'empresas/[id]/despesas/page': () => import('@/app/(dashboard)/empresas/[id]/despesas/page'),
    'empresas/[id]/relatorios/page': () => import('@/app/(dashboard)/empresas/[id]/relatorios/page'),
    'empresas/[id]/relatorios/analise-ia/page': () => import('@/app/(dashboard)/empresas/[id]/relatorios/analise-ia/page'),
    'empresas/[id]/relatorios/analise-variacao/page': () => import('@/app/(dashboard)/empresas/[id]/relatorios/analise-variacao/page'),
    'empresas/[id]/relatorios/categorias/page': () => import('@/app/(dashboard)/empresas/[id]/relatorios/categorias/page'),
    'empresas/[id]/relatorios/comparativo/page': () => import('@/app/(dashboard)/empresas/[id]/relatorios/comparativo/page'),
    'empresas/[id]/relatorios/dre-gerencial/page': () => import('@/app/(dashboard)/empresas/[id]/relatorios/dre-gerencial/page'),
    'empresas/[id]/relatorios/fluxo-caixa/page': () => import('@/app/(dashboard)/empresas/[id]/relatorios/fluxo-caixa/page'),
    'empresas/[id]/relatorios/fornecedores/page': () => import('@/app/(dashboard)/empresas/[id]/relatorios/fornecedores/page'),
    'empresas/[id]/relatorios/funcionarios/page': () => import('@/app/(dashboard)/empresas/[id]/relatorios/funcionarios/page'),
    'empresas/[id]/relatorios/variancias/page': () => import('@/app/(dashboard)/empresas/[id]/relatorios/variancias/page'),
    'empresas/[id]/contas/[contaId]/transacoes/[transacaoId]/editar/page': () => import('@/app/(dashboard)/empresas/[id]/contas/[contaId]/transacoes/[transacaoId]/editar/page'),
    'empresas/[id]/contas/[contaId]/transacoes/nova/page': () => import('@/app/(dashboard)/empresas/[id]/contas/[contaId]/transacoes/nova/page'),
    'empresas/[id]/contas-pagar/import/page': () => import('@/app/(dashboard)/empresas/[id]/contas-pagar/import/page'),
    'dashboard/page': () => import('@/app/(dashboard)/dashboard/page'),
  }
  const pg = async (m: string) => ((await MODULOS[m]()) as { default: Pagina }).default
  /** cookie: o dono e o só-estoque na A; o MISTO com o cookie na B (onde tem dinheiro) */
  const como = (q: 'dono' | 'estoque' | 'misto') => {
    cookiesDoTeste.clear()
    cookiesDoTeste.set(COOKIE_NAME, tk[q])
    cookiesDoTeste.set(CURRENT_EMPRESA_COOKIE, q === 'misto' ? ids.b : ids.a)
  }
  const abre = (m: string, chave: string, params: () => Record<string, string>, sp: Record<string, string> = {}) =>
    PAGINAS.push({ pagina: m, chave, abrir: async (q) => { como(q); const P2 = await pg(m); return P2({ params: Promise.resolve(params()), searchParams: Promise.resolve(sp) }) } })
  abre('empresas/[id]/despesas/page', 'transaction.view', () => ({ id: A() }))
  abre('empresas/[id]/relatorios/page', 'report.view', () => ({ id: A() }))
  for (const sub of ['analise-ia', 'analise-variacao', 'categorias', 'comparativo', 'dre-gerencial', 'fluxo-caixa', 'fornecedores', 'funcionarios', 'variancias']) {
    abre(`empresas/[id]/relatorios/${sub}/page`, 'dre.view', () => ({ id: A() }))
  }
  abre('empresas/[id]/contas/[contaId]/transacoes/[transacaoId]/editar/page', 'transaction.update', () => ({ id: A(), contaId: ids.conta, transacaoId: ids.tx }))
  abre('empresas/[id]/contas/[contaId]/transacoes/nova/page', 'transaction.create', () => ({ id: A(), contaId: ids.conta }))
  abre('empresas/[id]/contas-pagar/import/page', 'transaction.create', () => ({ id: A() }))
  abre('dashboard/page', 'transaction.view', () => ({}), { empresa: A() })
}, 60_000)

afterAll(async () => {
  const emp = [ids.a, ids.b].filter(Boolean)
  await prisma.auditLog.deleteMany({ where: { companyId: { in: emp } } }).catch(() => {})
  if (ids.tx) await prisma.transaction.deleteMany({ where: { id: ids.tx } }).catch(() => {})
  if (ids.cat) await prisma.category.deleteMany({ where: { id: ids.cat } }).catch(() => {})
  if (ids.conta) await prisma.bankAccount.deleteMany({ where: { id: ids.conta } }).catch(() => {})
  await prisma.userCompanyRole.deleteMany({ where: { companyId: { in: emp } } }).catch(() => {})
  await prisma.userCompany.deleteMany({ where: { companyId: { in: emp } } }).catch(() => {})
  await prisma.role.deleteMany({ where: { id: { in: ids.papeis } } }).catch(() => {})
  await prisma.user.deleteMany({ where: { email: { startsWith: P } } }).catch(() => {})
  await prisma.company.deleteMany({ where: { id: { in: emp } } }).catch(() => {})
})

describe('⛔⛔ (2) as ROTAS de dinheiro, executadas: só-estoque recusa com a chave certa · OWNER passa', () => {
  it('⭐ a lista fechada tem as 15 rotas (13 de Cartões · parcelas do mês · 2 do lote)', () => {
    expect(ROTAS.length).toBe(15)
  })
  it('⛔⛔ membro SÓ-ESTOQUE → 403, e o 403 diz a chave do gesto', async () => {
    const errados: string[] = []
    for (const c of ROTAS) {
      const res = await c.chamar(tk.estoque)
      const body = (await res.json().catch(() => ({}))) as { permission?: string }
      if (res.status !== 403 || body.permission !== c.chave) errados.push(`${c.verbo} ${c.rota} → ${res.status} ${body.permission ?? '(sem chave)'} (esperado 403 ${c.chave})`)
    }
    expect(errados, 'rota de dinheiro deixou passar o só-estoque').toEqual([])
  }, 60_000)
  it('⭐ OWNER passa a porta (o que vier depois — 200/400/404 — é da rota, nunca 401/403)', async () => {
    const barrados: string[] = []
    for (const c of ROTAS) {
      const res = await c.chamar(tk.dono)
      if (res.status === 401 || res.status === 403) barrados.push(`${c.verbo} ${c.rota} → ${res.status}`)
    }
    expect(barrados, 'a porta barrou o dono').toEqual([])
  }, 60_000)
})

describe('⛔⛔ (2) as PÁGINAS de servidor do Financeiro, executadas', () => {
  it('⛔⛔ membro SÓ-ESTOQUE (cookie na empresa) → recusa', async () => {
    const passaram: string[] = []
    for (const c of PAGINAS) {
      const v = await veredito(() => c.abrir('estoque'))
      if (!v.nega) passaram.push(c.pagina)
      if (v.como === 'ForbiddenState') expect(v.chave, `${c.pagina} negou com a chave errada`).toBe(c.chave)
    }
    expect(passaram, 'página de dinheiro abriu pro só-estoque').toEqual([])
  }, 120_000)
  it('⛔⛔ URL × COOKIE: dinheiro na B (cookie), só estoque na A (URL) → a página da A RECUSA', async () => {
    const passaram: string[] = []
    for (const c of PAGINAS) if (!(await veredito(() => c.abrir('misto'))).nega) passaram.push(c.pagina)
    expect(passaram, 'a página conferiu a empresa do cookie e mostrou a do URL').toEqual([])
  }, 120_000)
  it('⭐ OWNER → a página abre', async () => {
    const negaram: string[] = []
    for (const c of PAGINAS) { const v = await veredito(() => c.abrir('dono')); if (v.nega) negaram.push(`${c.pagina} (${v.como})`) }
    expect(negaram, 'a porta barrou o dono').toEqual([])
  }, 120_000)
})

// ── (3) O VARREDOR ─────────────────────────────────────────────────────────────────────
const RAIZ_REPO = process.cwd()
/** ⚠️ sem comentário: o arquivo que DOCUMENTA o defeito não pode ser o que o absolve */
const semComentario = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1')
function arquivos(dir: string, nome: string): string[] {
  if (!existsSync(dir)) return []
  const out: string[] = []
  for (const e of readdirSync(dir)) {
    const p = join(dir, e)
    if (statSync(p).isDirectory()) out.push(...arquivos(p, nome))
    else if (e === nome) out.push(p)
  }
  return out
}

/**
 * ⭐ A TRAVA DA PÁGINA = a porta chamada com a empresa DO URL e uma chave:
 * `resolveEmpresaAccess({ empresaId…, requirePermission… })`. ⛔ `resolveEmpresaAccess()` sem a empresa
 * do URL é exatamente o defeito da Despesas — não conta.
 */
function paginaTrava(src: string): boolean {
  for (const m of src.matchAll(/resolveEmpresaAccess\(\s*\{([^}]*)\}/g)) {
    if (/\bempresaId\b/.test(m[1]) && /\brequirePermission\b/.test(m[1])) return true
  }
  return /\.requirePermission\(|\bpermissionMatches\(/.test(src) && /userCompanyRole\.findFirst\(\s*\{\s*where:\s*\{[^}]*companyId:\s*empresaId/.test(src)
}

/** página server sob empresas/[id]/ que NÃO trava — cada uma com o MOTIVO (não é "lista do que ignorar") */
const PAGINAS_SEM_TRAVA: Record<string, string> = {
  'categorias/page.tsx': 'Categorias (cadastro, fora do Financeiro): casca server, dado pela API',
  'fornecedores/page.tsx': 'Fornecedores (cadastro): casca server, dado pela API',
  'imports/page.tsx': 'Importações: casca server, dado pela API',
  'pendentes/page.tsx': 'redirect pra Conciliação — não monta dado',
  'permissoes/page.tsx': 'Permissões: casca server, dado pela API (role.manage)',
  'regras/page.tsx': 'Regras: casca server, dado pela API',
  'retiradas/page.tsx': 'casca server que só monta os clientes; o dado vem de retiradas-*/pontes (requirePermission)',
  'estoque/producao/cadastros/page.tsx': 'Estoque (stock.*): casca server, dado por guardStock/requireStock',
  'estoque/producao/hoje/page.tsx': 'Estoque: casca server, dado por requireStock',
  'estoque/producao/pessoas/page.tsx': 'Estoque: casca server, dado por requireStock',
  'estoque/producao/por-dia/page.tsx': 'Estoque: casca server, dado por requireStock',
  'estoque/producao/relatorios/page.tsx': 'Estoque: casca server, dado por requireStock',
  'page.tsx': '⚠️ FORA DO FINANCEIRO (visão da empresa): só o vínculo legado — fica pra etapa da tela (relatório 18/12)',
  'editar/page.tsx': '⚠️ FORA DO FINANCEIRO (cadastro da empresa): só o vínculo — fica pra etapa da tela (relatório 18/12)',
  'contas/nova/page.tsx': '⚠️ FORA DO FINANCEIRO (cadastro de conta bancária): só o vínculo — etapa da tela',
  'contas/[contaId]/editar/page.tsx': '⚠️ FORA DO FINANCEIRO (cadastro de conta bancária): só o vínculo — etapa da tela',
  'socios/page.tsx': '⚠️ FORA DO FINANCEIRO (Sócios): casca server, dado pela API; confere o vínculo pelo COOKIE (a forma do defeito da Despesas, sem dinheiro no servidor) — etapa da tela',
  'socios/[socioId]/page.tsx': '⚠️ FORA DO FINANCEIRO (Sócios): idem — casca server, dado pela API; vínculo pelo cookie — etapa da tela',
  'usuarios/page.tsx': 'redirect pra select-and-redirect — não monta dado',
}

const TRAVA_DE_ROTA = /\.requirePermission\(|\brequireStock\(|\bguardStock\(|\bchaveDaRota\(/
/** handler sem trava em app/api/empresas/[id]/** — cada um com o MOTIVO */
const ROTAS_SEM_TRAVA: Record<string, string> = {
  'avisos/route.ts GET': 'avisos: filtra por SETOR das chaves (`setoresVisiveis(ctx.permissions)`) — quem não tem setor não vê aviso',
  'avisos/route.ts POST': 'avisos: recusa quem não tem setor visível (`setoresVisiveis(ctx.permissions)`)',
  'avisos/[avisoId]/route.ts PATCH': 'avisos: marcar lido o próprio aviso; filtrado pelo setor das chaves',
  'categorias/template-diff/route.ts GET': 'Categorias (cadastro, fora do Financeiro): só vínculo; não devolve dado de dinheiro',
  'me/route.ts GET': 'devolve as PRÓPRIAS chaves do usuário na empresa (é de onde o cliente as lê); getAuthContext barra não-membro',
  'select-and-redirect/route.ts GET': 'troca a empresa do cookie; prova o vínculo antes (guard seguranca/select-and-redirect-vinculo)',
}

function handlersSemTrava(): string[] {
  const raiz = join(RAIZ_REPO, 'app', 'api', 'empresas', '[id]')
  const out: string[] = []
  for (const f of arquivos(raiz, 'route.ts')) {
    const src = semComentario(readFileSync(f, 'utf-8'))
    const blocos = src.split(/\n(?=(?:export\s+)?(?:async\s+)?(?:function\s+\w+|const\s+\w+\s*=))/)
    /** função local que trava — o handler que a chama trava por ela (um nível) */
    const travadas = new Set<string>()
    for (const b of blocos) {
      const m = b.match(/^(?:export\s+)?(?:async\s+)?(?:function\s+(\w+)|const\s+(\w+))/)
      if (m && TRAVA_DE_ROTA.test(b)) travadas.add(m[1] ?? m[2])
    }
    for (const b of blocos) {
      const m = b.match(/^export\s+(?:async\s+)?(?:function|const)\s+(GET|POST|PUT|PATCH|DELETE)\b/)
      if (!m) continue
      const ok = TRAVA_DE_ROTA.test(b) || [...travadas].some((x) => new RegExp(`\\b${x}\\(`).test(b))
      if (!ok) out.push(`${f.slice(raiz.length + 1)} ${m[1]}`)
    }
  }
  return out.sort()
}

function paginasServerSemTrava(): { todas: string[]; sem: string[] } {
  const raiz = join(RAIZ_REPO, 'app', '(dashboard)', 'empresas', '[id]')
  const todas: string[] = [], sem: string[] = []
  for (const f of arquivos(raiz, 'page.tsx')) {
    const cru = readFileSync(f, 'utf-8')
    if (/^\s*['"]use client['"]/.test(semComentario(cru))) continue // cliente: não lê banco; o dado vem da rota (varrida abaixo)
    const rel = f.slice(raiz.length + 1)
    todas.push(rel)
    if (!paginaTrava(semComentario(cru))) sem.push(rel)
  }
  return { todas: todas.sort(), sem: sem.sort() }
}

describe('⛔⛔ (3) o VARREDOR — página/rota nova sem trava é vermelho', () => {
  it('⭐ achou o que varrer (não passa por estar vazio)', () => {
    expect(handlersSemTrava().length + paginasServerSemTrava().todas.length).toBeGreaterThan(20)
  })
  it('⛔⛔ toda rota em app/api/empresas/[id]/** trava — ou está nas exceções COM motivo', () => {
    expect(handlersSemTrava().filter((h) => !ROTAS_SEM_TRAVA[h]), 'rota sem requirePermission').toEqual([])
  })
  it('⛔⛔ toda página server sob empresas/[id]/ resolve o acesso PRA EMPRESA DO URL com chave — ou tem motivo', () => {
    expect(paginasServerSemTrava().sem.filter((p) => !PAGINAS_SEM_TRAVA[p]), 'página server sem trava').toEqual([])
  })
  it('⚠️ as exceções não viram paisagem: cada uma ainda existe E ainda não trava', () => {
    const h = new Set(handlersSemTrava()), p = new Set(paginasServerSemTrava().sem)
    const sobrando = [...Object.keys(ROTAS_SEM_TRAVA).filter((k) => !h.has(k)), ...Object.keys(PAGINAS_SEM_TRAVA).filter((k) => !p.has(k))]
    expect(sobrando, 'exceção sobrando (já trava, virou cliente ou sumiu)').toEqual([])
  })
  it('⛔ a lista fechada (1) e o varredor (3) falam das mesmas rotas: nenhuma da lista está nas exceções', () => {
    for (const c of ROTAS) for (const k of Object.keys(ROTAS_SEM_TRAVA)) expect(k.startsWith(c.rota)).toBe(false)
  })
})
