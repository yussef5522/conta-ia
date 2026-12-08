/**
 * ⭐⭐ REGRA 13 — A PROVA DOS CHECKs DO SPRINT ADMIN 3 CONTRA POSTGRES REAL (07/12/2026).
 * Migration 20261207180000_regua_da_cobranca. Cada caso roda numa transação que SEMPRE termina em ROLLBACK:
 * o torto tem de ser recusado PELO NOME (chk_… ou UNIQUE); o LEGÍTIMO tem de passar (REGRA 7). Zero escrita:
 * contagem das 3 tabelas novas + a assinatura conferidas antes/depois.
 *
 * USO (no servidor):  npx tsx scripts/prova-check-admin-3.ts --empresa=<companyId>
 * ⛔ Saída: só veredito por caso. Nenhuma mensagem de exceção é impressa (pode carregar a URI).
 */
import { prisma } from '../lib/db'
import { exigirEmpresaNesteBanco } from '../lib/scripts/prova-banco'

const ROLLBACK = 'rollback-da-prova'
interface Caso { nome: string; sql: string[]; espera: string | 'PASSA' }

async function rodar(c: Caso): Promise<boolean> {
  let recusadoPor: string | null = null
  try {
    await prisma.$transaction(async (tx) => {
      for (const s of c.sql) await tx.$executeRawUnsafe(s)
      throw new Error(ROLLBACK)
    })
  } catch (e) {
    const msg = e instanceof Error ? e.message : ''
    if (msg !== ROLLBACK) recusadoPor = msg.match(/chk_[a-z0-9_]+/)?.[0] ?? (/Unique constraint|duplicate key|23505/.test(msg) ? 'UNIQUE' : 'OUTRO_ERRO')
  }
  const ok = c.espera === 'PASSA' ? recusadoPor === null : recusadoPor === c.espera
  console.log(`${ok ? '✓' : '✗'} ${c.nome} → ${recusadoPor ?? 'aceito (e desfeito)'}${ok ? '' : `  [esperado: ${c.espera}]`}`)
  return ok
}

async function main() {
  const empresaId = process.argv.slice(2).find((a) => a.startsWith('--empresa='))?.split('=')[1]
  if (!empresaId) { console.error('⛔ falta --empresa=<companyId>'); process.exit(1) }
  const nome = await exigirEmpresaNesteBanco(prisma, empresaId) // ⛔ REGRA 8b
  const sub = await prisma.subscription.findFirst({ where: { companyId: empresaId }, select: { id: true } })
  if (!sub) { console.error('⛔ a empresa precisa de 1 assinatura pra prova'); process.exit(1) }
  const q = (s: string) => `'${s.replace(/'/g, "''")}'`
  const C = q(empresaId), S = q(sub.id)

  const foto = async () => JSON.stringify(await Promise.all([
    prisma.faturaPlataforma.count(), prisma.eventoDaFatura.count(), prisma.travaDeCron.count(),
    prisma.subscription.findUnique({ where: { id: sub.id }, select: { formaDeCobranca: true, cartaoToken: true } }),
  ]))
  const antes = await foto()
  console.log(`⭐ empresa: ${nome} (${empresaId}) — foto antes tirada`)

  /** uma fatura com colunas sobrescrevíveis */
  const fat = (id: string, o: Record<string, string> = {}) => {
    const v: Record<string, string> = {
      id: q(id), companyId: C, subscriptionId: S, planId: q('controle'), ciclo: q('MONTHLY'),
      periodoInicio: `'2099-01-10'::timestamp + interval '${Math.floor(Math.random() * 1e6)} seconds'`, periodoFim: `'2099-03-10'::timestamp`,
      precoBase: '87', desconto: '0', valor: '87', formaDeCobranca: q('PIX'), vencimento: `'2099-01-10'::timestamp`,
      status: q('AGENDADA'), gatewayPaymentId: 'NULL', pagaEm: 'NULL', pagaOrigem: 'NULL', pagaPor: 'NULL', updatedAt: 'now()', ...o,
    }
    return `INSERT INTO "faturas_plataforma" (${Object.keys(v).map((k) => `"${k}"`).join(',')}) VALUES (${Object.values(v).join(',')})`
  }
  const paga = { status: q('PAGA'), gatewayPaymentId: q('pay_prova'), pagaEm: 'now()', pagaOrigem: q('WEBHOOK'), pagaPor: q('webhook:evt') }
  const evento = (tipo: string, marco = '') => `INSERT INTO "faturas_plataforma_eventos" ("id","faturaId","tipo","marco","origem") VALUES ('ev-'||gen_random_uuid(), 'prova-f1', ${q(tipo)}, ${q(marco)}, 'CRON_EMISSOR')`

  const casos: Caso[] = [
    { nome: 'PAGA sem origem', sql: [fat('prova-f1', { ...paga, pagaOrigem: 'NULL' })], espera: 'chk_faturas_plataforma_paga_carimbada' },
    { nome: 'PAGA sem quem (NULL)', sql: [fat('prova-f1', { ...paga, pagaPor: 'NULL' })], espera: 'chk_faturas_plataforma_paga_carimbada' },
    { nome: 'PAGA com quem em branco', sql: [fat('prova-f1', { ...paga, pagaPor: q('   ') })], espera: 'chk_faturas_plataforma_paga_carimbada' },
    { nome: 'PAGA sem quando', sql: [fat('prova-f1', { ...paga, pagaEm: 'NULL' })], espera: 'chk_faturas_plataforma_paga_carimbada' },
    { nome: 'EMITIDA com carimbo de pago', sql: [fat('prova-f1', { ...paga, status: q('EMITIDA') })], espera: 'chk_faturas_plataforma_paga_carimbada' },
    { nome: 'LEGÍTIMO: PAGA carimbada', sql: [fat('prova-f1', paga)], espera: 'PASSA' },
    { nome: 'CORTESIA cobrando 87', sql: [fat('prova-f1', { status: q('CORTESIA'), pagaEm: 'now()', pagaOrigem: q('CORTESIA'), pagaPor: q('cron:emissor') })], espera: 'chk_faturas_plataforma_cortesia' },
    { nome: 'CORTESIA carimbada como WEBHOOK', sql: [fat('prova-f1', { status: q('CORTESIA'), desconto: '87', valor: '0', pagaEm: 'now()', pagaOrigem: q('WEBHOOK'), pagaPor: q('x') })], espera: 'chk_faturas_plataforma_cortesia' },
    { nome: 'LEGÍTIMO: CORTESIA 0,00', sql: [fat('prova-f1', { status: q('CORTESIA'), desconto: '87', valor: '0', pagaEm: 'now()', pagaOrigem: q('CORTESIA'), pagaPor: q('cron:emissor') })], espera: 'PASSA' },
    { nome: 'PAGA de valor zero', sql: [fat('prova-f1', { ...paga, desconto: '87', valor: '0' })], espera: 'chk_faturas_plataforma_cortesia' },
    { nome: 'valor ≠ base − desconto', sql: [fat('prova-f1', { desconto: '10', valor: '87' })], espera: 'chk_faturas_plataforma_valor' },
    { nome: 'desconto negativo', sql: [fat('prova-f1', { desconto: '-1', valor: '88' })], espera: 'chk_faturas_plataforma_valor' },
    { nome: 'período ao contrário', sql: [fat('prova-f1', { periodoFim: `'2000-01-01'::timestamp` })], espera: 'chk_faturas_plataforma_valor' },
    { nome: 'status inventado', sql: [fat('prova-f1', { status: q('QUASE_PAGA') })], espera: 'chk_faturas_plataforma_listas' },
    { nome: 'origem do pago inventada', sql: [fat('prova-f1', { ...paga, pagaOrigem: q('PALPITE') })], espera: 'chk_faturas_plataforma_listas' },
    { nome: 'forma inventada', sql: [fat('prova-f1', { formaDeCobranca: q('DINHEIRO') })], espera: 'chk_faturas_plataforma_listas' },
    { nome: 'EMITIDA sem cobrança no gateway', sql: [fat('prova-f1', { status: q('EMITIDA') })], espera: 'chk_faturas_plataforma_no_gateway' },
    { nome: 'LEGÍTIMO: EMITIDA com paymentId', sql: [fat('prova-f1', { status: q('EMITIDA'), gatewayPaymentId: q('pay_x') })], espera: 'PASSA' },
    { nome: 'LEGÍTIMO: AGENDADA sem gateway', sql: [fat('prova-f1')], espera: 'PASSA' },
    { nome: 'R106: 2ª fatura da MESMA empresa+ciclo', sql: [fat('prova-f1', { periodoInicio: `'2099-01-10'::timestamp` }), fat('prova-f2', { periodoInicio: `'2099-01-10'::timestamp` })], espera: 'UNIQUE' },
    { nome: 'R106: o MESMO paymentId em 2 faturas', sql: [fat('prova-f1', { status: q('EMITIDA'), gatewayPaymentId: q('pay_dup') }), fat('prova-f2', { status: q('EMITIDA'), gatewayPaymentId: q('pay_dup') })], espera: 'UNIQUE' },
    { nome: 'evento de tipo inventado', sql: [fat('prova-f1'), evento('TALVEZ')], espera: 'chk_faturas_plataforma_eventos_listas' },
    { nome: 'marco repetido (re-rodar o cron)', sql: [fat('prova-f1'), evento('LEMBRETE', 'D0'), evento('LEMBRETE', 'D0')], espera: 'UNIQUE' },
    { nome: 'LEGÍTIMO: 3 lembretes D−3 · D0 · D+3', sql: [fat('prova-f1'), evento('LEMBRETE', 'D−3'), evento('LEMBRETE', 'D0'), evento('LEMBRETE', 'D+3')], espera: 'PASSA' },
    { nome: 'evento órfão (fatura inexistente)', sql: [evento('EMITIDA')], espera: 'OUTRO_ERRO' },
    { nome: 'assinatura com forma inventada', sql: [`UPDATE "subscriptions" SET "formaDeCobranca"='DINHEIRO' WHERE id=${S}`], espera: 'chk_subscriptions_forma_de_cobranca' },
    { nome: 'LEGÍTIMO: assinatura no cartão', sql: [`UPDATE "subscriptions" SET "formaDeCobranca"='CREDIT_CARD' WHERE id=${S}`], espera: 'PASSA' },
  ]
  let ok = 0
  for (const c of casos) ok += (await rodar(c)) ? 1 : 0
  const depois = await foto()
  const intacto = antes === depois
  console.log(`\nVEREDITO: ${ok}/${casos.length} casos certos · estado ${intacto ? 'INTACTO (zero escrita)' : '⛔ MUDOU — investigar'}`)
  process.exitCode = ok === casos.length && intacto ? 0 : 1
}

main().catch(() => { console.error('✗ FALHOU (detalhe omitido: a exceção pode carregar a URI do banco)'); process.exitCode = 1 }).finally(() => prisma.$disconnect())
