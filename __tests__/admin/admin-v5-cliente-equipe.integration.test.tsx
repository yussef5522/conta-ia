// ⭐⭐ R164 + R165 — AS PROVAS da Sala 2 v5 (Sprint Admin v5, 11/12/2026; lei docs/admin-referencia-v5.html).
// Banco de teste real, handlers reais. PF só iniciais. Teardown escopado (só o que este arquivo criou).
//   P2 membro SÓ-CONVITE (linha só na tabela NOVA): "com empresa" na régua curada · na EQUIPE da ficha · FORA do topo ·
//      a busca acha com a pill "equipe · empresa"
//   P3 o machado num MEMBRO: empresa intacta · OFX/agendamento/ponte/restauração FICAM com autoria NULL · imported_identities
//      intactas · rastro do membro ANONIMIZADO (espelho > 0) · vínculos mortos nas DUAS tabelas · chips/views (pessoais) morrem
//      — e é a fixture do estado novo da migration 20261211220000 (REGRA 10: autoria NULL)
//   P4 REMOVER DA EQUIPE: só os vínculos morrem · conta viva · rastro · dono recusado · OPERADOR 403
//   P6 a senha (pente 19:26): socorro SEM re-auth pros 2 papéis (rastro nos 2) · re-auth do machado valida QUEM ESTÁ LOGADO
//   P7 convite aceito grava acceptedById
//   + R165 a fita: 6 categorias, ator sempre, chips = contagem real, render com mês/nó/ator
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest'
import { NextRequest } from 'next/server'
import bcrypt from 'bcryptjs'
import { renderToStaticMarkup } from 'react-dom/server'
import { prisma } from '@/lib/db'
import { signToken, COOKIE_NAME } from '@/lib/auth'
import { signAdminToken, ADMIN_COOKIE_NAME } from '@/lib/admin-auth/jwt'
import { POST as socorroPOST } from '@/app/api/admin/salas/usuarios/[id]/socorro/route'
import { POST as exclusaoPOST } from '@/app/api/admin/salas/usuarios/[id]/exclusao/route'
import { POST as equipePOST } from '@/app/api/admin/salas/empresas/[id]/equipe/route'
import { POST as aceitarPOST } from '@/app/api/aceitar-convite/route'
import { lerUsuarios, whereDaLista } from '@/lib/admin/usuarios'
import { TEM_EMPRESA, lerVinculos } from '@/lib/admin/vinculo'
import { lerFicha, lerTimeline } from '@/lib/admin/ficha'
import { contarPorCategoria, CATEGORIAS_DA_FITA } from '@/lib/admin/fita'
import { espelhoDaExclusao, excluirUsuarioLGPD, ANONIMO_EMAIL, ANONIMO_NOME } from '@/lib/admin/exclusao-lgpd/porta'
import { ACAO } from '@/lib/admin/rastro'
import { FitaViva } from '@/app/admin/empresas/[id]/ficha-cliente'
import { SecaoDeUsuarios } from '@/app/admin/empresas/usuarios'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh() {}, push() {} }) }))
vi.hoisted(() => {
  process.env.JWT_SECRET_ADMIN ??= 'segredo-admin-de-teste-nao-e-de-producao-32+'
  process.env.JWT_SECRET ??= 'segredo-app-de-teste-nao-e-de-producao-32+chars'
})

const P = `v5eq-${Date.now()}-${process.pid}`
const ADMIN = 'admin.localhost'
const DIA = new Date('2026-11-10T15:00:00Z')
const asaasOk = async () => ({ ok: true as const, assinatura: 'NAO_TINHA' as const, customer: 'NAO_TINHA' as const })
const users: string[] = []
const empresas: string[] = []
const gerenciadores: string[] = []
const perfis: string[] = []
let seq = 0

async function gerenciador(role: 'OWNER' | 'OPERADOR', senha: string) {
  const g = await prisma.gerenciador.create({ data: { email: `${P}-${role}-${++seq}@dev.local`, name: `G${seq} ${role}`, role, passwordHash: await bcrypt.hash(senha, 4) } })
  gerenciadores.push(g.id)
  return { id: g.id, nome: g.name, token: await signAdminToken({ sub: g.id, email: g.email, name: g.name, role }) }
}
async function usuario(rotulo: string) {
  const u = await prisma.user.create({ data: { name: `${rotulo} ${P}`, email: `${P}-${++seq}@dev.local`, password: await bcrypt.hash('x', 4) } })
  users.push(u.id)
  return u
}
const papeisCriados: string[] = []
async function papel(nome: string) {
  const ja = await prisma.role.findFirst({ where: { name: nome, companyId: null } })
  if (ja) return ja
  const r = await prisma.role.create({ data: { name: nome, isSystemDefault: true } })
  papeisCriados.push(r.id)
  return r
}
/** a empresa de um DONO (as duas tabelas, como o app cria) + um MEMBRO só-convite (só a tabela NOVA) */
async function lojaComEquipe(rotulo: string) {
  const dono = await usuario(`D.${rotulo}`)
  const membro = await usuario(`M.${rotulo}`)
  const c = await prisma.company.create({ data: { name: `Loja ${rotulo} ${P}`, cnpj: `${Date.now()}${++seq}`.slice(-14) } })
  empresas.push(c.id)
  await prisma.userCompany.create({ data: { userId: dono.id, companyId: c.id, role: 'OWNER' } })
  await prisma.userCompanyRole.create({ data: { userId: dono.id, companyId: c.id, roleId: (await papel('OWNER')).id } })
  await prisma.userCompanyRole.create({ data: { userId: membro.id, companyId: c.id, roleId: (await papel('GERENTE_ESTOQUE')).id } })
  return { dono, membro, c }
}
function reqAdmin(path: string, token: string, corpo: unknown) {
  return new NextRequest(`http://${ADMIN}${path}`, {
    method: 'POST',
    headers: { host: ADMIN, 'content-type': 'application/json', cookie: `${ADMIN_COOKIE_NAME}=${token}`, 'user-agent': 'vitest' },
    body: JSON.stringify(corpo),
  })
}
const ctx = (id: string) => ({ params: Promise.resolve({ id }) })

let dono1: Awaited<ReturnType<typeof gerenciador>>
let dono2: Awaited<ReturnType<typeof gerenciador>>
let operador: Awaited<ReturnType<typeof gerenciador>>
const SENHA_1 = `painel-1-${P}`
const SENHA_2 = `painel-2-${P}`
beforeAll(async () => {
  dono1 = await gerenciador('OWNER', SENHA_1)
  dono2 = await gerenciador('OWNER', SENHA_2)
  operador = await gerenciador('OPERADOR', `painel-op-${P}`)
})
afterAll(async () => {
  await prisma.gerenciadorAuditLog.deleteMany({ where: { OR: [{ entityId: { in: [...users, ...empresas] } }, { gerenciadorId: { in: gerenciadores } }] } })
  await prisma.auditLog.deleteMany({ where: { companyId: { in: empresas } } })
  await prisma.pJtoPFBridge.deleteMany({ where: { companyId: { in: empresas } } })
  await prisma.companyInvite.deleteMany({ where: { companyId: { in: empresas } } })
  await prisma.company.deleteMany({ where: { id: { in: empresas } } })
  await prisma.personalProfile.deleteMany({ where: { id: { in: perfis } } })
  await prisma.user.deleteMany({ where: { id: { in: users } } })
  await prisma.gerenciador.deleteMany({ where: { id: { in: gerenciadores } } })
  await prisma.role.deleteMany({ where: { id: { in: papeisCriados } } })
})

describe('P2 — R164 cliente ≠ equipe: o membro SÓ-CONVITE', () => {
  test('régua curada: "com empresa" · FORA da lista de topo · na EQUIPE da ficha · a busca acha com "equipe · empresa"', async () => {
    const { dono, membro, c } = await lojaComEquipe('P2')
    // só a tabela NOVA — o caso que a régua v4 chamava de "sem empresa"
    expect(await prisma.userCompany.count({ where: { userId: membro.id } })).toBe(0)
    expect(await prisma.user.count({ where: { AND: [TEM_EMPRESA, { id: membro.id }] } })).toBe(1)
    // a lista de topo: o dono está, o membro NÃO
    expect(await prisma.user.count({ where: { AND: [whereDaLista(''), { id: dono.id }] } })).toBe(1)
    expect(await prisma.user.count({ where: { AND: [whereDaLista(''), { id: membro.id }] } })).toBe(0)
    // a ficha: DONO separado, o membro na EQUIPE com o papel real
    const ficha = (await lerFicha(prisma, c.id))!
    expect(ficha.usuarios.map((u) => [u.id, u.dono, u.papel])).toEqual([[dono.id, true, 'OWNER'], [membro.id, false, 'GERENTE_ESTOQUE']])
    // a busca global acha o membro e a linha diz equipe · empresa
    const achado = (await lerUsuarios(prisma, { q: membro.email })).linhas
    expect(achado).toHaveLength(1)
    expect(achado[0]).toMatchObject({ id: membro.id, tipo: 'EQUIPE', assinatura: null, equipeDe: [{ companyId: c.id, nome: c.name }] })
    // e o HTML: pill "equipe · <empresa>" + "ficha →" pra ficha dela
    const html = renderToStaticMarkup(<SecaoDeUsuarios dados={{ pills: { contas: 2, donos: 1, assinantesSemEmpresa: 0, assinantesExpirados: 0, cadastrosSoltos: 0, equipe: 1 }, linhas: achado, encontrados: 1, pagina: 1, paginas: 1, busca: membro.email }} ehOwner />)
    expect(html).toContain(`equipe · ${c.name}`)
    expect(html).toContain(`href="/admin/empresas/${c.id}"`)
    expect(html).toContain('equipe dos clientes · 1 → fichas')
  })
})

describe('P3 — R164⑤⑥ o machado num MEMBRO respeita a empresa', () => {
  test('empresa intacta · dado operacional FICA sem autor · rastro anonimizado · vínculos mortos nas 2 tabelas · pessoais morrem', async () => {
    const { dono, membro, c } = await lojaComEquipe('P3')
    await prisma.userCompany.create({ data: { userId: membro.id, companyId: c.id, role: 'VIEWER' } }) // vínculo também na ANTIGA
    const conta = await prisma.bankAccount.create({ data: { companyId: c.id, name: 'Conta loja' } })
    const imp = await prisma.ofxImport.create({ data: { bankAccountId: conta.id, userId: membro.id, fileName: 'extrato.ofx' } })
    await prisma.importedIdentity.create({ data: { companyId: c.id, bankAccountId: conta.id, importBatchId: imp.id, contentHash: `h-${P}` } })
    const rec = await prisma.recurringSchedule.create({ data: { companyId: c.id, description: 'aluguel', type: 'DEBIT', amount: 100, frequency: 'MONTHLY', startDate: DIA, createdById: membro.id } })
    const pj = await prisma.transaction.create({ data: { bankAccountId: conta.id, date: DIA, description: 'retirada', amount: 50, type: 'DEBIT' } })
    const perfil = await prisma.personalProfile.create({ data: { name: `PF ${P} dono` } })
    perfis.push(perfil.id)
    await prisma.userPersonalProfile.create({ data: { userId: dono.id, profileId: perfil.id } })
    const pf = await prisma.personalTransaction.create({ data: { profileId: perfil.id, date: DIA, description: 'entrada', amount: 50, type: 'CREDIT' } })
    const ponte = await prisma.pJtoPFBridge.create({ data: { pjTransactionId: pj.id, companyId: c.id, pfTransactionId: pf.id, profileId: perfil.id, kind: 'PRO_LABORE', amount: 50, date: DIA, createdById: membro.id } })
    const rest = await prisma.categoryRestoreLog.create({ data: { companyId: c.id, userId: membro.id, details: '{}' } })
    await prisma.custoFixoChips.create({ data: { companyId: c.id, userId: membro.id } })
    await prisma.savedView.create({ data: { userId: membro.id, empresaId: c.id, name: 'minha visão', filters: '{}' } })
    for (let i = 0; i < 3; i++) {
      await prisma.auditLog.create({ data: { companyId: c.id, userId: membro.id, userName: membro.name, userEmail: membro.email, action: 'USER_LOGIN', entityType: 'User', entityId: membro.id } })
    }

    // ① o espelho fala a verdade
    const esp = (await espelhoDaExclusao(prisma, membro.id))!
    expect(esp.morre.empresas).toEqual([])
    expect(esp.fica.empresasCompartilhadas).toEqual([{ id: c.id, name: c.name, comoEquipe: true }])
    expect(esp.fica.auditLogAnonimizado).toBe(3)
    expect(esp.fica.autoriaAnonimizada).toBe(4) // OFX + agendamento + ponte + restauração

    // ③ o machado
    const r = await excluirUsuarioLGPD(prisma, { userId: membro.id, quem: { tipo: 'ADMIN', gerenciadorId: null }, motivo: 'pedido do titular (teste)' }, { removerRemoto: asaasOk })
    expect(r.ok).toBe(true)
    expect(await prisma.user.count({ where: { id: membro.id } })).toBe(0)
    // a empresa e o dono intactos
    expect(await prisma.company.count({ where: { id: c.id } })).toBe(1)
    expect(await lerVinculos(prisma, { companyIds: [c.id] })).toEqual([expect.objectContaining({ userId: dono.id, dono: true })])
    // dado operacional FICA, sem autor
    expect(await prisma.ofxImport.findUnique({ where: { id: imp.id }, select: { userId: true } })).toEqual({ userId: null })
    expect(await prisma.importedIdentity.count({ where: { importBatchId: imp.id } })).toBe(1) // as chaves anti-duplicação
    expect(await prisma.recurringSchedule.findUnique({ where: { id: rec.id }, select: { createdById: true } })).toEqual({ createdById: null })
    expect(await prisma.pJtoPFBridge.findUnique({ where: { id: ponte.id }, select: { createdById: true } })).toEqual({ createdById: null })
    expect(await prisma.categoryRestoreLog.findUnique({ where: { id: rest.id }, select: { userId: true } })).toEqual({ userId: null })
    // o rastro dele: sem nome, sem e-mail
    const rastro = await prisma.auditLog.findMany({ where: { companyId: c.id, action: 'USER_LOGIN', entityId: membro.id }, select: { userId: true, userName: true, userEmail: true } })
    expect(rastro).toHaveLength(3)
    expect(rastro.every((x) => x.userId === null && x.userName === ANONIMO_NOME && x.userEmail === ANONIMO_EMAIL)).toBe(true)
    // os vínculos morreram nas DUAS tabelas; o que era PESSOAL morreu com ele (decisão do dono 11/12)
    expect(await prisma.userCompany.count({ where: { userId: membro.id } })).toBe(0)
    expect(await prisma.userCompanyRole.count({ where: { userId: membro.id } })).toBe(0)
    expect(await prisma.custoFixoChips.count({ where: { companyId: c.id } })).toBe(0)
    expect(await prisma.savedView.count({ where: { empresaId: c.id } })).toBe(0)
  })

  test('o machado no DONO único: a empresa morre mesmo com equipe (a equipe não segura a empresa)', async () => {
    const { dono, membro, c } = await lojaComEquipe('P3b')
    const esp = (await espelhoDaExclusao(prisma, dono.id))!
    expect(esp.morre.empresas.map((e) => e.id)).toEqual([c.id])
    const r = await excluirUsuarioLGPD(prisma, { userId: dono.id, quem: { tipo: 'ADMIN', gerenciadorId: null }, motivo: 'pedido do titular (teste)' }, { removerRemoto: asaasOk })
    expect(r.ok).toBe(true)
    expect(await prisma.company.count({ where: { id: c.id } })).toBe(0)
    expect(await prisma.user.count({ where: { id: membro.id } })).toBe(1) // a conta da equipe continua (vira cadastro solto)
  })
})

describe('P4 — R164⑧ REMOVER DA EQUIPE (≠ excluir)', () => {
  test('só os vínculos morrem · conta viva · rastro · dono recusado · OPERADOR 403', async () => {
    const { dono, membro, c } = await lojaComEquipe('P4')
    await prisma.userCompany.create({ data: { userId: membro.id, companyId: c.id, role: 'VIEWER' } })
    const url = `/api/admin/salas/empresas/${c.id}/equipe`
    expect((await equipePOST(reqAdmin(url, operador.token, { userId: membro.id, motivo: 'saiu da loja' }), ctx(c.id))).status).toBe(403)
    expect((await equipePOST(reqAdmin(url, dono1.token, { userId: dono.id, motivo: 'tentar tirar o dono' }), ctx(c.id))).status).toBe(409)
    expect((await equipePOST(reqAdmin(url, dono1.token, { userId: membro.id, motivo: 'oi' }), ctx(c.id))).status).toBe(400)
    const r = await equipePOST(reqAdmin(url, dono1.token, { userId: membro.id, motivo: 'saiu da loja em novembro' }), ctx(c.id))
    expect(r.status).toBe(200)
    expect(await prisma.userCompany.count({ where: { userId: membro.id } })).toBe(0)
    expect(await prisma.userCompanyRole.count({ where: { userId: membro.id } })).toBe(0)
    expect(await prisma.user.count({ where: { id: membro.id } })).toBe(1) // a CONTA continua
    const rastro = await prisma.gerenciadorAuditLog.findMany({ where: { action: ACAO.REMOVER_DA_EQUIPE, entityId: c.id }, select: { gerenciadorId: true, metadata: true } })
    expect(rastro).toHaveLength(1)
    expect(rastro[0]!.gerenciadorId).toBe(dono1.id)
    expect(JSON.parse(rastro[0]!.metadata!)).toMatchObject({ userId: membro.id, papel: 'GERENTE_ESTOQUE', vinculosRemovidos: 2, motivo: 'saiu da loja em novembro' })

    // R165: o ato aparece na fita DA EMPRESA, categoria admin, com ator e rastro ✓
    const fita = await lerTimeline(prisma, c.id, null, [dono.id])
    expect(fita.find((e) => e.titulo === 'removido da equipe')).toMatchObject({ tipo: 'admin', quem: dono1.nome, rastro: true })
  })
})

describe('P6 — a cura da senha (pente 19:26)', () => {
  test('socorro SEM re-auth pros 2 papéis (OWNER e OPERADOR) — e rastro nos 2', async () => {
    const u = await usuario('S.R.')
    const url = `/api/admin/salas/usuarios/${u.id}/socorro`
    for (const g of [dono1, operador]) {
      const r = await socorroPOST(reqAdmin(url, g.token, { acao: 'ENCERRAR_SESSOES', motivo: 'perdeu o celular' }), ctx(u.id))
      expect(r.status).toBe(200)
      const r2 = await socorroPOST(reqAdmin(url, g.token, { acao: 'RESET', identidadeConferida: 'ligou e confirmou o CPF' }), ctx(u.id))
      expect(r2.status).toBe(200)
    }
    const rastro = await prisma.gerenciadorAuditLog.findMany({ where: { entityId: u.id }, orderBy: { createdAt: 'asc' }, select: { action: true, gerenciadorId: true } })
    expect(rastro).toEqual([
      { action: ACAO.ENCERRAR_SESSOES, gerenciadorId: dono1.id },
      { action: ACAO.RESET_USO_UNICO, gerenciadorId: dono1.id },
      { action: ACAO.ENCERRAR_SESSOES, gerenciadorId: operador.id },
      { action: ACAO.RESET_USO_UNICO, gerenciadorId: operador.id },
    ])
  })

  test('re-auth do MACHADO valida a senha de QUEM ESTÁ LOGADO: a de outro OWNER → 401 · a própria → passa', async () => {
    const alvo = await usuario('A.M.')
    const url = `/api/admin/salas/usuarios/${alvo.id}/exclusao`
    const corpo = (senha: string) => ({ emailDigitado: alvo.email, motivo: 'pedido do titular', senhaGerenciador: senha })
    // logado como dono1, digitando a senha do dono2 (outro OWNER válido) → recusa
    expect((await exclusaoPOST(reqAdmin(url, dono1.token, corpo(SENHA_2)), ctx(alvo.id))).status).toBe(401)
    expect((await exclusaoPOST(reqAdmin(url, dono1.token, corpo('errada')), ctx(alvo.id))).status).toBe(401)
    expect(await prisma.user.count({ where: { id: alvo.id } })).toBe(1)
    // a senha de quem está logado → o machado corre
    const ok = await exclusaoPOST(reqAdmin(url, dono2.token, corpo(SENHA_2)), ctx(alvo.id))
    expect(ok.status).toBe(200)
    expect(await prisma.user.count({ where: { id: alvo.id } })).toBe(0)
  })
})

describe('P7 — R164⑨ o convite grava QUEM aceitou', () => {
  test('aceitar-convite preenche acceptedById com o usuário logado', async () => {
    const { dono, c } = await lojaComEquipe('P7')
    const convidado = await usuario('C.V.')
    const inv = await prisma.companyInvite.create({ data: { companyId: c.id, email: convidado.email, roleId: (await papel('GERENTE_ESTOQUE')).id, token: `tok-${P}-0123456789abcdefghijklmnopqrstuv`, expiresAt: new Date(Date.now() + 86_400_000), invitedById: dono.id } })
    const token = await signToken({ sub: convidado.id, email: convidado.email, name: convidado.name, role: 'CLIENT' } as Parameters<typeof signToken>[0])
    const r = await aceitarPOST(new NextRequest('http://app.localhost/api/aceitar-convite', {
      method: 'POST', headers: { 'content-type': 'application/json', cookie: `${COOKIE_NAME}=${token}` }, body: JSON.stringify({ token: `tok-${P}-0123456789abcdefghijklmnopqrstuv` }),
    }))
    expect(r.status).toBe(200)
    const depois = await prisma.companyInvite.findUniqueOrThrow({ where: { id: inv.id }, select: { acceptedAt: true, acceptedById: true } })
    expect(depois.acceptedAt).not.toBeNull()
    expect(depois.acceptedById).toBe(convidado.id)
  })
})

describe('R165 — a fita viva', () => {
  test('toda entrada tem categoria da lei e ATOR; os chips somam o tudo; o HTML agrupa por mês com nó/ator', async () => {
    const { c } = await lojaComEquipe('F')
    const fita = await lerTimeline(prisma, c.id, null, [])
    const ids = CATEGORIAS_DA_FITA.map((x) => x.id)
    expect(fita.every((e) => ids.includes(e.tipo) && e.quem.length > 0)).toBe(true)
    const n = contarPorCategoria(fita)
    expect(n.assinatura + n.cobranca + n.socorro + n.admin + n.acesso + n.conta).toBe(n.tudo)

    const html = renderToStaticMarkup(<FitaViva fita={[
      { em: new Date('2026-12-01T17:11:00Z'), titulo: 'removido da equipe', detalhe: 'M. · GERENTE_ESTOQUE', quem: 'yussef', tipo: 'admin', rastro: true },
      { em: new Date('2026-08-30T22:02:00Z'), titulo: 'GRANTED concedido (grátis pra sempre)', detalhe: 'motivo: "empresa do dono"', quem: 'yussef', tipo: 'assinatura', rastro: true },
      { em: new Date('2026-06-05T12:00:00Z'), titulo: 'empresa criada', detalhe: null, quem: 'self-service', tipo: 'conta', rastro: false },
    ]} />)
    expect(html).toContain('tudo · 3')
    for (const [cat, k] of [['assinatura', 1], ['cobrança', 0], ['socorro', 0], ['admin', 1], ['acesso', 0], ['conta', 1]] as const) expect(html).toContain(`${cat} · ${k}`)
    expect(html.indexOf('DEZ/26')).toBeLessThan(html.indexOf('AGO/26'))
    expect(html).toContain('JUN/26')
    expect(html).toContain('por yussef · rastro ✓')
    expect(html).toContain('por self-service')
    expect(html).not.toContain('por self-service · rastro ✓')
  })
})
