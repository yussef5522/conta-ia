/**
 * ⭐⭐ REGRA 13 — A PROVA DA TRAVA E DA CHECK DO SPRINT VENDAS 2 CONTRA POSTGRES REAL (12/12/2026).
 * Migration 20261212010000_vendas2_trava_e_taxas. Cada caso roda numa transação que SEMPRE termina em
 * ROLLBACK: o torto tem de ser recusado PELO NOME (índice/CHECK); o LEGÍTIMO tem de passar (REGRA 7).
 * Zero escrita: contagem + md5 da chave da venda_diaria e das taxas conferidos antes/depois.
 *
 * USO (no servidor):  npx tsx scripts/prova-check-vendas-2.ts --empresa=<companyId>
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
    if (msg !== ROLLBACK) {
      recusadoPor = msg.match(/chk_[a-z0-9_]+/)?.[0]
        ?? (/venda_diaria_chave_natural_key|Unique constraint|duplicate key|23505/.test(msg) ? 'UNIQUE' : 'OUTRO_ERRO')
    }
  }
  const ok = c.espera === 'PASSA' ? recusadoPor === null : recusadoPor === c.espera
  console.log(`${ok ? '✓' : '✗'} ${c.nome} → ${recusadoPor ?? 'aceito (e desfeito)'}${ok ? '' : `  [esperado: ${c.espera}]`}`)
  return ok
}

async function main() {
  const empresaId = process.argv.slice(2).find((a) => a.startsWith('--empresa='))?.split('=')[1]
  if (!empresaId) { console.error('⛔ falta --empresa=<companyId>'); process.exit(1) }
  const nome = await exigirEmpresaNesteBanco(prisma, empresaId) // ⛔ REGRA 8b
  const q = (s: string) => `'${s.replace(/'/g, "''")}'`
  const E = q(empresaId)

  const foto = async () => JSON.stringify(await prisma.$queryRawUnsafe(`
    SELECT (SELECT count(*)::int FROM venda_diaria) n,
           (SELECT md5(string_agg("companyId"||origem||"dataCompetencia"::date||"dataCompetenciaFim"::date||meio||tipo||round("valorLiquido"::numeric,2), ',' ORDER BY "companyId",origem,"dataCompetencia","dataCompetenciaFim",meio,tipo,"valorLiquido")) FROM venda_diaria) h,
           (SELECT count(*)::int FROM taxas_do_contrato) t`))
  const antes = await foto()
  console.log(`⭐ empresa: ${nome} (${empresaId}) — foto antes tirada`)

  const venda = (id: string, origem: string, ini: string, fim: string, meio = 'PIX') =>
    `INSERT INTO "venda_diaria" ("id","companyId","dataCompetencia","dataCompetenciaFim","meio","tipo","valorLiquido","origem","status","isBloco","confirmadoPerfil","updatedAt")
     VALUES (${q(id)},${E},'${ini}','${fim}',${q(meio)},'VENDA',1,${q(origem)},'CONFIRMADO',${ini !== fim},false,now())`
  const taxa = (id: string, vig: string, pix: string, deb: string, cred: string) =>
    `INSERT INTO "taxas_do_contrato" ("id","companyId","vigenteDe","pixPct","debitoPct","creditoPct","atualizadoEm") VALUES (${q(id)},${E},'${vig}',${pix},${deb},${cred},now())`
  const CHK = 'chk_taxas_do_contrato_faixa'
  // a data de prova fica no passado distante: não colide com dado real (e tudo é desfeito)
  const D = '2001-01-05', F = '2001-01-07'

  const casos: Caso[] = [
    { nome: 'PDV 2× na MESMA chave inteira → recusado pela trava', sql: [venda('pv-a', 'PDV', D, D), venda('pv-b', 'PDV', D, D)], espera: 'UNIQUE' },
    { nome: 'extrato 2× na MESMA chave inteira → recusado pela trava', sql: [venda('pv-c', 'EXTRATO_INFERIDO', D, F), venda('pv-d', 'EXTRATO_INFERIDO', D, F)], espera: 'UNIQUE' },
    { nome: 'os "6 pares": dia (sex) × bloco (sex→dom), mesmo início → PASSA', sql: [venda('pv-e', 'EXTRATO_INFERIDO', D, D), venda('pv-f', 'EXTRATO_INFERIDO', D, F)], espera: 'PASSA' },
    { nome: 'PDV × extrato no mesmo dia/meio → PASSA (origem é da chave)', sql: [venda('pv-g', 'PDV', D, D), venda('pv-h', 'EXTRATO_INFERIDO', D, D)], espera: 'PASSA' },
    { nome: 'MANUAL 2× no mesmo dia/meio → PASSA (fora da trava)', sql: [venda('pv-i', 'MANUAL', D, D), venda('pv-j', 'MANUAL', D, D)], espera: 'PASSA' },
    { nome: 'meios diferentes no mesmo dia → PASSA', sql: [venda('pv-k', 'PDV', D, D, 'PIX'), venda('pv-l', 'PDV', D, D, 'CARTAO')], espera: 'PASSA' },
    { nome: 'taxas todas NULL (sem cadastro = "— %") → PASSA', sql: [taxa('pt-a', D, 'NULL', 'NULL', 'NULL')], espera: 'PASSA' },
    { nome: 'taxas legítimas 0,99 / 1,5 / 3,2 → PASSA', sql: [taxa('pt-b', D, '0.99', '1.5', '3.2')], espera: 'PASSA' },
    { nome: 'taxa 0 (afirmação do dono) → PASSA', sql: [taxa('pt-c', D, '0', 'NULL', 'NULL')], espera: 'PASSA' },
    { nome: 'pix negativo → recusado', sql: [taxa('pt-d', D, '-0.01', 'NULL', 'NULL')], espera: CHK },
    { nome: 'débito 100 → recusado', sql: [taxa('pt-e', D, 'NULL', '100', 'NULL')], espera: CHK },
    { nome: 'crédito 250 → recusado', sql: [taxa('pt-f', D, 'NULL', 'NULL', '250')], espera: CHK },
    { nome: 'mesma vigência 2× → recusado (unique empresa+vigência)', sql: [taxa('pt-g', D, '1', '1', '1'), taxa('pt-h', D, '2', '2', '2')], espera: 'UNIQUE' },
  ]

  let bons = 0
  for (const c of casos) if (await rodar(c)) bons++
  const depois = await foto()
  const intacto = antes === depois
  console.log(`\n${bons === casos.length && intacto ? '✓' : '✗'} PROVA DA TRAVA + CHECK (Vendas 2): ${bons}/${casos.length} · zero escrita: ${intacto ? 'sim (foto idêntica)' : 'NÃO — a foto mudou'}`)
  await prisma.$disconnect()
}

main().catch(async () => {
  console.log('⛔ a prova falhou (mensagem suprimida — pode carregar a URI)')
  await prisma.$disconnect()
  process.exit(1)
})
