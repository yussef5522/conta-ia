/**
 * ⭐⭐ PROVA DE PROD DO SPRINT VENDAS 2 (R166–R170, lei docs/vendas-referencia-v2.html) — SÓ LEITURA.
 *
 * USO (no servidor):  npx tsx scripts/prova-vendas-2.ts --empresa=<companyId> [--outra=<companyId>]
 *
 * As leituras da tela rodam DENTRO de uma transação `SET TRANSACTION READ ONLY` (qualquer escrita
 * escondida estouraria). Os relatórios (R169) usam o prisma global — só leem (`computeDreResult`).
 * REGRA 8b: a empresa é resolvida por ID e o script ABORTA se ela não existir neste banco.
 * ⛔ Saída: veredito + números. Nenhuma mensagem de exceção é impressa (pode carregar a URI).
 */
import type { PrismaClient } from '@prisma/client'
import { prisma } from '../lib/db'
import { exigirEmpresaNesteBanco } from '../lib/scripts/prova-banco'
import { lerTelaDeVendas } from '../lib/vendas/tela-de-vendas'
import { hojeBrasil } from '../lib/periodo/mes-corrente'
import { resolverRecorte } from '../app/api/empresas/[id]/vendas/route'
import { despesasDoPeriodo } from '../lib/relatorios/relatorio-de-categorias'
import { totalDeDespesasDaDre } from '../lib/relatorios/regua-da-despesa'
import { computeDreResult } from '../app/api/empresas/[id]/dre/route'

const arg = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.split('=')[1]
const brl = (v: number | null | undefined) => (v == null ? '—' : v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }))
const c = (v: number) => Math.round(v * 100)

async function tela(companyId: string, mes: string) {
  const agora = new Date()
  const hoje = hojeBrasil(agora)
  // ⭐ o MESMO recorte da rota da tela (porta única) — nunca uma janela montada à mão
  const r = resolverRecorte(new URLSearchParams({ mes }), agora)
  return prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe('SET TRANSACTION READ ONLY')
    return lerTelaDeVendas(tx as unknown as PrismaClient, companyId, r, hoje, agora)
  }, { timeout: 180_000, maxWait: 20_000 })
}

async function main() {
  const ids = [arg('empresa'), arg('outra')].filter(Boolean) as string[]
  if (!ids.length) { console.log('uso: --empresa=<id> [--outra=<id>]'); process.exit(2) }
  for (const id of ids) {
    const nome = await exigirEmpresaNesteBanco(prisma, id)
    console.log(`\n══ ${nome} (${id.slice(0, 8)}…)`)
    for (const mes of ['2026-11', '2026-12']) {
      const t = await tela(id, mes)
      const diasSoma = t.dias.reduce((a, d) => a + c(d.total ?? 0) + c(d.blocoValor ?? 0), 0)
      const meiosSoma = t.meios.reduce((a, m) => a + c(m.valor), 0)
      const ok = t.vendido != null && diasSoma === c(t.vendido) && meiosSoma === c(t.vendido)
      const melhor = t.dias.find((d) => d.recorde)
      console.log(`  ${mes} · vendido ${brl(t.vendido)} · caiu ${brl(t.caiu)} · PDV ${t.cobertura.comPdv} · extrato~ ${t.cobertura.peloExtrato}`)
      console.log(`     P3 consistência Σdias=${brl(diasSoma / 100)} Σmeios=${brl(meiosSoma / 100)} → ${ok ? 'OK ao centavo' : '⛔ DIVERGE'}`)
      console.log(`     meios: ${t.meios.map((m) => `${m.meio} ${brl(m.valor)} (${m.rotulo})`).join(' · ')}`)
      console.log(`     melhor dia: ${melhor ? `${melhor.dia} ${brl(melhor.noGrafico)} fonte=${melhor.fonte}${melhor.rateioDoBloco != null ? ' ~' : ''}` : '—'} · ticket ${brl(t.ticketDoPeriodo)} · pedidos ${t.pedidosDoPeriodo ?? '—'}`)
      console.log(`     vs anterior: ${brl(t.anterior.vendido)} (${t.anterior.rotulo})`)
      const m = t.margem
      console.log(`     margem: ${m ? `sobrou ~${brl(m.periodo.sobrou)} de ${brl(m.periodo.vendeu)} = ${(m.periodo.pct * 100).toFixed(1)}% · ${m.produtosFora} produtos sem ficha (${m.unidadesFora} un.)` : 'SEM MARGEM (sem estoque/PDV)'}`)
      const tx = t.conferencia.taxasDeHoje
      console.log(`     taxas: ${tx ? `pix ${tx.pixPct ?? '—'} deb ${tx.debitoPct ?? '—'} cred ${tx.creditoPct ?? '—'}` : 'nenhuma cadastrada (— %)'} · lotes ${t.conferencia.lotes.length}: ` +
        ['OK', 'A_MENOS', 'AMBAR'].map((e) => `${e} ${t.conferencia.lotes.filter((l) => l.estado === e).length}`).join(' · '))
      for (const l of t.conferencia.lotes.filter((x) => x.dias.includes(`${mes}-09`) || x.dias.includes(`${mes}-05`)).slice(0, 6)) {
        console.log(`       ${l.ini}→${l.fim} ${l.meio}: vendeu ${brl(l.vendeu)} esperado ${brl(l.esperado)}${l.bruto ? ' (bruto)' : ''} caiu ${brl(l.caiu)} dif ${brl(l.dif)} · ${l.estado}${l.motivo ? ` · ${l.motivo}` : ''}`)
      }
    }
    // R169 — Despesa(nov) na tela === o número da DRE (mesma função; conferido com a rota)
    const periodo = { start: new Date('2026-11-01T00:00:00.000Z'), end: new Date('2026-11-30T23:59:59.999Z') }
    const desp = await despesasDoPeriodo(id, periodo, 'competencia', 10)
    const dre = await computeDreResult(id, { startDate: periodo.start, endDate: periodo.end, regime: 'competence', view: 'realizado', searchRange: periodo, comparison: undefined })
    const daDre = totalDeDespesasDaDre(dre.totals)
    console.log(`  R169 nov · Despesa na tela ${brl(desp.totalAmount)} · DRE ${brl(daDre)} → ${c(desp.totalAmount) === c(daDre) ? 'IGUAL ao centavo' : '⛔ DIVERGE'} · a classificar ${desp.aClassificar.quantidade} itens ${brl(desp.aClassificar.valor)}`)
  }
}

main().then(() => prisma.$disconnect()).catch(async () => {
  console.log('⛔ a prova falhou (mensagem suprimida — pode carregar a URI)')
  await prisma.$disconnect()
  process.exit(1)
})
