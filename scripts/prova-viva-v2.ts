/**
 * ⭐⭐ PROVAS VIVAS DO ADMIN v2 NO SANDBOX (08/12/2026) — P-1 (token), P-4 (tela do suspenso + Pix → reativa), P-6 (estorno).
 *
 * ⛔ ESCREVE NO BANCO DE PROD só entidades de TESTE (prefixo "PROVA-V2"); ⛔ ASAAS SANDBOX obrigatório (recusa produção).
 * O cartão usado é o CARTÃO DE TESTE do sandbox (doc do Asaas) — nunca um cartão real; o número não é gravado nem impresso.
 *
 *   montar    → usuário+empresa+assinatura TRIAL de teste + cliente no sandbox; 1ª cobrança de CARTÃO aprovada com a
 *               referência do checkout → o WEBHOOK de verdade guarda token + últimos 4 + bandeira (P-1, 1ª metade).
 *   ciclo     → põe o fim do período em hoje+2, roda a régua real (emitir + cartão): a fatura do ciclo paga COM o token (P-1).
 *   suspender → nova fatura Pix vencida há D+N → suspensor real → a empresa vê a TELA DO SUSPENSO; gera o Pix da MESMA
 *               cobrança (a porta do cliente) e imprime o id pro DONO confirmar no painel (P-4).
 *   estornar  → pede o estorno da fatura paga no cartão (sandbox) → o webhook REABRE a fatura (P-6).
 *   conferir  → imprime o estado de tudo (faturas, marcos, empresa, cartão mostrável).
 *   limpar    → apaga as entidades de teste (o rastro de plataforma fica, é a prova).
 * USO: npx tsx scripts/prova-viva-v2.ts <passo>
 */
// ⛔ o tsx não lê o .env: sem isto o ASAAS_API_KEY chega vazio
import { loadEnvConfig } from '@next/env'
loadEnvConfig(process.cwd())
import { prisma } from '../lib/db'
import { asaasRequest } from '../lib/asaas/client'
import { gatewayAsaas } from '../lib/cobranca/gateway'
import { emitir, cobrarCartoes, suspender, vencer } from '../lib/cobranca/ciclo'
import { lerCobrancaDoCliente } from '../lib/cobranca/cliente'
import { pagarComPix } from '../lib/cobranca/cliente-acoes'
import { diaBR, instanteDoDia, somarDiasAoDia } from '../lib/cobranca/regua'
import { mensagemSegura } from '../lib/security/erro-seguro'

const TAG = 'PROVA-V2'
const EMAIL = 'prova-v2@contaia.invalid'
const CARTAO_DE_TESTE_DO_SANDBOX = { holderName: 'PROVA V2', number: '4539656048392220', expiryMonth: '05', expiryYear: '2030', ccv: '123' }
const TITULAR = { name: 'PROVA V2', email: 'prova-v2@example.com', cpfCnpj: '24971563792', postalCode: '89223005', addressNumber: '1', phone: '4738010919' }

function exigirSandbox() {
  const env = (process.env.ASAAS_ENV ?? 'sandbox').trim().toLowerCase()
  if (env !== 'sandbox' || !(process.env.ASAAS_API_KEY ?? '').trim().startsWith('$aact_hmlg_')) { console.error('⛔ RECUSADO: Asaas fora do sandbox'); process.exit(1) }
}

async function teste() {
  const u = await prisma.user.findUnique({ where: { email: EMAIL }, select: { id: true } })
  if (!u) return null
  const s = await prisma.subscription.findUnique({ where: { userId: u.id } })
  return s?.companyId ? { userId: u.id, sub: s, companyId: s.companyId } : null
}

async function montar() {
  if (await teste()) { console.error('⛔ já montada — conferir ou limpar'); process.exit(1) }
  const u = await prisma.user.create({ data: { name: `${TAG} usuário`, email: EMAIL, password: '!desativado' } })
  const c = await prisma.company.create({ data: { name: `${TAG} empresa`, cnpj: `98${Date.now()}`.slice(0, 14) } })
  await prisma.userCompany.create({ data: { userId: u.id, companyId: c.id, role: 'OWNER' } })
  const cli = await asaasRequest<{ id: string }>('/customers', { method: 'POST', body: { name: TAG, cpfCnpj: '24971563792' } })
  await prisma.subscription.create({ data: { userId: u.id, companyId: c.id, planId: 'inicio', status: 'TRIAL', gatewayCustomerId: cli.id } })
  // a 1ª cobrança APROVADA — com a referência do checkout (é ela que o webhook usa pra ativar e guardar o cartão)
  const p = await asaasRequest<{ id: string; status: string }>('/payments', {
    method: 'POST',
    body: { customer: cli.id, billingType: 'CREDIT_CARD', value: 5, dueDate: diaBR(new Date()), description: `${TAG} 1ª cobrança`,
      externalReference: `user:${u.id}|plan:inicio|ciclo:MONTHLY`, creditCard: CARTAO_DE_TESTE_DO_SANDBOX, creditCardHolderInfo: TITULAR, remoteIp: '127.0.0.1' },
  })
  console.log(`✓ montada · empresa ${c.id} · 1ª cobrança ${p.id} · ${p.status}`)
  console.log('  → espere o webhook (segundos) e rode: conferir')
}

async function ciclo() {
  const t = await teste(); if (!t) throw new Error('nada montado')
  const s = await prisma.subscription.findUniqueOrThrow({ where: { id: t.sub.id } })
  if (!s.cartaoToken) { console.error('⛔ o webhook ainda não guardou o cartão — conferir'); process.exit(1) }
  const hoje = diaBR(new Date())
  await prisma.subscription.update({ where: { id: s.id }, data: { currentPeriodEnd: instanteDoDia(hoje), precoContratado: 5, cicloContratado: 'MONTHLY', status: 'ACTIVE' } })
  const e = await emitir(prisma, gatewayAsaas, new Date())
  const c = await cobrarCartoes(prisma, gatewayAsaas, new Date())
  console.log(`emissão ${JSON.stringify(e)}\ncartão ${JSON.stringify(c)}`)
}

async function suspenderTeste() {
  const t = await teste(); if (!t) throw new Error('nada montado')
  const hoje = diaBR(new Date())
  // a próxima fatura vai no Pix e "venceu" há 15 dias (o tempo do mundo, encurtado): a régua real decide o resto
  const s = await prisma.subscription.findUniqueOrThrow({ where: { id: t.sub.id } })
  await prisma.subscription.update({ where: { id: s.id }, data: { formaDeCobranca: 'PIX' } })
  await emitir(prisma, gatewayAsaas, new Date(Date.parse(`${diaBR(s.currentPeriodEnd!)}T12:00:00Z`) - 3 * 86_400_000))
  const f = await prisma.faturaPlataforma.findFirstOrThrow({ where: { companyId: t.companyId, status: 'EMITIDA' }, orderBy: { periodoInicio: 'desc' } })
  await prisma.faturaPlataforma.update({ where: { id: f.id }, data: { vencimento: instanteDoDia(somarDiasAoDia(hoje, -15)) } })
  await vencer(prisma, new Date()); await suspender(prisma, new Date())
  const c = await lerCobrancaDoCliente(t.userId, t.companyId, prisma)
  console.log(`empresa suspensa pela régua: ${c?.suspensaPelaRegua ? 'SIM' : 'NÃO ⛔'} · fatura ${f.id}`)
  const pix = await pagarComPix(prisma, gatewayAsaas, c, new Date())
  console.log(`porta do Pix: ${pix.ok ? `✓ QR na MESMA cobrança ${f.gatewayPaymentId}` : `⛔ ${pix.erro}`}`)
  console.log(`  → o DONO: painel do sandbox → cobrança ${f.gatewayPaymentId} → "Confirmar recebimento". Depois: conferir.`)
}

async function pix() {
  const t = await teste(); if (!t) throw new Error('nada montado')
  const c = await lerCobrancaDoCliente(t.userId, t.companyId, prisma)
  const f = c?.fatura ? await prisma.faturaPlataforma.findUnique({ where: { id: c.fatura.id } }) : null
  const r = await pagarComPix(prisma, gatewayAsaas, c, new Date())
  console.log(`a tela do suspenso oferece a fatura ${f?.id} (${f?.formaDeCobranca}, suspendeu: ${f?.suspendeuEm ? 'SIM' : 'NÃO'})`)
  console.log(`porta do Pix: ${r.ok ? `✓ QR na MESMA cobrança ${f?.gatewayPaymentId}` : `⛔ ${r.erro}`}`)
}

async function estornar() {
  const t = await teste(); if (!t) throw new Error('nada montado')
  const f = await prisma.faturaPlataforma.findFirst({ where: { companyId: t.companyId, status: 'PAGA', formaDeCobranca: 'CREDIT_CARD', gatewayPaymentId: { not: null } }, orderBy: { periodoInicio: 'desc' } })
  if (!f) { console.error('⛔ nenhuma fatura de cartão paga pra estornar'); process.exit(1) }
  try {
    const r = await asaasRequest<{ status?: string }>(`/payments/${f.gatewayPaymentId}/refund`, { method: 'POST', body: {} })
    console.log(`estorno pedido · ${f.gatewayPaymentId} · ${r.status} → espere o webhook e rode: conferir`)
  } catch (e) { console.log(`estorno recusado pelo sandbox agora: ${mensagemSegura(e)}`) }
}

async function conferir() {
  const t = await teste(); if (!t) { console.log('nada montado'); return }
  const s = await prisma.subscription.findUniqueOrThrow({ where: { id: t.sub.id } })
  const emp = await prisma.company.findUniqueOrThrow({ where: { id: t.companyId }, select: { suspensaEm: true, suspensaPor: true } })
  console.log(`assinatura ${s.status} · cartão guardado: token ${s.cartaoToken ? 'SIM' : 'NÃO'} · ${s.cartaoBandeira ?? '—'} ·••• ${s.cartaoUltimos4 ?? '—'} · validade ${s.cartaoValidade ?? '— (o Asaas não devolve)'}`)
  console.log(`empresa suspensa: ${emp.suspensaEm ? `SIM (${emp.suspensaPor})` : 'NÃO'}`)
  const fs = await prisma.faturaPlataforma.findMany({ where: { companyId: t.companyId }, orderBy: { createdAt: 'asc' }, include: { eventos: { orderBy: { em: 'asc' } } } })
  for (const f of fs) console.log(`fatura ${f.id} · ${f.formaDeCobranca} · ${f.status} · ${f.pagaOrigem ?? '—'} · ${f.pagaPor ?? '—'}\n   ${f.eventos.map((e) => e.tipo).join(' → ')}`)
  const ev = await prisma.webhookEvent.findMany({ where: { subscriptionId: t.sub.id }, orderBy: { createdAt: 'asc' }, select: { eventType: true, status: true } })
  console.log(`webhooks: ${ev.map((e) => `${e.eventType}:${e.status}`).join(' · ')}`)
}

async function limpar() {
  const t = await teste(); if (!t) { console.log('nada a limpar'); return }
  const fs = await prisma.faturaPlataforma.findMany({ where: { companyId: t.companyId } })
  for (const f of fs) if (f.gatewayPaymentId) await asaasRequest(`/payments/${f.gatewayPaymentId}`, { method: 'DELETE' }).catch(() => null)
  await prisma.eventoDaFatura.deleteMany({ where: { faturaId: { in: fs.map((f) => f.id) } } })
  await prisma.faturaPlataforma.deleteMany({ where: { companyId: t.companyId } })
  await prisma.aviso.deleteMany({ where: { companyId: t.companyId } })
  await prisma.webhookEvent.updateMany({ where: { subscriptionId: t.sub.id }, data: { subscriptionId: null } })
  await prisma.userCompany.deleteMany({ where: { companyId: t.companyId } })
  await prisma.subscription.deleteMany({ where: { userId: t.userId } })
  await prisma.company.delete({ where: { id: t.companyId } })
  await prisma.user.delete({ where: { id: t.userId } })
  console.log(`✓ limpo · ${fs.length} fatura(s) · empresa/usuário de teste removidos (o rastro fica)`)
}

async function main() {
  exigirSandbox()
  const passos: Record<string, () => Promise<void>> = { montar, ciclo, suspender: suspenderTeste, pix, estornar, conferir, limpar }
  const f = passos[process.argv[2] ?? '']
  if (!f) { console.error(`uso: ${Object.keys(passos).join(' | ')}`); process.exitCode = 1; return }
  await f()
}

main().catch((e) => { console.error(`✗ FALHOU · ${mensagemSegura(e)}`); process.exitCode = 1 }).finally(() => prisma.$disconnect())
