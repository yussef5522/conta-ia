/**
 * ⭐⭐ REGRA 13 — A PROVA DOS CHECKs DO SPRINT ADMIN 2 CONTRA POSTGRES REAL (02/12/2026).
 *
 * CHECK não existe no schema Prisma (mora no SQL da migration 20261202180000_admin_salas_socorro) e o
 * SQLite do dev não o tem — então a prova é AQUI, no Postgres. Cada caso roda dentro de uma transação que
 * SEMPRE termina em ROLLBACK: o torto tem que ser recusado PELO NOME da constraint; o LEGÍTIMO tem que
 * passar (invariante que barra o caso legítimo é pior que invariante nenhum — REGRA 7). Zero escrita: a
 * contagem/estado das linhas tocadas é conferida antes e depois.
 *
 * USO (no servidor):  npx tsx scripts/prova-check-admin-2.ts --empresa=<companyId>
 * ⛔ Saída: só veredito por caso. Nenhuma mensagem de exceção é impressa (pode carregar a URI).
 */
import { prisma } from '../lib/db'
import { exigirEmpresaNesteBanco } from '../lib/scripts/prova-banco'

const ROLLBACK = 'rollback-da-prova'

interface Caso { nome: string; sql: string; espera: string | 'PASSA' }

async function rodar(c: Caso): Promise<boolean> {
  let recusadoPor: string | null = null
  try {
    await prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(c.sql)
      throw new Error(ROLLBACK)
    })
  } catch (e) {
    const msg = e instanceof Error ? e.message : ''
    if (msg !== ROLLBACK) recusadoPor = msg.match(/chk_[a-z0-9_]+/)?.[0] ?? 'OUTRO_ERRO'
  }
  const ok = c.espera === 'PASSA' ? recusadoPor === null : recusadoPor === c.espera
  console.log(`${ok ? '✓' : '✗'} ${c.nome} → ${recusadoPor ?? 'aceito (e desfeito)'}${ok ? '' : `  [esperado: ${c.espera}]`}`)
  return ok
}

async function main() {
  const empresaId = process.argv.slice(2).find((a) => a.startsWith('--empresa='))?.split('=')[1]
  if (!empresaId) { console.error('⛔ falta --empresa=<companyId>'); process.exit(1) }
  const nome = await exigirEmpresaNesteBanco(prisma, empresaId) // ⛔ REGRA 8b
  const vinc = await prisma.userCompany.findFirst({ where: { companyId: empresaId }, select: { userId: true } })
  const sub = await prisma.subscription.findFirst({ where: { companyId: empresaId }, select: { id: true } })
  if (!vinc || !sub) { console.error('⛔ a empresa precisa de 1 usuário e 1 assinatura pra prova'); process.exit(1) }
  const q = (s: string) => `'${s.replace(/'/g, "''")}'`
  const U = q(vinc.userId), C = q(empresaId), S = q(sub.id)

  const foto = async () => JSON.stringify(await Promise.all([
    prisma.user.findUnique({ where: { id: vinc.userId }, select: { senhaUsoUnico: true, sessoesValidasDesde: true } }),
    prisma.company.findUnique({ where: { id: empresaId }, select: { suspensaEm: true, suspensaMotivo: true, suspensaPor: true } }),
    prisma.subscription.findUnique({ where: { id: sub.id }, select: { descontoTipo: true, descontoValor: true, descontoAte: true, mesesGratisAte: true } }),
    prisma.sessaoEntrarComo.count(),
  ]))
  const antes = await foto()
  console.log(`⭐ empresa: ${nome} (${empresaId}) — foto antes tirada`)

  const sessao = (extra: string, criada = 'now()') =>
    `INSERT INTO "sessoes_entrar_como" ("id","gerenciadorId","userId","companyId","tokenHash","criadaEm","expiraEm"${extra ? ',"motivoFim"' : ''}) VALUES ('prova-admin2', 'g', ${U}, ${C}, 'prova-hash-' || gen_random_uuid(), ${criada}, now() + interval '30 minutes'${extra})`
  const casos: Caso[] = [
    { nome: 'senha de uso único com estado inventado', sql: `UPDATE "users" SET "senhaUsoUnico"='TALVEZ' WHERE id=${U}`, espera: 'chk_users_senha_uso_unico' },
    { nome: 'LEGÍTIMO: senha PENDENTE', sql: `UPDATE "users" SET "senhaUsoUnico"='PENDENTE' WHERE id=${U}`, espera: 'PASSA' },
    { nome: 'suspensa SEM motivo (NULL)', sql: `UPDATE "companies" SET "suspensaEm"=now(), "suspensaMotivo"=NULL, "suspensaPor"='g' WHERE id=${C}`, espera: 'chk_companies_suspensao_coerente' },
    { nome: 'suspensa com motivo de 2 letras', sql: `UPDATE "companies" SET "suspensaEm"=now(), "suspensaMotivo"='  ab ', "suspensaPor"='g' WHERE id=${C}`, espera: 'chk_companies_suspensao_coerente' },
    { nome: 'suspensa sem QUEM', sql: `UPDATE "companies" SET "suspensaEm"=now(), "suspensaMotivo"='motivo de verdade', "suspensaPor"=NULL WHERE id=${C}`, espera: 'chk_companies_suspensao_coerente' },
    { nome: 'motivo sem suspensão', sql: `UPDATE "companies" SET "suspensaMotivo"='motivo solto' WHERE id=${C}`, espera: 'chk_companies_suspensao_coerente' },
    { nome: 'LEGÍTIMO: suspensão completa', sql: `UPDATE "companies" SET "suspensaEm"=now(), "suspensaMotivo"='pedido do cliente', "suspensaPor"='g' WHERE id=${C}`, espera: 'PASSA' },
    { nome: 'desconto de tipo inventado', sql: `UPDATE "subscriptions" SET "descontoTipo"='BRINDE', "descontoValor"=10 WHERE id=${S}`, espera: 'chk_subscriptions_desconto_tipo' },
    { nome: 'desconto PERCENT de 150%', sql: `UPDATE "subscriptions" SET "descontoTipo"='PERCENT', "descontoValor"=150 WHERE id=${S}`, espera: 'chk_subscriptions_desconto_coerente' },
    { nome: 'desconto com tipo e SEM valor (NULL)', sql: `UPDATE "subscriptions" SET "descontoTipo"='FIXO', "descontoValor"=NULL WHERE id=${S}`, espera: 'chk_subscriptions_desconto_coerente' },
    { nome: 'prazo de desconto sem desconto', sql: `UPDATE "subscriptions" SET "descontoAte"=now() WHERE id=${S}`, espera: 'chk_subscriptions_desconto_coerente' },
    { nome: 'LEGÍTIMO: 20% por 3 meses', sql: `UPDATE "subscriptions" SET "descontoTipo"='PERCENT', "descontoValor"=20, "descontoAte"=now() + interval '3 months' WHERE id=${S}`, espera: 'PASSA' },
    { nome: 'LEGÍTIMO: R$ 50 fixo pra sempre', sql: `UPDATE "subscriptions" SET "descontoTipo"='FIXO', "descontoValor"=50, "descontoAte"=NULL WHERE id=${S}`, espera: 'PASSA' },
    { nome: 'entrar-como com motivo de fim inventado', sql: sessao(`, 'SUMIU'`), espera: 'chk_sessoes_entrar_como_motivo_fim' },
    { nome: 'entrar-como de 31 minutos', sql: sessao('', `now() - interval '1 minute'`), espera: 'chk_sessoes_entrar_como_teto' },
    { nome: 'LEGÍTIMO: entrar-como de 30 min', sql: sessao(''), espera: 'PASSA' },
  ]
  let ok = 0
  for (const c of casos) ok += (await rodar(c)) ? 1 : 0
  const depois = await foto()
  const intacto = antes === depois
  console.log(`\nVEREDITO: ${ok}/${casos.length} casos certos · estado ${intacto ? 'INTACTO (zero escrita)' : '⛔ MUDOU — investigar'}`)
  process.exitCode = ok === casos.length && intacto ? 0 : 1
}

main().catch(() => { console.error('✗ FALHOU (detalhe omitido: a exceção pode carregar a URI do banco)'); process.exitCode = 1 }).finally(() => prisma.$disconnect())
