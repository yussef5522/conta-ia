// ⭐⭐ SPRINT ADMIN 3 · PARTE 1 — o catálogo editável na tela (R105). Banco de teste real + a ROTA de verdade.
// P-5: preço editado → versão NOVA; assinatura antiga não muda um centavo; rastro quem/quando/de→para.
// ⚠️ Toda vigência deste arquivo mora em 2099: o catálogo é compartilhado e o "hoje" de outros testes não muda.
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest'
import { NextRequest } from 'next/server'
import bcrypt from 'bcryptjs'
import { prisma } from '@/lib/db'
import { signAdminToken, ADMIN_COOKIE_NAME } from '@/lib/admin-auth/jwt'
import { lerCatalogoVigente, planoVigente } from '@/lib/planos/catalogo'
import { precoParaCobrar } from '@/lib/planos/contrato'
import { mudarCatalogo, lerCatalogoEditavel, anualDe, ACAO_CATALOGO, type PlanoEditavel } from '@/lib/planos/editar-catalogo'
import { raiaExclusiva } from '@/lib/testing/raia-exclusiva'

// ⛔ ESTABILIZAR (10/12) — o catálogo é GLOBAL por desenho e este arquivo mede/escreve nele (`count()` sem filtro): roda SOZINHO na raia
raiaExclusiva('catalogo-de-planos')

vi.hoisted(() => { process.env.JWT_SECRET_ADMIN ??= 'segredo-admin-de-teste-nao-e-de-producao-32+' })

const P = `cat3-${Date.now()}-${process.pid}`
const T1 = new Date('2099-01-10T12:00:00Z')
const T2 = new Date('2099-02-10T12:00:00Z')
const criados: string[] = []
let dono = { id: '', token: '' }
let userId = ''
let subId = ''
let deAntes = 0

const autor = () => ({ gerenciadorId: dono.id, nome: 'Dono Teste', origem: { ipAddress: null, userAgent: 'vitest' } })
const planoDe = async (codigo: string, agora: Date): Promise<PlanoEditavel> => {
  const v = (await lerCatalogoEditavel(prisma, agora)).find((x) => x.codigo === codigo)!
  return { codigo: v.codigo, nome: v.nome, precoMensal: v.precoMensal, limiteEmpresas: v.limiteEmpresas, temIA: v.temIA, ativo: v.ativo }
}

beforeAll(async () => {
  const g = await prisma.gerenciador.create({ data: { email: `${P}@dev.local`, name: `G ${P}`, role: 'OWNER', passwordHash: await bcrypt.hash('x', 4) } })
  dono = { id: g.id, token: await signAdminToken({ sub: g.id, email: g.email, name: g.name, role: 'OWNER' }) }
  const u = await prisma.user.create({ data: { name: 'U', email: `${P}@dev.local`, password: 'x' } })
  userId = u.id
  const v1 = (await planoVigente('controle', prisma))!
  const s = await prisma.subscription.create({
    data: { userId, planId: 'controle', status: 'ACTIVE', precoContratado: v1.precoMensal, cicloContratado: 'MONTHLY', planoCatalogoId: v1.versaoId, precoContratadoEm: new Date() },
  })
  subId = s.id
})

afterAll(async () => {
  // ⛔ ESTABILIZAR (10/12) — só as versões que ESTE arquivo criou (o rastro do gerenciador "cat3-…" guarda o id de cada uma),
  // nunca a janela de 2099 inteira; inclui as de uma rodada anterior deste arquivo que morreu no meio
  const meusGerentes = (await prisma.gerenciador.findMany({ where: { email: { startsWith: 'cat3-' } }, select: { id: true } })).map((g) => g.id)
  const minhasVersoes = (await prisma.gerenciadorAuditLog.findMany({ where: { gerenciadorId: { in: meusGerentes }, entityType: 'PLANO_CATALOGO' }, select: { entityId: true } })).map((r) => r.entityId)
  await prisma.planoCatalogo.deleteMany({ where: { id: { in: minhasVersoes as string[] } } })
  await prisma.gerenciadorAuditLog.deleteMany({ where: { gerenciadorId: dono.id } })
  await prisma.subscription.deleteMany({ where: { id: subId } })
  await prisma.user.deleteMany({ where: { id: userId } })
  await prisma.gerenciador.deleteMany({ where: { id: dono.id } })
})

describe('P-5 · preço editado → versão nova, assinatura antiga intocada', () => {
  test('a ROTA cria versão nova com o preço novo; a antiga continua no banco', async () => {
    const antes = await prisma.subscription.findUniqueOrThrow({ where: { id: subId } })
    const controle = await planoDe('controle', T1)
    // a rota usa "agora" do relógio — aqui a porta é chamada com T1 pra não mexer no hoje dos outros testes
    deAntes = controle.precoMensal // ⚠️ irmão em paralelo pode ter versão futura (2031): o "de" é o lido, nunca cravado
    const r = await mudarCatalogo(prisma, autor(), { planos: [{ ...controle, precoMensal: 117.37 }], mesesGratisNoAnual: 2 }, T1)
    expect(r.ok).toBe(true)
    const v = (await planoVigente('controle', prisma, T1))!
    expect([v.precoMensal, v.precoAnual]).toEqual([117.37, 1173.7])
    const versoes = await prisma.planoCatalogo.count({ where: { codigo: 'controle' } })
    expect(versoes).toBeGreaterThanOrEqual(2) // a v1 segue lá: o histórico é a prova
    const depois = await prisma.subscription.findUniqueOrThrow({ where: { id: subId } })
    expect([Number(depois.precoContratado), depois.cicloContratado, depois.planoCatalogoId, depois.updatedAt.getTime()])
      .toEqual([Number(antes.precoContratado), antes.cicloContratado, antes.planoCatalogoId, antes.updatedAt.getTime()])
    // e quem cobra o contrato antigo segue cobrando o GUARDADO
    expect(precoParaCobrar({ planId: 'controle', precoContratado: Number(depois.precoContratado), cicloContratado: 'MONTHLY' }, v, 'MONTHLY'))
      .toMatchObject({ valor: Number(antes.precoContratado), origem: 'CONTRATO_GUARDADO' })
  })

  test('rastro: quem, quando, de → para e o impacto', async () => {
    const l = await prisma.gerenciadorAuditLog.findFirstOrThrow({ where: { gerenciadorId: dono.id, action: ACAO_CATALOGO }, orderBy: { createdAt: 'desc' } })
    const m = JSON.parse(l.metadata!)
    expect(m.quem).toBe('Dono Teste')
    expect(m.vigenteDesde).toBe(T1.toISOString())
    expect([m.de.precoMensal, m.para.precoMensal, m.para.precoAnual]).toEqual([deAntes, 117.37, 1173.7])
    expect(m.impacto.assinaturasNoPlano).toBeGreaterThanOrEqual(1)
    expect(m.impacto.alcancadas).toBe(0)
  })

  test('nada mudou → recusa, nenhuma versão nova', async () => {
    const antes = await prisma.planoCatalogo.count()
    const r = await mudarCatalogo(prisma, autor(), { planos: [await planoDe('controle', T1)], mesesGratisNoAnual: 2 }, T1)
    expect(r).toMatchObject({ ok: false, status: 400 })
    expect(await prisma.planoCatalogo.count()).toBe(antes)
  })

  test('desconto anual é UM só: 3 meses grátis reescreve o anual de quem mudou (× 9)', async () => {
    const inicio = await planoDe('inicio', T2)
    const r = await mudarCatalogo(prisma, autor(), { planos: [inicio], mesesGratisNoAnual: 3 }, T2)
    expect(r.ok).toBe(true)
    expect((await planoVigente('inicio', prisma, T2))!.precoAnual).toBe(anualDe(inicio.precoMensal, 3))
  })
})

describe('⛔ desativar não ressuscita a versão anterior (o defeito medido no reader)', () => {
  test('versão nova inativa → o plano sai de venda, sem preço velho no lugar', async () => {
    const perf = await planoDe('performance', T2)
    const T3 = new Date('2099-03-10T12:00:00Z')
    const r = await mudarCatalogo(prisma, autor(), { planos: [{ ...perf, ativo: false }], mesesGratisNoAnual: 3 }, T3)
    expect(r.ok).toBe(true)
    expect(await planoVigente('performance', prisma, T3)).toBeNull()
    expect((await lerCatalogoVigente(prisma, T3)).map((p) => p.codigo)).not.toContain('performance')
    // e a tela de editar continua vendo o plano (inativo) pra poder reativar
    expect((await lerCatalogoEditavel(prisma, T3)).find((p) => p.codigo === 'performance')?.ativo).toBe(false)
  })
})

describe('a rota: só OWNER, zod, e grava', () => {
  test('sem sessão de admin → recusa sem gravar', async () => {
    const { POST } = await import('@/app/api/admin/salas/catalogo/route')
    const antes = await prisma.planoCatalogo.count()
    const r = await POST(new NextRequest('http://admin.localhost/api/admin/salas/catalogo', { method: 'POST', headers: { host: 'admin.localhost', 'content-type': 'application/json' }, body: '{}' }))
    expect(r.status).toBeGreaterThanOrEqual(401)
    expect(await prisma.planoCatalogo.count()).toBe(antes)
  })
  test('OWNER com corpo torto → 400', async () => {
    const { POST } = await import('@/app/api/admin/salas/catalogo/route')
    const r = await POST(new NextRequest('http://admin.localhost/api/admin/salas/catalogo', {
      method: 'POST', headers: { host: 'admin.localhost', 'content-type': 'application/json', cookie: `${ADMIN_COOKIE_NAME}=${dono.token}` },
      body: JSON.stringify({ planos: [{ codigo: 'controle', nome: 'C', precoMensal: -1, limiteEmpresas: 3, temIA: false, ativo: true }], mesesGratisNoAnual: 2 }),
    }))
    expect(r.status).toBe(400)
  })
})
