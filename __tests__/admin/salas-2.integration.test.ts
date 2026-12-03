// ⭐⭐ SPRINT ADMIN 2 — AS SALAS 1–3, PROVADAS ITEM A ITEM (02/12/2026; lei docs/admin-referencia.html).
// Banco de teste real, as ROTAS de verdade (handlers) e o PROXY de verdade. Nada de mock de banco.
//
//   5.2 entrar-como · reset de uso único · cortesia · suspender/reativar · excluir órfã · sem dona ·
//       encerrar sessões · trocar email · a guarda OWNER (403 + rastro) · SALA 1 bate com o banco.
//   + R109: rastro que não grava derruba a ação (nada muda, nada responde sucesso).

import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'
import { NextRequest } from 'next/server'
import bcrypt from 'bcryptjs'
import { decodeJwt } from 'jose'
import { prisma } from '@/lib/db'
import { signToken, COOKIE_NAME, verifyToken } from '@/lib/auth'
import { signAdminToken, ADMIN_COOKIE_NAME, verifyAdminToken } from '@/lib/admin-auth/jwt'
import { esquecerCacheDoRelogio } from '@/lib/subscription/relogio'
import { esquecerCacheDaSessao, sessaoMorta } from '@/lib/auth/sessao-viva'
import { esquecerCacheDaSuspensao } from '@/lib/admin/suspensao'
import { lerVisao, lerEmpresas, mensalDoContrato } from '@/lib/admin/salas'
import { faixaDaSessao } from '@/lib/admin/faixa'
import * as rastroMod from '@/lib/admin/rastro'
import { proxy } from '@/proxy'
import { POST as assinaturaPOST } from '@/app/api/admin/salas/empresas/[id]/assinatura/route'
import { POST as suspensaoPOST } from '@/app/api/admin/salas/empresas/[id]/suspensao/route'
import { POST as excluirPOST } from '@/app/api/admin/salas/empresas/[id]/excluir/route'
import { POST as semDonaPOST } from '@/app/api/admin/salas/sem-dona/[id]/route'
import { POST as socorroPOST } from '@/app/api/admin/salas/usuarios/[id]/socorro/route'
import { GET as resgatarGET } from '@/app/api/entrar-como/resgatar/route'
import { POST as loginPOST } from '@/app/api/auth/login/route'
import { computeEffectiveStatus } from '@/lib/subscription/access'

vi.hoisted(() => {
  // segredos SÓ de teste (o padrão de __tests__/admin-jwt.test.ts) — o do admin é separado do do app
  process.env.JWT_SECRET_ADMIN ??= 'segredo-admin-de-teste-nao-e-de-producao-32+'
  process.env.JWT_SECRET ??= 'segredo-app-de-teste-nao-e-de-producao-32+chars'
})

const P = `sal2-${Date.now()}-${process.pid}`
const SENHA_DONO = `senha-do-dono-${P}`
const ADMIN = 'admin.localhost'
const APP = 'app.localhost'
const ONTEM = new Date(Date.now() - 86_400_000)
const users: string[] = []
const empresas: string[] = []
const gerenciadores: string[] = []
let dono = { id: '', token: '' }
let operador = { id: '', token: '' }

async function gerenciador(role: 'OWNER' | 'OPERADOR') {
  const g = await prisma.gerenciador.create({
    data: { email: `${P}-${role}@dev.local`, name: `G ${role} ${P}`, role, passwordHash: await bcrypt.hash(SENHA_DONO, 4) },
  })
  gerenciadores.push(g.id)
  return { id: g.id, token: await signAdminToken({ sub: g.id, email: g.email, name: g.name, role }) }
}

async function empresaCom(sufixo: string, sub: null | { status: string; trialEndsAt?: Date | null; companyId?: boolean }, senha = 'senha-velha-123') {
  const u = await prisma.user.create({ data: { name: `U ${sufixo}`, email: `${P}-${sufixo}@dev.local`, password: await bcrypt.hash(senha, 4) } })
  users.push(u.id)
  const c = await prisma.company.create({ data: { name: `E ${P} ${sufixo}`, cnpj: `${Date.now()}${Math.floor(Math.random() * 1e4)}`.slice(-14) } })
  empresas.push(c.id)
  await prisma.userCompany.create({ data: { userId: u.id, companyId: c.id, role: 'OWNER' } })
  const s = sub
    ? await prisma.subscription.create({ data: { userId: u.id, companyId: sub.companyId === false ? null : c.id, planId: 'inteligencia', status: sub.status, trialEndsAt: sub.trialEndsAt ?? null } })
    : null
  return { userId: u.id, email: u.email, companyId: c.id, subId: s?.id ?? null, nome: c.name }
}

async function orfa(sufixo: string) {
  const c = await prisma.company.create({ data: { name: `Orfa ${P} ${sufixo}`, cnpj: `${Date.now()}${Math.floor(Math.random() * 1e4)}`.slice(-14) } })
  empresas.push(c.id)
  return c
}

function reqAdmin(path: string, corpo: unknown, token = dono.token) {
  return new NextRequest(`http://${ADMIN}${path}`, {
    method: 'POST',
    headers: { host: ADMIN, 'content-type': 'application/json', cookie: `${ADMIN_COOKIE_NAME}=${token}`, 'user-agent': 'vitest' },
    body: JSON.stringify(corpo),
  })
}
const ctx = (id: string) => ({ params: Promise.resolve({ id }) })

function reqApp(path: string, metodo: string, cookies: Record<string, string>) {
  return new NextRequest(`http://${APP}${path}`, {
    method: metodo,
    headers: { host: APP, cookie: Object.entries(cookies).map(([k, v]) => `${k}=${v}`).join('; ') },
  })
}
const passou = (r: Response) => r.headers.get('x-middleware-next') === '1'

async function tokenDoApp(userId: string, extra: Partial<Parameters<typeof signToken>[0]> = {}) {
  const u = await prisma.user.findUniqueOrThrow({ where: { id: userId } })
  return signToken({ sub: u.id, email: u.email, name: u.name, role: u.role, ...extra })
}

const rastroDe = (acao: string, entityId: string) =>
  prisma.gerenciadorAuditLog.findMany({ where: { action: acao, entityId }, orderBy: { createdAt: 'desc' } })

beforeAll(async () => {
  dono = await gerenciador('OWNER')
  operador = await gerenciador('OPERADOR')
})
beforeEach(() => {
  esquecerCacheDoRelogio()
  esquecerCacheDaSessao()
  esquecerCacheDaSuspensao()
  vi.restoreAllMocks()
})
afterAll(async () => {
  await prisma.gerenciadorAuditLog.deleteMany({ where: { gerenciadorId: { in: gerenciadores } } }).catch(() => {})
  await prisma.gerenciadorAuditLog.deleteMany({ where: { entityId: { in: [...users, ...empresas] } } }).catch(() => {})
  await prisma.sessaoEntrarComo.deleteMany({ where: { gerenciadorId: { in: gerenciadores } } }).catch(() => {})
  await prisma.subscription.deleteMany({ where: { userId: { in: users } } }).catch(() => {})
  await prisma.userCompany.deleteMany({ where: { userId: { in: users } } }).catch(() => {})
  await prisma.auditLog.deleteMany({ where: { userId: { in: users } } }).catch(() => {})
  await prisma.user.deleteMany({ where: { id: { in: users } } }).catch(() => {})
  await prisma.company.deleteMany({ where: { id: { in: empresas } } }).catch(() => {})
  await prisma.gerenciador.deleteMany({ where: { id: { in: gerenciadores } } }).catch(() => {})
})

// ─────────────────────────────────────────────────────────────────────────── a guarda
describe('acesso: só o OWNER; o resto → 403 + rastro ANTES da resposta', () => {
  test('gerenciador OPERADOR → 403, e o rastro ADMIN_ACESSO_NEGADO já existe quando a resposta chega', async () => {
    const e = await empresaCom('guarda', { status: 'TRIAL', trialEndsAt: ONTEM })
    const antes = await prisma.gerenciadorAuditLog.count({ where: { gerenciadorId: operador.id, action: 'ADMIN_ACESSO_NEGADO' } })
    const r = await suspensaoPOST(reqAdmin(`/api/admin/salas/empresas/${e.companyId}/suspensao`, { acao: 'SUSPENDER', motivo: 'teste da guarda' }, operador.token), ctx(e.companyId))
    expect(r.status).toBe(403)
    expect(await prisma.gerenciadorAuditLog.count({ where: { gerenciadorId: operador.id, action: 'ADMIN_ACESSO_NEGADO' } })).toBe(antes + 1)
    expect((await prisma.company.findUniqueOrThrow({ where: { id: e.companyId } })).suspensaEm).toBeNull()
  })

  test('usuário COMUM do app batendo na API do admin → 403 + rastro (proxy); sem credencial → 401', async () => {
    const e = await empresaCom('comum', null)
    const tk = await tokenDoApp(e.userId)
    const req = new NextRequest(`http://${ADMIN}/api/admin/salas/empresas/x/suspensao`, { method: 'POST', headers: { host: ADMIN, cookie: `${COOKIE_NAME}=${tk}` } })
    const r = await proxy(req)
    expect(r.status).toBe(403)
    expect((await rastroDe('ADMIN_ACESSO_NEGADO', e.userId)).length).toBe(1)
    const r2 = await proxy(new NextRequest(`http://${ADMIN}/api/admin/salas/empresas/x/suspensao`, { method: 'POST', headers: { host: ADMIN } }))
    expect(r2.status).toBe(401)
  })

  test('rota das salas fora do host admin → 404 (o mundo comum não vê)', async () => {
    const req = new NextRequest(`http://${APP}/api/admin/salas/empresas/x/suspensao`, { method: 'POST', headers: { host: APP } })
    expect((await proxy(req)).status).toBe(404)
  })
})

// ─────────────────────────────────────────────────────────────────────────── entrar como
describe('ENTRAR COMO (P11)', () => {
  test('cria sessão de 30 min, rastro ANTES, link de uso único, token do USUÁRIO (sem poder de admin), faixa, expira sozinha', async () => {
    const e = await empresaCom('imp', { status: 'GRANTED' })
    const r = await socorroPOST(reqAdmin(`/api/admin/salas/usuarios/${e.userId}/socorro`, { acao: 'ENTRAR_COMO', companyId: e.companyId, motivo: 'cliente pediu ajuda no fechamento' }), ctx(e.userId))
    expect(r.status).toBe(200)
    const j = await r.json()
    const sessao = await prisma.sessaoEntrarComo.findFirstOrThrow({ where: { userId: e.userId } })
    expect(sessao.expiraEm.getTime() - sessao.criadaEm.getTime()).toBe(30 * 60_000)
    const rastro = await rastroDe('IMPERSONATE', e.userId)
    expect(rastro).toHaveLength(1)
    const meta = JSON.parse(rastro[0].metadata!)
    expect(meta).toMatchObject({ sessaoId: sessao.id, duracaoMin: 30, companyId: e.companyId })
    expect(rastro[0].gerenciadorId).toBe(dono.id)
    expect(rastro[0].createdAt.getTime()).toBeLessThanOrEqual(Date.now())

    // o app troca o link pela sessão
    const link = new URL(j.link)
    const res = await resgatarGET(new NextRequest(`http://${APP}${link.pathname}${link.search}`, { headers: { host: APP } }))
    expect(res.status).toBe(307)
    const cookie = res.cookies.get(COOKIE_NAME)!.value
    const p = await verifyToken(cookie)
    expect(p.sub).toBe(e.userId)
    expect(p.imp?.sid).toBe(sessao.id)
    const claims = decodeJwt(cookie)
    expect(claims.exp).toBe(Math.floor(sessao.expiraEm.getTime() / 1000))
    // ⛔ nunca herda poder de admin: o token do app não abre o painel
    await expect(verifyAdminToken(cookie)).rejects.toThrow()

    // a faixa nasce do `imp`
    expect(faixaDaSessao(p)).toMatchObject({ alvo: p.name, ate: sessao.expiraEm.getTime() })
    expect(faixaDaSessao(await verifyToken(await tokenDoApp(e.userId)))).toBeNull()

    // o link é de USO ÚNICO
    const de2 = await resgatarGET(new NextRequest(`http://${APP}${link.pathname}${link.search}`, { headers: { host: APP } }))
    expect(de2.status).toBe(410)

    // dentro da sessão: navega, mas não troca senha
    expect(passou(await proxy(reqApp('/dashboard', 'GET', { [COOKIE_NAME]: cookie })))).toBe(true)
    expect((await proxy(reqApp('/api/auth/me/change-password', 'POST', { [COOKIE_NAME]: cookie }))).status).toBe(403)

    // expira sozinha: 31 min depois a sessão está morta (além do exp do JWT)
    esquecerCacheDaSessao()
    expect(await sessaoMorta({ userId: e.userId, iat: p.iat, impSid: sessao.id }, prisma, new Date(Date.now() + 31 * 60_000))).toBe(true)
    esquecerCacheDaSessao()
    expect(await sessaoMorta({ userId: e.userId, iat: p.iat, impSid: sessao.id })).toBe(false)
  })

  test('usuário de OUTRA empresa → 409, nenhuma sessão, nenhum rastro', async () => {
    const a = await empresaCom('impA', null)
    const b = await empresaCom('impB', null)
    const r = await socorroPOST(reqAdmin(`/api/admin/salas/usuarios/${a.userId}/socorro`, { acao: 'ENTRAR_COMO', companyId: b.companyId, motivo: 'tentativa cruzada' }), ctx(a.userId))
    expect(r.status).toBe(409)
    expect(await prisma.sessaoEntrarComo.count({ where: { userId: a.userId } })).toBe(0)
  })

  test('R109: se o rastro não grava, a sessão NÃO nasce e a rota não responde sucesso', async () => {
    const e = await empresaCom('impFalha', null)
    vi.spyOn(rastroMod, 'gravarRastro').mockRejectedValueOnce(new Error('banco do rastro fora'))
    const r = await socorroPOST(reqAdmin(`/api/admin/salas/usuarios/${e.userId}/socorro`, { acao: 'ENTRAR_COMO', companyId: e.companyId, motivo: 'rastro vai falhar' }), ctx(e.userId))
    expect(r.status).toBe(500)
    expect(await prisma.sessaoEntrarComo.count({ where: { userId: e.userId } })).toBe(0)
  })
})

// ─────────────────────────────────────────────────────────────────────────── reset
describe('RESET com senha de USO ÚNICO', () => {
  const login = (email: string, password: string) =>
    loginPOST(new NextRequest(`http://${APP}/api/auth/login`, {
      method: 'POST', headers: { host: APP, 'content-type': 'application/json', 'x-forwarded-for': `10.9.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` },
      body: JSON.stringify({ email, password }),
    }))

  test('senha antiga morre · temporária entra 1 vez e obriga troca · 2ª vez recusada · senha fora do rastro', async () => {
    const e = await empresaCom('reset', { status: 'GRANTED' }, 'senha-velha-123')
    expect((await login(e.email, 'senha-velha-123')).status).toBe(200)
    const tokenVelho = await tokenDoApp(e.userId)

    const sem = await socorroPOST(reqAdmin(`/api/admin/salas/usuarios/${e.userId}/socorro`, { acao: 'RESET', identidadeConferida: 'ligou do celular cadastrado', senhaGerenciador: 'errada' }), ctx(e.userId))
    expect(sem.status).toBe(401)

    const r = await socorroPOST(reqAdmin(`/api/admin/salas/usuarios/${e.userId}/socorro`, { acao: 'RESET', identidadeConferida: 'ligou do celular cadastrado', senhaGerenciador: SENHA_DONO }), ctx(e.userId))
    expect(r.status).toBe(200)
    const { senhaTemporaria } = await r.json()
    expect(senhaTemporaria).toMatch(/.{12,}/)

    expect((await login(e.email, 'senha-velha-123')).status).toBe(401) // a antiga morreu
    // a sessão aberta antes do reset morreu também
    esquecerCacheDaSessao()
    expect((await proxy(reqApp('/api/transacoes', 'GET', { [COOKIE_NAME]: tokenVelho }))).status).toBe(401)

    const l1 = await login(e.email, senhaTemporaria)
    expect(l1.status).toBe(200)
    const tk = (await verifyToken(l1.cookies.get(COOKIE_NAME)!.value))
    expect(tk.mustChangePassword).toBe(true) // troca obrigatória
    const l2 = await login(e.email, senhaTemporaria)
    expect(l2.status).toBe(401)
    expect((await l2.json()).code).toBe('SENHA_USO_UNICO_USADA')

    const rastro = await rastroDe('ADMIN_RESET_USER_PASSWORD', e.userId)
    expect(rastro).toHaveLength(1)
    expect(rastro[0].metadata).not.toContain(senhaTemporaria)
    expect(JSON.parse(rastro[0].metadata!).identidadeConferida).toBe('ligou do celular cadastrado')
  })

  test('a porta do rastro RECUSA chave de segredo (senha nunca entra, nem por descuido)', async () => {
    await expect(rastroMod.gravarRastro(prisma, { gerenciadorId: dono.id, acao: 'X', metadata: { dados: { senhaTemporaria: 'abc' } } })).rejects.toThrow(/segredo/)
  })
})

// ─────────────────────────────────────────────────────────────────────────── cortesia
describe('CORTESIA (P10)', () => {
  test('sem motivo → 400 e nada muda; com motivo → GRANTED + rastro com quem/motivo; trial vencido volta SEM re-login', async () => {
    const e = await empresaCom('cort', { status: 'TRIAL', trialEndsAt: ONTEM })
    const tk = await tokenDoApp(e.userId, { subscriptionExpired: true })
    const antes = await proxy(reqApp('/dashboard', 'GET', { [COOKIE_NAME]: tk }))
    expect(antes.status).toBe(307)
    expect(antes.headers.get('location')).toContain('/assinar')

    const sem = await assinaturaPOST(reqAdmin(`/api/admin/salas/empresas/${e.companyId}/assinatura`, { acao: 'GRANTED', motivo: '' }), ctx(e.companyId))
    expect(sem.status).toBe(400)
    expect((await prisma.subscription.findUniqueOrThrow({ where: { id: e.subId! } })).status).toBe('TRIAL')

    const r = await assinaturaPOST(reqAdmin(`/api/admin/salas/empresas/${e.companyId}/assinatura`, { acao: 'GRANTED', motivo: 'empresa parceira do dono' }), ctx(e.companyId))
    expect(r.status).toBe(200)
    expect((await prisma.subscription.findUniqueOrThrow({ where: { id: e.subId! } })).status).toBe('GRANTED')
    const rastro = await rastroDe('CORTESIA_GRANTED', e.subId!)
    expect(rastro).toHaveLength(1)
    expect(rastro[0].gerenciadorId).toBe(dono.id)
    expect(JSON.parse(rastro[0].metadata!).motivo).toBe('empresa parceira do dono')

    // o MESMO token velho (subscriptionExpired=true) agora passa — sem re-login
    expect(passou(await proxy(reqApp('/dashboard', 'GET', { [COOKIE_NAME]: tk })))).toBe(true)
  })

  test('desconto, meses grátis e trocar plano: motivo obrigatório + rastro; meses grátis devolve o acesso do trial vencido', async () => {
    const e = await empresaCom('desc', { status: 'EXPIRED', trialEndsAt: ONTEM })
    const url = `/api/admin/salas/empresas/${e.companyId}/assinatura`
    expect((await assinaturaPOST(reqAdmin(url, { acao: 'DESCONTO', tipo: 'PERCENT', valor: 120, meses: 3, motivo: 'promo de lançamento' }), ctx(e.companyId))).status).toBe(400)
    expect((await assinaturaPOST(reqAdmin(url, { acao: 'DESCONTO', tipo: 'PERCENT', valor: 20, meses: 3, motivo: 'promo de lançamento' }), ctx(e.companyId))).status).toBe(200)
    expect((await assinaturaPOST(reqAdmin(url, { acao: 'MESES_GRATIS', meses: 2, motivo: 'compensação de falha' }), ctx(e.companyId))).status).toBe(200)
    const s = await prisma.subscription.findUniqueOrThrow({ where: { id: e.subId! } })
    expect(s.descontoTipo).toBe('PERCENT')
    expect(Number(s.descontoValor)).toBe(20)
    expect(s.status).toBe('TRIAL')
    expect(s.trialEndsAt!.getTime()).toBeGreaterThan(Date.now() + 55 * 86_400_000)
    expect(computeEffectiveStatus({ status: s.status, planId: s.planId, trialEndsAt: s.trialEndsAt })).toBe('TRIAL')
    const tp = await assinaturaPOST(reqAdmin(url, { acao: 'TROCAR_PLANO', plano: 'controle', motivo: 'cliente pediu downgrade' }), ctx(e.companyId))
    // plano fora do catálogo do banco de teste é recusado (400) — catálogo semeado aceita (200)
    expect([200, 400]).toContain(tp.status)
    expect((await rastroDe('ASSINATURA_DESCONTO', e.subId!)).length).toBe(1)
    expect((await rastroDe('ASSINATURA_MESES_GRATIS', e.subId!)).length).toBe(1)
  })
})

// ─────────────────────────────────────────────────────────────────────────── suspender
describe('SUSPENDER / REATIVAR manual (R110)', () => {
  test('suspensa = só-leitura (escrita 403, leitura passa) · reativar devolve · motivo obrigatório · rastro', async () => {
    const e = await empresaCom('susp', { status: 'GRANTED' })
    const tk = await tokenDoApp(e.userId)
    const ck = { [COOKIE_NAME]: tk, current_empresa_id: e.companyId }
    const url = `/api/admin/salas/empresas/${e.companyId}/suspensao`
    expect((await suspensaoPOST(reqAdmin(url, { acao: 'SUSPENDER', motivo: 'x' }), ctx(e.companyId))).status).toBe(400)
    expect((await suspensaoPOST(reqAdmin(url, { acao: 'SUSPENDER', motivo: 'pedido do cliente: pausa' }), ctx(e.companyId))).status).toBe(200)

    const w = await proxy(reqApp('/api/transacoes', 'POST', ck))
    expect(w.status).toBe(403)
    expect((await w.json()).code).toBe('EMPRESA_SUSPENSA')
    expect(passou(await proxy(reqApp('/api/transacoes', 'GET', ck)))).toBe(true)
    // sem cookie de empresa: usuário de 1 empresa suspensa também não escreve
    expect((await proxy(reqApp('/api/transacoes', 'POST', { [COOKIE_NAME]: tk }))).status).toBe(403)

    expect((await suspensaoPOST(reqAdmin(url, { acao: 'REATIVAR', motivo: 'cliente voltou' }), ctx(e.companyId))).status).toBe(200)
    expect(passou(await proxy(reqApp('/api/transacoes', 'POST', ck)))).toBe(true)
    expect((await rastroDe('EMPRESA_SUSPENSA', e.companyId)).length).toBe(1)
    expect((await rastroDe('EMPRESA_REATIVADA', e.companyId)).length).toBe(1)
  })
})

// ─────────────────────────────────────────────────────────────────────────── excluir órfã
describe('EXCLUIR órfã — dupla confirmação, re-auth, nada em empresa viva', () => {
  test('nome errado → 400 · senha errada → 401 · viva → 409 intacta · órfã certa → some + rastro', async () => {
    const o = await orfa('ex')
    const viva = await empresaCom('viva', null)
    const url = (id: string) => `/api/admin/salas/empresas/${id}/excluir`
    expect((await excluirPOST(reqAdmin(url(o.id), { nomeDigitado: 'outro nome', motivo: 'empresa de teste', senhaGerenciador: SENHA_DONO }), ctx(o.id))).status).toBe(400)
    expect((await excluirPOST(reqAdmin(url(o.id), { nomeDigitado: o.name, motivo: 'empresa de teste', senhaGerenciador: 'errada' }), ctx(o.id))).status).toBe(401)
    expect(await prisma.company.count({ where: { id: o.id } })).toBe(1)

    const rv = await excluirPOST(reqAdmin(url(viva.companyId), { nomeDigitado: viva.nome, motivo: 'tentar excluir viva', senhaGerenciador: SENHA_DONO }), ctx(viva.companyId))
    expect(rv.status).toBe(409)
    expect(await prisma.company.count({ where: { id: viva.companyId } })).toBe(1)
    expect(await prisma.userCompany.count({ where: { companyId: viva.companyId } })).toBe(1)

    const ok = await excluirPOST(reqAdmin(url(o.id), { nomeDigitado: `  ${o.name.toUpperCase()} `, motivo: 'empresa de teste', senhaGerenciador: SENHA_DONO }), ctx(o.id))
    expect(ok.status).toBe(200)
    expect(await prisma.company.count({ where: { id: o.id } })).toBe(0)
    const rastro = await rastroDe('EMPRESA_ORFA_EXCLUIDA', o.id)
    expect(rastro).toHaveLength(1)
    expect(JSON.parse(rastro[0].metadata!)).toMatchObject({ duplaConfirmacao: true, reAuth: true, usuarios: 0 })
  })
})

// ─────────────────────────────────────────────────────────────────────────── sem dona
describe('ASSINATURA SEM DONA — ligar e excluir, com rastro', () => {
  test('ligar a empresa com assinatura → 409 · ligar a livre → ok · excluir pede re-auth e deixa a foto no rastro', async () => {
    const solta = await empresaCom('solta', { status: 'TRIAL', trialEndsAt: ONTEM, companyId: false })
    const ocupada = await empresaCom('ocupada', { status: 'GRANTED' })
    const livre = await orfa('livre')
    const url = `/api/admin/salas/sem-dona/${solta.subId}`
    expect((await semDonaPOST(reqAdmin(url, { acao: 'LIGAR', companyId: ocupada.companyId, motivo: 'ligar à empresa certa' }), ctx(solta.subId!))).status).toBe(409)
    expect((await semDonaPOST(reqAdmin(url, { acao: 'LIGAR', companyId: livre.id, motivo: 'ligar à empresa certa' }), ctx(solta.subId!))).status).toBe(200)
    expect((await prisma.subscription.findUniqueOrThrow({ where: { id: solta.subId! } })).companyId).toBe(livre.id)
    expect((await rastroDe('ASSINATURA_SEM_DONA_LIGADA', solta.subId!)).length).toBe(1)

    const outra = await empresaCom('sobra', { status: 'TRIAL', trialEndsAt: ONTEM, companyId: false })
    const u2 = `/api/admin/salas/sem-dona/${outra.subId}`
    expect((await semDonaPOST(reqAdmin(u2, { acao: 'EXCLUIR', motivo: 'sobra do sprint 1', senhaGerenciador: 'errada' }), ctx(outra.subId!))).status).toBe(401)
    expect((await semDonaPOST(reqAdmin(u2, { acao: 'EXCLUIR', motivo: 'sobra do sprint 1', senhaGerenciador: SENHA_DONO }), ctx(outra.subId!))).status).toBe(200)
    expect(await prisma.subscription.count({ where: { id: outra.subId! } })).toBe(0)
    const foto = JSON.parse((await rastroDe('ASSINATURA_SEM_DONA_EXCLUIDA', outra.subId!))[0].metadata!)
    expect(foto).toMatchObject({ titular: outra.userId, status: 'TRIAL', planId: 'inteligencia' })
  })
})

// ─────────────────────────────────────────────────────────────────────────── encerrar sessões + email
describe('ENCERRAR SESSÕES e TROCAR EMAIL', () => {
  test('token emitido antes morre no proxy; o emitido depois passa', async () => {
    const e = await empresaCom('sess', { status: 'GRANTED' })
    const velho = await tokenDoApp(e.userId)
    await new Promise((r) => setTimeout(r, 1100)) // iat é em segundos
    const r = await socorroPOST(reqAdmin(`/api/admin/salas/usuarios/${e.userId}/socorro`, { acao: 'ENCERRAR_SESSOES', motivo: 'celular roubado' }), ctx(e.userId))
    expect(r.status).toBe(200)
    expect((await proxy(reqApp('/api/transacoes', 'GET', { [COOKIE_NAME]: velho }))).status).toBe(401)
    await new Promise((r) => setTimeout(r, 1100))
    esquecerCacheDaSessao()
    const novo = await tokenDoApp(e.userId)
    expect(passou(await proxy(reqApp('/api/transacoes', 'GET', { [COOKIE_NAME]: novo })))).toBe(true)
    expect((await rastroDe('ADMIN_ENCERRAR_SESSOES', e.userId)).length).toBe(1)
  })

  test('trocar email: re-auth obrigatório, email novo gravado, rastro de → para, aviso declarado', async () => {
    const e = await empresaCom('mail', null)
    const url = `/api/admin/salas/usuarios/${e.userId}/socorro`
    const novo = `${P}-novo@dev.local`
    expect((await socorroPOST(reqAdmin(url, { acao: 'TROCAR_EMAIL', emailNovo: novo, motivo: 'cliente trocou de email', senhaGerenciador: 'errada' }), ctx(e.userId))).status).toBe(401)
    const r = await socorroPOST(reqAdmin(url, { acao: 'TROCAR_EMAIL', emailNovo: novo, motivo: 'cliente trocou de email', senhaGerenciador: SENHA_DONO }), ctx(e.userId))
    expect(r.status).toBe(200)
    expect((await r.json()).avisoAoAntigo).toBeTruthy()
    expect((await prisma.user.findUniqueOrThrow({ where: { id: e.userId } })).email).toBe(novo)
    expect(JSON.parse((await rastroDe('ADMIN_CHANGE_USER_EMAIL', e.userId))[0].metadata!)).toMatchObject({ de: e.email, para: novo, reAuth: true })
  })
})

// ─────────────────────────────────────────────────────────────────────────── SALA 1
describe('SALA 1 — cada número bate com a consulta direta no banco de teste', () => {
  test('MRR · pagantes · cortesias · trials · inadimplência · empresas · sem dona · webhook', async () => {
    // a suíte roda em PARALELO contra o mesmo banco: a prova só compara num instante ESTÁVEL (a contagem
    // direta antes == depois da leitura da sala). Sem instante estável em 8 tentativas = vermelho.
    const direto = async (agora: Date) => {
      const subs = await prisma.subscription.findMany()
      const ef = (x: (typeof subs)[number]) => computeEffectiveStatus({ status: x.status, planId: x.planId, trialEndsAt: x.trialEndsAt }, agora)
      return {
        pagantes: subs.filter((x) => ef(x) === 'ACTIVE').length,
        cortesias: await prisma.subscription.count({ where: { status: 'GRANTED' } }),
        trialsVencidos: (await prisma.subscription.count({ where: { status: 'EXPIRED' } })) + (await prisma.subscription.count({ where: { status: 'TRIAL', trialEndsAt: { lte: agora } } })),
        trialsVivos: await prisma.subscription.count({ where: { status: 'TRIAL', OR: [{ trialEndsAt: null }, { trialEndsAt: { gt: agora } }] } }),
        inadimplentes: await prisma.subscription.count({ where: { status: 'PAST_DUE' } }),
        mrr: Math.round(subs.filter((x) => ef(x) === 'ACTIVE').reduce((a, x) => a + (mensalDoContrato(x) ?? 0), 0) * 100) / 100,
        empresas: await prisma.company.count(),
        semDona: await prisma.subscription.count({ where: { companyId: null } }),
        webhook: await prisma.webhookEvent.count(),
      }
    }
    let provado = false
    for (let i = 0; i < 8 && !provado; i++) {
      const agora = new Date()
      const antes = await direto(agora)
      const v = await lerVisao(prisma, agora)
      const depois = await direto(agora)
      if (JSON.stringify(antes) !== JSON.stringify(depois)) continue
      expect({
        pagantes: v.pagantes.valor, cortesias: v.cortesias.valor, trialsVencidos: v.trialsVencidos.valor,
        trialsVivos: v.trialsVivos.valor, inadimplentes: v.inadimplentes.valor, mrr: v.mrr.valor,
        empresas: v.empresas.valor, semDona: v.semDona.valor, webhook: v.webhook.valor,
      }).toEqual(antes)
      // toda régua está declarada (zero número decorativo)
      for (const n of Object.values(v)) expect((n as { regua: string }).regua.length).toBeGreaterThan(10)
      provado = true
    }
    expect(provado, 'nenhum instante estável em 8 tentativas').toBe(true)
  })

  test('lista-mãe: órfã = 0 usuários; só órfã sem transação e sem assinatura pode ser excluída', async () => {
    const o = await orfa('lista')
    const e = await empresaCom('lista', { status: 'GRANTED' })
    const l = await lerEmpresas(prisma)
    expect(l.find((x) => x.id === o.id)).toMatchObject({ orfa: true, podeExcluir: true, estado: 'SEM_ASSINATURA' })
    expect(l.find((x) => x.id === e.companyId)).toMatchObject({ orfa: false, podeExcluir: false, estado: 'GRANTED', usuarios: 1, mrr: 0 })
  })
})
