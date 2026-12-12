// ⭐⭐ SPRINT ADMIN v2 — R134 a R140 provadas no banco de teste, com o gateway FALSO (recusas simuladas: o sandbox desta
// conta APROVA os cartões "de recusa" da doc — medido 08/12) e o WEBHOOK de verdade. Lei docs/admin-referencia-v5.html v2.
// ⚠️ Datas em 2093 (os crons varrem a tabela inteira; nada de outro teste vive lá).
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { NextRequest } from 'next/server'
import { renderToStaticMarkup } from 'react-dom/server'
import { createElement } from 'react'
import bcrypt from 'bcryptjs'
import { prisma } from '@/lib/db'
import { emitir, cobrarCartoes, lembrar, vencer, suspender, avisarValidade, mesSeguinte } from '@/lib/cobranca/ciclo'
import { pagarFatura } from '@/lib/cobranca/fatura'
import { classificarRecusa, MAPA_DE_RECUSAS } from '@/lib/cobranca/recusas'
import { lerCobrancaDoCliente } from '@/lib/cobranca/cliente'
import { pagarComPix, trocarCartao } from '@/lib/cobranca/cliente-acoes'
import { lerCentral } from '@/lib/cobranca/central'
import { controlarFatura } from '@/lib/cobranca/controles'
import { mudarRegua, lerReguaVigente } from '@/lib/cobranca/regua-do-dono'
import { instanteDoDia, SUSPENSO_POR_COBRANCA } from '@/lib/cobranca/regua'
import { escritaEmEmpresaSuspensa } from '@/lib/admin/suspensao'
import { TelaDoSuspenso } from '@/components/cobranca/tela-do-suspenso'
import { BannerDaCobranca } from '@/components/cobranca/banner-da-cobranca'
import type { GatewayDeCobranca, NovaCobranca, ResultadoDoCartao } from '@/lib/cobranca/gateway'
import { raiaExclusiva } from '@/lib/testing/raia-exclusiva'

// ⛔ ESTABILIZAR (10/12) — este arquivo chama crons GLOBAIS da cobrança: roda SOZINHO na raia (ver lib/testing/raia-exclusiva.ts)
raiaExclusiva('cron-da-cobranca')


const TOKEN = `wh-v2-${Date.now()}`
process.env.ASAAS_WEBHOOK_TOKEN = TOKEN
const { POST: webhook } = await import('@/app/api/webhooks/asaas/route')

const P = `v2-${Date.now()}-${process.pid}`
const NUMERO_DE_TESTE = '4539656048392220' // o cartão de teste do sandbox — NUNCA pode aparecer no banco
const users: string[] = []
const empresas: string[] = []
/**
 * ⭐ ESTABILIZAR (10/12) — o `emitir` com ESCOPO (o parâmetro que a porta já tem): só as assinaturas DESTE arquivo.
 * Sem isto, emitir num ano à frente gerava as faturas atrasadas de OUTRO arquivo com o gateway deste.
 */
const emitirAqui = async (g: Parameters<typeof emitir>[1], agora: Date) =>
  emitir(prisma, g, agora, { subscriptionIds: (await prisma.subscription.findMany({ where: { userId: { in: users } }, select: { id: true } })).map((s) => s.id) })
let dono = { id: '', nome: 'Dono v2' }
let seq = 0

/**
 * gateway falso: o roteiro do cartão é uma fila de resultados POR CLIENTE (sufixo da empresa) — o cron varre a tabela
 * inteira, e uma fila global deixava a fatura de OUTRO cenário consumir a recusa (o 1º vermelho deste arquivo).
 */
function gatewayFalso(roteiros: Record<string, Array<true | { motivo: string; texto: string }>> = {}) {
  const criadas: NovaCobranca[] = []
  const cobrancas: Array<{ paymentId: string; token: string }> = []
  const ids = new Map<string, string>()
  const clienteDe = new Map<string, string>()
  const g: GatewayDeCobranca = {
    async buscarPorReferencia(ref) { const id = ids.get(ref); return id ? { id } : null },
    async criarCobranca(c) { criadas.push(c); const id = `pay_${P}_${++seq}`; ids.set(c.referencia, id); clienteDe.set(id, c.customerId); return { id } },
    async cobrarCartao(paymentId, token): Promise<ResultadoDoCartao> {
      cobrancas.push({ paymentId, token })
      const sufixo = (clienteDe.get(paymentId) ?? '').replace(`cus_${P}_`, '')
      const r = roteiros[sufixo]?.shift() ?? true
      return r === true ? { ok: true, status: 'CONFIRMED' } : { ok: false, motivo: r.motivo, texto: r.texto }
    },
    async tokenDoCartao() { return null },
    async tokenizar(_c, cartao) { return { ok: true, cartao: { token: `tok_${P}_novo`, ultimos4: cartao.numero.slice(-4), bandeira: 'VISA' } } },
    async pixDaFatura() { return { copiaECola: '00020126PIXFALSO', imagemBase64: 'iVBORw0KGgo=' } },
    async linkDaFatura() { return 'https://sandbox.asaas.com/i/falso' },
  }
  return { g, criadas, cobrancas }
}
const SEM_LIMITE = { motivo: 'ASAAS_400:invalid_creditCard', texto: 'Transação não autorizada: saldo insuficiente' }
const CANCELADO = { motivo: 'ASAAS_400:invalid_creditCard', texto: 'Transação não autorizada. Cartão cancelado.' }
const ESTRANHO = { motivo: 'ASAAS_400:codigo_inedito', texto: 'Erro XPTO 9981' }

async function empresaNoCartao(sufixo: string, o: { fim: string; preco?: number; token?: string | null; validade?: string | null; forma?: 'CREDIT_CARD' | 'PIX' } ) {
  const u = await prisma.user.create({ data: { name: `U ${sufixo}`, email: `${P}-${sufixo}@dev.local`, password: 'x' } })
  users.push(u.id)
  const c = await prisma.company.create({ data: { name: `E ${P} ${sufixo}`, cnpj: `${Date.now()}${Math.floor(Math.random() * 1e4)}`.slice(-14) } })
  empresas.push(c.id)
  await prisma.userCompany.create({ data: { userId: u.id, companyId: c.id, role: 'OWNER' } })
  const s = await prisma.subscription.create({
    data: {
      userId: u.id, companyId: c.id, planId: 'controle', status: 'ACTIVE', precoContratado: o.preco ?? 99, cicloContratado: 'MONTHLY',
      formaDeCobranca: o.forma ?? 'CREDIT_CARD', gatewayCustomerId: `cus_${P}_${sufixo}`, currentPeriodEnd: instanteDoDia(o.fim),
      cartaoToken: o.token === undefined ? `tok_${P}_${sufixo}` : o.token, cartaoUltimos4: '4921', cartaoBandeira: 'VISA', cartaoValidade: o.validade ?? null,
    },
  })
  return { userId: u.id, companyId: c.id, subId: s.id }
}
const faturasDe = (companyId: string) => prisma.faturaPlataforma.findMany({ where: { companyId }, orderBy: { periodoInicio: 'asc' } })
const eventosDe = (faturaId: string) => prisma.eventoDaFatura.findMany({ where: { faturaId }, orderBy: { em: 'asc' } })
const dia = (d: string, h = 12) => new Date(`${d}T${String(h).padStart(2, '0')}:00:00Z`)
const autor = () => ({ gerenciadorId: dono.id, nome: dono.nome, origem: { ipAddress: null, userAgent: 'vitest' } })
const req = (body: unknown) => new NextRequest('http://localhost/api/webhooks/asaas', { method: 'POST', headers: { 'content-type': 'application/json', 'asaas-access-token': TOKEN }, body: JSON.stringify(body) })

beforeAll(async () => {
  const g = await prisma.gerenciador.create({ data: { email: `${P}@dev.local`, name: dono.nome, role: 'OWNER', passwordHash: await bcrypt.hash('x', 4) } })
  dono = { id: g.id, nome: dono.nome }
  // resíduo de uma rodada anterior DESTE arquivo que morreu no meio — escopo: as empresas "E v2-…" e as réguas que os
  // gerenciadores "v2-…" criaram (nunca a janela de 2093 inteira: o cupons-v3 também vive lá)
  const minhas = (await prisma.company.findMany({ where: { name: { startsWith: 'E v2-' } }, select: { id: true } })).map((c) => c.id)
  const velhas = await prisma.faturaPlataforma.findMany({ where: { companyId: { in: minhas } }, select: { id: true } })
  await prisma.eventoDaFatura.deleteMany({ where: { faturaId: { in: velhas.map((f) => f.id) } } })
  await prisma.faturaPlataforma.deleteMany({ where: { id: { in: velhas.map((f) => f.id) } } })
  const meusGerentes = (await prisma.gerenciador.findMany({ where: { email: { startsWith: 'v2-' } }, select: { id: true } })).map((x) => x.id)
  await prisma.reguaDaCobranca.deleteMany({ where: { criadoPor: { in: meusGerentes } } })
})

afterAll(async () => {
  const fs = await prisma.faturaPlataforma.findMany({ where: { companyId: { in: empresas } }, select: { id: true } })
  await prisma.eventoDaFatura.deleteMany({ where: { faturaId: { in: fs.map((f) => f.id) } } })
  await prisma.faturaPlataforma.deleteMany({ where: { companyId: { in: empresas } } })
  await prisma.aviso.deleteMany({ where: { companyId: { in: empresas } } })
  await prisma.webhookEvent.deleteMany({ where: { asaasEventId: { startsWith: P } } })
  await prisma.reguaDaCobranca.deleteMany({ where: { criadoPor: dono.id } })
  await prisma.gerenciadorAuditLog.deleteMany({ where: { OR: [{ gerenciadorId: dono.id }, { entityId: { in: [...empresas, ...fs.map((f) => f.id)] } }, { metadata: { contains: P } }] } })
  await prisma.subscription.deleteMany({ where: { userId: { in: users } } })
  await prisma.userCompany.deleteMany({ where: { companyId: { in: empresas } } })
  await prisma.company.deleteMany({ where: { id: { in: empresas } } })
  await prisma.user.deleteMany({ where: { id: { in: users } } })
  await prisma.gerenciador.deleteMany({ where: { id: dono.id } })
})

// ─────────────────────────────────────────────────────────────────────────────────────────────
describe('R134 · o cartão guardado', () => {
  test('1º pagamento de cartão (webhook) guarda token + últimos 4 + bandeira; a fatura seguinte cobra COM o token', async () => {
    const e = await empresaNoCartao('r134', { fim: '2093-01-10', token: null })
    await prisma.subscription.update({ where: { id: e.subId }, data: { status: 'TRIAL', currentPeriodEnd: null, cartaoUltimos4: null, cartaoBandeira: null } })
    await webhook(req({ id: `${P}-evt-r134`, event: 'PAYMENT_CONFIRMED', payment: { id: `pay_${P}_chk134`, customer: `cus_${P}_r134`, subscription: null, value: 99, billingType: 'CREDIT_CARD', status: 'CONFIRMED', externalReference: `user:${e.userId}|plan:controle|ciclo:MONTHLY`, creditCard: { creditCardToken: `tok_${P}_r134_webhook`, creditCardNumber: '4921', creditCardBrand: 'VISA' } } }))
    const s = await prisma.subscription.findUniqueOrThrow({ where: { id: e.subId } })
    expect([s.cartaoToken, s.cartaoUltimos4, s.cartaoBandeira, s.cartaoValidade, s.formaDeCobranca]).toEqual([`tok_${P}_r134_webhook`, '4921', 'VISA', null, 'CREDIT_CARD'])
    // o próximo ciclo: a régua emite e cobra COM o token (ninguém redigita cartão)
    await prisma.subscription.update({ where: { id: e.subId }, data: { currentPeriodEnd: instanteDoDia('2093-01-10'), precoContratado: 99, cicloContratado: 'MONTHLY' } })
    const { g, cobrancas } = gatewayFalso()
    await emitirAqui(g, dia('2093-01-06'))
    await cobrarCartoes(prisma, g, dia('2093-01-10'))
    const f = (await faturasDe(e.companyId)).find((x) => x.periodoInicio.toISOString() === instanteDoDia('2093-01-10').toISOString())!
    expect(cobrancas.filter((c) => c.paymentId === f.gatewayPaymentId).map((c) => c.token)).toEqual([`tok_${P}_r134_webhook`])
    expect([f.status, f.pagaOrigem]).toEqual(['PAGA', 'COBRANCA_CARTAO'])
  })

  test('trocar cartão (tokenização) NÃO cobra, guarda só o mostrável, e o número completo não entra no banco', async () => {
    const e = await empresaNoCartao('troca', { fim: '2093-01-20' })
    const c = await lerCobrancaDoCliente(e.userId, e.companyId, prisma, dia('2093-01-05'))
    const { g, cobrancas } = gatewayFalso()
    const r = await trocarCartao(prisma, g, c, { numero: NUMERO_DE_TESTE, nomeNoCartao: 'TESTE', mesValidade: '5', anoValidade: '2099', cvv: '123', titular: { nome: 'T', email: 't@x.dev', cpfCnpj: '24971563792', cep: '89223005', numeroEndereco: '1', telefone: '4738010919' } }, '127.0.0.1', e.userId, dia('2093-01-05'))
    expect(r).toMatchObject({ ok: true, ultimos4: '2220', validade: '05/2099' }) // R170 ④b — 05/2030 sob o relógio de 2093 é vencido (recusado antes do Asaas)
    expect(cobrancas).toHaveLength(0)
    const s = await prisma.subscription.findUniqueOrThrow({ where: { id: e.subId } })
    expect([s.cartaoToken, s.cartaoUltimos4, s.cartaoValidade, s.cartaoInvalidoEm]).toEqual([`tok_${P}_novo`, '2220', '05/2099', null])
    const tudo = JSON.stringify([s, await prisma.gerenciadorAuditLog.findMany({ where: { entityId: e.subId } })])
    expect(tudo, 'o número completo do cartão entrou no banco').not.toContain(NUMERO_DE_TESTE)
  })

  test('quem não é titular nem dono da empresa não troca cartão', async () => {
    const e = await empresaNoCartao('intruso', { fim: '2093-01-20' })
    const intruso = await prisma.user.create({ data: { name: 'I', email: `${P}-intruso2@dev.local`, password: 'x' } })
    users.push(intruso.id)
    await prisma.userCompany.create({ data: { userId: intruso.id, companyId: e.companyId, role: 'MEMBER' } })
    const c = await lerCobrancaDoCliente(intruso.id, e.companyId, prisma)
    expect(c?.podeAgir).toBe(false)
    const r = await pagarComPix(prisma, gatewayFalso().g, c, new Date())
    expect(r).toMatchObject({ ok: false, status: 403 })
  })
})

// ─────────────────────────────────────────────────────────────────────────────────────────────
describe('R135 · recusa definitiva não re-tenta', () => {
  test('o mapa: definitivas, passageiras e o fora do mapa (listado)', () => {
    expect(classificarRecusa(CANCELADO.motivo, CANCELADO.texto)).toMatchObject({ chave: 'CANCELADO', tipo: 'DEFINITIVA', invalidaToken: true })
    expect(classificarRecusa('ASAAS_400:invalid_creditCard', 'CreditCardToken abc não encontrado.')).toMatchObject({ chave: 'TOKEN_INVALIDO', tipo: 'DEFINITIVA' })
    expect(classificarRecusa('x', 'Cartão roubado')).toMatchObject({ tipo: 'DEFINITIVA' })
    expect(classificarRecusa('x', 'conta encerrada')).toMatchObject({ tipo: 'DEFINITIVA' })
    expect(classificarRecusa(SEM_LIMITE.motivo, SEM_LIMITE.texto)).toMatchObject({ chave: 'SEM_LIMITE', tipo: 'PASSAGEIRA' })
    expect(classificarRecusa('ASAAS_REDE', null)).toMatchObject({ chave: 'TIMEOUT', tipo: 'PASSAGEIRA' })
    expect(classificarRecusa(ESTRANHO.motivo, ESTRANHO.texto)).toMatchObject({ chave: 'FORA_DO_MAPA', tipo: 'PASSAGEIRA', listar: true })
    expect(MAPA_DE_RECUSAS.filter((r) => r.tipo === 'DEFINITIVA').map((r) => r.chave)).toEqual(expect.arrayContaining(['CANCELADO', 'CARTAO_INVALIDO', 'ROUBADO', 'CONTA_ENCERRADA']))
  })

  test('DEFINITIVA → 0 retry, marco RECUSA_DEFINITIVA, cartão vira inválido (lembrete), banner pede cartão novo NA HORA', async () => {
    const e = await empresaNoCartao('def', { fim: '2093-02-10' })
    const { g, cobrancas } = gatewayFalso({ def: [CANCELADO] })
    await emitirAqui(g, dia('2093-02-06'))
    for (const d of ['2093-02-10', '2093-02-11', '2093-02-13', '2093-02-17']) await cobrarCartoes(prisma, g, dia(d))
    const [f] = await faturasDe(e.companyId)
    expect(cobrancas.filter((c) => c.paymentId === f.gatewayPaymentId)).toHaveLength(1)
    expect([f.status, f.recusaDefinitiva, f.proximaTentativaEm, f.ultimaRecusa]).toEqual(['FALHOU', true, null, 'CANCELADO'])
    const tipos = (await eventosDe(f.id)).map((x) => x.tipo)
    expect(tipos).toEqual(expect.arrayContaining(['RECUSA_DEFINITIVA', 'CARTAO_INVALIDO', 'AVISO']))
    expect(tipos).not.toContain('RETRY_AGENDADO')
    expect((await prisma.subscription.findUniqueOrThrow({ where: { id: e.subId } })).cartaoInvalidoEm).not.toBeNull()
    const c = (await lerCobrancaDoCliente(e.userId, e.companyId, prisma))!
    expect([c.fatura?.falhou, c.fatura?.definitiva, c.cartao?.invalido]).toEqual([true, true, true])
    expect(renderToStaticMarkup(createElement(BannerDaCobranca, { c }))).toContain('atualizar cartão →')
    // sem token válido, a fatura cai no trilho de LEMBRETE (D+3 do vencimento)
    await lembrar(prisma, dia('2093-02-13'))
    expect((await eventosDe(f.id)).some((x) => x.tipo === 'LEMBRETE' && x.marco === 'D+3')).toBe(true)
  })

  test('cartão marcado inválido → a fatura NOVA do mês seguinte não vai ao cartão: cai no lembrete (R134)', async () => {
    const e = await empresaNoCartao('inval', { fim: '2093-02-20' })
    await prisma.subscription.update({ where: { id: e.subId }, data: { cartaoInvalidoEm: dia('2093-01-20') } })
    const { g, cobrancas } = gatewayFalso()
    await emitirAqui(g, dia('2093-02-16'))
    const [f] = await faturasDe(e.companyId)
    expect([f.status, f.recusaDefinitiva]).toEqual(['EMITIDA', false])
    await cobrarCartoes(prisma, g, dia('2093-02-20'))
    expect(cobrancas.filter((c) => c.paymentId === f.gatewayPaymentId)).toHaveLength(0)
    await lembrar(prisma, dia('2093-02-20'))
    expect((await eventosDe(f.id)).some((x) => x.tipo === 'LEMBRETE' && x.marco === 'D0')).toBe(true)
  })

  test('PASSAGEIRA → D+1 · D+3 · D+7 na MESMA fatura; fora do mapa conta como passageira e fica listado', async () => {
    const e = await empresaNoCartao('pas', { fim: '2093-03-10' })
    const { g, cobrancas } = gatewayFalso({ pas: [SEM_LIMITE, ESTRANHO, SEM_LIMITE, true] })
    await emitirAqui(g, dia('2093-03-06'))
    for (const d of ['2093-03-10', '2093-03-11', '2093-03-13', '2093-03-17']) await cobrarCartoes(prisma, g, dia(d))
    const [f] = await faturasDe(e.companyId)
    expect(new Set(cobrancas.filter((c) => c.paymentId === f.gatewayPaymentId).map((c) => c.paymentId)).size).toBe(1)
    expect(cobrancas.filter((c) => c.paymentId === f.gatewayPaymentId)).toHaveLength(4)
    const ev = await eventosDe(f.id)
    expect(ev.filter((x) => x.tipo === 'RETRY_AGENDADO').map((x) => JSON.parse(x.detalhe!).em)).toEqual(['2093-03-11', '2093-03-13', '2093-03-17'])
    expect(ev.some((x) => JSON.parse(x.detalhe ?? '{}').foraDoMapa === true && JSON.parse(x.detalhe!).codigo === ESTRANHO.motivo)).toBe(true)
    expect([f.status, f.pagaOrigem]).toEqual(['PAGA', 'RETRY'])
  })
})

// ─────────────────────────────────────────────────────────────────────────────────────────────
describe('R136 · o cliente sabe na hora', () => {
  test('falhou → sininho NA HORA + banner; pagou → os dois somem sozinhos', async () => {
    const e = await empresaNoCartao('aviso', { fim: '2093-04-10' })
    const { g } = gatewayFalso({ aviso: [SEM_LIMITE] })
    await emitirAqui(g, dia('2093-04-06'))
    await cobrarCartoes(prisma, g, dia('2093-04-10'))
    const [f] = await faturasDe(e.companyId)
    const aviso = await prisma.aviso.findFirstOrThrow({ where: { companyId: e.companyId, origem: 'COBRANCA_FALHA', alvo: f.id } })
    expect(aviso.resolvidoEm).toBeNull()
    expect(aviso.acaoHref).toBe('/assinatura/cartao')
    const antes = (await lerCobrancaDoCliente(e.userId, e.companyId, prisma))!
    expect(renderToStaticMarkup(createElement(BannerDaCobranca, { c: antes }))).toContain('O pagamento de')
    await pagarFatura(prisma, { faturaId: f.id, origem: 'WEBHOOK', por: `webhook:${P}-aviso`, em: dia('2093-04-11'), eventoOrigem: 'WEBHOOK' })
    expect((await prisma.aviso.findFirstOrThrow({ where: { id: aviso.id } })).resolvidoEm).not.toBeNull()
    const depois = (await lerCobrancaDoCliente(e.userId, e.companyId, prisma))!
    expect(renderToStaticMarkup(createElement(BannerDaCobranca, { c: depois }))).not.toContain('falhou')
  })

  test('cartão vencendo no mês seguinte → aviso azul ANTES de falhar (uma vez só)', async () => {
    const agora = dia('2093-05-15')
    expect(mesSeguinte(agora)).toBe('06/2093')
    expect(mesSeguinte(dia('2093-12-20'))).toBe('01/2094') // a virada do ano
    const e = await empresaNoCartao('valid', { fim: '2093-06-20', validade: '06/2093' })
    const cedo = await empresaNoCartao('validCedo', { fim: '2093-06-20', validade: '05/2093' })
    const longe = await empresaNoCartao('validLonge', { fim: '2093-06-20', validade: '07/2093' })
    await avisarValidade(prisma, agora)
    await avisarValidade(prisma, agora)
    for (const x of [cedo, longe]) expect(await prisma.aviso.count({ where: { companyId: x.companyId, origem: 'CARTAO_VENCENDO' } })).toBe(0)
    const avisos = await prisma.aviso.findMany({ where: { companyId: e.companyId, origem: 'CARTAO_VENCENDO' } })
    expect(avisos).toHaveLength(1)
    expect(avisos[0].severidade).toBe('azul')
    const c = (await lerCobrancaDoCliente(e.userId, e.companyId, prisma, agora))!
    expect(c.vencendo).toBe(true)
    expect(renderToStaticMarkup(createElement(BannerDaCobranca, { c }))).toContain('vence em 06/2093')
  })
})

// ─────────────────────────────────────────────────────────────────────────────────────────────
describe('R137 · a tela do suspenso', () => {
  test('suspensa pela régua → tela própria com as DUAS portas; a rota de pagar segue livre na trava de só-leitura', async () => {
    const e = await empresaNoCartao('susp', { fim: '2093-06-10', forma: 'PIX', token: null })
    const { g } = gatewayFalso()
    await emitirAqui(g, dia('2093-06-07'))
    await vencer(prisma, dia('2093-06-11'))
    await suspender(prisma, dia('2093-06-25'))
    expect((await prisma.company.findUniqueOrThrow({ where: { id: e.companyId } })).suspensaPor).toBe(SUSPENSO_POR_COBRANCA)
    const c = (await lerCobrancaDoCliente(e.userId, e.companyId, prisma))!
    expect(c.suspensaPelaRegua).toBe(true)
    const html = renderToStaticMarkup(createElement(TelaDoSuspenso, { c }))
    for (const t of ['Tua conta está suspensa', 'Teus dados estão guardados', 'pagar com Pix agora', 'atualizar cartão', 'R$']) expect(html).toContain(t)
    // a porta do Pix não pode estar trancada pelo só-leitura
    expect(await escritaEmEmpresaSuspensa({ metodo: 'POST', pathname: '/api/assinatura/pix', userId: e.userId, empresaDoCookie: e.companyId }, prisma)).toBeNull()
    const r = await pagarComPix(prisma, g, c, dia('2093-06-25'))
    expect(r).toMatchObject({ ok: true, copiaECola: '00020126PIXFALSO' })
    const [f] = await faturasDe(e.companyId)
    expect((await eventosDe(f.id)).some((x) => x.tipo === 'PIX_GERADO' && x.origem === 'CLIENTE')).toBe(true)
    // pagou (webhook) → reativa sozinho
    await webhook(req({ id: `${P}-evt-susp`, event: 'PAYMENT_RECEIVED', payment: { id: f.gatewayPaymentId, customer: `cus_${P}_susp`, subscription: null, value: 99, billingType: 'PIX', status: 'RECEIVED', externalReference: `fatura:${f.id}` } }))
    expect((await prisma.company.findUniqueOrThrow({ where: { id: e.companyId } })).suspensaEm).toBeNull()
  })
})

describe('R137 · a tela paga a fatura QUE SUSPENDEU (cicatriz da prova viva 08/12)', () => {
  test('2 faturas abertas (a que suspendeu + uma mais nova): o Pix sai na que segura a suspensão', async () => {
    const e = await empresaNoCartao('duas', { fim: '2093-06-10', forma: 'PIX', token: null })
    const { g } = gatewayFalso()
    await emitirAqui(g, dia('2093-06-07'))
    await vencer(prisma, dia('2093-06-11')); await suspender(prisma, dia('2093-06-25'))
    const [velha] = await faturasDe(e.companyId)
    // uma 2ª fatura aberta, de vencimento MAIS NOVO (ex.: reemitida depois de um estorno)
    await prisma.subscription.update({ where: { id: e.subId }, data: { currentPeriodEnd: instanteDoDia('2093-06-28') } })
    await emitirAqui(g, dia('2093-06-25'))
    const fs = await faturasDe(e.companyId)
    expect(fs).toHaveLength(2)
    const c = (await lerCobrancaDoCliente(e.userId, e.companyId, prisma))!
    expect(c.fatura?.id, 'a tela ofereceu pagar a fatura que NÃO tira a suspensão').toBe(velha.id)
    expect(await pagarComPix(prisma, g, c, dia('2093-06-25'))).toMatchObject({ ok: true })
    expect((await eventosDe(velha.id)).some((x) => x.tipo === 'PIX_GERADO')).toBe(true)
  })
})

// ─────────────────────────────────────────────────────────────────────────────────────────────
describe('R139 · estorno desfaz', () => {
  test('webhook de estorno → fatura REABRE (ESTORNADA), PAGA de antes intacta, assinatura NÃO cancelada, régua volta a correr do estorno', async () => {
    const e = await empresaNoCartao('estorno', { fim: '2093-07-10', forma: 'PIX', token: null })
    const { g, criadas } = gatewayFalso()
    await emitirAqui(g, dia('2093-07-07'))
    const [f0] = await faturasDe(e.companyId)
    await webhook(req({ id: `${P}-evt-pg`, event: 'PAYMENT_RECEIVED', payment: { id: f0.gatewayPaymentId, customer: 'c', subscription: null, value: 99, billingType: 'PIX', status: 'RECEIVED', externalReference: `fatura:${f0.id}` } }))
    await webhook(req({ id: `${P}-evt-est`, event: 'PAYMENT_REFUNDED', payment: { id: f0.gatewayPaymentId, customer: 'c', subscription: null, value: 99, billingType: 'PIX', status: 'REFUNDED', externalReference: `fatura:${f0.id}` } }))
    const f1 = (await faturasDe(e.companyId))[0]
    expect([f1.id, f1.status, f1.gatewayPaymentId, f1.pagaOrigem]).toEqual([f0.id, 'ESTORNADA', null, null])
    const ev = await eventosDe(f0.id)
    const paga = ev.find((x) => x.tipo === 'PAGA')!
    expect(JSON.parse(paga.detalhe!).por).toBe(`webhook:${P}-evt-pg`)
    expect(JSON.parse(ev.find((x) => x.tipo === 'ESTORNADA')!.detalhe!).pagoAntes.origem).toBe('WEBHOOK')
    expect((await prisma.subscription.findUniqueOrThrow({ where: { id: e.subId } })).status).toBe('PAST_DUE')
    // a régua volta: cobrança NOVA no gateway, mesma fatura, vencimento = o dia do estorno
    const reaberta = f1.reabertaEm!
    await emitirAqui(g, reaberta)
    const f2 = (await faturasDe(e.companyId))[0]
    expect([f2.id, f2.status]).toEqual([f0.id, 'EMITIDA'])
    expect(f2.gatewayPaymentId).not.toBe(f0.gatewayPaymentId)
    expect(criadas.filter((c) => c.referencia.startsWith(`fatura:${f0.id}`))).toHaveLength(2)
    // a suspensão conta do ESTORNO, não do vencimento original
    const dEstorno = new Date(reaberta.getTime())
    const d14 = new Date(dEstorno.getTime() + 14 * 86_400_000), d15 = new Date(dEstorno.getTime() + 15 * 86_400_000)
    await vencer(prisma, d14); await suspender(prisma, d14)
    expect((await prisma.company.findUniqueOrThrow({ where: { id: e.companyId } })).suspensaEm, 'suspendeu contando do vencimento original').toBeNull()
    await suspender(prisma, d15)
    expect((await prisma.company.findUniqueOrThrow({ where: { id: e.companyId } })).suspensaPor).toBe(SUSPENSO_POR_COBRANCA)
    // pagou de novo → a fita tem os DOIS pagos
    await pagarFatura(prisma, { faturaId: f0.id, origem: 'WEBHOOK', por: `webhook:${P}-evt-pg2`, em: d15, eventoOrigem: 'WEBHOOK' })
    expect((await eventosDe(f0.id)).filter((x) => x.tipo === 'PAGA')).toHaveLength(2)
  })
})

// ─────────────────────────────────────────────────────────────────────────────────────────────
describe('R140 · a régua é do dono', () => {
  test('4,99 → CORTESIA carimbada "abaixo do mínimo"; 5,00 → emite normal', async () => {
    const a = await empresaNoCartao('min499', { fim: '2093-08-10', preco: 4.99, forma: 'PIX', token: null })
    const b = await empresaNoCartao('min500', { fim: '2093-08-10', preco: 5, forma: 'PIX', token: null })
    const { g } = gatewayFalso()
    await emitirAqui(g, dia('2093-08-06'))
    const [fa] = await faturasDe(a.companyId)
    const [fb] = await faturasDe(b.companyId)
    expect([fa.status, Number(fa.valor), Number(fa.desconto), fa.pagaOrigem, fa.pagaPor]).toEqual(['CORTESIA', 0, 4.99, 'CORTESIA', 'régua:abaixo-do-minimo'])
    expect(fa.descontoDescricao).toContain('abaixo do mínimo')
    expect([fb.status, Number(fb.valor)]).toEqual(['EMITIDA', 5])
  })

  test('régua editada vale só pra frente: fatura antiga segue nos dias dela; a nova copia os novos; rastro de→para', async () => {
    const antiga = await empresaNoCartao('regA', { fim: '2093-09-10' })
    const { g } = gatewayFalso({ regA: [SEM_LIMITE] })
    await emitirAqui(g, dia('2093-09-06'))
    const r = await mudarRegua(prisma, autor(), { diasRetry: [2, 5], diaSuspensao: 20 }, dia('2093-09-07'))
    expect(r.ok).toBe(true)
    expect((await lerReguaVigente(prisma, dia('2093-09-08'))).diasRetry).toEqual([2, 5])
    await cobrarCartoes(prisma, g, dia('2093-09-10'))
    const [fa] = await faturasDe(antiga.companyId)
    expect([fa.diasRetry, fa.diaSuspensao, diaDe(fa.proximaTentativaEm!)]).toEqual(['1,3,7', 15, '2093-09-11'])
    const nova = await empresaNoCartao('regB', { fim: '2093-09-14' })
    await emitirAqui(g, dia('2093-09-10'))
    const [fn] = await faturasDe(nova.companyId)
    expect([fn.diasRetry, fn.diaSuspensao]).toEqual(['2,5', 20])
    const l = await prisma.gerenciadorAuditLog.findFirstOrThrow({ where: { gerenciadorId: dono.id, action: 'REGUA_NOVA_VERSAO' } })
    expect(JSON.parse(l.metadata!)).toMatchObject({ quem: dono.nome, de: { diasRetry: [1, 3, 7], diaSuspensao: 15 }, para: { diasRetry: [2, 5], diaSuspensao: 20 } })
    expect(await mudarRegua(prisma, autor(), { diasRetry: [5, 2], diaSuspensao: 20 }, dia('2093-09-12'))).toMatchObject({ ok: false, status: 400 })
    expect(await mudarRegua(prisma, autor(), { diasRetry: [1, 3], diaSuspensao: 3 }, dia('2093-09-12'))).toMatchObject({ ok: false, status: 400 })
  })
})
const diaDe = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })

// ─────────────────────────────────────────────────────────────────────────────────────────────
describe('R138 · a central lê o banco (P-5) e os controles carimbam', () => {
  test('cada número do placar = a query no banco, ao centavo; os chips filtram', async () => {
    const agora = dia('2093-09-15')
    // uma recusa DEFINITIVA fresca (ainda não suspensa): fora do "em retry", com estado próprio
    const defC = await empresaNoCartao('defC', { fim: '2093-09-12' })
    const gd = gatewayFalso({ defC: [CANCELADO] })
    await emitirAqui(gd.g, dia('2093-09-08'))
    await cobrarCartoes(prisma, gd.g, dia('2093-09-12'))
    const c = await lerCentral(prisma, agora)
    const mes = '2093-09'
    const todas = await prisma.faturaPlataforma.findMany({ include: { eventos: true } })
    const noMes = (d: Date | null) => !!d && diaDe(d).startsWith(mes)
    const receber = todas.filter((f) => noMes(f.vencimento) && f.status !== 'CANCELADA')
    expect([c.placar.receber.n, c.placar.receber.valor]).toEqual([receber.length, Math.round(receber.reduce((s, f) => s + Number(f.valor), 0) * 100) / 100])
    const pagas = todas.filter((f) => f.status === 'PAGA' && noMes(f.pagaEm))
    expect(c.placar.pagas.n).toBe(pagas.length)
    const retry = todas.filter((f) => f.status === 'FALHOU' && !f.recusaDefinitiva && f.proximaTentativaEm && !f.suspendeuEm)
    expect([c.placar.retry.n, c.placar.retry.valor]).toEqual([retry.length, Math.round(retry.reduce((s, f) => s + Number(f.valor), 0) * 100) / 100])
    for (const chip of ['receber', 'pagas', 'retry', 'suspensas', 'recuperadas'] as const) {
      expect(c.linhas.filter((l) => l.chips.includes(chip)).length, chip).toBe(c.placar[chip].n)
    }
    const ld = c.linhas.find((l) => l.companyId === defC.companyId)!
    expect([ld.chips.includes('retry'), ld.estado.texto]).toEqual([false, 'RECUSA DEFINITIVA — sem retry'])
    // risco primeiro
    const i = c.linhas.findIndex((l) => !l.emRisco)
    expect(c.linhas.slice(i === -1 ? c.linhas.length : i).every((l) => !l.emRisco)).toBe(true)
  })

  test('a fita mostra a tentativa real com o motivo traduzido e o selo', async () => {
    const c = await lerCentral(prisma, dia('2093-09-15'))
    const empresa = (await prisma.company.findFirstOrThrow({ where: { name: `E ${P} regA` } })).id
    const l = c.linhas.find((x) => x.companyId === empresa)!
    const f = l.fita.find((x) => x.tipo === 'FALHOU')!
    expect(f.motivo).toEqual({ rotulo: 'sem limite', tipo: 'PASSAGEIRA' })
    // a fita guarda a tentativa recusada e o retry agendado MESMO depois de paga (nada se reescreve)
    expect(l.fita.map((x) => x.tipo)).toEqual(expect.arrayContaining(['EMITIDA', 'FALHOU', 'RETRY_AGENDADO', 'AVISO']))
  })

  test('pausar → o cron não tenta; retomar → tenta; cobrar agora → pago carimbado com o gerenciador', async () => {
    const e = await empresaNoCartao('ctl', { fim: '2093-10-10' })
    const { g, cobrancas } = gatewayFalso({ ctl: [SEM_LIMITE, true] })
    await emitirAqui(g, dia('2093-10-06'))
    await cobrarCartoes(prisma, g, dia('2093-10-10'))
    const [f] = await faturasDe(e.companyId)
    expect(await controlarFatura(prisma, g, autor(), { faturaId: f.id, acao: 'PAUSAR' }, dia('2093-10-10'))).toMatchObject({ ok: true })
    // ⚠️ o dia da próxima é o DA FATURA (a régua do dono pode ter mudado antes — cenário R140): rodar noutro dia não prova a pausa
    const diaDaProxima = (await prisma.faturaPlataforma.findUniqueOrThrow({ where: { id: f.id } })).proximaTentativaEm!
    await cobrarCartoes(prisma, g, diaDaProxima)
    expect(cobrancas.filter((c) => c.paymentId === f.gatewayPaymentId)).toHaveLength(1)
    expect(await controlarFatura(prisma, g, autor(), { faturaId: f.id, acao: 'RETOMAR' }, dia('2093-10-11'))).toMatchObject({ ok: true })
    const r = await controlarFatura(prisma, g, autor(), { faturaId: f.id, acao: 'COBRAR_AGORA', motivo: 'cliente pediu' }, dia('2093-10-11'))
    expect(r).toMatchObject({ ok: true, desfecho: 'PAGA' })
    const fp = (await faturasDe(e.companyId))[0]
    expect([fp.status, fp.pagaOrigem, fp.pagaPor]).toEqual(['PAGA', 'RETRY', dono.id])
    const tipos = (await eventosDe(f.id)).map((x) => x.tipo)
    expect(tipos).toEqual(expect.arrayContaining(['RETRY_PAUSADO', 'RETRY_RETOMADO', 'COBRAR_AGORA', 'PAGA']))
    expect(await prisma.gerenciadorAuditLog.count({ where: { gerenciadorId: dono.id, action: 'FATURA_CONTROLE', entityId: f.id } })).toBe(3)
  })
})
