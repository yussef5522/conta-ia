// ⭐⭐⭐ R163 — O MACHADO LGPD PROVADO EM FIXTURE (Sprint Admin v4, 11/12/2026; lei docs/admin-referencia-v5.html).
// Banco de TESTE real, a porta de verdade (lib/admin/exclusao-lgpd/porta.ts). O Asaas é MOCK (nunca customer real).
//   P3 ritual completo: espelho bate as contagens → exclusão → sobra EXATAMENTE o que o mapa diz que fica
//   P4 os 2 cenários que travavam (recurring_schedules / pj_to_pf_bridges em empresa que FICA) → concluem
//   + Asaas falhou → ritual aborta inteiro, nada local muda, rastro ABORTADA com o passo
// LGPD nos testes: pessoa só por iniciais.
import { afterAll, describe, expect, test } from 'vitest'
import { prisma } from '@/lib/db'
import { ACAO_LGPD, ANONIMO_EMAIL, ANONIMO_NOME, espelhoDaExclusao, excluirUsuarioLGPD } from '@/lib/admin/exclusao-lgpd/porta'
import type { ResultadoRemoto } from '@/lib/asaas/remover'

const P = `lgpd-${Date.now()}-${process.pid}`
const users: string[] = []
const empresas: string[] = []
const extras = { coupons: [] as string[], faturas: [] as string[], webhooks: [] as string[], roles: [] as string[], rastroIds: [] as string[] }
let seq = 0
const cnpj = () => `${Date.now()}${++seq}${Math.floor(Math.random() * 1e3)}`.slice(-14)
const DIA = new Date('2026-11-10T12:00:00Z')

async function usuario(iniciais: string) {
  const u = await prisma.user.create({ data: { name: `${iniciais} ${P}`, email: `${P}-${iniciais.replace(/\W/g, '')}-${++seq}@dev.local`, password: 'x' } })
  users.push(u.id)
  return u
}
async function empresa(nome: string, donos: string[]) {
  const c = await prisma.company.create({ data: { name: `${nome} ${P}`, cnpj: cnpj() } })
  empresas.push(c.id)
  for (const userId of donos) await prisma.userCompany.create({ data: { userId, companyId: c.id, role: 'OWNER' } })
  return c
}

/** o cliente completo: empresa própria com a árvore inteira + empresa compartilhada + PF + assinatura no "Asaas" */
async function clienteCompleto() {
  const a = await usuario('Y.M.')
  const b = await usuario('O.S.') // o sócio que FICA
  const propria = await empresa('Propria', [a.id])
  const compartilhada = await empresa('Compartilhada', [a.id, b.id])

  const conta = await prisma.bankAccount.create({ data: { companyId: propria.id, name: 'Conta' } })
  const cat = await prisma.category.create({ data: { companyId: propria.id, name: 'Cat', type: 'EXPENSE' } })
  const forn = await prisma.supplier.create({ data: { companyId: propria.id, razaoSocial: 'Forn' } })
  const cartao = await prisma.businessCreditCard.create({ data: { companyId: propria.id, name: 'Cartao', creditLimit: 1000, closingDay: 5, dueDay: 12 } })
  const txConta = await prisma.transaction.create({ data: { bankAccountId: conta.id, categoryId: cat.id, date: DIA, description: 'pago', amount: 10, type: 'DEBIT' } })
  const txs = [txConta.id]
  txs.push((await prisma.transaction.create({ data: { bankAccountId: conta.id, date: DIA, description: 'recebido', amount: 20, type: 'CREDIT' } })).id)
  txs.push((await prisma.transaction.create({ data: { supplierId: forn.id, date: DIA, description: 'a pagar sem conta', amount: 30, type: 'DEBIT' } })).id)
  txs.push((await prisma.transaction.create({ data: { businessCreditCardId: cartao.id, date: DIA, description: 'cartao sem conta', amount: 40, type: 'DEBIT' } })).id)
  await prisma.anexoDeConta.create({ data: { companyId: propria.id, transactionId: txConta.id, nome: 'nota.pdf', mime: 'application/pdf', tamanho: 3, sha256: 'abc', bytes: Buffer.from([1, 2, 3]) } })
  await prisma.stockSetor.create({ data: { companyId: propria.id, nome: 'Setor solto' } })
  await prisma.sessaoEntrarComo.create({ data: { gerenciadorId: 'g-teste', userId: a.id, companyId: propria.id, tokenHash: `h-${P}-${++seq}`, expiraEm: DIA } })
  await prisma.userTemaPreferencia.create({ data: { userId: a.id, tema: 'escuro' } })

  // PF: perfil só dele (morre) com conta e transação
  const perfil = await prisma.personalProfile.create({ data: { name: `PF ${P}` } })
  await prisma.userPersonalProfile.create({ data: { userId: a.id, profileId: perfil.id } })
  const contaPF = await prisma.personalBankAccount.create({ data: { profileId: perfil.id, name: 'Conta PF' } })
  await prisma.personalTransaction.create({ data: { profileId: perfil.id, bankAccountId: contaPF.id, date: DIA, description: 'pf', amount: 5, type: 'DEBIT' } })

  const K = `${P}-${++seq}`
  // assinatura no "Asaas" + fatura (RETÉM) + webhook com dado pessoal (ANONIMIZA)
  const sub = await prisma.subscription.create({
    data: { userId: a.id, companyId: propria.id, planId: 'inteligencia', status: 'ACTIVE', gatewayCustomerId: `cus_${K}`, gatewaySubscriptionId: `sub_${K}`, cartaoToken: `tok-${K}`, cartaoUltimos4: '4242' },
  })
  const fat = await prisma.faturaPlataforma.create({
    data: {
      companyId: propria.id, subscriptionId: sub.id, planId: 'inteligencia', ciclo: 'MONTHLY', periodoInicio: DIA, periodoFim: DIA,
      precoBase: 99, valor: 99, formaDeCobranca: 'BOLETO', vencimento: DIA, status: 'PAGA', gatewayPaymentId: `pay_${K}`,
    },
  })
  extras.faturas.push(fat.id)
  const wh = await prisma.webhookEvent.create({
    data: {
      asaasEventId: `evt_${K}`, eventType: 'PAYMENT_RECEIVED', paymentId: `pay_${K}`, subscriptionId: sub.id, status: 'PROCESSED',
      payload: JSON.stringify({ event: 'PAYMENT_RECEIVED', payment: { id: `pay_${K}`, customer: `cus_${K}`, status: 'RECEIVED', value: 99, customerName: 'Y. M. NOME COMPLETO', cpfCnpj: '00000000000', email: a.email } }),
    },
  })
  extras.webhooks.push(wh.id)

  // cupom resgatado (ANONIMIZA: ip/userAgent somem, o snapshot fica)
  const cupom = await prisma.coupon.create({ data: { code: `C${++seq}${P}`.slice(0, 30), type: 'PERCENT', value: 10, createdById: 'g-teste' } })
  extras.coupons.push(cupom.id)
  await prisma.couponRedemption.create({ data: { couponId: cupom.id, userId: a.id, codeSnapshot: cupom.code, typeSnapshot: 'PERCENT', valueSnapshot: 10, ipAddress: '10.0.0.1', userAgent: 'ua' } })

  // na empresa que FICA: rastro do cliente com nome/e-mail (ANONIMIZA) + convite pro e-mail dele (DELETE)
  await prisma.auditLog.create({ data: { companyId: compartilhada.id, userId: a.id, userName: a.name, userEmail: a.email, action: 'USER_LOGIN', entityType: 'User', entityId: a.id, ipAddress: '10.0.0.2' } })
  const role = await prisma.role.create({ data: { name: `R ${P}`, companyId: compartilhada.id } })
  extras.roles.push(role.id)
  await prisma.companyInvite.create({ data: { companyId: compartilhada.id, email: a.email, roleId: role.id, token: `t-${P}-${++seq}`, expiresAt: DIA, invitedById: b.id } })

  return { a, b, propria, compartilhada, perfil, sub, fat, wh, cupom, txs, K }
}

const asaasOk = async (ids: { gatewaySubscriptionId: string | null; gatewayCustomerId: string | null }): Promise<ResultadoRemoto> => ({
  ok: true,
  assinatura: ids.gatewaySubscriptionId ? 'REMOVIDA' : 'NAO_TINHA',
  customer: ids.gatewayCustomerId ? 'REMOVIDO' : 'NAO_TINHA',
})

afterAll(async () => {
  // TEARDOWN ESCOPADO: só o que este arquivo criou (ids / prefixo)
  await prisma.webhookEvent.deleteMany({ where: { id: { in: extras.webhooks } } })
  await prisma.couponRedemption.deleteMany({ where: { couponId: { in: extras.coupons } } })
  await prisma.coupon.deleteMany({ where: { id: { in: extras.coupons } } })
  await prisma.faturaPlataforma.deleteMany({ where: { id: { in: extras.faturas } } })
  await prisma.gerenciadorAuditLog.deleteMany({ where: { entityId: { in: users } } })
  await prisma.pJtoPFBridge.deleteMany({ where: { companyId: { in: empresas } } })
  await prisma.company.deleteMany({ where: { id: { in: empresas } } })
  await prisma.personalProfile.deleteMany({ where: { name: { startsWith: `PF ${P}` } } })
  await prisma.user.deleteMany({ where: { id: { in: users } } })
})

describe('P3 — o ritual completo em fixture', () => {
  test('espelho bate as contagens → exclusão → sobra EXATAMENTE o que o mapa diz que fica', async () => {
    const f = await clienteCompleto()

    // ① o espelho, antes
    const esp = await espelhoDaExclusao(prisma, f.a.id)
    expect(esp).not.toBeNull()
    expect(esp!.usuario.iniciais).toBe('Y. L.') // "Y.M. lgpd-…" (2 palavras) → iniciais, nunca o nome
    expect(esp!.usuario.emailMascarado).toMatch(/^l\*\*\*@dev\.local$/)
    expect(esp!.morre.empresas.map((e) => e.id)).toEqual([f.propria.id])
    expect(esp!.fica.empresasCompartilhadas.map((e) => e.id)).toEqual([f.compartilhada.id])
    expect(esp!.morre.transacoes).toBe(4) // 2 com conta + a pagar sem conta + cartão sem conta
    expect(esp!.morre.contasBancarias).toBe(1)
    expect(esp!.morre.anexos).toBe(1)
    expect(esp!.morre.perfisPF).toBe(1)
    expect(esp!.morre.transacoesPF).toBe(1)
    expect(esp!.morre.assinatura).toEqual({ status: 'ACTIVE', planId: 'inteligencia', noAsaas: true })
    expect(esp!.morre.sessoesEConvites).toBe(2)
    expect(esp!.fica).toMatchObject({ faturasDaPlataforma: 1, webhooksAnonimizados: 1, auditLogAnonimizado: 1, resgatesDeCupomAnonimizados: 1 })

    // ② ③ ④ o machado (Asaas MOCK, que registra a ordem)
    const chamadas: string[] = []
    const r = await excluirUsuarioLGPD(
      prisma,
      { userId: f.a.id, quem: { tipo: 'ADMIN', gerenciadorId: null }, motivo: 'pedido do titular por e-mail' },
      { removerRemoto: async (ids) => { chamadas.push(`asaas:${ids.gatewaySubscriptionId}:${ids.gatewayCustomerId}`); return asaasOk(ids) } },
    )
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(chamadas).toEqual([`asaas:sub_${f.K}:cus_${f.K}`])
    expect(r.asaas).toEqual({ ok: true, assinatura: 'REMOVIDA', customer: 'REMOVIDO' })
    expect(r.contagens.companies).toBe(1)
    expect(r.contagens.users).toBe(1)
    expect(r.contagens.personal_profiles).toBe(1)
    expect(r.contagens.transactions).toBe(2) // as 2 SEM conta (as com conta vão na cascata da conta)

    // MORREU
    expect(await prisma.user.count({ where: { id: f.a.id } })).toBe(0)
    expect(await prisma.company.count({ where: { id: f.propria.id } })).toBe(0)
    expect(await prisma.transaction.count({ where: { id: { in: f.txs } } })).toBe(0)
    expect(await prisma.anexoDeConta.count({ where: { companyId: f.propria.id } })).toBe(0)
    expect(await prisma.stockSetor.count({ where: { companyId: f.propria.id } })).toBe(0)
    expect(await prisma.sessaoEntrarComo.count({ where: { userId: f.a.id } })).toBe(0)
    expect(await prisma.userTemaPreferencia.count({ where: { userId: f.a.id } })).toBe(0)
    expect(await prisma.personalProfile.count({ where: { id: f.perfil.id } })).toBe(0)
    expect(await prisma.personalTransaction.count({ where: { profileId: f.perfil.id } })).toBe(0)
    expect(await prisma.subscription.count({ where: { id: f.sub.id } })).toBe(0) // o cartaoToken morre com ela
    expect(await prisma.companyInvite.count({ where: { email: f.a.email } })).toBe(0)

    // FICOU (e como)
    expect(await prisma.company.count({ where: { id: f.compartilhada.id } })).toBe(1)
    expect(await prisma.user.count({ where: { id: f.b.id } })).toBe(1)
    expect(await prisma.userCompany.count({ where: { companyId: f.compartilhada.id } })).toBe(1)
    expect(await prisma.faturaPlataforma.count({ where: { id: f.fat.id } })).toBe(1) // RETÉM (fiscal)
    const wh = await prisma.webhookEvent.findUniqueOrThrow({ where: { id: f.wh.id } })
    expect(JSON.parse(wh.payload)).toMatchObject({ anonimizado: true, evento: 'PAYMENT_RECEIVED', status: 'RECEIVED', valor: 99 })
    for (const pessoal of ['NOME COMPLETO', '00000000000', f.a.email, `cus_${f.K}`]) expect(wh.payload).not.toContain(pessoal)
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { companyId: f.compartilhada.id, entityId: f.a.id } })
    expect(audit).toMatchObject({ userId: null, userName: ANONIMO_NOME, userEmail: ANONIMO_EMAIL, ipAddress: null, userAgent: null })
    const resgate = await prisma.couponRedemption.findFirstOrThrow({ where: { couponId: f.cupom.id } })
    expect(resgate).toMatchObject({ userId: null, ipAddress: null, userAgent: null, codeSnapshot: f.cupom.code })

    // o rastro: intenção + conclusão, FORA da transação, sem nome nem e-mail cru
    const rastro = await prisma.gerenciadorAuditLog.findMany({ where: { entityId: f.a.id }, orderBy: { createdAt: 'asc' } })
    expect(rastro.map((x) => x.action)).toEqual([ACAO_LGPD.INICIADA, ACAO_LGPD.CONCLUIDA])
    for (const x of rastro) {
      expect(x.metadata).not.toContain(f.a.email)
      expect(x.metadata).not.toContain(f.a.name)
    }
  })

  test('Asaas falhou → o ritual ABORTA inteiro: nada local muda, rastro ABORTADA com o passo', async () => {
    const f = await clienteCompleto()
    const antes = await espelhoDaExclusao(prisma, f.a.id)
    const r = await excluirUsuarioLGPD(
      prisma,
      { userId: f.a.id, quem: { tipo: 'ADMIN', gerenciadorId: null }, motivo: 'pedido do titular' },
      { removerRemoto: async () => ({ ok: false, passo: 'CUSTOMER', erro: 'Asaas respondeu 400 em /customers/x' }) },
    )
    expect(r).toMatchObject({ ok: false, status: 502 })
    if (r.ok) return
    expect(r.erro).toContain('apagar o customer')
    expect(r.erro).toContain('Nada foi apagado aqui')
    // tudo igual — menos o rastro, que ganhou EXATAMENTE as 2 linhas do ato (intenção + abortada)
    const depois = await espelhoDaExclusao(prisma, f.a.id)
    expect({ ...depois, fica: { ...depois!.fica, rastroDoUsuario: depois!.fica.rastroDoUsuario - 2 } }).toEqual(antes)
    expect(await prisma.subscription.findUniqueOrThrow({ where: { id: f.sub.id }, select: { cartaoToken: true } })).toEqual({ cartaoToken: `tok-${f.K}` })
    const wh = await prisma.webhookEvent.findUniqueOrThrow({ where: { id: f.wh.id } })
    expect(wh.payload).toContain('NOME COMPLETO') // nem a anonimização aconteceu
    const acoes = (await prisma.gerenciadorAuditLog.findMany({ where: { entityId: f.a.id }, orderBy: { createdAt: 'asc' } })).map((x) => [x.action, JSON.parse(x.metadata ?? '{}').passo])
    expect(acoes).toEqual([[ACAO_LGPD.INICIADA, undefined], [ACAO_LGPD.ABORTADA, 'ASAAS_CUSTOMER']])
  })
})

describe('P4 — os 2 cenários que TRAVAVAM a exclusão (FK em empresa que FICA) · v5: concluem E a linha fica sem autor', () => {
  test('recurring_schedules.createdById (era RESTRICT): o agendamento que ele criou na empresa do sócio → a exclusão conclui', async () => {
    const a = await usuario('A.R.')
    const b = await usuario('B.R.')
    const k = await empresa('KeepRec', [a.id, b.id])
    await prisma.recurringSchedule.create({ data: { companyId: k.id, description: 'aluguel', type: 'DEBIT', amount: 100, frequency: 'MONTHLY', startDate: DIA, createdById: a.id } })
    await prisma.categoryRestoreLog.create({ data: { companyId: k.id, userId: a.id, details: '{}' } }) // era NO ACTION no banco
    const r = await excluirUsuarioLGPD(prisma, { userId: a.id, quem: { tipo: 'ADMIN', gerenciadorId: null }, motivo: 'teste de trava' }, { removerRemoto: asaasOk })
    expect(r.ok).toBe(true)
    expect(await prisma.user.count({ where: { id: a.id } })).toBe(0)
    // lei v5 R164⑤ (substitui o "morre junto" da v4): o agendamento é DA EMPRESA — fica, com a autoria anônima
    expect(await prisma.recurringSchedule.findMany({ where: { companyId: k.id }, select: { createdById: true } })).toEqual([{ createdById: null }])
    expect(await prisma.categoryRestoreLog.findMany({ where: { companyId: k.id }, select: { userId: true } })).toEqual([{ userId: null }])
    expect(await prisma.company.count({ where: { id: k.id } })).toBe(1)
  })

  test('pj_to_pf_bridges.createdById (era Restrict): a ponte que ele criou na empresa do sócio → a exclusão conclui', async () => {
    const a = await usuario('A.P.')
    const b = await usuario('B.P.')
    const k = await empresa('KeepPonte', [a.id, b.id])
    const conta = await prisma.bankAccount.create({ data: { companyId: k.id, name: 'Conta K' } })
    const pj = await prisma.transaction.create({ data: { bankAccountId: conta.id, date: DIA, description: 'retirada', amount: 50, type: 'DEBIT' } })
    const perfilB = await prisma.personalProfile.create({ data: { name: `PF ${P} B` } }) // o perfil é do SÓCIO — fica
    await prisma.userPersonalProfile.create({ data: { userId: b.id, profileId: perfilB.id } })
    const pf = await prisma.personalTransaction.create({ data: { profileId: perfilB.id, date: DIA, description: 'entrada', amount: 50, type: 'CREDIT' } })
    await prisma.pJtoPFBridge.create({ data: { pjTransactionId: pj.id, companyId: k.id, pfTransactionId: pf.id, profileId: perfilB.id, kind: 'PRO_LABORE', amount: 50, date: DIA, createdById: a.id } })
    const r = await excluirUsuarioLGPD(prisma, { userId: a.id, quem: { tipo: 'ADMIN', gerenciadorId: null }, motivo: 'teste de trava' }, { removerRemoto: asaasOk })
    expect(r.ok).toBe(true)
    expect(await prisma.user.count({ where: { id: a.id } })).toBe(0)
    // lei v5 R164⑤ (substitui o "morre junto" da v4): a ponte é DA EMPRESA — fica, com a autoria anônima
    expect(await prisma.pJtoPFBridge.findMany({ where: { companyId: k.id }, select: { createdById: true } })).toEqual([{ createdById: null }])
    expect(await prisma.transaction.count({ where: { id: pj.id } })).toBe(1) // a transação da empresa que fica, fica
    expect(await prisma.personalProfile.count({ where: { id: perfilB.id } })).toBe(1) // o perfil do sócio fica
  })
})
