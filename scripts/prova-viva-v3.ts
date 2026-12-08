/**
 * ⭐⭐ PROVAS VIVAS DO ADMIN v3 (R141, cupons) NO SANDBOX (08/12/2026) — P-2 (20% · 3 meses · Controle) e P-3 (100%).
 *
 * ⛔ ESCREVE NO BANCO DE PROD só entidades de TESTE (prefixo "PROVA-V3", cupons PROVAV3*); ⛔ ASAAS SANDBOX
 * obrigatório (recusa produção). O cartão é o CARTÃO DE TESTE do sandbox — nunca um real; não é gravado nem impresso.
 *
 *   montar   → 2 cupons de teste pela porta da Sala 8 (autor = o OWNER do painel, por PAPEL) · 2 cadastros pela ROTA DE
 *              CADASTRO de verdade (handler em processo, e-mail de boas-vindas desligado) com o cupom · empresa de teste
 *              de cada um. Imprime a assinatura carimbada.
 *   checkout → A (20%): a MESMA decisão das rotas de checkout → valor com desconto → 1ª cobrança de CARTÃO no sandbox com a
 *              referência do checkout (`|cheio:`) → o WEBHOOK de verdade ativa e guarda o contrato no CHEIO.
 *              B (100%): a mesma decisão → ativa SEM gateway → fatura CORTESIA carimbada.
 *   ciclo    → A: o fim do período vira hoje+2 · régua real (emitir + cartão) → a fatura do ciclo COM o desconto.
 *   depois   → A: ⚠️ relógio simulado NO REGISTRO DE TESTE: `descontoAte` recua pra ontem (o 3º mês "passou") · fim do
 *              período hoje+3 · régua real → a fatura volta ao CHEIO.
 *   conferir → imprime assinaturas, faturas (cheio · desconto · valor · carimbo · status) e o rastro.
 *   limpar   → apaga as entidades e os cupons de teste (o rastro de plataforma fica, é a prova).
 * USO: npx tsx scripts/prova-viva-v3.ts <passo>
 */
import { loadEnvConfig } from '@next/env'
loadEnvConfig(process.cwd())
delete process.env.RESEND_API_KEY // ⛔ o cadastro de teste não manda e-mail de boas-vindas
import { NextRequest } from 'next/server'
import { prisma } from '../lib/db'
import { asaasRequest } from '../lib/asaas/client'
import { gatewayAsaas } from '../lib/cobranca/gateway'
import { emitir, cobrarCartoes } from '../lib/cobranca/ciclo'
import { decidirCheckout } from '../lib/cobranca/checkout'
import { planoVigente } from '../lib/planos/catalogo'
import { criarCupom } from '../lib/coupons/sala'
import { diaBR, instanteDoDia, somarDiasAoDia } from '../lib/cobranca/regua'
import { mensagemSegura } from '../lib/security/erro-seguro'

const TAG = 'PROVA-V3'
const A = { email: 'prova-v3-vinte@contaia.invalid', cupom: 'PROVAV3VINTE' }
const B = { email: 'prova-v3-cem@contaia.invalid', cupom: 'PROVAV3CEM' }
const SENHA = `Prova${Date.now().toString(36)}9X`
const CARTAO_DE_TESTE_DO_SANDBOX = { holderName: 'PROVA V3', number: '4539656048392220', expiryMonth: '05', expiryYear: '2030', ccv: '123' }
const TITULAR = { name: 'PROVA V3', email: 'prova-v3@example.com', cpfCnpj: '24971563792', postalCode: '89223005', addressNumber: '1', phone: '4738010919' }

function exigirSandbox() {
  const env = (process.env.ASAAS_ENV ?? 'sandbox').trim().toLowerCase()
  if (env !== 'sandbox' || !(process.env.ASAAS_API_KEY ?? '').trim().startsWith('$aact_hmlg_')) { console.error('⛔ RECUSADO: Asaas fora do sandbox'); process.exit(1) }
}

async function deTeste(email: string) {
  const u = await prisma.user.findUnique({ where: { email }, select: { id: true } })
  if (!u) return null
  const s = await prisma.subscription.findUnique({ where: { userId: u.id } })
  return s ? { userId: u.id, sub: s, companyId: s.companyId } : null
}

async function cadastrar(email: string, cupom: string) {
  const { POST } = await import('../app/api/auth/cadastro/route')
  const r = await POST(new NextRequest('https://app.caixaos.com.br/api/auth/cadastro', {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': '127.0.0.9', 'user-agent': `${TAG}-script` },
    body: JSON.stringify({ name: `${TAG} ${cupom}`, email, password: SENHA, confirmPassword: SENHA, couponCode: cupom }),
  }))
  if (r.status !== 201) { console.error(`⛔ cadastro ${email} → HTTP ${r.status}`); process.exit(1) }
  const t = (await deTeste(email))!
  const c = await prisma.company.create({ data: { name: `${TAG} empresa ${cupom}`, cnpj: `97${Date.now()}`.slice(0, 14) } })
  await prisma.userCompany.create({ data: { userId: t.userId, companyId: c.id, role: 'OWNER' } })
  await prisma.subscription.update({ where: { id: t.sub.id }, data: { companyId: c.id } })
  return c.id
}

async function montar() {
  if ((await deTeste(A.email)) || (await deTeste(B.email))) { console.error('⛔ já montada — conferir ou limpar'); process.exit(1) }
  const dono = await prisma.gerenciador.findFirst({ where: { role: 'OWNER', active: true }, orderBy: { createdAt: 'asc' }, select: { id: true, name: true } }) // REGRA 8: por PAPEL
  if (!dono) { console.error('⛔ sem gerenciador OWNER'); process.exit(1) }
  const autor = { gerenciadorId: dono.id, nome: dono.name, origem: { ipAddress: '127.0.0.9', userAgent: `${TAG}-script` } }
  const ate = new Date(Date.now() + 2 * 86_400_000)
  const base = { description: `${TAG} — apagado no fim`, freeMonths: null, validUntil: ate, maxUses: 1, maxUsesPerUser: 1 }
  for (const c of [
    { ...base, code: A.cupom, type: 'PERCENTAGE' as const, value: 20, duracao: 'MESES' as const, duracaoMeses: 3, planoCodigo: 'controle' },
    { ...base, code: B.cupom, type: 'PERCENTAGE' as const, value: 100, duracao: 'PRA_SEMPRE' as const, duracaoMeses: null, planoCodigo: null },
  ]) {
    const r = await criarCupom(prisma, autor, c)
    if (!r.ok) { console.error(`⛔ cupom ${c.code}: ${r.erro}`); process.exit(1) }
  }
  const ea = await cadastrar(A.email, A.cupom)
  const eb = await cadastrar(B.email, B.cupom)
  console.log(`✓ montada · empresas ${ea} · ${eb}`)
  await conferir()
}

async function checkout() {
  exigirSandbox()
  const a = (await deTeste(A.email))!
  const b = (await deTeste(B.email))!
  const controle = (await planoVigente('controle'))!
  const inteligencia = (await planoVigente('inteligencia'))!
  // A — a decisão das rotas, depois a 1ª cobrança de cartão no sandbox com a MESMA referência que a rota monta
  const da = await decidirCheckout(prisma, a.sub, controle, 'MONTHLY', 'prova:checkout', new Date())
  if (da.vai !== 'GATEWAY') { console.error(`⛔ A esperava GATEWAY, veio ${da.vai}`); process.exit(1) }
  console.log(`A · checkout: cheio ${da.cheio.toFixed(2)} → cobra ${da.valor.toFixed(2)} · ${da.beneficio}`)
  const cli = await asaasRequest<{ id: string }>('/customers', { method: 'POST', body: { name: TAG, cpfCnpj: '24971563792' } })
  await prisma.subscription.update({ where: { id: a.sub.id }, data: { gatewayCustomerId: cli.id } })
  const p = await asaasRequest<{ id: string; status: string }>('/payments', {
    method: 'POST',
    body: { customer: cli.id, billingType: 'CREDIT_CARD', value: da.valor, dueDate: diaBR(new Date()), description: `${TAG} 1ª cobrança`,
      externalReference: `user:${a.userId}|plan:controle|ciclo:MONTHLY|cheio:${da.cheio.toFixed(2)}`, creditCard: CARTAO_DE_TESTE_DO_SANDBOX, creditCardHolderInfo: TITULAR, remoteIp: '127.0.0.1' },
  })
  console.log(`A · 1ª cobrança ${p.id} · ${p.status} → espere o webhook (segundos) e rode: conferir`)
  // B — 100%: a mesma decisão ativa sem gateway
  const db = await decidirCheckout(prisma, b.sub, inteligencia, 'MONTHLY', 'prova:checkout', new Date())
  console.log(`B · checkout: ${db.vai}${'valor' in db ? ` · cheio ${db.cheio.toFixed(2)} → ${db.valor.toFixed(2)} · ${db.beneficio}` : ''}`)
}

async function rodarRegua(subscriptionId: string) {
  exigirSandbox()
  const agora = new Date()
  // ⛔ escopo: a prova só emite pra assinatura de TESTE (nunca varre as de clientes)
  const e = await emitir(prisma, gatewayAsaas, agora, { subscriptionIds: [subscriptionId] })
  const c = await cobrarCartoes(prisma, gatewayAsaas, agora)
  console.log(`régua · emitir ${JSON.stringify(e)} · cartão ${JSON.stringify(c)}`)
}

async function ciclo() {
  const a = (await deTeste(A.email))!
  await prisma.subscription.update({ where: { id: a.sub.id }, data: { currentPeriodEnd: instanteDoDia(somarDiasAoDia(diaBR(new Date()), 2)) } })
  await rodarRegua(a.sub.id)
  await conferir()
}

async function depois() {
  const a = (await deTeste(A.email))!
  // ⚠️ relógio simulado NO REGISTRO DE TESTE: o 3º mês "passou"
  await prisma.subscription.update({ where: { id: a.sub.id }, data: { descontoAte: new Date(Date.now() - 86_400_000), currentPeriodEnd: instanteDoDia(somarDiasAoDia(diaBR(new Date()), 3)) } })
  await rodarRegua(a.sub.id)
  await conferir()
}

async function conferir() {
  for (const [rot, t] of [['A', A], ['B', B]] as const) {
    const x = await deTeste(t.email)
    if (!x) { console.log(`${rot}: —`); continue }
    const s = await prisma.subscription.findUniqueOrThrow({ where: { id: x.sub.id } })
    console.log(`${rot} · assinatura ${s.status} · ${s.planId} · contratado ${s.precoContratado ?? '—'} · desconto ${s.descontoTipo ?? '—'} ${s.descontoValor ?? ''} · até ${s.descontoAte ? diaBR(s.descontoAte) : s.descontoAncorar ?? 'pra sempre'} · origem ${s.descontoOrigem ?? '—'} · plano ${s.descontoPlano ?? 'todos'}`)
    if (!x.companyId) continue
    const fs = await prisma.faturaPlataforma.findMany({ where: { companyId: x.companyId }, orderBy: { periodoInicio: 'asc' } })
    for (const f of fs) console.log(`   fatura ${diaBR(f.periodoInicio)} · cheio ${f.precoBase} · desconto ${f.desconto} · VALOR ${f.valor} · ${f.status}${f.pagaOrigem ? ` · ${f.pagaOrigem}` : ''} · ${f.descontoDescricao ?? '—'}`)
  }
  const r = await prisma.gerenciadorAuditLog.findMany({ where: { OR: [{ metadata: { contains: 'PROVAV3' } }, { userAgent: { contains: TAG } }] }, orderBy: { createdAt: 'asc' }, select: { action: true, gerenciadorId: true, createdAt: true } })
  console.log(`rastro: ${r.map((x) => `${x.action}${x.gerenciadorId ? '·gerenciador' : '·sistema'}`).join(' · ')}`)
}

async function limpar() {
  for (const t of [A, B]) {
    const x = await deTeste(t.email)
    const u = await prisma.user.findUnique({ where: { email: t.email }, select: { id: true } })
    if (x?.companyId) {
      const fs = await prisma.faturaPlataforma.findMany({ where: { companyId: x.companyId }, select: { id: true } })
      await prisma.eventoDaFatura.deleteMany({ where: { faturaId: { in: fs.map((f) => f.id) } } })
      await prisma.faturaPlataforma.deleteMany({ where: { companyId: x.companyId } })
      await prisma.aviso.deleteMany({ where: { companyId: x.companyId } })
    }
    if (u) {
      await prisma.subscription.deleteMany({ where: { userId: u.id } })
      const vinculos = await prisma.userCompany.findMany({ where: { userId: u.id }, select: { companyId: true } })
      await prisma.userCompany.deleteMany({ where: { userId: u.id } })
      await prisma.company.deleteMany({ where: { id: { in: vinculos.map((v) => v.companyId) }, name: { startsWith: TAG } } })
      await prisma.user.delete({ where: { id: u.id } })
    }
  }
  const cs = await prisma.coupon.findMany({ where: { code: { in: [A.cupom, B.cupom] } }, select: { id: true } })
  await prisma.couponRedemption.deleteMany({ where: { couponId: { in: cs.map((c) => c.id) } } })
  await prisma.coupon.deleteMany({ where: { id: { in: cs.map((c) => c.id) } } })
  const sobra = await Promise.all([
    prisma.user.count({ where: { email: { in: [A.email, B.email] } } }), prisma.company.count({ where: { name: { startsWith: TAG } } }),
    prisma.coupon.count({ where: { code: { startsWith: 'PROVAV3' } } }),
  ])
  console.log(`✓ limpo · sobra usuários/empresas/cupons de teste: ${sobra.join('/')} · o rastro fica`)
}

const passo = process.argv[2]
const passos: Record<string, () => Promise<void>> = { montar, checkout, ciclo, depois, conferir, limpar }
if (!passos[passo]) { console.error(`uso: ${Object.keys(passos).join(' | ')}`); process.exit(1) }
passos[passo]()
  .then(() => prisma.$disconnect())
  .catch(async (e) => { console.error('⛔', mensagemSegura(e)); await prisma.$disconnect(); process.exit(1) })
