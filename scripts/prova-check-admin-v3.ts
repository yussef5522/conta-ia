/**
 * ⭐⭐ REGRA 13 — A PROVA DOS CHECKs DO SPRINT ADMIN v3 (R141, cupons) CONTRA POSTGRES REAL (08/12/2026).
 * Migration 20261208180000_admin_v3_cupons. Cada caso roda numa transação que SEMPRE termina em ROLLBACK:
 * o torto tem de ser recusado PELO NOME (chk_…); o LEGÍTIMO tem de passar (REGRA 7). Mais a FK nova do resgate
 * (ON DELETE SET NULL): apagar o usuário DENTRO da transação deixa o resgate com userId nulo — e desfaz.
 * Zero escrita: contagem das 3 tabelas + os cupons de prod conferidos antes/depois.
 *
 * USO (no servidor):  npx tsx scripts/prova-check-admin-v3.ts --empresa=<companyId>
 * ⛔ Saída: só veredito por caso. Nenhuma mensagem de exceção é impressa (pode carregar a URI).
 */
import { prisma } from '../lib/db'
import { exigirEmpresaNesteBanco } from '../lib/scripts/prova-banco'

const ROLLBACK = 'rollback-da-prova'
interface Caso { nome: string; sql: string[]; espera: string | 'PASSA'; confere?: string }

async function rodar(c: Caso): Promise<boolean> {
  let recusadoPor: string | null = null
  let conferido: string | null = null
  try {
    await prisma.$transaction(async (tx) => {
      for (const s of c.sql) await tx.$executeRawUnsafe(s)
      if (c.confere) conferido = JSON.stringify(await tx.$queryRawUnsafe(c.confere))
      throw new Error(ROLLBACK)
    })
  } catch (e) {
    const msg = e instanceof Error ? e.message : ''
    if (msg !== ROLLBACK) recusadoPor = msg.match(/chk_[a-z0-9_]+/)?.[0] ?? (/Unique constraint|duplicate key|23505/.test(msg) ? 'UNIQUE' : /foreign key|23503/i.test(msg) ? 'FK' : 'OUTRO_ERRO')
  }
  let ok = c.espera === 'PASSA' ? recusadoPor === null : recusadoPor === c.espera
  if (ok && c.confere) ok = conferido === '[{"userId":null}]'
  console.log(`${ok ? '✓' : '✗'} ${c.nome} → ${recusadoPor ?? 'aceito (e desfeito)'}${c.confere ? ` · conferido ${conferido}` : ''}${ok ? '' : `  [esperado: ${c.espera}]`}`)
  return ok
}

async function main() {
  const empresaId = process.argv.slice(2).find((a) => a.startsWith('--empresa='))?.split('=')[1]
  if (!empresaId) { console.error('⛔ falta --empresa=<companyId>'); process.exit(1) }
  const nome = await exigirEmpresaNesteBanco(prisma, empresaId) // ⛔ REGRA 8b
  const sub = await prisma.subscription.findFirst({ where: { companyId: empresaId }, select: { id: true } })
  const umCupom = await prisma.coupon.findFirst({ orderBy: { createdAt: 'asc' }, select: { id: true } })
  if (!sub || !umCupom) { console.error('⛔ a prova precisa de 1 assinatura na empresa e 1 cupom no banco'); process.exit(1) }
  const q = (s: string) => `'${s.replace(/'/g, "''")}'`
  const S = q(sub.id)

  const foto = async () => JSON.stringify(await Promise.all([
    prisma.coupon.count(), prisma.couponRedemption.count(), prisma.subscription.count(), prisma.user.count(),
    prisma.coupon.findMany({ orderBy: { code: 'asc' }, select: { code: true, status: true, currentUses: true, duracao: true, duracaoMeses: true, planoCodigo: true } }),
    prisma.subscription.findUnique({ where: { id: sub.id }, select: { descontoOrigem: true, descontoPlano: true, descontoAncorar: true } }),
  ]))
  const antes = await foto()
  console.log(`⭐ empresa: ${nome} (${empresaId}) — foto antes tirada`)

  const cupom = (code: string, o: Record<string, string> = {}) => {
    const v: Record<string, string> = { id: q(`prova-${code}`), code: q(code), type: q('PERCENTAGE'), value: '20', createdById: q('prova'), updatedAt: 'now()', ...o }
    return `INSERT INTO "coupons" (${Object.keys(v).map((k) => `"${k}"`).join(',')}) VALUES (${Object.values(v).join(',')})`
  }
  const nasub = (o: Record<string, string>) => `UPDATE "subscriptions" SET ${Object.entries(o).map(([k, v]) => `"${k}" = ${v}`).join(', ')} WHERE id = ${S}`
  const CHK_C = 'chk_coupons_duracao_plano'
  const CHK_S = 'chk_subscriptions_beneficio_do_cupom'

  const casos: Caso[] = [
    // cupons — legítimos (o default herda PRA_SEMPRE · todos)
    { nome: 'cupom sem duração declarada → default PRA_SEMPRE, plano NULL (os 2 de prod)', sql: [cupom('PROVAV3A')], espera: 'PASSA' },
    { nome: 'MESES com 3 meses, só plano controle', sql: [cupom('PROVAV3B', { duracao: q('MESES'), duracaoMeses: '3', planoCodigo: q('controle') })], espera: 'PASSA' },
    { nome: 'PRIMEIRO_CICLO sem meses', sql: [cupom('PROVAV3C', { duracao: q('PRIMEIRO_CICLO') })], espera: 'PASSA' },
    // cupons — tortos (REGRA 13: NULL explícito)
    { nome: 'MESES sem meses (NULL) → recusado', sql: [cupom('PROVAV3D', { duracao: q('MESES') })], espera: CHK_C },
    { nome: 'MESES com 0 → recusado', sql: [cupom('PROVAV3E', { duracao: q('MESES'), duracaoMeses: '0' })], espera: CHK_C },
    { nome: 'MESES com 37 → recusado', sql: [cupom('PROVAV3F', { duracao: q('MESES'), duracaoMeses: '37' })], espera: CHK_C },
    { nome: 'PRIMEIRO_CICLO com meses → recusado', sql: [cupom('PROVAV3G', { duracao: q('PRIMEIRO_CICLO'), duracaoMeses: '2' })], espera: CHK_C },
    { nome: 'duração fora da lista → recusado', sql: [cupom('PROVAV3H', { duracao: q('SEMPRE') })], espera: CHK_C },
    { nome: 'plano vazio → recusado', sql: [cupom('PROVAV3I', { planoCodigo: q('') })], espera: CHK_C },
    { nome: 'plano com maiúscula → recusado', sql: [cupom('PROVAV3J', { planoCodigo: q('Controle') })], espera: CHK_C },
    // assinatura — o benefício do cupom
    { nome: 'assinatura com CUPOM:FUNDADOR100 + plano + MESES:12', sql: [nasub({ descontoOrigem: q('CUPOM:FUNDADOR100'), descontoPlano: q('controle'), descontoAncorar: q('MESES:12') })], espera: 'PASSA' },
    { nome: 'âncora PRIMEIRO_CICLO', sql: [nasub({ descontoAncorar: q('PRIMEIRO_CICLO') })], espera: 'PASSA' },
    { nome: 'carimbo fora do formato (minúscula) → recusado', sql: [nasub({ descontoOrigem: q('cupom:fundador100') })], espera: CHK_S },
    { nome: 'carimbo sem CUPOM: → recusado', sql: [nasub({ descontoOrigem: q('FUNDADOR100') })], espera: CHK_S },
    { nome: 'âncora MESES:0 → recusado', sql: [nasub({ descontoAncorar: q('MESES:0') })], espera: CHK_S },
    { nome: 'âncora MESES:37 → recusado', sql: [nasub({ descontoAncorar: q('MESES:37') })], espera: CHK_S },
    { nome: 'âncora fora da lista → recusado', sql: [nasub({ descontoAncorar: q('ANUAL') })], espera: CHK_S },
    { nome: 'plano vazio na assinatura → recusado', sql: [nasub({ descontoPlano: q('') })], espera: CHK_S },
    // R141④ — o resgate sobrevive ao usuário (FK SET NULL)
    {
      nome: 'apagar o usuário → o resgate FICA com userId NULL',
      sql: [
        `INSERT INTO "users" ("id","email","password","name","updatedAt") VALUES ('prova-u-v3','prova-v3@invalid.local','x','prova',now())`,
        `INSERT INTO "coupon_redemptions" ("id","couponId","userId","codeSnapshot","typeSnapshot","valueSnapshot") VALUES ('prova-r-v3',${q(umCupom.id)},'prova-u-v3','PROVA','PERCENTAGE',1)`,
        `DELETE FROM "users" WHERE id = 'prova-u-v3'`,
      ],
      espera: 'PASSA',
      confere: `SELECT "userId" FROM "coupon_redemptions" WHERE id = 'prova-r-v3'`,
    },
    { nome: 'resgate com userId NULL (usuário já removido) é aceito', sql: [`INSERT INTO "coupon_redemptions" ("id","couponId","userId","codeSnapshot","typeSnapshot","valueSnapshot") VALUES ('prova-r2-v3',${q(umCupom.id)},NULL,'PROVA','PERCENTAGE',1)`], espera: 'PASSA' },
  ]

  let bons = 0
  for (const c of casos) if (await rodar(c)) bons++
  const depois = await foto()
  const intacto = antes === depois
  console.log(`\n${bons === casos.length && intacto ? '✓' : '✗'} PROVA DOS CHECKs v3: ${bons}/${casos.length} · zero escrita: ${intacto ? 'sim (foto idêntica)' : 'NÃO — a foto mudou'}`)
  await prisma.$disconnect()
  process.exit(bons === casos.length && intacto ? 0 : 1)
}

main().catch(async () => {
  console.error('⛔ falha inesperada (detalhe omitido)')
  await prisma.$disconnect()
  process.exit(1)
})
