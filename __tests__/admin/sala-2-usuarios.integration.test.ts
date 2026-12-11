// ⭐⭐ R162 + R163 — AS ROTAS DE VERDADE da Sala 2 · Usuários e do machado (Sprint Admin v4, 11/12/2026).
// Banco de teste real, handlers reais. Herda os cenários dos testes da tela antiga (morta junto com ela):
// RBAC (socorro OPERADOR+OWNER, machado só OWNER), re-auth, e-mail divergente, multi-dono preservado.
//   P5 autoexclusão (DELETE /api/auth/me) pela MESMA porta, com rastro
//   P6 socorro: cada uma das 3 ações (por OPERADOR) gera rastro em gerenciador_audit_log
//   + a lista (lei v5 R164): pills = contagens independentes do banco, busca nome/e-mail, paginação no servidor (50), 4 contadores
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest'
import { NextRequest } from 'next/server'
import bcrypt from 'bcryptjs'
import { prisma } from '@/lib/db'
import { signToken, COOKIE_NAME } from '@/lib/auth'
import { signAdminToken, ADMIN_COOKIE_NAME } from '@/lib/admin-auth/jwt'
import { POST as socorroPOST } from '@/app/api/admin/salas/usuarios/[id]/socorro/route'
import { GET as espelhoGET, POST as exclusaoPOST } from '@/app/api/admin/salas/usuarios/[id]/exclusao/route'
import { DELETE as meDELETE } from '@/app/api/auth/me/route'
import { lerUsuarios, lerPills, POR_PAGINA } from '@/lib/admin/usuarios'
import { ACAO_LGPD } from '@/lib/admin/exclusao-lgpd/porta'
import { ACAO } from '@/lib/admin/rastro'
import { raiaExclusiva } from '@/lib/testing/raia-exclusiva'

// ⛔ ESTABILIZAR (guard ⑥) — as pills medem o banco INTEIRO (`count()` sem filtro): este arquivo roda na raia
raiaExclusiva('contagem-global-de-usuarios')

vi.hoisted(() => {
  process.env.JWT_SECRET_ADMIN ??= 'segredo-admin-de-teste-nao-e-de-producao-32+'
  process.env.JWT_SECRET ??= 'segredo-app-de-teste-nao-e-de-producao-32+chars'
})

const P = `s2u-${Date.now()}-${process.pid}`
const ADMIN = 'admin.localhost'
const APP = 'app.localhost'
const SENHA_G = `senha-painel-${P}`
const SENHA_U = `senha-usuario-${P}`
const users: string[] = []
const empresas: string[] = []
const gerenciadores: string[] = []
const cupons: string[] = []
let seq = 0

async function gerenciador(role: 'OWNER' | 'OPERADOR') {
  const g = await prisma.gerenciador.create({ data: { email: `${P}-${role}-${++seq}@dev.local`, name: `G ${role}`, role, passwordHash: await bcrypt.hash(SENHA_G, 4) } })
  gerenciadores.push(g.id)
  return { id: g.id, token: await signAdminToken({ sub: g.id, email: g.email, name: g.name, role }) }
}
async function usuario(rotulo: string, comEmpresa = true) {
  const u = await prisma.user.create({ data: { name: `${rotulo} ${P}`, email: `${P}-${rotulo.toLowerCase()}-${++seq}@dev.local`, password: await bcrypt.hash(SENHA_U, 4) } })
  users.push(u.id)
  let companyId: string | null = null
  if (comEmpresa) {
    const c = await prisma.company.create({ data: { name: `E ${P} ${seq}`, cnpj: `${Date.now()}${seq}`.slice(-14) } })
    empresas.push(c.id)
    await prisma.userCompany.create({ data: { userId: u.id, companyId: c.id, role: 'OWNER' } })
    companyId = c.id
  }
  return { ...u, companyId }
}
function reqAdmin(path: string, metodo: 'GET' | 'POST', token: string, corpo?: unknown) {
  return new NextRequest(`http://${ADMIN}${path}`, {
    method: metodo,
    headers: { host: ADMIN, 'content-type': 'application/json', cookie: `${ADMIN_COOKIE_NAME}=${token}`, 'user-agent': 'vitest' },
    body: corpo === undefined ? undefined : JSON.stringify(corpo),
  })
}
const ctx = (id: string) => ({ params: Promise.resolve({ id }) })
const rastroDe = async (entityId: string) =>
  (await prisma.gerenciadorAuditLog.findMany({ where: { entityId }, orderBy: { createdAt: 'asc' }, select: { action: true, gerenciadorId: true, metadata: true } }))

let dono: Awaited<ReturnType<typeof gerenciador>>
let operador: Awaited<ReturnType<typeof gerenciador>>
beforeAll(async () => {
  dono = await gerenciador('OWNER')
  operador = await gerenciador('OPERADOR')
})
afterAll(async () => {
  await prisma.couponRedemption.deleteMany({ where: { couponId: { in: cupons } } })
  await prisma.coupon.deleteMany({ where: { id: { in: cupons } } })
  await prisma.gerenciadorAuditLog.deleteMany({ where: { OR: [{ entityId: { in: users } }, { gerenciadorId: { in: gerenciadores } }] } })
  await prisma.company.deleteMany({ where: { id: { in: empresas } } })
  await prisma.user.deleteMany({ where: { id: { in: users } } })
  await prisma.gerenciador.deleteMany({ where: { id: { in: gerenciadores } } })
})

describe('R162① — a lista: TODOS os logins, pills reais, busca e paginação NO SERVIDOR', () => {
  test('pills (lei v5 R164) = contagens independentes do banco: contas · donos · assinantes sem empresa (EXPIRED) · soltos · equipe', async () => {
    const solto = await usuario('Solto', false)
    await prisma.subscription.create({ data: { userId: solto.id, planId: 'inteligencia', status: 'GRANTED' } })
    // REGRA 11: o caso que a régua v4 errava — membro SÓ-CONVITE (linha só na tabela NOVA). Sem ele, régua velha e
    // curada concordam e o teste não morde.
    const lojista = await usuario('Lojista')
    const membro = await usuario('Membro', false)
    const gerente = (await prisma.role.findFirst({ where: { name: 'GERENTE_ESTOQUE', companyId: null } })) ?? (await prisma.role.create({ data: { name: 'GERENTE_ESTOQUE', isSystemDefault: true } }))
    await prisma.userCompanyRole.create({ data: { userId: membro.id, companyId: lojista.companyId!, roleId: gerente.id } })
    // a régua INDEPENDENTE: lida direto das duas tabelas, sem a porta (lib/admin/vinculo.ts)
    async function independente() {
      const leg = await prisma.userCompany.findMany({ select: { userId: true, role: true } })
      const pap = await prisma.userCompanyRole.findMany({ select: { userId: true, role: { select: { name: true } } } })
      const vinculados = new Set([...leg, ...pap].map((v) => v.userId))
      const donos = new Set([...leg.filter((v) => v.role === 'OWNER' || v.role === 'ADMIN'), ...pap.filter((v) => v.role.name === 'OWNER' || v.role.name === 'ADMIN')].map((v) => v.userId))
      const subs = await prisma.subscription.findMany({ select: { userId: true, status: true } })
      const semEmpresa = subs.filter((x) => !vinculados.has(x.userId))
      const contas = await prisma.user.count()
      return {
        contas,
        donos: donos.size,
        assinantesSemEmpresa: semEmpresa.length,
        assinantesExpirados: semEmpresa.filter((x) => !['GRANTED', 'ACTIVE', 'TRIAL', 'PAST_DUE'].includes(x.status)).length,
        cadastrosSoltos: contas - vinculados.size - semEmpresa.length,
        equipe: [...vinculados].filter((u) => !donos.has(u)).length,
      }
    }
    // ⚠️ count GLOBAL numa suíte paralela: outro arquivo cria usuário no meio. A igualdade só é afirmada numa janela
    // QUIETA (a régua independente igual antes E depois das pills) — nunca afrouxada; 5 tentativas e falha honesta.
    let quieta = false
    for (let t = 0; t < 5 && !quieta; t++) {
      const antes = await independente()
      const p = await lerPills(prisma)
      const depois = await independente()
      if (JSON.stringify(antes) !== JSON.stringify(depois)) continue
      quieta = true
      expect(p).toEqual(antes)
    }
    expect(quieta).toBe(true)
  })

  test('busca por nome E por e-mail acha o usuário SEM empresa (o que a Sala 2 antiga não alcançava)', async () => {
    const u = await usuario('Buscavel', false)
    const porEmail = await lerUsuarios(prisma, { q: u.email })
    expect(porEmail.linhas.map((l) => l.id)).toEqual([u.id])
    const porNome = await lerUsuarios(prisma, { q: `Buscavel ${P}` })
    expect(porNome.linhas.map((l) => l.id)).toEqual([u.id])
    expect(porNome.linhas[0]).toMatchObject({ tipo: 'SOLTO', empresas: 0, cupons: 0, ofx: 0, agendamentos: 0, assinatura: null })
  })

  test('os 4 contadores da tela antiga (empresas · cupons · OFX · agendamentos) batem', async () => {
    const u = await usuario('Contado')
    const conta = await prisma.bankAccount.create({ data: { companyId: u.companyId!, name: 'C' } })
    await prisma.ofxImport.create({ data: { bankAccountId: conta.id, userId: u.id, fileName: 'x.ofx' } })
    await prisma.recurringSchedule.create({ data: { companyId: u.companyId!, description: 'r', type: 'DEBIT', amount: 1, frequency: 'MONTHLY', startDate: new Date('2026-11-01T12:00:00Z'), createdById: u.id } })
    const cupom = await prisma.coupon.create({ data: { code: `K${++seq}${P}`.slice(0, 30), type: 'PERCENT', value: 5, createdById: 'g' } })
    cupons.push(cupom.id)
    await prisma.couponRedemption.create({ data: { couponId: cupom.id, userId: u.id, codeSnapshot: cupom.code, typeSnapshot: 'PERCENT', valueSnapshot: 5 } })
    const l = (await lerUsuarios(prisma, { q: u.email })).linhas[0]!
    expect(l).toMatchObject({ empresas: 1, cupons: 1, ofx: 1, agendamentos: 1 })
  })

  test('paginação no servidor: 50 por página, a 2ª página traz o resto', async () => {
    const pref = `${P}-pag`
    await prisma.user.createMany({ data: Array.from({ length: POR_PAGINA + 3 }, (_, i) => ({ name: `Pag ${i}`, email: `${pref}-${i}@dev.local`, password: 'x' })) })
    users.push(...(await prisma.user.findMany({ where: { email: { startsWith: pref } }, select: { id: true } })).map((x) => x.id))
    const p1 = await lerUsuarios(prisma, { q: pref })
    expect(p1).toMatchObject({ encontrados: POR_PAGINA + 3, pagina: 1, paginas: 2 })
    expect(p1.linhas).toHaveLength(POR_PAGINA)
    const p2 = await lerUsuarios(prisma, { q: pref, pagina: 2 })
    expect(p2.linhas).toHaveLength(3)
    expect(new Set([...p1.linhas, ...p2.linhas].map((l) => l.id)).size).toBe(POR_PAGINA + 3)
  })
})

describe('P6 — socorro por OPERADOR: as 3 ações respondem e CADA uma grava rastro', () => {
  test('reset · trocar e-mail · encerrar sessões (OPERADOR, lei v5: SEM re-auth) → 200 + rastro com o gerenciador', async () => {
    const u = await usuario('Socorrido', false)
    const url = `/api/admin/salas/usuarios/${u.id}/socorro`
    const r1 = await socorroPOST(reqAdmin(url, 'POST', operador.token, { acao: 'RESET', identidadeConferida: 'ligou e confirmou o CPF' }), ctx(u.id))
    expect(r1.status).toBe(200)
    const r2 = await socorroPOST(reqAdmin(url, 'POST', operador.token, { acao: 'TROCAR_EMAIL', emailNovo: `${P}-novo-${++seq}@dev.local`, motivo: 'digitou errado no cadastro' }), ctx(u.id))
    expect(r2.status).toBe(200)
    const r3 = await socorroPOST(reqAdmin(url, 'POST', operador.token, { acao: 'ENCERRAR_SESSOES', motivo: 'perdeu o celular' }), ctx(u.id))
    expect(r3.status).toBe(200)
    const rastro = await rastroDe(u.id)
    expect(rastro.map((x) => x.action)).toEqual([ACAO.RESET_USO_UNICO, ACAO.TROCAR_EMAIL, ACAO.ENCERRAR_SESSOES])
    expect(rastro.every((x) => x.gerenciadorId === operador.id)).toBe(true)
    for (const x of rastro) expect(x.metadata ?? '').not.toMatch(/senha|password/i)
  })

  test('ENTRAR COMO continua só OWNER: OPERADOR → 403 + ACESSO_NEGADO', async () => {
    const u = await usuario('Alvo')
    const r = await socorroPOST(reqAdmin(`/api/admin/salas/usuarios/${u.id}/socorro`, 'POST', operador.token, { acao: 'ENTRAR_COMO', companyId: u.companyId, motivo: 'ver o problema dele' }), ctx(u.id))
    expect(r.status).toBe(403)
    expect(await prisma.gerenciadorAuditLog.count({ where: { gerenciadorId: operador.id, action: ACAO.ACESSO_NEGADO } })).toBeGreaterThan(0)
  })
})

describe('R163② — a CHAVE do machado: só OWNER + re-auth + e-mail digitado + motivo', () => {
  test('OPERADOR → 403 no espelho e no machado (o usuário fica)', async () => {
    const u = await usuario('Protegido')
    const url = `/api/admin/salas/usuarios/${u.id}/exclusao`
    expect((await espelhoGET(reqAdmin(url, 'GET', operador.token), ctx(u.id))).status).toBe(403)
    expect((await exclusaoPOST(reqAdmin(url, 'POST', operador.token, { emailDigitado: u.email, motivo: 'tentativa', senhaGerenciador: SENHA_G }), ctx(u.id))).status).toBe(403)
    expect(await prisma.user.count({ where: { id: u.id } })).toBe(1)
  })

  test('senha errada → 401 · e-mail divergente → 400 · motivo curto → 400 — nada apagado, nenhum rastro LGPD', async () => {
    const g = await gerenciador('OWNER') // dono próprio: o limite de re-auth (3/15min) é por gerenciador
    const u = await usuario('Quase')
    const url = `/api/admin/salas/usuarios/${u.id}/exclusao`
    expect((await exclusaoPOST(reqAdmin(url, 'POST', g.token, { emailDigitado: u.email, motivo: 'pedido do titular', senhaGerenciador: 'errada' }), ctx(u.id))).status).toBe(401)
    expect((await exclusaoPOST(reqAdmin(url, 'POST', g.token, { emailDigitado: 'outro@dev.local', motivo: 'pedido do titular', senhaGerenciador: SENHA_G }), ctx(u.id))).status).toBe(400)
    expect((await exclusaoPOST(reqAdmin(url, 'POST', g.token, { emailDigitado: u.email, motivo: 'x', senhaGerenciador: SENHA_G }), ctx(u.id))).status).toBe(400)
    expect(await prisma.user.count({ where: { id: u.id } })).toBe(1)
    expect((await rastroDe(u.id)).filter((x) => x.action.startsWith('LGPD_'))).toEqual([])
  })

  test('OWNER: espelho (GET) → machado (POST) → o usuário e a empresa única somem; a empresa multi-dono fica', async () => {
    const g = await gerenciador('OWNER')
    const u = await usuario('Excluido')
    const socio = await usuario('Socio')
    await prisma.userCompany.create({ data: { userId: u.id, companyId: socio.companyId!, role: 'OWNER' } }) // multi-dono
    const url = `/api/admin/salas/usuarios/${u.id}/exclusao`
    const esp = await (await espelhoGET(reqAdmin(url, 'GET', g.token), ctx(u.id))).json()
    expect(esp.espelho.morre.empresas.map((e: { id: string }) => e.id)).toEqual([u.companyId])
    expect(esp.espelho.fica.empresasCompartilhadas.map((e: { id: string }) => e.id)).toEqual([socio.companyId])
    expect(JSON.stringify(esp)).not.toContain(u.email) // o espelho só mostra e-mail MASCARADO
    const r = await exclusaoPOST(reqAdmin(url, 'POST', g.token, { emailDigitado: u.email.toUpperCase(), motivo: 'pedido do titular por e-mail', senhaGerenciador: SENHA_G }), ctx(u.id))
    expect(r.status).toBe(200)
    expect(await prisma.user.count({ where: { id: u.id } })).toBe(0)
    expect(await prisma.company.count({ where: { id: u.companyId! } })).toBe(0)
    expect(await prisma.company.count({ where: { id: socio.companyId! } })).toBe(1)
    const rastro = await rastroDe(u.id)
    expect(rastro.map((x) => x.action)).toEqual([ACAO_LGPD.INICIADA, ACAO_LGPD.CONCLUIDA])
    expect(rastro.every((x) => x.gerenciadorId === g.id)).toBe(true)
  })
})

describe('P5 — autoexclusão (DELETE /api/auth/me) pela MESMA porta, COM rastro', () => {
  const reqMe = (token: string, corpo: unknown) =>
    new NextRequest(`http://${APP}/api/auth/me`, {
      method: 'DELETE',
      headers: { host: APP, 'content-type': 'application/json', cookie: `${COOKIE_NAME}=${token}` },
      body: JSON.stringify(corpo),
    })

  test('senha errada → 401, nada muda; certa → mesma sobra do machado + rastro AUTOEXCLUSAO (sem gerenciador)', async () => {
    const u = await usuario('Titular')
    await prisma.subscription.create({ data: { userId: u.id, companyId: u.companyId, planId: 'inteligencia', status: 'GRANTED' } })
    const fatura = await prisma.faturaPlataforma.create({
      data: {
        companyId: u.companyId!, subscriptionId: 'sub-x', planId: 'inteligencia', ciclo: 'MONTHLY', periodoInicio: new Date('2026-11-01T12:00:00Z'), periodoFim: new Date('2026-12-01T12:00:00Z'),
        precoBase: 99, valor: 99, formaDeCobranca: 'BOLETO', vencimento: new Date('2026-11-10T12:00:00Z'), status: 'CORTESIA',
      },
    })
    const token = await signToken({ sub: u.id, email: u.email, name: u.name, role: u.role })
    expect((await meDELETE(reqMe(token, { currentPassword: 'errada', confirmText: 'EXCLUIR' }))).status).toBe(401)
    expect(await prisma.user.count({ where: { id: u.id } })).toBe(1)

    const r = await meDELETE(reqMe(token, { currentPassword: SENHA_U, confirmText: 'EXCLUIR' }))
    expect(r.status).toBe(200)
    expect(await prisma.user.count({ where: { id: u.id } })).toBe(0)
    expect(await prisma.company.count({ where: { id: u.companyId! } })).toBe(0)
    expect(await prisma.subscription.count({ where: { userId: u.id } })).toBe(0)
    expect(await prisma.faturaPlataforma.count({ where: { id: fatura.id } })).toBe(1) // RETÉM (fiscal)
    await prisma.faturaPlataforma.delete({ where: { id: fatura.id } })
    const rastro = await rastroDe(u.id)
    expect(rastro.map((x) => x.action)).toEqual([ACAO_LGPD.INICIADA, ACAO_LGPD.CONCLUIDA])
    expect(rastro.every((x) => x.gerenciadorId === null)).toBe(true)
    expect(JSON.parse(rastro[1]!.metadata!).quem).toBe('AUTOEXCLUSAO')
  })
})
