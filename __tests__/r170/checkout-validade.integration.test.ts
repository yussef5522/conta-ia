// R170 ④ — CHECKOUT COM VALIDADE: (a) o webhook grava a validade só quando o payload a DECLARA (o Asaas hoje não manda →
// NULL = desconhecida); (b) a troca recusa cartão vencido COM NOME antes do Asaas; (c) o aviso pega vencendo E vencido,
// idempotente; (d) recusa "cartão vencido" PARA de tentar, invalida o cartão e avisa. Gateway FALSO, relógio injetado,
// datas fixas no PASSADO (2026); todo cron chamado com ESCOPO das assinaturas deste arquivo.
import { afterAll, describe, expect, test } from 'vitest'
import { NextRequest } from 'next/server'
import { renderToStaticMarkup } from 'react-dom/server'
import { createElement } from 'react'
import { prisma } from '@/lib/db'
import { emitir, cobrarUmaVez, avisarValidade } from '@/lib/cobranca/ciclo'
import { classificarRecusa } from '@/lib/cobranca/recusas'
import { lerCobrancaDoCliente } from '@/lib/cobranca/cliente'
import { trocarCartao } from '@/lib/cobranca/cliente-acoes'
import { estadoDaValidade } from '@/lib/cobranca/validade'
import { instanteDoDia } from '@/lib/cobranca/regua'
import { BannerDaCobranca } from '@/components/cobranca/banner-da-cobranca'
import type { GatewayDeCobranca, ResultadoDoCartao } from '@/lib/cobranca/gateway'
import { raiaExclusiva } from '@/lib/testing/raia-exclusiva'

raiaExclusiva('cron-da-cobranca')

const TOKEN = `wh-r170-${process.pid}`
process.env.ASAAS_WEBHOOK_TOKEN = TOKEN
const { POST: webhook } = await import('@/app/api/webhooks/asaas/route')

const P = `r170-${Date.now()}-${process.pid}`
const users: string[] = []
const empresas: string[] = []
const subs: string[] = []
const dia = (d: string, h = 12) => new Date(`${d}T${String(h).padStart(2, '0')}:00:00Z`)
const TITULAR = { nome: 'T', email: 't@x.dev', cpfCnpj: '24971563792', cep: '89223005', numeroEndereco: '1', telefone: '4738010919' }

function gatewayFalso(recusa?: { motivo: string; texto: string }) {
  let n = 0
  const tokenizados: string[] = []
  const g: GatewayDeCobranca = {
    async buscarPorReferencia() { return null },
    async criarCobranca() { return { id: `pay_${P}_${++n}` } },
    async cobrarCartao(): Promise<ResultadoDoCartao> { return recusa ? { ok: false, ...recusa } : { ok: true, status: 'CONFIRMED' } },
    async tokenDoCartao() { return null },
    async tokenizar(_c, cartao) { tokenizados.push(cartao.numero.slice(-4)); return { ok: true, cartao: { token: `tok_${P}_novo`, ultimos4: cartao.numero.slice(-4), bandeira: 'VISA' } } },
    async pixDaFatura() { return null },
    async linkDaFatura() { return null },
  }
  return { g, tokenizados }
}

async function empresa(sufixo: string, o: { fim: string; validade?: string | null; status?: string; invalido?: Date; token?: string | null }) {
  const u = await prisma.user.create({ data: { name: `U ${sufixo}`, email: `${P}-${sufixo}@dev.local`, password: 'x' } })
  users.push(u.id)
  const c = await prisma.company.create({ data: { name: `E ${P} ${sufixo}`, cnpj: `${Date.now()}${Math.floor(Math.random() * 1e4)}`.slice(-14) } })
  empresas.push(c.id)
  await prisma.userCompany.create({ data: { userId: u.id, companyId: c.id, role: 'OWNER' } })
  const s = await prisma.subscription.create({
    data: {
      userId: u.id, companyId: c.id, planId: 'controle', status: o.status ?? 'ACTIVE', precoContratado: 99, cicloContratado: 'MONTHLY',
      formaDeCobranca: 'CREDIT_CARD', gatewayCustomerId: `cus_${P}_${sufixo}`, currentPeriodEnd: instanteDoDia(o.fim),
      cartaoToken: o.token === undefined ? `tok_${P}_${sufixo}` : o.token, cartaoUltimos4: '4921', cartaoBandeira: 'VISA',
      cartaoValidade: o.validade ?? null, cartaoInvalidoEm: o.invalido ?? null,
    },
  })
  subs.push(s.id)
  return { userId: u.id, companyId: c.id, subId: s.id }
}
const avisos = (companyId: string, origem: string) => prisma.aviso.findMany({ where: { companyId, origem } })

afterAll(async () => {
  const fs = await prisma.faturaPlataforma.findMany({ where: { companyId: { in: empresas } }, select: { id: true } })
  await prisma.eventoDaFatura.deleteMany({ where: { faturaId: { in: fs.map((f) => f.id) } } })
  await prisma.faturaPlataforma.deleteMany({ where: { companyId: { in: empresas } } })
  await prisma.aviso.deleteMany({ where: { companyId: { in: empresas } } })
  await prisma.webhookEvent.deleteMany({ where: { asaasEventId: { startsWith: P } } })
  await prisma.gerenciadorAuditLog.deleteMany({ where: { OR: [{ entityId: { in: [...subs, ...empresas, ...fs.map((f) => f.id)] } }, { metadata: { contains: P } }] } })
  await prisma.subscription.deleteMany({ where: { userId: { in: users } } })
  await prisma.userCompany.deleteMany({ where: { companyId: { in: empresas } } })
  await prisma.company.deleteMany({ where: { id: { in: empresas } } })
  await prisma.user.deleteMany({ where: { id: { in: users } } })
})

describe('R170 ④a — a validade no 1º checkout (webhook)', () => {
  const req = (body: unknown) => new NextRequest('http://localhost/api/webhooks/asaas', { method: 'POST', headers: { 'content-type': 'application/json', 'asaas-access-token': TOKEN }, body: JSON.stringify(body) })
  const pagamento = (e: { userId: string }, sufixo: string, creditCard: Record<string, unknown>) => ({
    id: `${P}-evt-${sufixo}`, event: 'PAYMENT_CONFIRMED',
    payment: { id: `pay_${P}_chk_${sufixo}`, customer: `cus_${P}_${sufixo}`, subscription: null, value: 99, billingType: 'CREDIT_CARD', status: 'CONFIRMED', externalReference: `user:${e.userId}|plan:controle|ciclo:MONTHLY`, creditCard },
  })
  test('payload do Asaas como ele é (token · últimos 4 · bandeira, SEM validade) → NULL = desconhecida, e a tela diz isso', async () => {
    const e = await empresa('wh-sem', { fim: '2026-03-10', token: null, status: 'TRIAL' })
    await webhook(req(pagamento(e, 'wh-sem', { creditCardToken: `tok_${P}_wh_sem`, creditCardNumber: '4921', creditCardBrand: 'VISA' })))
    const s = await prisma.subscription.findUniqueOrThrow({ where: { id: e.subId } })
    expect([s.cartaoToken, s.cartaoValidade]).toEqual([`tok_${P}_wh_sem`, null])
    expect(estadoDaValidade(s.cartaoValidade, dia('2026-03-01'))).toBe('DESCONHECIDA')
  })
  test('payload que DECLARA expiryMonth/expiryYear → grava "MM/AAAA"', async () => {
    const e = await empresa('wh-com', { fim: '2026-03-10', token: null, status: 'TRIAL' })
    await webhook(req(pagamento(e, 'wh-com', { creditCardToken: `tok_${P}_wh_com`, creditCardNumber: '4921', creditCardBrand: 'VISA', expiryMonth: '7', expiryYear: '2028' })))
    expect((await prisma.subscription.findUniqueOrThrow({ where: { id: e.subId } })).cartaoValidade).toBe('07/2028')
  })
})

describe('R170 ④b — trocar por cartão JÁ vencido é recusado com nome, antes do Asaas', () => {
  const cartao = (mes: string, ano: string) => ({ numero: '4539656048392220', nomeNoCartao: 'TESTE', mesValidade: mes, anoValidade: ano, cvv: '123', titular: TITULAR })
  test('05/2026 em 10/06/2026 → 422 CARTAO_VENCIDO "Cartão vencido em 05/2026" e o gateway NÃO é chamado', async () => {
    const e = await empresa('troca-venc', { fim: '2026-06-20', validade: '06/2026' })
    const agora = dia('2026-06-10')
    const c = await lerCobrancaDoCliente(e.userId, e.companyId, prisma, agora)
    const { g, tokenizados } = gatewayFalso()
    for (const [mes, ano] of [['5', '2026'], ['05', '26'], ['12', '2025']]) {
      const r = await trocarCartao(prisma, g, c, cartao(mes, ano), '127.0.0.1', e.userId, agora)
      expect(r).toMatchObject({ ok: false, status: 422, code: 'CARTAO_VENCIDO' })
      expect(!r.ok && r.erro).toMatch(/^Cartão vencido em (05\/2026|12\/2025)/)
    }
    expect(tokenizados).toHaveLength(0)
    expect((await prisma.subscription.findUniqueOrThrow({ where: { id: e.subId } })).cartaoToken).toBe(`tok_${P}_troca-venc`)
  })
  test('negativo: o mês corrente (06/2026 em 10/06/2026) ainda vale e troca; e resolve o aviso de validade do cartão velho', async () => {
    const e = await empresa('troca-ok', { fim: '2026-06-20', validade: '04/2026' })
    const agora = dia('2026-06-10')
    await avisarValidade(prisma, agora, { subscriptionIds: [e.subId] })
    expect((await avisos(e.companyId, 'CARTAO_VENCIDO')).filter((a) => !a.resolvidoEm)).toHaveLength(1)
    const c = await lerCobrancaDoCliente(e.userId, e.companyId, prisma, agora)
    const { g, tokenizados } = gatewayFalso()
    const r = await trocarCartao(prisma, g, c, cartao('6', '2026'), '127.0.0.1', e.userId, agora)
    expect(r).toMatchObject({ ok: true, validade: '06/2026' })
    expect(tokenizados).toHaveLength(1)
    expect((await avisos(e.companyId, 'CARTAO_VENCIDO')).filter((a) => !a.resolvidoEm)).toHaveLength(0)
  })
})

describe('R170 ④c — o aviso pega VENCENDO e JÁ VENCIDO (uma vez só)', () => {
  test('em 15/05/2026: 06/2026 vencendo · 04/2026 vencido · 05/2026 nada · inválido/cancelado/desconhecido nada', async () => {
    const agora = dia('2026-05-15')
    const vencendo = await empresa('av-vencendo', { fim: '2026-06-20', validade: '06/2026' })
    const vencido = await empresa('av-vencido', { fim: '2026-06-20', validade: '04/2026' })
    const corrente = await empresa('av-corrente', { fim: '2026-06-20', validade: '05/2026' })
    const invalido = await empresa('av-invalido', { fim: '2026-06-20', validade: '03/2026', invalido: dia('2026-04-02') })
    const cancelada = await empresa('av-cancelada', { fim: '2026-06-20', validade: '03/2026', status: 'CANCELED' })
    const desconhecida = await empresa('av-null', { fim: '2026-06-20', validade: null })
    const escopo = { subscriptionIds: [vencendo, vencido, corrente, invalido, cancelada, desconhecida].map((x) => x.subId) }
    const r1 = await avisarValidade(prisma, agora, escopo)
    const r2 = await avisarValidade(prisma, agora, escopo)
    expect([r1.avisados, r1.vencidos]).toEqual([1, 1])
    expect((await avisos(vencendo.companyId, 'CARTAO_VENCENDO')).map((a) => [a.severidade, a.vezes])).toEqual([['azul', 2]])
    const v = await avisos(vencido.companyId, 'CARTAO_VENCIDO')
    expect(v.map((a) => [a.severidade, a.vezes])).toEqual([['vermelho', 2]])
    expect(v[0].corpo).toContain('venceu em 04/2026')
    expect(r2.avisados + r2.vencidos).toBe(2) // atualiza (vezes), nunca cria outro
    for (const x of [corrente, invalido, cancelada, desconhecida]) {
      expect(await prisma.aviso.count({ where: { companyId: x.companyId, origem: { in: ['CARTAO_VENCENDO', 'CARTAO_VENCIDO'] } } })).toBe(0)
    }
    // o cliente vê o vencido no banner
    const c = (await lerCobrancaDoCliente(vencido.userId, vencido.companyId, prisma, agora))!
    expect([c.vencido, c.vencendo]).toEqual([true, false])
    expect(renderToStaticMarkup(createElement(BannerDaCobranca, { c }))).toContain('venceu em 04/2026')
  })
})

describe('R170 ④d — cobrança recusada por cartão vencido PARA de tentar e avisa', () => {
  async function faturaRecusada(sufixo: string, texto: string) {
    const e = await empresa(sufixo, { fim: '2026-06-10', validade: '06/2026' })
    const { g } = gatewayFalso({ motivo: 'ASAAS_400:invalid_creditCard', texto })
    await emitir(prisma, g, dia('2026-06-07'), { subscriptionIds: [e.subId] })
    const f = await prisma.faturaPlataforma.findFirstOrThrow({ where: { companyId: e.companyId } })
    const desfecho = await cobrarUmaVez(prisma, g, f, `tok_${P}_${sufixo}`, dia('2026-06-10'), 'CRON_RETRY')
    return { e, desfecho, f: await prisma.faturaPlataforma.findUniqueOrThrow({ where: { id: f.id } }) }
  }
  test('"Transação não autorizada. Cartão vencido." → DEFINITIVA: sem retry, cartão invalidado, RECUSA_DEFINITIVA, aviso pede cartão novo', async () => {
    const { e, desfecho, f } = await faturaRecusada('rec-venc', 'Transação não autorizada. Cartão vencido.')
    expect(desfecho).toBe('DEFINITIVA')
    expect([f.recusaDefinitiva, f.proximaTentativaEm, f.ultimaRecusa]).toEqual([true, null, 'CARTAO_VENCIDO'])
    expect((await prisma.subscription.findUniqueOrThrow({ where: { id: e.subId } })).cartaoInvalidoEm).not.toBeNull()
    const tipos = (await prisma.eventoDaFatura.findMany({ where: { faturaId: f.id } })).map((x) => x.tipo)
    expect(tipos).toEqual(expect.arrayContaining(['RECUSA_DEFINITIVA', 'CARTAO_INVALIDO']))
    expect(tipos).not.toContain('RETRY_AGENDADO')
    const a = await avisos(e.companyId, 'COBRANCA_FALHA')
    expect(a).toHaveLength(1)
    expect(a[0].corpo).toContain('cartão vencido')
    expect(a[0].acaoHref).toBe('/assinatura/cartao')
  })
  test('negativo: "saldo insuficiente" segue PASSAGEIRA (retry agendado, cartão intacto)', async () => {
    const { e, desfecho, f } = await faturaRecusada('rec-limite', 'Transação não autorizada: saldo insuficiente')
    expect(desfecho).toBe('PASSAGEIRA')
    expect([f.recusaDefinitiva, f.proximaTentativaEm === null]).toEqual([false, false])
    expect((await prisma.subscription.findUniqueOrThrow({ where: { id: e.subId } })).cartaoInvalidoEm).toBeNull()
  })
  test('o mapa: variantes do texto do vencido casam; "cobrança vencida" NÃO é cartão vencido', () => {
    for (const t of ['Cartão vencido', 'Transação negada: cartão expirado', 'Data de validade expirada', 'Expired card']) {
      expect(classificarRecusa('x', t)).toMatchObject({ chave: 'CARTAO_VENCIDO', tipo: 'DEFINITIVA', invalidaToken: true })
    }
    expect(classificarRecusa('x', 'A cobrança está vencida').chave).not.toBe('CARTAO_VENCIDO')
  })
})

