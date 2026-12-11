// ⭐⭐ SPRINT ADMIN 3 — a SALA 5 (cobrança) e o 4º caminho do pago: o MANUAL, pela ROTA de verdade.
// + a guarda: TODA página de sala (as que usam o Cockpit) chama `exigirOwnerNaPagina` (o proxy não as protege — cicatriz 03/12).
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import bcrypt from 'bcryptjs'
import { NextRequest } from 'next/server'
import { prisma } from '@/lib/db'
import { signAdminToken, ADMIN_COOKIE_NAME } from '@/lib/admin-auth/jwt'
import { lerCentral } from '@/lib/cobranca/central'
import { instanteDoDia, SUSPENSO_POR_COBRANCA } from '@/lib/cobranca/regua'
import { raiaExclusiva } from '@/lib/testing/raia-exclusiva'

// ⛔ ESTABILIZAR (10/12) — este arquivo chama crons GLOBAIS da cobrança: roda SOZINHO na raia (ver lib/testing/raia-exclusiva.ts)
raiaExclusiva('cron-da-cobranca')

vi.hoisted(() => { process.env.JWT_SECRET_ADMIN ??= 'segredo-admin-de-teste-nao-e-de-producao-32+' })

const P = `sal3-${Date.now()}-${process.pid}`
let dono = { id: '', token: '' }
let companyId = ''
let userId = ''
let faturaId = ''

beforeAll(async () => {
  const g = await prisma.gerenciador.create({ data: { email: `${P}@dev.local`, name: `G ${P}`, role: 'OWNER', passwordHash: await bcrypt.hash('x', 4) } })
  dono = { id: g.id, token: await signAdminToken({ sub: g.id, email: g.email, name: g.name, role: 'OWNER' }) }
  const u = await prisma.user.create({ data: { name: 'U', email: `${P}@dev.local`, password: 'x' } })
  userId = u.id
  const c = await prisma.company.create({ data: { name: `E ${P}`, cnpj: `${Date.now()}`.slice(-14), suspensaEm: new Date(), suspensaMotivo: 'fatura vencida há 15 dias', suspensaPor: SUSPENSO_POR_COBRANCA } })
  companyId = c.id
  const s = await prisma.subscription.create({ data: { userId, companyId, planId: 'controle', status: 'PAST_DUE', precoContratado: 99, cicloContratado: 'MONTHLY', formaDeCobranca: 'BOLETO', currentPeriodEnd: instanteDoDia('2092-01-10') } })
  const f = await prisma.faturaPlataforma.create({
    data: {
      companyId, subscriptionId: s.id, planId: 'controle', ciclo: 'MONTHLY', periodoInicio: instanteDoDia('2092-01-10'), periodoFim: instanteDoDia('2092-02-10'),
      precoBase: 99, valor: 99, formaDeCobranca: 'BOLETO', vencimento: instanteDoDia('2092-01-10'), status: 'VENCIDA', gatewayPaymentId: `pay_${P}`,
    },
  })
  faturaId = f.id
})

afterAll(async () => {
  await prisma.eventoDaFatura.deleteMany({ where: { faturaId } })
  await prisma.faturaPlataforma.deleteMany({ where: { id: faturaId } })
  await prisma.gerenciadorAuditLog.deleteMany({ where: { OR: [{ gerenciadorId: dono.id }, { entityId: { in: [faturaId, companyId] } }] } })
  await prisma.subscription.deleteMany({ where: { userId } })
  await prisma.company.deleteMany({ where: { id: companyId } })
  await prisma.user.deleteMany({ where: { id: userId } })
  await prisma.gerenciador.deleteMany({ where: { id: dono.id } })
})

const req = (corpo: unknown, token: string | null = dono.token) => new NextRequest(`http://admin.localhost/api/admin/salas/faturas/${faturaId}/pagar`, {
  method: 'POST', headers: { host: 'admin.localhost', 'content-type': 'application/json', ...(token ? { cookie: `${ADMIN_COOKIE_NAME}=${token}` } : {}) }, body: JSON.stringify(corpo),
})
const ctx = () => ({ params: Promise.resolve({ id: faturaId }) })

describe('P-8 · o caminho MANUAL carimba igual (pela rota da sala)', () => {
  test('sem sessão → recusa; sem motivo → 400; nada muda', async () => {
    const { POST } = await import('@/app/api/admin/salas/faturas/[id]/pagar/route')
    expect((await POST(req({ motivo: 'recebi em dinheiro' }, null), ctx())).status).toBeGreaterThanOrEqual(401)
    expect((await POST(req({ motivo: 'x' }), ctx())).status).toBe(400)
    expect((await prisma.faturaPlataforma.findUniqueOrThrow({ where: { id: faturaId } })).status).toBe('VENCIDA')
  })

  test('OWNER com motivo → PAGA · MANUAL · gerenciador; rastro com motivo; a empresa que a régua suspendeu volta', async () => {
    const { POST } = await import('@/app/api/admin/salas/faturas/[id]/pagar/route')
    const r = await POST(req({ motivo: 'recebido por TED fora do Asaas' }), ctx())
    expect(r.status).toBe(200)
    expect(await r.json()).toMatchObject({ ok: true, reativou: true })
    const f = await prisma.faturaPlataforma.findUniqueOrThrow({ where: { id: faturaId } })
    expect([f.status, f.pagaOrigem, f.pagaPor, f.pagaEm !== null]).toEqual(['PAGA', 'MANUAL', dono.id, true])
    const l = await prisma.gerenciadorAuditLog.findFirstOrThrow({ where: { entityId: faturaId, action: 'FATURA_PAGA' } })
    expect([l.gerenciadorId, JSON.parse(l.metadata!).motivo]).toEqual([dono.id, 'recebido por TED fora do Asaas'])
    expect((await prisma.company.findUniqueOrThrow({ where: { id: companyId } })).suspensaEm).toBeNull()
  })

  test('marcar de novo → 409, nada muda', async () => {
    const { POST } = await import('@/app/api/admin/salas/faturas/[id]/pagar/route')
    expect((await POST(req({ motivo: 'de novo por engano' }), ctx())).status).toBe(409)
    expect((await prisma.faturaPlataforma.findUniqueOrThrow({ where: { id: faturaId } })).pagaOrigem).toBe('MANUAL')
  })

  test('a CENTRAL lê a fatura com os marcos, sem chave de segredo no detalhe', async () => {
    const central = await lerCentral(prisma, new Date('2092-01-20T12:00:00Z'))
    const f = central.linhas.find((x) => x.id === faturaId)!
    expect(f.fita.map((e) => e.tipo)).toEqual(expect.arrayContaining(['PAGA', 'REATIVADA']))
    expect(JSON.stringify(f.fita)).not.toMatch(/token/i)
  })
})

describe('⛔ toda página de sala chama a guarda (o proxy não protege — cicatriz de 03/12)', () => {
  const semComentario = (t: string) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
  const paginas: string[] = []
  const varrer = (d: string) => {
    for (const n of readdirSync(d)) {
      const p = path.join(d, n)
      if (statSync(p).isDirectory()) varrer(p)
      else if (n === 'page.tsx') paginas.push(p)
    }
  }
  varrer(path.join(process.cwd(), 'app/admin'))
  const salas = paginas.filter((p) => /<Cockpit\b/.test(semComentario(readFileSync(p, 'utf8'))))

  test('as salas de hoje estão na varredura (visão, empresas, ficha, catálogo, cobrança)', () => {
    const nomes = salas.map((p) => path.relative('app/admin', path.relative(process.cwd(), p)))
    for (const x of ['visao/page.tsx', 'empresas/page.tsx', 'catalogo/page.tsx', 'cobranca/page.tsx']) expect(nomes).toContain(x)
  })
  // R162② (Admin v4, 11/12): a Sala 2 é a ÚNICA sala que o OPERADOR abre — só pela seção de usuários (socorro).
  // Exceção NOMEADA e mais estrita: a guarda de gerenciador + recusa, e as EMPRESAS só leem/desenham com ehOwner.
  const SALA_DO_OPERADOR = path.join('app', 'admin', 'empresas', 'page.tsx')
  test.each(salas.filter((p) => path.relative(process.cwd(), p) !== SALA_DO_OPERADOR).map((p) => [path.relative(process.cwd(), p)]))('%s chama exigirOwnerNaPagina e recusa sem dono', (p) => {
    const t = semComentario(readFileSync(p, 'utf8'))
    expect(t).toMatch(/const dono = await exigirOwnerNaPagina\(\)\s*\n\s*if \(!dono\) return/)
  })
  test('a Sala 2 (exceção do OPERADOR): guarda de gerenciador + recusa · empresas e sem-dona SÓ com ehOwner · machado só com ehOwner', () => {
    const t = semComentario(readFileSync(path.join(process.cwd(), SALA_DO_OPERADOR), 'utf8'))
    expect(t).toMatch(/const g = await exigirGerenciadorNaPagina\(\)\s*\n\s*if \(!g\) return/)
    expect(t).toMatch(/const ehOwner = g\.papel === 'OWNER'/)
    expect(t).toMatch(/ehOwner \? lerEmpresas\(prisma\) : Promise\.resolve\(\[\]\)/)
    expect(t).toMatch(/ehOwner \? lerSemDona\(prisma\) : Promise\.resolve\(\[\]\)/)
    expect(t).toMatch(/\{ehOwner && \(\s*<>[\s\S]*?<ListaDeEmpresas/)
    expect(t).toMatch(/<SecaoDeUsuarios dados=\{usuarios\} ehOwner=\{ehOwner\} \/>/)
    const u = semComentario(readFileSync(path.join(process.cwd(), 'app/admin/empresas/usuarios.tsx'), 'utf8'))
    expect(u).toMatch(/\{ehOwner && <button[^\n]*data-testid="excluir-usuario"/)
    expect(u).toMatch(/\{k\.f === 'excluir' && ehOwner && <RitualDoMachado/) // v5: o estado do painel mora no useSocorro (k)
  })
})
