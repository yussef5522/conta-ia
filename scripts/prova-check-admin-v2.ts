/**
 * ⭐⭐ REGRA 13 — A PROVA DOS CHECKs DO SPRINT ADMIN v2 CONTRA POSTGRES REAL (08/12/2026).
 * Migration 20261208060000_admin_v2_cobranca — REGRA 10: as listas ALARGADAS ganham fixture do estado novo E da lista antiga. Cada caso roda numa transação que SEMPRE termina em ROLLBACK:
 * o torto tem de ser recusado PELO NOME (chk_… ou UNIQUE); o LEGÍTIMO tem de passar (REGRA 7). Zero escrita:
 * contagem das 3 tabelas novas + a assinatura conferidas antes/depois.
 *
 * USO (no servidor):  npx tsx scripts/prova-check-admin-v2.ts --empresa=<companyId>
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
    prisma.faturaPlataforma.count(), prisma.eventoDaFatura.count(), prisma.travaDeCron.count(), prisma.reguaDaCobranca.count(),
    prisma.subscription.findUnique({ where: { id: sub.id }, select: { formaDeCobranca: true, cartaoToken: true, cartaoUltimos4: true, cartaoValidade: true } }),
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
  const eventoDe = (tipo: string, origem: string) => `INSERT INTO "faturas_plataforma_eventos" ("id","faturaId","tipo","marco","origem") VALUES ('ev-'||gen_random_uuid(), 'prova-f1', ${q(tipo)}, '', ${q(origem)})`
  const regua = (dias: string, susp: string, quem: string, quando = `'2099-04-04'::timestamp + interval '${Math.floor(Math.random() * 1e6)} seconds'`) =>
    `INSERT INTO "regua_da_cobranca" ("id","diasRetry","diaSuspensao","validFrom","criadoPor") VALUES ('rg-'||gen_random_uuid(), ${dias}, ${susp}, ${quando}, ${quem})`

  const casos: Caso[] = [
    // R139 — ESTORNADA entrou na lista; a lista ANTIGA inteira segue passando (alargar nunca barra o que passava)
    { nome: 'LEGÍTIMO: ESTORNADA sem cobrança e sem carimbo de pago', sql: [fat('prova-f1', { status: q('ESTORNADA'), reabertaEm: 'now()' })], espera: 'PASSA' },
    { nome: 'ESTORNADA carregando carimbo de pago', sql: [fat('prova-f1', { ...paga, status: q('ESTORNADA') })], espera: 'chk_faturas_plataforma_paga_carimbada' },
    { nome: 'LEGÍTIMO (lista antiga): EMITIDA com paymentId', sql: [fat('prova-f1', { status: q('EMITIDA'), gatewayPaymentId: q('pay_x') })], espera: 'PASSA' },
    { nome: 'LEGÍTIMO (lista antiga): PAGA carimbada', sql: [fat('prova-f1', paga)], espera: 'PASSA' },
    { nome: 'status ainda inventado', sql: [fat('prova-f1', { status: q('MEIO_PAGA') })], espera: 'chk_faturas_plataforma_listas' },
    // os marcos novos da fita
    { nome: 'LEGÍTIMO: marco ESTORNADA (webhook)', sql: [fat('prova-f1'), evento('ESTORNADA', 'pay_x')], espera: 'PASSA' },
    { nome: 'LEGÍTIMO: PIX_GERADO pelo CLIENTE', sql: [fat('prova-f1'), eventoDe('PIX_GERADO', 'CLIENTE')], espera: 'PASSA' },
    { nome: 'LEGÍTIMO: os 9 marcos novos', sql: [fat('prova-f1'), ...['RECUSA_DEFINITIVA', 'CARTAO_INVALIDO', 'AVISO', 'RETRY_PAUSADO', 'RETRY_RETOMADO', 'COBRAR_AGORA', 'REEMITIDA'].map((x) => evento(x, x))], espera: 'PASSA' },
    { nome: 'marco inventado', sql: [fat('prova-f1'), evento('TALVEZ_PAGOU')], espera: 'chk_faturas_plataforma_eventos_listas' },
    { nome: 'origem inventada', sql: [fat('prova-f1'), eventoDe('AVISO', 'VIZINHO')], espera: 'chk_faturas_plataforma_eventos_listas' },
    // R140 — a régua copiada na fatura
    { nome: 'LEGÍTIMO: régua 1,3,7 · 15 na fatura', sql: [fat('prova-f1', { diasRetry: q('1,3,7'), diaSuspensao: '15' })], espera: 'PASSA' },
    { nome: 'régua com letra', sql: [fat('prova-f1', { diasRetry: q('1,a,7') })], espera: 'chk_faturas_plataforma_regua' },
    { nome: 'suspensão D+0', sql: [fat('prova-f1', { diaSuspensao: '0' })], espera: 'chk_faturas_plataforma_regua' },
    { nome: 'suspensão D+90', sql: [fat('prova-f1', { diaSuspensao: '90' })], espera: 'chk_faturas_plataforma_regua' },
    // R140 — a tabela da régua
    { nome: 'LEGÍTIMO: régua do dono', sql: [regua(q('2,5'), '20', q('g'))], espera: 'PASSA' },
    { nome: 'régua sem dias', sql: [regua(q(''), '20', q('g'))], espera: 'chk_regua_da_cobranca_forma' },
    { nome: 'régua sem quem', sql: [regua(q('1,3,7'), '15', q('   '))], espera: 'chk_regua_da_cobranca_forma' },
    { nome: 'duas réguas no MESMO instante', sql: [regua(q('1,3,7'), '15', q('g'), `'2099-05-05'`), regua(q('2,4'), '15', q('g'), `'2099-05-05'`)], espera: 'UNIQUE' },
    // R134 — o mostrável do cartão
    { nome: 'LEGÍTIMO: ·••• 4921 · 05/2030', sql: [`UPDATE "subscriptions" SET "cartaoUltimos4"='4921', "cartaoValidade"='05/2030' WHERE id=${S}`], espera: 'PASSA' },
    { nome: 'últimos 4 com letra', sql: [`UPDATE "subscriptions" SET "cartaoUltimos4"='49a1' WHERE id=${S}`], espera: 'chk_subscriptions_cartao_mostravel' },
    { nome: '⛔ número COMPLETO no campo dos últimos 4', sql: [`UPDATE "subscriptions" SET "cartaoUltimos4"='4539656048392220' WHERE id=${S}`], espera: 'chk_subscriptions_cartao_mostravel' },
    { nome: 'validade mês 13', sql: [`UPDATE "subscriptions" SET "cartaoValidade"='13/2030' WHERE id=${S}`], espera: 'chk_subscriptions_cartao_mostravel' },
    { nome: 'LEGÍTIMO: validade desconhecida (NULL)', sql: [`UPDATE "subscriptions" SET "cartaoValidade"=NULL, "cartaoUltimos4"=NULL WHERE id=${S}`], espera: 'PASSA' },
  ]
  let ok = 0
  for (const c of casos) ok += (await rodar(c)) ? 1 : 0
  const depois = await foto()
  const intacto = antes === depois
  console.log(`\nVEREDITO: ${ok}/${casos.length} casos certos · estado ${intacto ? 'INTACTO (zero escrita)' : '⛔ MUDOU — investigar'}`)
  process.exitCode = ok === casos.length && intacto ? 0 : 1
}

main().catch(() => { console.error('✗ FALHOU (detalhe omitido: a exceção pode carregar a URI do banco)'); process.exitCode = 1 }).finally(() => prisma.$disconnect())
