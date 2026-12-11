// ⭐ A GUARDA DAS SALAS (Sprint Admin 2, 02/12/2026; lei docs/admin-referencia-v5.html).
//
// "Tudo em admin.caixaos.com.br exige admin OWNER; usuário comum → 403 + rastro." UMA função decide,
// e toda rota das salas 1–3 começa por ela (antes não havia nome: era um `role !== 'OWNER'` inline em
// cada rota — REGRA 4, porta única).
//
//   - fora do host admin → 404 (o mundo comum nem sabe que a rota existe);
//   - sem sessão de admin → 401 (não há QUEM atribuir — o proxy já barra antes);
//   - gerenciador inativo → 401;
//   - gerenciador que NÃO é OWNER → **403 + rastro ADMIN_ACESSO_NEGADO gravado ANTES da resposta**.

import { NextResponse, type NextRequest } from 'next/server'
import { redirect } from 'next/navigation'
import { prisma as defaultPrisma } from '@/lib/db'
import { isAdminHost } from '@/lib/middleware/subdomain'
import { ADMIN_COOKIE_NAME, verifyAdminToken } from '@/lib/admin-auth/jwt'
import { ACAO, gravarRastro, origemDoPedido, type Db, type OrigemDoPedido } from './rastro'

export interface DonoProvado {
  id: string
  name: string
  email: string
  origem: OrigemDoPedido
  papel?: 'OWNER' | 'OPERADOR'
}

export type ResultadoDaGuarda = { ok: true; dono: DonoProvado } | { ok: false; response: NextResponse }

export type Papel = 'OWNER' | 'OPERADOR'

/**
 * A guarda com o PAPEL exigido. `exigirOwner` = só OWNER (as salas, o machado); `exigirGerenciador` = OPERADOR
 * ou OWNER — R162②: o SOCORRO da lista de usuários (reset · trocar e-mail · encerrar sessões) é dos dois,
 * como já era na tela antiga (R95: nada regride). Papel insuficiente → 403 + rastro ANTES da resposta.
 */
async function exigirPapel(req: NextRequest, db: Db, aceitos: readonly Papel[]): Promise<ResultadoDaGuarda> {
  if (!isAdminHost(req.headers.get('host'))) {
    return { ok: false, response: new NextResponse('Not Found', { status: 404 }) }
  }
  const token = req.cookies.get(ADMIN_COOKIE_NAME)?.value
  let sub: string | null = null
  if (token) {
    try {
      sub = (await verifyAdminToken(token)).sub
    } catch {
      sub = null
    }
  }
  if (!sub) return { ok: false, response: NextResponse.json({ erro: 'Não autenticado' }, { status: 401 }) }
  const g = await db.gerenciador.findUnique({
    where: { id: sub },
    select: { id: true, name: true, email: true, role: true, active: true },
  })
  if (!g || !g.active) return { ok: false, response: NextResponse.json({ erro: 'Sessão inválida' }, { status: 401 }) }
  const origem = origemDoPedido(req)
  if (!(aceitos as readonly string[]).includes(g.role)) {
    await gravarRastro(db, {
      gerenciadorId: g.id,
      acao: ACAO.ACESSO_NEGADO,
      metadata: { rota: req.nextUrl.pathname, metodo: req.method, papel: g.role },
      origem,
    })
    return { ok: false, response: NextResponse.json({ erro: 'Só o OWNER do painel pode fazer isto.' }, { status: 403 }) }
  }
  return { ok: true, dono: { id: g.id, name: g.name, email: g.email, origem, papel: g.role as Papel } }
}

export function exigirOwner(req: NextRequest, db: Db = defaultPrisma): Promise<ResultadoDaGuarda> {
  return exigirPapel(req, db, ['OWNER'])
}

export function exigirGerenciador(req: NextRequest, db: Db = defaultPrisma): Promise<ResultadoDaGuarda> {
  return exigirPapel(req, db, ['OWNER', 'OPERADOR'])
}

// ─────────────────────────────────────────────────────────── o mesmo contrato pras rotas das salas

import { ERRO_MUDOU_NO_MEIO, type Autor } from './acoes'

export function autorDe(dono: DonoProvado): Autor {
  return { gerenciadorId: dono.id, nome: dono.name, origem: dono.origem }
}

export async function lerCorpo(req: NextRequest): Promise<unknown> {
  try {
    return await req.json()
  } catch {
    return null
  }
}

/** traduz o resultado das ações pra resposta; erro inesperado vira 500 SEM a mensagem (pode carregar a URI) */
export async function responder(fn: () => Promise<{ ok: true } | { ok: false; status: number; erro: string }>): Promise<NextResponse> {
  try {
    const r = await fn()
    if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: r.status })
    return NextResponse.json(r)
  } catch (e) {
    if (e instanceof Error && e.message === ERRO_MUDOU_NO_MEIO) {
      return NextResponse.json({ erro: 'O registro mudou enquanto você agia — nada foi gravado. Recarregue a ficha.' }, { status: 409 })
    }
    console.error('[admin/salas] falha inesperada (detalhe omitido)')
    return NextResponse.json({ erro: 'Falha inesperada — nada foi gravado.' }, { status: 500 })
  }
}

/**
 * A mesma guarda pras PÁGINAS das salas (server component). Sem sessão (ou sessão inválida) → LOGIN.
 * Gerenciador que não é OWNER → `null` (a página mostra 403) + rastro.
 * ⚠️ Medido em prod (03/12): o rewrite do host admin (`/visao` → `/admin/visao`) acontece ANTES do gate
 * de sessão do proxy, então a página é a ÚNICA trava — como já era no `/dashboard` do Gerenciador velho.
 */
export async function exigirOwnerNaPagina(db: Db = defaultPrisma): Promise<DonoProvado | null> {
  const { cookies, headers } = await import('next/headers')
  const jar = await cookies()
  const h = await headers()
  const token = jar.get(ADMIN_COOKIE_NAME)?.value
  if (!token) redirect('/admin/login')
  let sub: string | null = null
  try {
    sub = (await verifyAdminToken(token)).sub
  } catch {
    sub = null
  }
  if (!sub) redirect('/admin/login')
  const g = await db.gerenciador.findUnique({ where: { id: sub }, select: { id: true, name: true, email: true, role: true, active: true } })
  if (!g || !g.active) redirect('/admin/login')
  const origem = origemDoPedido({ headers: h })
  if (g.role !== 'OWNER') {
    await gravarRastro(db, { gerenciadorId: g.id, acao: ACAO.ACESSO_NEGADO, metadata: { rota: 'página das salas', papel: g.role }, origem })
    return null
  }
  return { id: g.id, name: g.name, email: g.email, origem }
}

/**
 * R162 — a página da Sala 2 aceita OPERADOR (o socorro da lista de usuários é dele também). Devolve o papel;
 * a página mostra ao OPERADOR SÓ a seção de usuários (sem empresas, sem machado). Sem sessão → login.
 */
export async function exigirGerenciadorNaPagina(db: Db = defaultPrisma): Promise<(DonoProvado & { papel: 'OWNER' | 'OPERADOR' }) | null> {
  const { cookies, headers } = await import('next/headers')
  const jar = await cookies()
  const h = await headers()
  const token = jar.get(ADMIN_COOKIE_NAME)?.value
  if (!token) redirect('/admin/login')
  let sub: string | null = null
  try {
    sub = (await verifyAdminToken(token)).sub
  } catch {
    sub = null
  }
  if (!sub) redirect('/admin/login')
  const g = await db.gerenciador.findUnique({ where: { id: sub }, select: { id: true, name: true, email: true, role: true, active: true } })
  if (!g || !g.active) redirect('/admin/login')
  const origem = origemDoPedido({ headers: h })
  if (g.role !== 'OWNER' && g.role !== 'OPERADOR') {
    await gravarRastro(db, { gerenciadorId: g.id, acao: ACAO.ACESSO_NEGADO, metadata: { rota: 'página das salas', papel: g.role }, origem })
    return null
  }
  return { id: g.id, name: g.name, email: g.email, origem, papel: g.role }
}
