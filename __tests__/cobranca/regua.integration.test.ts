// ⭐⭐ SPRINT ADMIN 3 · PARTE 2 — A RÉGUA DA COBRANÇA, provada no banco de teste com o gateway FALSO
// (falha simulada) e o WEBHOOK de verdade (handler). Lei docs/admin-referencia-v5.html R106 · R109 · R110.
//
//   P-2 emissor 2× no mesmo ciclo → 1 fatura          P-3 falha → retry D+1/D+3/D+7 na MESMA fatura
//   P-4 desconto e meses grátis ao centavo            P-6 D+15 suspende · webhook PAGO reativa sozinho
//   P-7 Pix no webhook = mesmo caminho, mesmo carimbo P-8 nenhum pago sem carimbo (as portas)
//   + Pix polling × webhook: o mesmo pagamento ativa UMA vez (a cicatriz dos 2 ciclos)
//
// ⚠️ Todas as datas moram em 2091: os crons varrem a tabela inteira, e nada de outro teste vive lá.
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { NextRequest } from 'next/server'
import { prisma } from '@/lib/db'
import { emitir, cobrarCartoes, lembrar, vencer, suspender } from '@/lib/cobranca/ciclo'
import { pagarFatura } from '@/lib/cobranca/fatura'
import { ativarPeloCheckout } from '@/lib/cobranca/checkout'
import { SUSPENSO_POR_COBRANCA, instanteDoDia } from '@/lib/cobranca/regua'
import { comTrava } from '@/lib/cobranca/trava'
import type { GatewayDeCobranca, NovaCobranca } from '@/lib/cobranca/gateway'
import { raiaExclusiva } from '@/lib/testing/raia-exclusiva'

// ⛔ ESTABILIZAR (10/12) — este arquivo chama crons GLOBAIS da cobrança: roda SOZINHO na raia (ver lib/testing/raia-exclusiva.ts)
raiaExclusiva('cron-da-cobranca')


const TOKEN = `wh-regua-${Date.now()}`
process.env.ASAAS_WEBHOOK_TOKEN = TOKEN
const { POST: webhook } = await import('@/app/api/webhooks/asaas/route')

const P = `regua-${Date.now()}-${process.pid}`
const users: string[] = []
const empresas: string[] = []
/**
 * ⭐ ESTABILIZAR (10/12) — o `emitir` com ESCOPO (o parâmetro que a porta já tem): só as assinaturas DESTE arquivo.
 * Sem isto, emitir num ano à frente gerava as faturas atrasadas de OUTRO arquivo com o gateway deste.
 */
const emitirAqui = async (g: Parameters<typeof emitir>[1], agora: Date) =>
  emitir(prisma, g, agora, { subscriptionIds: (await prisma.subscription.findMany({ where: { userId: { in: users } }, select: { id: true } })).map((s) => s.id) })

let seqDoGateway = 0 // ⚠️ global: ids de cobrança únicos entre instâncias (o banco os quer @unique)
/** gateway falso: cria cobrança com id sequencial; cartão decide pelo roteiro (true = paga) */
function gatewayFalso(roteiroDoCartao: boolean[] = []) {
  const criadas: NovaCobranca[] = []
  const cobrancasDoCartao: string[] = []
  const ids = new Map<string, string>()
  const g: GatewayDeCobranca = {
    async buscarPorReferencia(ref) { const id = ids.get(ref); return id ? { id } : null },
    async criarCobranca(c) { criadas.push(c); const id = `pay_${P}_${++seqDoGateway}`; ids.set(c.referencia, id); return { id } },
    async cobrarCartao(paymentId) { cobrancasDoCartao.push(paymentId); const ok = roteiroDoCartao.shift() ?? false; return ok ? { ok: true, status: 'CONFIRMED' } : { ok: false, motivo: 'ASAAS_400:invalid_creditCard', texto: 'Transação não autorizada: saldo insuficiente' } },
    async tokenDoCartao() { return null },
    async tokenizar() { return { ok: false, motivo: 'NAO_USADO', texto: null } },
    async pixDaFatura() { return null },
    async linkDaFatura() { return null },
  }
  return { g, criadas, cobrancasDoCartao }
}

async function empresaAssinante(sufixo: string, s: {
  forma: 'PIX' | 'BOLETO' | 'CREDIT_CARD'; fim: string; preco?: number; ciclo?: 'MONTHLY' | 'YEARLY'
  descontoTipo?: string; descontoValor?: number; descontoAte?: Date | null; mesesGratisAte?: Date | null; token?: string | null
}) {
  const u = await prisma.user.create({ data: { name: `U ${sufixo}`, email: `${P}-${sufixo}@dev.local`, password: 'x' } })
  users.push(u.id)
  const c = await prisma.company.create({ data: { name: `E ${P} ${sufixo}`, cnpj: `${Date.now()}${Math.floor(Math.random() * 1e4)}`.slice(-14) } })
  empresas.push(c.id)
  const sub = await prisma.subscription.create({
    data: {
      userId: u.id, companyId: c.id, planId: 'controle', status: 'ACTIVE', precoContratado: s.preco ?? 99, cicloContratado: s.ciclo ?? 'MONTHLY',
      precoContratadoEm: new Date(), formaDeCobranca: s.forma, gatewayCustomerId: `cus_${P}_${sufixo}`, cartaoToken: s.token ?? null,
      currentPeriodEnd: instanteDoDia(s.fim), descontoTipo: s.descontoTipo ?? null, descontoValor: s.descontoValor ?? null,
      descontoAte: s.descontoAte ?? null, mesesGratisAte: s.mesesGratisAte ?? null,
    },
  })
  return { userId: u.id, companyId: c.id, subId: sub.id }
}

const faturasDe = (companyId: string) => prisma.faturaPlataforma.findMany({ where: { companyId }, orderBy: { periodoInicio: 'asc' } })
const eventosDe = (faturaId: string) => prisma.eventoDaFatura.findMany({ where: { faturaId }, orderBy: { em: 'asc' } })
const dia = (d: string, h = 12) => new Date(`${d}T${String(h).padStart(2, '0')}:00:00Z`)

function req(body: unknown) {
  return new NextRequest('http://localhost/api/webhooks/asaas', {
    method: 'POST', headers: { 'content-type': 'application/json', 'asaas-access-token': TOKEN }, body: JSON.stringify(body),
  })
}

afterAll(async () => {
  const fs = await prisma.faturaPlataforma.findMany({ where: { companyId: { in: empresas } }, select: { id: true, gatewayPaymentId: true } })
  await prisma.eventoDaFatura.deleteMany({ where: { faturaId: { in: fs.map((f) => f.id) } } })
  await prisma.faturaPlataforma.deleteMany({ where: { companyId: { in: empresas } } })
  await prisma.aviso.deleteMany({ where: { companyId: { in: empresas } } })
  await prisma.webhookEvent.deleteMany({ where: { asaasEventId: { startsWith: P } } })
  await prisma.gerenciadorAuditLog.deleteMany({ where: { OR: [{ entityId: { in: [...empresas, ...fs.map((f) => f.id), ...fs.map((f) => f.gatewayPaymentId ?? '-')] } }, { metadata: { contains: P } }] } })
  await prisma.subscription.deleteMany({ where: { userId: { in: users } } })
  await prisma.company.deleteMany({ where: { id: { in: empresas } } })
  await prisma.user.deleteMany({ where: { id: { in: users } } })
  await prisma.travaDeCron.deleteMany({ where: { nome: { startsWith: P } } })
})

// ─────────────────────────────────────────────────────────────────────────────────────────────
describe('P-2 · emissor 2× no mesmo ciclo → 1 fatura', () => {
  test('rodar 2× (e um 3º com o gateway caído no meio) não duplica fatura nem cobrança', async () => {
    const e = await empresaAssinante('p2', { forma: 'PIX', fim: '2091-01-12' })
    const { g, criadas } = gatewayFalso()
    await emitirAqui(g, dia('2091-01-08'))
    await emitirAqui(g, dia('2091-01-08', 18))
    await emitirAqui(g, dia('2091-01-09'))
    const fs = await faturasDe(e.companyId)
    expect(fs).toHaveLength(1)
    expect(fs[0].status).toBe('EMITIDA')
    expect(criadas.filter((c) => c.customerId === `cus_${P}_p2`)).toHaveLength(1)
    expect((await eventosDe(fs[0].id)).filter((x) => x.tipo === 'EMITIDA')).toHaveLength(1)
  })

  test('ainda longe do vencimento (> 5 dias) → nada nasce', async () => {
    const e = await empresaAssinante('p2b', { forma: 'PIX', fim: '2091-01-30' })
    await emitirAqui(gatewayFalso().g, dia('2091-01-08'))
    expect(await faturasDe(e.companyId)).toHaveLength(0)
  })

  test('gateway caiu depois de criar a cobrança → a próxima rodada ACHA pela referência (não cria outra)', async () => {
    const e = await empresaAssinante('p2c', { forma: 'BOLETO', fim: '2091-01-12' })
    const { g, criadas } = gatewayFalso()
    const cai: GatewayDeCobranca = { ...g, async criarCobranca(c) { await g.criarCobranca(c); throw new Error('rede caiu na volta') } }
    await emitirAqui(cai, dia('2091-01-08'))
    expect((await faturasDe(e.companyId))[0].status).toBe('AGENDADA')
    await emitirAqui(g, dia('2091-01-08', 13))
    const fs = await faturasDe(e.companyId)
    expect([fs.length, fs[0].status]).toEqual([1, 'EMITIDA'])
    expect(fs[0].gatewayPaymentId).toBe((await g.buscarPorReferencia(`fatura:${fs[0].id}`))!.id)
    expect(criadas.filter((c) => c.customerId === `cus_${P}_p2c`)).toHaveLength(1)
  })
})

// ─────────────────────────────────────────────────────────────────────────────────────────────
describe('P-3 · cartão falhou → retry D+1 · D+3 · D+7 na MESMA fatura', () => {
  test('4 tentativas, 1 fatura, 1 paymentId; a 3ª re-tentativa paga e carimba RETRY', async () => {
    const e = await empresaAssinante('p3', { forma: 'CREDIT_CARD', fim: '2091-02-10', token: 'tok_cartao_teste' })
    const { g, cobrancasDoCartao } = gatewayFalso([false, false, false, true])
    await emitirAqui(g, dia('2091-02-06'))
    const [f0] = await faturasDe(e.companyId)
    // dia D (10) → falha; D+1 (11) → falha; D+3 (13) → falha; D+7 (17) → paga. Dias no meio: ninguém tenta.
    for (const d of ['2091-02-09', '2091-02-10', '2091-02-11', '2091-02-12', '2091-02-13', '2091-02-15', '2091-02-17']) {
      await cobrarCartoes(prisma, g, dia(d))
    }
    const fs = await faturasDe(e.companyId)
    expect(fs).toHaveLength(1)
    expect(fs[0].id).toBe(f0.id)
    expect(new Set(cobrancasDoCartao.filter((x) => x === f0.gatewayPaymentId)).size).toBe(1)
    expect(cobrancasDoCartao.filter((x) => x === f0.gatewayPaymentId)).toHaveLength(4)
    expect([fs[0].status, fs[0].pagaOrigem, fs[0].pagaPor, fs[0].tentativas]).toEqual(['PAGA', 'RETRY', 'cron:retry-3', 3])
    const ev = await eventosDe(f0.id)
    const agendados = ev.filter((x) => x.tipo === 'RETRY_AGENDADO').map((x) => JSON.parse(x.detalhe!).em)
    expect(agendados).toEqual(['2091-02-11', '2091-02-13', '2091-02-17'])
    // o rastro dos retries aponta SEMPRE a mesma fatura e o mesmo paymentId
    for (const x of ev.filter((y) => y.tipo === 'RETRY_AGENDADO')) {
      expect(JSON.parse(x.detalhe!)).toMatchObject({ mesmaFatura: f0.id, paymentId: f0.gatewayPaymentId })
    }
    const sub = await prisma.subscription.findUniqueOrThrow({ where: { id: e.subId } })
    expect([sub.status, sub.currentPeriodEnd!.toISOString()]).toEqual(['ACTIVE', fs[0].periodoFim.toISOString()])
  })

  test('as 4 falharam → não há 5ª tentativa (a fatura espera pagamento ou a suspensão)', async () => {
    const e = await empresaAssinante('p3b', { forma: 'CREDIT_CARD', fim: '2091-02-10', token: 'tok_cartao_teste' })
    const { g, cobrancasDoCartao } = gatewayFalso([false, false, false, false, false])
    await emitirAqui(g, dia('2091-02-06'))
    for (const d of ['2091-02-10', '2091-02-11', '2091-02-13', '2091-02-17', '2091-02-20', '2091-02-24']) await cobrarCartoes(prisma, g, dia(d))
    const [f] = await faturasDe(e.companyId)
    expect(cobrancasDoCartao.filter((x) => x === f.gatewayPaymentId)).toHaveLength(4)
    expect([f.status, f.tentativas, f.proximaTentativaEm]).toEqual(['FALHOU', 4, null])
    expect((await prisma.subscription.findUniqueOrThrow({ where: { id: e.subId } })).status).toBe('PAST_DUE')
  })

  test('Pix/boleto NUNCA entram no retry (lei R106: só lembrete)', async () => {
    const e = await empresaAssinante('p3c', { forma: 'PIX', fim: '2091-02-10' })
    const { g, cobrancasDoCartao } = gatewayFalso([true])
    await emitirAqui(g, dia('2091-02-06'))
    await cobrarCartoes(prisma, g, dia('2091-02-11'))
    const [f] = await faturasDe(e.companyId)
    expect(cobrancasDoCartao).not.toContain(f.gatewayPaymentId)
    expect(f.tentativas).toBe(0)
  })
})

// ─────────────────────────────────────────────────────────────────────────────────────────────
describe('P-4 · desconto e meses grátis no valor emitido, ao centavo', () => {
  test('20% → 99,00 vira 79,20 (desconto 19,80) e o gateway recebe 79,20', async () => {
    const e = await empresaAssinante('p4a', { forma: 'PIX', fim: '2091-03-10', descontoTipo: 'PERCENT', descontoValor: 20 })
    const { g, criadas } = gatewayFalso()
    await emitirAqui(g, dia('2091-03-06'))
    const [f] = await faturasDe(e.companyId)
    expect([Number(f.precoBase), Number(f.desconto), Number(f.valor)]).toEqual([99, 19.8, 79.2])
    expect(criadas.find((c) => c.customerId === `cus_${P}_p4a`)!.valor).toBe(79.2)
  })
  test('FIXO 12,34/mês no ANUAL (990) → 990 − 148,08 = 841,92', async () => {
    const e = await empresaAssinante('p4b', { forma: 'BOLETO', fim: '2091-03-10', preco: 990, ciclo: 'YEARLY', descontoTipo: 'FIXO', descontoValor: 12.34 })
    await emitirAqui(gatewayFalso().g, dia('2091-03-06'))
    const [f] = await faturasDe(e.companyId)
    expect([Number(f.desconto), Number(f.valor)]).toEqual([148.08, 841.92])
  })
  test('desconto que acabou antes do ciclo → preço cheio', async () => {
    const e = await empresaAssinante('p4c', { forma: 'PIX', fim: '2091-03-10', descontoTipo: 'PERCENT', descontoValor: 50, descontoAte: instanteDoDia('2091-03-01') })
    await emitirAqui(gatewayFalso().g, dia('2091-03-06'))
    expect(Number((await faturasDe(e.companyId))[0].valor)).toBe(99)
  })
  test('meses grátis cobrindo o ciclo → CORTESIA 0,00 carimbada, nada no gateway, e o ciclo anda', async () => {
    const e = await empresaAssinante('p4d', { forma: 'PIX', fim: '2091-03-10', mesesGratisAte: instanteDoDia('2091-04-20') })
    const { g, criadas } = gatewayFalso()
    await emitirAqui(g, dia('2091-03-06'))
    const [f] = await faturasDe(e.companyId)
    expect([f.status, Number(f.valor), Number(f.desconto), f.pagaOrigem, f.pagaPor]).toEqual(['CORTESIA', 0, 99, 'CORTESIA', 'cron:emissor'])
    expect(criadas.find((c) => c.customerId === `cus_${P}_p4d`)).toBeUndefined()
    expect((await prisma.subscription.findUniqueOrThrow({ where: { id: e.subId } })).currentPeriodEnd!.toISOString()).toBe(f.periodoFim.toISOString())
  })
})

// ─────────────────────────────────────────────────────────────────────────────────────────────
describe('P-6 · D+15 suspende (só-leitura) · o webhook PAGO reativa sozinho', () => {
  test('vence → lembretes D−3/D0/D+3 → VENCIDA → D+14 não suspende → D+15 suspende → webhook paga → reativa', async () => {
    const e = await empresaAssinante('p6', { forma: 'PIX', fim: '2091-04-10' })
    const { g } = gatewayFalso()
    for (const d of ['2091-04-06', '2091-04-07', '2091-04-10', '2091-04-11', '2091-04-13', '2091-04-24', '2091-04-25', '2091-04-25']) {
      const agora = dia(d)
      await emitirAqui(g, agora); await vencer(prisma, agora); await lembrar(prisma, agora)
      if (d === '2091-04-24') {
        await suspender(prisma, agora)
        expect((await prisma.company.findUniqueOrThrow({ where: { id: e.companyId } })).suspensaEm, 'D+14 já suspendeu').toBeNull()
      }
      if (d === '2091-04-25') await suspender(prisma, agora)
    }
    const [f] = await faturasDe(e.companyId)
    const ev = await eventosDe(f.id)
    expect(ev.filter((x) => x.tipo === 'LEMBRETE').map((x) => x.marco)).toEqual(['D−3', 'D0', 'D+3'])
    expect(ev.filter((x) => x.tipo === 'VENCEU')).toHaveLength(1)
    expect(ev.filter((x) => x.tipo === 'SUSPENSA')).toHaveLength(1) // rodou 2× no D+15: 1 marco só
    const c1 = await prisma.company.findUniqueOrThrow({ where: { id: e.companyId } })
    expect([c1.suspensaPor, c1.suspensaEm !== null]).toEqual([SUSPENSO_POR_COBRANCA, true])
    expect((await prisma.aviso.findMany({ where: { companyId: e.companyId } })).length).toBeGreaterThanOrEqual(2) // lembrete + suspensão no sininho
    expect((await prisma.subscription.findUniqueOrThrow({ where: { id: e.subId } })).status).toBe('PAST_DUE')

    // o cliente paga (Pix) → o WEBHOOK de verdade
    const r = await webhook(req({ id: `${P}-evt-p6`, event: 'PAYMENT_RECEIVED', payment: { id: f.gatewayPaymentId, customer: `cus_${P}_p6`, subscription: null, value: 99, billingType: 'PIX', status: 'RECEIVED', externalReference: `fatura:${f.id}` } }))
    expect((await r.json()).status).toBe('PROCESSED')
    const c2 = await prisma.company.findUniqueOrThrow({ where: { id: e.companyId } })
    expect([c2.suspensaEm, c2.suspensaPor, c2.suspensaMotivo]).toEqual([null, null, null])
    const f2 = (await faturasDe(e.companyId))[0]
    expect([f2.status, f2.pagaOrigem, f2.pagaPor]).toEqual(['PAGA', 'WEBHOOK', `webhook:${P}-evt-p6`])
    expect((await eventosDe(f.id)).map((x) => x.tipo)).toContain('REATIVADA')
    const sub = await prisma.subscription.findUniqueOrThrow({ where: { id: e.subId } })
    expect([sub.status, sub.currentPeriodEnd!.toISOString()]).toEqual(['ACTIVE', f2.periodoFim.toISOString()])
  })

  test('⛔ suspensão MANUAL do dono: o pagamento NÃO desfaz', async () => {
    const e = await empresaAssinante('p6b', { forma: 'PIX', fim: '2091-04-10' })
    await emitirAqui(gatewayFalso().g, dia('2091-04-07'))
    await prisma.company.update({ where: { id: e.companyId }, data: { suspensaEm: new Date(), suspensaMotivo: 'pedido do dono', suspensaPor: 'gerenciador-x' } })
    const [f] = await faturasDe(e.companyId)
    await pagarFatura(prisma, { faturaId: f.id, origem: 'WEBHOOK', por: `webhook:${P}-x`, em: dia('2091-04-12'), eventoOrigem: 'WEBHOOK' })
    expect((await prisma.company.findUniqueOrThrow({ where: { id: e.companyId } })).suspensaPor).toBe('gerenciador-x')
  })
})

// ─────────────────────────────────────────────────────────────────────────────────────────────
describe('P-7 · Pix, boleto e cartão no webhook: mesmo caminho, mesmo carimbo', () => {
  for (const billingType of ['PIX', 'BOLETO', 'CREDIT_CARD'] as const) {
    test(`${billingType} → PAGA · WEBHOOK · webhook:<evento>; aviso repetido não muda nada`, async () => {
      const e = await empresaAssinante(`p7${billingType}`, { forma: billingType === 'CREDIT_CARD' ? 'CREDIT_CARD' : billingType, fim: '2091-05-10' })
      await emitirAqui(gatewayFalso().g, dia('2091-05-07'))
      const [f] = await faturasDe(e.companyId)
      const corpo = (id: string) => ({ id, event: 'PAYMENT_CONFIRMED', payment: { id: f.gatewayPaymentId, customer: `cus_${P}_x`, subscription: null, value: Number(f.valor), billingType, status: 'CONFIRMED', externalReference: `fatura:${f.id}`, ...(billingType === 'CREDIT_CARD' ? { creditCard: { creditCardToken: 'tok_do_webhook' } } : {}) } })
      await webhook(req(corpo(`${P}-evt-${billingType}`)))
      const fimAntes = (await prisma.subscription.findUniqueOrThrow({ where: { id: e.subId } })).currentPeriodEnd!.toISOString()
      await webhook(req(corpo(`${P}-evt-${billingType}`)))      // mesmo evento: dedup
      await webhook(req(corpo(`${P}-evt-${billingType}-b`)))    // outro evento do MESMO pagamento (CONFIRMED → RECEIVED)
      const f2 = (await faturasDe(e.companyId))[0]
      expect([f2.status, f2.pagaOrigem, f2.pagaPor]).toEqual(['PAGA', 'WEBHOOK', `webhook:${P}-evt-${billingType}`])
      expect((await prisma.subscription.findUniqueOrThrow({ where: { id: e.subId } })).currentPeriodEnd!.toISOString()).toBe(fimAntes)
      expect((await eventosDe(f.id)).filter((x) => x.tipo === 'PAGA')).toHaveLength(1)
      if (billingType === 'CREDIT_CARD') expect((await prisma.subscription.findUniqueOrThrow({ where: { id: e.subId } })).cartaoToken).toBe('tok_do_webhook')
    })
  }

  test('webhook SEM externalReference (o Asaas nem sempre devolve) → acha a fatura pelo paymentId', async () => {
    const e = await empresaAssinante('p7semref', { forma: 'PIX', fim: '2091-05-10' })
    await emitirAqui(gatewayFalso().g, dia('2091-05-07'))
    const [f] = await faturasDe(e.companyId)
    await webhook(req({ id: `${P}-evt-semref`, event: 'PAYMENT_RECEIVED', payment: { id: f.gatewayPaymentId, customer: `cus_${P}_p7semref`, subscription: null, value: 99, billingType: 'PIX', status: 'RECEIVED', externalReference: null } }))
    const f2 = (await faturasDe(e.companyId))[0]
    expect([f2.status, f2.pagaOrigem]).toEqual(['PAGA', 'WEBHOOK'])
    expect((await faturasDe(e.companyId))).toHaveLength(1)
  })

  test('checkout Pix: polling E webhook do MESMO pagamento → UM ciclo (a cicatriz dos dois ciclos)', async () => {
    const e = await empresaAssinante('p7chk', { forma: 'PIX', fim: '2091-05-01' })
    await prisma.subscription.update({ where: { id: e.subId }, data: { status: 'TRIAL', currentPeriodEnd: null, formaDeCobranca: null } })
    const agora = new Date()
    const r1 = await prisma.$transaction((tx) => ativarPeloCheckout(tx, { subscriptionId: e.subId, paymentId: `pay_${P}_chk`, valor: 99, forma: 'PIX', ciclo: 'MONTHLY', planId: 'controle', origem: 'CHECKOUT_PIX', por: 'checkout:pix-status', agora }))
    expect(r1.ativou).toBe(true)
    const fim1 = (await prisma.subscription.findUniqueOrThrow({ where: { id: e.subId } })).currentPeriodEnd!.toISOString()
    // o polling roda de novo (o cliente recarregou a tela): UM ciclo
    const r2 = await prisma.$transaction((tx) => ativarPeloCheckout(tx, { subscriptionId: e.subId, paymentId: `pay_${P}_chk`, valor: 99, forma: 'PIX', ciclo: 'MONTHLY', planId: 'controle', origem: 'CHECKOUT_PIX', por: 'checkout:pix-status', agora }))
    expect(r2).toEqual({ ativou: false, motivo: 'JA_ATIVADO' })
    expect((await prisma.subscription.findUniqueOrThrow({ where: { id: e.subId } })).currentPeriodEnd!.toISOString()).toBe(fim1)
    await webhook(req({ id: `${P}-evt-chk`, event: 'PAYMENT_RECEIVED', payment: { id: `pay_${P}_chk`, customer: `cus_${P}_p7chk`, subscription: null, value: 99, billingType: 'PIX', status: 'RECEIVED', externalReference: `user:${e.userId}|plan:controle|ciclo:MONTHLY` } }))
    const s = await prisma.subscription.findUniqueOrThrow({ where: { id: e.subId } })
    expect(s.currentPeriodEnd!.toISOString(), 'o webhook somou um 2º ciclo em cima do polling').toBe(fim1)
    expect(s.formaDeCobranca).toBe('PIX')
    const fs = await faturasDe(e.companyId)
    expect(fs.map((f) => [f.status, f.pagaOrigem, f.pagaPor])).toEqual([['PAGA', 'CHECKOUT_PIX', 'checkout:pix-status']])
  })
})

// ─────────────────────────────────────────────────────────────────────────────────────────────
describe('P-8 · nenhum pago sem carimbo — os caminhos que põem PAGA/CORTESIA', () => {
  test('a porta recusa pagamento sem "quem"', async () => {
    const e = await empresaAssinante('p8', { forma: 'PIX', fim: '2091-06-10' })
    await emitirAqui(gatewayFalso().g, dia('2091-06-07'))
    const [f] = await faturasDe(e.companyId)
    expect(await pagarFatura(prisma, { faturaId: f.id, origem: 'MANUAL', por: '  ', em: new Date(), eventoOrigem: 'ADMIN' })).toMatchObject({ ok: false })
    expect((await faturasDe(e.companyId))[0].status).toBe('EMITIDA')
  })

  test('toda fatura PAGA/CORTESIA desta rodada tem origem + quem + quando', async () => {
    const pagas = await prisma.faturaPlataforma.findMany({ where: { companyId: { in: empresas }, status: { in: ['PAGA', 'CORTESIA'] } } })
    expect(pagas.length).toBeGreaterThanOrEqual(6)
    const origens = new Set(pagas.map((f) => f.pagaOrigem))
    for (const o of ['WEBHOOK', 'RETRY', 'CORTESIA', 'CHECKOUT_PIX']) expect(origens, `faltou um caminho: ${o}`).toContain(o)
    for (const f of pagas) {
      expect(f.pagaOrigem, f.id).toBeTruthy()
      expect(f.pagaPor?.trim(), f.id).toBeTruthy()
      expect(f.pagaEm, f.id).toBeTruthy()
    }
  })
})

// ─────────────────────────────────────────────────────────────────────────────────────────────
describe('a trava dos crons: dois não rodam juntos', () => {
  test('o 2º pula enquanto o 1º roda; vencida, outro toma a vez', async () => {
    const nome = `${P}-trava`
    const t0 = new Date('2091-07-01T00:00:00Z')
    let segundo: unknown = 'não rodou'
    const primeiro = await comTrava(prisma, nome, 'a', t0, 60_000, async () => {
      segundo = await comTrava(prisma, nome, 'b', t0, 60_000, async () => 'b rodou')
      return 'a rodou'
    })
    expect(primeiro).toEqual({ rodou: true, resultado: 'a rodou' })
    expect(segundo).toEqual({ rodou: false })
    await prisma.travaDeCron.create({ data: { nome, dono: 'morto', ate: t0 } })
    expect(await comTrava(prisma, nome, 'c', new Date(t0.getTime() + 1), 60_000, async () => 'c')).toEqual({ rodou: true, resultado: 'c' })
  })
})

beforeAll(async () => {
  // limpa resíduo de uma rodada anterior DESTE arquivo que morreu no meio — escopo: as empresas "E regua-…" (nunca a janela de ano inteira)
  const minhas = (await prisma.company.findMany({ where: { name: { startsWith: 'E regua-' } }, select: { id: true } })).map((c) => c.id)
  const velhas = await prisma.faturaPlataforma.findMany({ where: { companyId: { in: minhas } }, select: { id: true } })
  await prisma.eventoDaFatura.deleteMany({ where: { faturaId: { in: velhas.map((f) => f.id) } } })
  await prisma.faturaPlataforma.deleteMany({ where: { id: { in: velhas.map((f) => f.id) } } })
})
