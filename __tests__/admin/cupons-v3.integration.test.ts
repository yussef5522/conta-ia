// ⭐⭐ SPRINT ADMIN v3 — R141: CUPOM É PROMESSA CUMPRIDA, provado no banco de teste (lei docs/admin-referencia-v4.html v3).
//
//   P-2 cupom 20% · 3 meses · plano Controle → resgate no cadastro → assinatura carimbada CUPOM:… → checkout com
//       o desconto ao centavo → contrato guarda o CHEIO → régua desconta 3 ciclos e VOLTA ao cheio no 4º
//   P-3 cupom 100% → checkout SEM gateway → fatura CORTESIA carimbada → a régua segue em cortesia
//   P-5 vencido nunca-pausado aparece no filtro "expirados" (a sala lê calculado)
//   P-6 desativar/editar gravam e aparecem no rastro (sem confirm() — a sala é que confirma inline)
//   P-7 todo COUPON_* por gravarRastro (gerenciador preenchido nas ações do dono) · apagar o usuário → o resgate FICA
//   + o webhook de verdade lê o `|cheio:` da referência · plano errado paga cheio · sem trial o cupom não é gasto
//   + a cortesia da ficha TOMA o benefício (o carimbo do cupom sai)
//
// ⚠️ O "agora" da régua mora ~66 anos adiante (RELATIVO ao relógio — lint sem-data-fixa-no-futuro): o emissor
// varre a tabela inteira por data, e nada de outro teste vive lá.
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import bcrypt from 'bcryptjs'
import { NextRequest } from 'next/server'
import { prisma } from '@/lib/db'
import { redeemCoupon } from '@/lib/coupons/apply'
import { criarCupom, editarCupom, mudarStatusDoCupom, lerSalaDeCupons } from '@/lib/coupons/sala'
import { decidirCheckout, ativarPeloCheckout } from '@/lib/cobranca/checkout'
import { emitir } from '@/lib/cobranca/ciclo'
import { pagarFatura } from '@/lib/cobranca/fatura'
import { contratoNaAtivacao } from '@/lib/planos/contrato'
import { beneficiosDaAssinatura, somarMeses, instanteDoDia, diaBR } from '@/lib/cobranca/regua'
import { createTrialSubscription } from '@/lib/subscription/create-trial'
import { darDesconto, type Autor } from '@/lib/admin/acoes'
import type { PlanoVigente } from '@/lib/planos/vitrine'
import type { GatewayDeCobranca } from '@/lib/cobranca/gateway'
import { raiaExclusiva } from '@/lib/testing/raia-exclusiva'

// ⛔ ESTABILIZAR (10/12) — este arquivo chama crons GLOBAIS da cobrança: roda SOZINHO na raia (ver lib/testing/raia-exclusiva.ts)
raiaExclusiva('cron-da-cobranca')

const TOKEN = `wh-cupons-${Date.now()}`
process.env.ASAAS_WEBHOOK_TOKEN = TOKEN
const { POST: webhook } = await import('@/app/api/webhooks/asaas/route')

const P = `cup${Date.now().toString(36)}${process.pid}`.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(-9)
const users: string[] = []
const empresas: string[] = []
const cupons: string[] = []
let autor: Autor

const CONTROLE: PlanoVigente = { versaoId: `v-${P}`, codigo: 'controle', nome: 'Controle', precoMensal: 99, precoAnual: 990, limiteEmpresas: 3, temIA: false, validFrom: '2026-12-01T00:00:00.000Z' }
const INTELIGENCIA: PlanoVigente = { ...CONTROLE, versaoId: `v2-${P}`, codigo: 'inteligencia', nome: 'Inteligência', precoMensal: 199, precoAnual: 1990 }

let seq = 0
/**
 * ⚠️ o `emitir` tem uma 2ª fase GLOBAL (toda fatura AGENDADA sem cobrança vai ao gateway — certo em produção).
 * Com os arquivos rodando em paralelo, este gateway falso só aceita cliente DESTE arquivo: fatura de outro teste
 * cai como "falha de gateway" e fica intacta pro dono dela (medido: o admin-v2 levava 409 no PAUSAR).
 */
const gatewayFalso: GatewayDeCobranca = {
  async buscarPorReferencia() { return null },
  async criarCobranca(c) {
    if (!c.customerId.startsWith(`cus_${P}`)) throw new Error('fatura de outro arquivo de teste — não é minha')
    return { id: `pay_${P}_${++seq}` }
  },
  async cobrarCartao() { return { ok: false, motivo: 'NAO_USADO', texto: null } },
  async tokenDoCartao() { return null },
  async tokenizar() { return { ok: false, motivo: 'NAO_USADO', texto: null } },
  async pixDaFatura() { return null },
  async linkDaFatura() { return null },
}

/** um cadastro de dono: usuário + trial + empresa (a assinatura É da empresa) */
async function donoEmTrial(sufixo: string) {
  const u = await prisma.user.create({ data: { name: `U ${sufixo}`, email: `${P}-${sufixo}@dev.local`.toLowerCase(), password: 'x' } })
  users.push(u.id)
  const c = await prisma.company.create({ data: { name: `E ${P} ${sufixo}`, cnpj: `${Date.now()}${Math.floor(Math.random() * 1e4)}`.slice(-14) } })
  empresas.push(c.id)
  const sub = await createTrialSubscription(prisma, { userId: u.id })
  await prisma.subscription.update({ where: { id: sub.id }, data: { companyId: c.id } })
  return { userId: u.id, companyId: c.id, subId: sub.id }
}

async function novoCupom(code: string, o: Record<string, unknown>) {
  const r = await criarCupom(prisma, autor, { code, description: null, type: 'PERCENTAGE', value: 20, freeMonths: null, duracao: 'PRA_SEMPRE', duracaoMeses: null, planoCodigo: null, validUntil: null, maxUses: null, maxUsesPerUser: 1, ...o } as never)
  if (!r.ok) throw new Error(r.erro)
  cupons.push(r.id)
  return r.id
}

const rastroDe = (entityId: string) => prisma.gerenciadorAuditLog.findMany({ where: { entityId }, orderBy: { createdAt: 'asc' } })
const faturasDe = (companyId: string) => prisma.faturaPlataforma.findMany({ where: { companyId }, orderBy: { periodoInicio: 'asc' } })

beforeAll(async () => {
  const g = await prisma.gerenciador.create({ data: { email: `${P}@dev.local`.toLowerCase(), name: `G ${P}`, role: 'OWNER', passwordHash: await bcrypt.hash('x', 4) } })
  autor = { gerenciadorId: g.id, nome: g.name, origem: { ipAddress: '189.1.2.3', userAgent: 'vitest' } }
})

afterAll(async () => {
  const fs = await prisma.faturaPlataforma.findMany({ where: { companyId: { in: empresas } }, select: { id: true } })
  await prisma.eventoDaFatura.deleteMany({ where: { faturaId: { in: fs.map((f) => f.id) } } })
  await prisma.faturaPlataforma.deleteMany({ where: { companyId: { in: empresas } } })
  await prisma.aviso.deleteMany({ where: { companyId: { in: empresas } } })
  await prisma.webhookEvent.deleteMany({ where: { asaasEventId: { startsWith: P } } })
  await prisma.gerenciadorAuditLog.deleteMany({ where: { OR: [{ entityId: { in: [...cupons, ...empresas] } }, { metadata: { contains: P } }] } })
  await prisma.couponRedemption.deleteMany({ where: { couponId: { in: cupons } } })
  await prisma.coupon.deleteMany({ where: { id: { in: cupons } } })
  await prisma.subscription.deleteMany({ where: { userId: { in: users } } })
  await prisma.company.deleteMany({ where: { id: { in: empresas } } })
  await prisma.user.deleteMany({ where: { id: { in: users } } })
  await prisma.gerenciador.deleteMany({ where: { email: `${P}@dev.local`.toLowerCase() } })
})

// ─────────────────────────────────────────────────────────────────────────────────────────────
describe('P-2 · 20% · 3 meses · plano Controle — do cadastro à 4ª fatura', () => {
  test('resgate carimba a assinatura · checkout desconta ao centavo · contrato guarda o cheio · 3 ciclos descontam e o 4º volta ao cheio', async () => {
    const code = `B${P}`
    const cupomId = await novoCupom(code, { duracao: 'MESES', duracaoMeses: 3, planoCodigo: 'controle', maxUses: 50 })
    const e = await donoEmTrial('p2')

    const r = await redeemCoupon(code, e.userId, { ipAddress: '189.10.20.30', userAgent: 'vitest' })
    expect(r.success).toBe(true)
    const sub = await prisma.subscription.findUniqueOrThrow({ where: { id: e.subId } })
    expect(sub).toMatchObject({ descontoTipo: 'PERCENT', descontoAte: null, descontoOrigem: `CUPOM:${code}`, descontoPlano: 'controle', descontoAncorar: 'MESES:3', originCouponId: cupomId })
    expect(Number(sub.descontoValor)).toBe(20)
    // o rastro do resgate pela porta (awaitado, no mesmo commit)
    const rr = (await rastroDe(cupomId)).find((x) => x.action === 'COUPON_REDEEMED')!
    expect(JSON.parse(rr.metadata!)).toMatchObject({ origem: `CUPOM:${code}`, subscriptionId: e.subId, plano: 'controle', duracao: 'MESES' })

    // checkout: plano errado paga cheio; Controle paga 79,20 e declara o cheio
    /**
     * ⛔⛔ DUAS BOMBAS desarmadas (ESTABILIZAR, 10/12/2026): (1) `Date.now() + 66 anos` caía em 2092 HOJE e em 2093 a
     * partir de ~2027 — a janela que o `admin-v2` limpava no beforeAll; (2) a data esperada era o dia UTC, e a
     * descrição (certa) escreve o dia do BRASIL: vermelho toda noite depois das 21h. Agora o instante é FIXO e é a
     * BORDA de propósito: 23h59 de Brasília = dia SEGUINTE em UTC — a régua do dia tem que ser a do Brasil.
     * ⚠️ No PASSADO (o guard `sem-data-fixa-no-futuro`: data fixa em posição de agora nunca é contagem regressiva).
     */
    const agora = new Date('2026-11-20T23:59:00-03:00')
    expect(await decidirCheckout(prisma, sub, INTELIGENCIA, 'MONTHLY', 'teste', agora)).toMatchObject({ vai: 'GATEWAY', valor: 199, cheio: 199, beneficio: null })
    const d = await decidirCheckout(prisma, sub, CONTROLE, 'MONTHLY', 'teste', agora)
    expect(d).toMatchObject({ vai: 'GATEWAY', valor: 79.2, cheio: 99 })

    // o pagamento confirma (a porta dos 3 caminhos), com o contrato pela MESMA decisão do webhook
    const contrato = contratoNaAtivacao(sub, { planId: 'controle', ciclo: 'MONTHLY' }, 79.2, [], agora, beneficiosDaAssinatura(sub, 'controle'), 99)
    expect(contrato).toMatchObject({ precoContratado: 99 })
    const at = await prisma.$transaction((tx) => ativarPeloCheckout(tx, { subscriptionId: sub.id, paymentId: `pay_${P}_chk`, valor: 79.2, forma: 'PIX', ciclo: 'MONTHLY', planId: 'controle', origem: 'CHECKOUT_PIX', por: 'teste', agora, contrato }))
    expect(at.ativou).toBe(true)
    const ativa = await prisma.subscription.findUniqueOrThrow({ where: { id: sub.id } })
    expect(ativa.descontoAncorar).toBeNull()
    expect(ativa.descontoAte!.toISOString()).toBe(somarMeses(agora, 3).toISOString())
    expect(Number(ativa.precoContratado)).toBe(99)

    // a régua, ciclo a ciclo (paga cada uma pra a assinatura andar)
    const valores: number[] = []
    for (let i = 0; i < 4; i++) {
      const s = await prisma.subscription.findUniqueOrThrow({ where: { id: sub.id } })
      await prisma.subscription.update({ where: { id: sub.id }, data: { gatewayCustomerId: `cus_${P}` } })
      await emitir(prisma, gatewayFalso, new Date(s.currentPeriodEnd!.getTime() - 86_400_000), { subscriptionIds: [sub.id] })
      const f = (await faturasDe(e.companyId)).at(-1)!
      expect(f.periodoInicio.toISOString()).toBe(s.currentPeriodEnd!.toISOString())
      valores.push(Number(f.valor))
      if (Number(f.valor) > 0) await pagarFatura(prisma, { faturaId: f.id, origem: 'MANUAL', por: 'teste', em: f.periodoInicio, eventoOrigem: 'ADMIN' })
    }
    const fs = await faturasDe(e.companyId)
    // 1ª = checkout (79,20 com o cheio e o desconto carimbados) · 2ª e 3ª descontam · 4ª e 5ª cheias
    expect(fs.map((f) => Number(f.valor))).toEqual([79.2, 79.2, 79.2, 99, 99])
    expect(fs[0]).toMatchObject({ descontoDescricao: expect.stringContaining(`CUPOM:${code}`) })
    expect(fs[0].descontoDescricao).not.toContain('pra sempre') // achado vivo 08/12: a 1ª fatura dizia "pra sempre" num cupom de 3 meses
    // a borda: o fim do desconto cai às 23h59 de Brasília — no UTC já é o dia seguinte; a descrição diz o dia do BRASIL
    expect(ativa.descontoAte!.toISOString().slice(0, 10)).toBe('2027-02-21')
    expect(diaBR(ativa.descontoAte!)).toBe('2027-02-20')
    expect(fs[0].descontoDescricao).toContain('até 2027-02-20')
    expect(fs[0].descontoDescricao).not.toContain('até 2027-02-21')
    expect(d.vai === 'GATEWAY' && d.beneficio).toContain('até ')
    expect(Number(fs[0].precoBase)).toBe(99)
    expect(Number(fs[0].desconto)).toBe(19.8)
    expect(fs[1].descontoDescricao).toContain(`CUPOM:${code}`)
    expect(fs[3].descontoDescricao).toBeNull()
    expect(valores).toEqual([79.2, 79.2, 99, 99])
  })

  test('o webhook de verdade lê o |cheio: da referência → contrato no CHEIO (89, fora do catálogo), ativa a assinatura', async () => {
    const code = `W${P}`
    await novoCupom(code, { duracao: 'PRIMEIRO_CICLO' })
    const e = await donoEmTrial('wh')
    expect((await redeemCoupon(code, e.userId)).success).toBe(true)
    const res = await webhook(new NextRequest('http://localhost/api/webhooks/asaas', {
      method: 'POST', headers: { 'content-type': 'application/json', 'asaas-access-token': TOKEN },
      body: JSON.stringify({ id: `${P}-evt-wh`, event: 'PAYMENT_RECEIVED', payment: { id: `pay_${P}_wh`, customer: `cus_${P}_wh`, subscription: null, value: 71.2, billingType: 'PIX', status: 'RECEIVED', externalReference: `user:${e.userId}|plan:controle|ciclo:MONTHLY|cheio:89.00` } }),
    }))
    expect(res.status).toBe(200)
    const s = await prisma.subscription.findUniqueOrThrow({ where: { id: e.subId } })
    expect(s.status).toBe('ACTIVE')
    expect(Number(s.precoContratado)).toBe(89) // um preço antigo/guardado: nenhuma versão do catálogo o tem
    expect(s.descontoAncorar).toBeNull()
    expect(s.descontoAte).not.toBeNull()
    const [f] = await faturasDe(e.companyId)
    expect(Number(f.precoBase)).toBe(89)
    expect(Number(f.desconto)).toBe(17.8)
    expect(f.descontoDescricao).toContain(`CUPOM:${code}`)
  })
})

describe('P-3 · 100% → fatura CORTESIA carimbada, sem gateway', () => {
  test('checkout ativa sem cobrança · fatura CORTESIA com o carimbo · a régua segue em cortesia', async () => {
    const code = `F${P}`
    await novoCupom(code, { value: 100, duracao: 'PRA_SEMPRE', maxUses: 100 })
    const e = await donoEmTrial('p3')
    expect((await redeemCoupon(code, e.userId)).success).toBe(true)
    const sub = await prisma.subscription.findUniqueOrThrow({ where: { id: e.subId } })
    const agora = new Date('2026-11-30T12:00:00-03:00') // FIXO e no PASSADO (era Date.now() + 66 anos: em ~2027 caía em 2093, a janela do admin-v2)
    const d = await decidirCheckout(prisma, sub, INTELIGENCIA, 'MONTHLY', 'checkout:pix', agora)
    expect(d).toMatchObject({ vai: 'ATIVADO_SEM_GATEWAY', valor: 0, cheio: 199 })
    // 2º clique não ativa de novo
    expect(await decidirCheckout(prisma, await prisma.subscription.findUniqueOrThrow({ where: { id: e.subId } }), INTELIGENCIA, 'MONTHLY', 'checkout:pix', agora)).toMatchObject({ vai: 'RECUSADO' })
    const s = await prisma.subscription.findUniqueOrThrow({ where: { id: e.subId } })
    expect(s).toMatchObject({ status: 'ACTIVE', planId: 'inteligencia', cicloContratado: 'MONTHLY', formaDeCobranca: 'PIX' })
    expect(Number(s.precoContratado)).toBe(199)
    const [f] = await faturasDe(e.companyId)
    expect(f).toMatchObject({ status: 'CORTESIA', pagaOrigem: 'CORTESIA', descontoDescricao: `desconto 100% pra sempre · CUPOM:${code}` })
    expect(Number(f.valor)).toBe(0)
    expect(Number(f.precoBase)).toBe(199)
    const rastro = await prisma.gerenciadorAuditLog.findFirst({ where: { action: 'ASSINATURA_ATIVADA_SEM_GATEWAY', entityId: e.subId } })
    expect(JSON.parse(rastro!.metadata!)).toMatchObject({ origem: `CUPOM:${code}`, precoCheio: 199, valor: 0 })
    // o próximo ciclo: a régua emite e já nasce CORTESIA
    await emitir(prisma, gatewayFalso, new Date(s.currentPeriodEnd!.getTime() - 86_400_000), { subscriptionIds: [s.id] })
    const fs = await faturasDe(e.companyId)
    expect(fs).toHaveLength(2)
    expect(fs[1]).toMatchObject({ status: 'CORTESIA', descontoDescricao: `desconto 100% pra sempre · CUPOM:${code}` })
  })
})

describe('sem assinatura em trial, o cupom NÃO é gasto', () => {
  test('quem entra por convite (sem assinatura) → SEM_ASSINATURA, contador intacto, nenhum resgate', async () => {
    const code = `C${P}`
    const id = await novoCupom(code, { maxUses: 1 })
    const u = await prisma.user.create({ data: { name: 'convidado', email: `${P}-conv@dev.local`.toLowerCase(), password: 'x' } })
    users.push(u.id)
    expect(await redeemCoupon(code, u.id)).toEqual({ success: false, reason: 'SEM_ASSINATURA' })
    const c = await prisma.coupon.findUniqueOrThrow({ where: { id } })
    expect(c.currentUses).toBe(0)
    expect(await prisma.couponRedemption.count({ where: { couponId: id } })).toBe(0)
  })
  test('assinatura que não é TRIAL (GRANTED, como a do NURA100) → SEM_ASSINATURA, nada reescrito', async () => {
    const code = `G${P}`
    const id = await novoCupom(code, {})
    const e = await donoEmTrial('granted')
    await prisma.subscription.update({ where: { id: e.subId }, data: { status: 'GRANTED' } })
    expect(await redeemCoupon(code, e.userId)).toEqual({ success: false, reason: 'SEM_ASSINATURA' })
    expect((await prisma.coupon.findUniqueOrThrow({ where: { id } })).currentUses).toBe(0)
    expect(await prisma.subscription.findUniqueOrThrow({ where: { id: e.subId } })).toMatchObject({ status: 'GRANTED', descontoTipo: null, descontoOrigem: null })
  })
})

describe('P-5 · vencido nunca-pausado aparece em "expirados"', () => {
  test('a sala lê calculado: status EXPIRED e a contagem do filtro', async () => {
    const code = `X${P}`
    const id = await novoCupom(code, {})
    await prisma.coupon.update({ where: { id }, data: { validUntil: new Date('2026-01-01T00:00:00Z') } }) // ninguém pausou nem tocou
    const antes = await lerSalaDeCupons(prisma, new Date('2026-12-08T15:00:00Z'))
    const c = antes.cupons.find((x) => x.code === code)!
    expect(c).toMatchObject({ status: 'EXPIRED', statusGravado: 'ACTIVE' })
    expect(antes.cupons.filter((x) => x.status === 'EXPIRED').map((x) => x.code)).toContain(code)
    expect(antes.porStatus.EXPIRED).toBe(antes.cupons.filter((x) => x.status === 'EXPIRED').length)
    // tocado (tentativa de resgate) → o gravado acompanha
    const e = await donoEmTrial('p5')
    expect(await redeemCoupon(code, e.userId)).toEqual({ success: false, reason: 'EXPIRED' })
    expect((await prisma.coupon.findUniqueOrThrow({ where: { id } })).status).toBe('EXPIRED')
  })
})

describe('P-6 + P-7 · editar e desativar gravam, com rastro do gerenciador · o resgate sobrevive ao usuário', () => {
  test('editar → COUPON_UPDATED de→para; desativar → COUPON_DEACTIVATED; ambos por gravarRastro com gerenciadorId', async () => {
    const code = `E${P}`
    const id = await novoCupom(code, { maxUses: 5 })
    expect(await editarCupom(prisma, autor, id, { description: 'campanha de janeiro', maxUses: 50 })).toEqual({ ok: true })
    const c = await prisma.coupon.findUniqueOrThrow({ where: { id } })
    expect(c).toMatchObject({ description: 'campanha de janeiro', maxUses: 50 })
    expect(await mudarStatusDoCupom(prisma, autor, id, 'DESATIVAR')).toEqual({ ok: true, status: 'DEACTIVATED' })
    expect(await editarCupom(prisma, autor, id, { description: 'x' })).toMatchObject({ ok: false, status: 409 })
    const r = await rastroDe(id)
    expect(r.map((x) => x.action)).toEqual(['COUPON_CREATED', 'COUPON_UPDATED', 'COUPON_DEACTIVATED'])
    expect(r.every((x) => x.gerenciadorId === autor.gerenciadorId)).toBe(true)
    expect(JSON.parse(r[1].metadata!)).toMatchObject({ de: { description: null, maxUses: 5 }, para: { description: 'campanha de janeiro', maxUses: 50 } })
  })

  test('pausar → reativar recalcula; pausar o que não está ativo é recusado', async () => {
    const id = await novoCupom(`P${P}`, {})
    expect(await mudarStatusDoCupom(prisma, autor, id, 'PAUSAR')).toEqual({ ok: true, status: 'PAUSED' })
    expect(await mudarStatusDoCupom(prisma, autor, id, 'PAUSAR')).toMatchObject({ ok: false, status: 409 })
    expect(await mudarStatusDoCupom(prisma, autor, id, 'REATIVAR')).toEqual({ ok: true, status: 'ACTIVE' })
  })

  test('apagar o usuário → o resgate FICA (userId nulo, snapshot inteiro) e a sala mostra "usuário removido"', async () => {
    const code = `S${P}`
    const id = await novoCupom(code, { value: 15 })
    const e = await donoEmTrial('p7')
    expect((await redeemCoupon(code, e.userId)).success).toBe(true)
    await prisma.subscription.deleteMany({ where: { userId: e.userId } })
    await prisma.user.delete({ where: { id: e.userId } })
    const [r] = await prisma.couponRedemption.findMany({ where: { couponId: id } })
    expect(r).toMatchObject({ userId: null, codeSnapshot: code, typeSnapshot: 'PERCENTAGE', subscriptionId: e.subId })
    expect(Number(r.valueSnapshot)).toBe(15)
    const sala = await lerSalaDeCupons(prisma)
    expect(sala.cupons.find((x) => x.code === code)!.resgates[0]).toMatchObject({ email: 'usuário removido', usuarioSumiu: true, ip: '—' })
  })

  test('o resgate na sala: e-mail e IP MASCARADOS; o efeito aponta a assinatura carimbada', async () => {
    const code = `M${P}`
    await novoCupom(code, { duracao: 'PRIMEIRO_CICLO' })
    const e = await donoEmTrial('mask')
    expect((await redeemCoupon(code, e.userId, { ipAddress: '189.44.55.66' })).success).toBe(true)
    const c = (await lerSalaDeCupons(prisma)).cupons.find((x) => x.code === code)!
    expect(c.resgates[0].email).toBe(`${P.toLowerCase()[0]}***@dev.local`)
    expect(c.resgates[0].ip).toBe('189.···')
    expect(c.efeitos[0]).toMatchObject({ origemOk: true, assinatura: 'TRIAL · desconto 20% · 1º ciclo (conta do 1º pago)' })
  })
})

describe('a cortesia da ficha TOMA o benefício do cupom', () => {
  test('darDesconto apaga carimbo, plano e duração pendente do cupom', async () => {
    const code = `T${P}`
    await novoCupom(code, { planoCodigo: 'controle', duracao: 'MESES', duracaoMeses: 2 })
    const e = await donoEmTrial('ficha')
    expect((await redeemCoupon(code, e.userId)).success).toBe(true)
    const r = await darDesconto(prisma, autor, { subscriptionId: e.subId, tipo: 'PERCENT', valor: 10, meses: null, motivo: 'acordo comercial' })
    expect(r.ok).toBe(true)
    const s = await prisma.subscription.findUniqueOrThrow({ where: { id: e.subId } })
    expect(s).toMatchObject({ descontoTipo: 'PERCENT', descontoOrigem: null, descontoPlano: null, descontoAncorar: null })
  })
})

// usado só pra deixar explícito que 2092 é o mundo do teste
void instanteDoDia
