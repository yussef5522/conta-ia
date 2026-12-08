/**
 * ⭐⭐ P-6 — PROVA VIVA DA RÉGUA COM COBRANÇA REAL DE SANDBOX (Sprint Admin 3, 07/12/2026).
 *
 * ⛔ ESCREVE NO BANCO DE PROD (só entidades de TESTE, prefixo "PROVA-REGUA") — roda só com OK explícito do dono.
 * ⛔ ASAAS SANDBOX obrigatório: recusa chave/env de produção.
 *
 *   montar   → cria usuário+empresa+assinatura de teste (BOLETO? não: PIX), cliente no sandbox, emite a fatura
 *              pela régua de verdade (gatewayAsaas), recua o vencimento 15 dias e roda o SUSPENSOR → empresa só-leitura.
 *              Imprime o paymentId: o DONO paga no painel do sandbox ("Confirmar recebimento").
 *   conferir → lê a fatura e a empresa: PAGA · WEBHOOK · webhook:<evt> e suspensa=NÃO (reativou sem clique nosso).
 *   limpar   → apaga as entidades de teste (eventos, fatura, avisos, assinatura, vínculo, empresa, usuário) e a
 *              cobrança no sandbox. O rastro de plataforma FICA (é a prova).
 *
 * USO: npx tsx scripts/prova-viva-cobranca.ts montar|conferir|limpar
 * Saída: só ids e vereditos. Erro pelo mascarador.
 */
// ⛔ o tsx não lê o .env: sem isto o ASAAS_API_KEY chega vazio (o Prisma lê o banco sozinho, o Asaas não)
import { loadEnvConfig } from '@next/env'
loadEnvConfig(process.cwd())
import { prisma } from '../lib/db'
import { gatewayAsaas } from '../lib/cobranca/gateway'
import { emitir, suspender } from '../lib/cobranca/ciclo'
import { instanteDoDia, somarDiasAoDia, diaBR } from '../lib/cobranca/regua'
import { asaasRequest } from '../lib/asaas/client'
import { mensagemSegura } from '../lib/security/erro-seguro'

const TAG = 'PROVA-REGUA'
const EMAIL = 'prova-regua@contaia.invalid'

function exigirSandbox() {
  const env = (process.env.ASAAS_ENV ?? 'sandbox').trim().toLowerCase()
  if (env !== 'sandbox' || !(process.env.ASAAS_API_KEY ?? '').trim().startsWith('$aact_hmlg_')) {
    console.error('⛔ RECUSADO: Asaas fora do sandbox'); process.exit(1)
  }
}

async function acharTeste() {
  const u = await prisma.user.findUnique({ where: { email: EMAIL }, select: { id: true } })
  if (!u) return null
  const s = await prisma.subscription.findUnique({ where: { userId: u.id } })
  return { userId: u.id, sub: s, companyId: s?.companyId ?? null }
}

async function montar() {
  if (await acharTeste()) { console.error('⛔ já existe uma prova montada — rode "conferir" ou "limpar"'); process.exit(1) }
  const hoje = diaBR(new Date())
  const u = await prisma.user.create({ data: { name: `${TAG} usuário`, email: EMAIL, password: '!desativado' } })
  const c = await prisma.company.create({ data: { name: `${TAG} empresa`, cnpj: `99${Date.now()}`.slice(0, 14) } })
  await prisma.userCompany.create({ data: { userId: u.id, companyId: c.id, role: 'OWNER' } })
  const cli = await asaasRequest<{ id: string }>('/customers', { method: 'POST', body: { name: `${TAG}`, cpfCnpj: '24971563792' } })
  // fim do período = daqui a 2 dias → a régua emite HOJE (antecedência de 5 dias)
  const s = await prisma.subscription.create({
    data: {
      userId: u.id, companyId: c.id, planId: 'inicio', status: 'ACTIVE', precoContratado: 5, cicloContratado: 'MONTHLY',
      precoContratadoEm: new Date(), formaDeCobranca: 'PIX', gatewayCustomerId: cli.id, currentPeriodEnd: instanteDoDia(somarDiasAoDia(hoje, 2)),
    },
  })
  const r = await emitir(prisma, gatewayAsaas, new Date())
  const f = await prisma.faturaPlataforma.findFirst({ where: { companyId: c.id } })
  if (!f || f.status !== 'EMITIDA') { console.error(`⛔ a régua não emitiu (${JSON.stringify(r)})`); process.exit(1) }
  // recua o vencimento 15 dias (o tempo do mundo, encurtado) e roda o SUSPENSOR de verdade
  await prisma.faturaPlataforma.update({ where: { id: f.id }, data: { vencimento: instanteDoDia(somarDiasAoDia(hoje, -15)), status: 'VENCIDA' } })
  await suspender(prisma, new Date())
  const emp = await prisma.company.findUniqueOrThrow({ where: { id: c.id }, select: { suspensaPor: true } })
  console.log(`✓ montada · empresa ${c.id} · assinatura ${s.id} · fatura ${f.id}`)
  console.log(`  cobrança no SANDBOX: ${f.gatewayPaymentId} · R$ 5,00 · Pix`)
  console.log(`  empresa suspensa pela régua: ${emp.suspensaPor === 'sistema:cobranca' ? 'SIM' : 'NÃO ⛔'}`)
  console.log('  → o DONO: painel do sandbox → Cobranças → esta cobrança → "Confirmar recebimento". Depois: conferir.')
}

async function conferir() {
  const t = await acharTeste()
  if (!t?.companyId) { console.error('⛔ nenhuma prova montada'); process.exit(1) }
  const f = await prisma.faturaPlataforma.findFirstOrThrow({ where: { companyId: t.companyId }, include: { eventos: { orderBy: { em: 'asc' } } } })
  const c = await prisma.company.findUniqueOrThrow({ where: { id: t.companyId }, select: { suspensaEm: true } })
  const s = await prisma.subscription.findUniqueOrThrow({ where: { id: t.sub!.id }, select: { status: true } })
  console.log(`fatura ${f.id}: ${f.status} · origem ${f.pagaOrigem ?? '—'} · por ${f.pagaPor ?? '—'}`)
  console.log(`marcos: ${f.eventos.map((e) => e.tipo + (e.marco ? `(${e.marco})` : '')).join(' → ')}`)
  console.log(`empresa suspensa: ${c.suspensaEm ? 'SIM' : 'NÃO'} · assinatura ${s.status}`)
  const ok = f.status === 'PAGA' && f.pagaOrigem === 'WEBHOOK' && !c.suspensaEm && s.status === 'ACTIVE'
  console.log(ok ? 'VEREDITO: ✓ pagou no sandbox → webhook → PAGA carimbada → empresa REATIVADA sem clique nosso' : 'VEREDITO: ainda não (o webhook chegou?)')
}

async function limpar() {
  const t = await acharTeste()
  if (!t) { console.log('nada a limpar'); return }
  const fs = t.companyId ? await prisma.faturaPlataforma.findMany({ where: { companyId: t.companyId } }) : []
  for (const f of fs) if (f.gatewayPaymentId) await asaasRequest(`/payments/${f.gatewayPaymentId}`, { method: 'DELETE' }).catch(() => null)
  if (t.sub?.gatewayCustomerId) await asaasRequest(`/customers/${t.sub.gatewayCustomerId}`, { method: 'DELETE' }).catch(() => null)
  await prisma.eventoDaFatura.deleteMany({ where: { faturaId: { in: fs.map((f) => f.id) } } })
  await prisma.faturaPlataforma.deleteMany({ where: { id: { in: fs.map((f) => f.id) } } })
  if (t.companyId) {
    await prisma.aviso.deleteMany({ where: { companyId: t.companyId } })
    await prisma.userCompany.deleteMany({ where: { companyId: t.companyId } })
  }
  await prisma.subscription.deleteMany({ where: { userId: t.userId } })
  if (t.companyId) await prisma.company.delete({ where: { id: t.companyId } })
  await prisma.user.delete({ where: { id: t.userId } })
  console.log(`✓ limpo · ${fs.length} fatura(s) · empresa/usuário de teste removidos (o rastro de plataforma fica)`)
}

async function main() {
  exigirSandbox()
  const cmd = process.argv[2]
  if (cmd === 'montar') await montar()
  else if (cmd === 'conferir') await conferir()
  else if (cmd === 'limpar') await limpar()
  else { console.error('uso: montar | conferir | limpar'); process.exitCode = 1 }
}

main().catch((e) => { console.error(`✗ FALHOU · ${mensagemSegura(e)}`); process.exitCode = 1 }).finally(() => prisma.$disconnect())
