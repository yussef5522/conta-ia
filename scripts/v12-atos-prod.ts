/**
 * ⭐⭐⭐ MESA v12 — OS ATOS DE PROD AUTORIZADOS NOMINALMENTE (dono, 07/12/2026). Lei: docs/conciliacao-referencia-v12.html.
 *
 *   medir          só leitura: os números ANTES/DEPOIS de todos os atos (DRE nov, fluxo nov, vendas nov, �, regras sujas,
 *                  conciliadas e somas por conta)
 *   a [--gravar]   R131 ② — as 37 receitas presas no "aguardando o par" (R$ 2.692,20) voltam pra DRE e pro fluxo
 *   b [--gravar]   R132 ② — a cura do TEXTO com � (só texto: descrição de extrato, nome de conta/contraparte, texto de regra)
 *   c [--gravar]   R131 ③ — as regras por pagador nascidas sujas de prefixo + os pagadores com 2 grafias
 *   e              R132 ④ — re-roda as regras nas pendentes: SÓ LEITURA (o palpite é calculado na leitura; R120 — nunca confirma)
 *
 * ⛔ Sem `--gravar` NADA é escrito (preview). Com `--gravar`: uma transação por ato, e o ato ABORTA se o universo medido
 * não for o autorizado (37 linhas · 2.692,20 · 23 regras · 7 pagadores). REGRA 8b: aborta se a empresa não está neste banco.
 * ⛔ Credencial: o catch NUNCA imprime a mensagem (a exceção do Prisma vaza a URI).
 */
import { PrismaClient, type Prisma } from '@prisma/client'
import { exigirEmpresaNesteBanco } from '../lib/scripts/prova-banco'
import { dadosDeSairDoAguardandoPar, NOTA_AGUARDANDO_PAR } from '../lib/transfers/aguardando-par'
import { curaDoAlfabeto, CARACTERE_DE_DEFEITO } from '../lib/import/alfabeto'
import { counterpartyRulePattern } from '../lib/counterparty/rules'
import { nomeSemOperacao } from '../lib/bank-profiles/historico-canonico'
import { whereFluxoCaixa } from '../lib/fluxo-caixa/motor'
import { lerCaixa } from '../lib/conciliacao/leitura-da-caixa'
import { palpitesDaCaixa } from '../lib/conciliacao/palpites-da-caixa'
import { computeDreResult } from '../app/api/empresas/[id]/dre/route'
import { montarDias } from '../lib/vendas/dia-a-dia'
import { whereCruzaOMes } from '../lib/vendas/janela-mes'

/** ⭐ a DRE de novembro pela MESMA função da tela de relatórios (a do teste-ouro da v11) — todos os totais */
async function totaisDaDre(companyId: string): Promise<Record<string, number>> {
  const r = await computeDreResult(companyId, { startDate: NOV.de, endDate: NOV.ate, regime: 'cash', view: 'realizado', searchRange: { start: NOV.de, end: NOV.ate }, comparison: { type: 'none' } as never })
  return Object.fromEntries(Object.entries(r.totals as unknown as Record<string, unknown>).filter(([, v]) => typeof v === 'number').map(([k, v]) => [k, r2(v as number)]))
}

const PROFIT = 'cms9letnk00yatao082iw7lrb'
const CACULA = 'cmq17yapb00gnrndlh33sctbo'
const NOV = { de: new Date('2026-11-01T00:00:00.000Z'), ate: new Date('2026-11-30T23:59:59.999Z') }
const ESPERADO_A = { linhas: 37, valor: 2692.2 }
const ESPERADO_C = { regras: 23, pagadores: 7 }
const RE_PREFIXO = /^(PIX RECEBIDO|PIX ENVIADO|PIX DEVOLVIDO|TED RECEBIDA|TED ENVIADA|DOC RECEBIDO|DOC ENVIADO|TRANSFERENCIA RECEBIDA|TRANSFERENCIA ENVIADA)\s*[-–—:]/i
const r2 = (n: number) => Math.round(n * 100) / 100
const brl = (n: number) => n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

const db = new PrismaClient()
const modo = process.argv[2] ?? 'medir'
const gravar = process.argv.includes('--gravar')
const quem = { userName: 'sprint v12 (ato autorizado 07/12)', userEmail: 'sistema@contaia.com.br' }

/** a DRE de novembro pelo filtro da rota /dre (realizado, competência; pendingTransfer=false é o que tira as 37) */
async function dreNov(companyId: string): Promise<Map<string, { n: number; v: number }>> {
  const rows = await db.transaction.findMany({
    where: {
      bankAccount: { companyId }, type: { not: 'TRANSFER' }, isCardPayment: false, pendingTransfer: false,
      loanInstallmentPaid: { is: null }, loanInstallmentPayments: { none: {} }, loanDisbursement: { is: null }, lifecycle: 'EFFECTED',
      OR: [{ competenceDate: { gte: NOV.de, lte: NOV.ate } }, { competenceDate: null, date: { gte: NOV.de, lte: NOV.ate } }],
    },
    select: { amount: true, type: true, category: { select: { dreGroup: true } } },
  })
  const m = new Map<string, { n: number; v: number }>()
  for (const t of rows) {
    const g = t.category?.dreGroup ?? '(sem categoria)'
    const x = m.get(g) ?? { n: 0, v: 0 }
    x.n++; x.v = r2(x.v + (t.type === 'CREDIT' ? Math.abs(t.amount) : -Math.abs(t.amount)))
    m.set(g, x)
  }
  return m
}

async function fluxoNov(companyId: string) {
  const where = await whereFluxoCaixa(companyId, NOV, db)
  const rows = await db.transaction.findMany({ where, select: { amount: true, type: true } })
  const e = r2(rows.filter((t) => t.type === 'CREDIT').reduce((a, t) => a + Math.abs(t.amount), 0))
  const s = r2(rows.filter((t) => t.type === 'DEBIT').reduce((a, t) => a + Math.abs(t.amount), 0))
  return { linhas: rows.length, entradas: e, saidas: s }
}

/** a régua do P-9: conciliadas e soma por conta — TEM que ser igual antes e depois de uma cura só de texto */
async function contabilidade(companyId: string) {
  const g = await db.transaction.groupBy({ by: ['bankAccountId', 'status'], where: { bankAccount: { companyId } }, _count: { _all: true }, _sum: { amount: true } })
  return g.map((x) => `${x.bankAccountId}|${x.status}|${x._count._all}|${r2(x._sum.amount ?? 0)}`).sort().join('\n')
}

async function presasDoA() {
  return db.transaction.findMany({
    where: { bankAccount: { companyId: PROFIT }, type: 'CREDIT', pendingTransfer: true, notes: NOTA_AGUARDANDO_PAR, category: { dreGroup: 'RECEITA_BRUTA' } },
    select: { id: true, amount: true, notes: true, date: true },
  })
}

async function textosComDefeito() {
  const like = `%${CARACTERE_DE_DEFEITO}%`
  const [desc, cp, contas, regras] = await Promise.all([
    db.transaction.findMany({ where: { description: { contains: CARACTERE_DE_DEFEITO } }, select: { id: true, description: true } }),
    db.transaction.findMany({ where: { counterpartyName: { contains: CARACTERE_DE_DEFEITO } }, select: { id: true, counterpartyName: true } }),
    db.bankAccount.findMany({ where: { name: { contains: CARACTERE_DE_DEFEITO } }, select: { id: true, name: true } }),
    db.aiLearningRule.findMany({ where: { padrao: { contains: CARACTERE_DE_DEFEITO } }, select: { id: true, padrao: true } }),
  ])
  void like
  return { desc, cp, contas, regras }
}

async function regrasSujas() {
  const rs = await db.aiLearningRule.findMany({ where: { companyId: PROFIT, tipoMatch: 'CONTRAPARTE' }, select: { id: true, padrao: true, categoryId: true, vezesAplicada: true } })
  return { todas: rs, sujas: rs.filter((r) => RE_PREFIXO.test(r.padrao)) }
}

/** os pagadores da Profit com DUAS grafias (uma com prefixo de operação, outra limpa) */
async function duasGrafias() {
  const ls = await db.transaction.findMany({ where: { bankAccount: { companyId: PROFIT }, counterpartyName: { not: null } }, select: { id: true, counterpartyName: true } })
  const limpo = (n: string) => n.trim().toUpperCase()
  const comPrefixo = new Map<string, string[]>()
  const semPrefixo = new Set<string>()
  for (const l of ls) {
    const n = l.counterpartyName!
    if (RE_PREFIXO.test(n)) { const k = limpo(nomeSemOperacao(n)); comPrefixo.set(k, [...(comPrefixo.get(k) ?? []), l.id]) }
    else semPrefixo.add(limpo(n))
  }
  const pagadores = [...comPrefixo.keys()].filter((k) => semPrefixo.has(k))
  return { pagadores, linhas: pagadores.flatMap((k) => comPrefixo.get(k)!) }
}

async function medir() {
  await exigirEmpresaNesteBanco(db, PROFIT)
  await exigirEmpresaNesteBanco(db, CACULA)
  const p = await presasDoA()
  console.log(`[a] presas: ${p.length} linhas · R$ ${brl(r2(p.reduce((a, t) => a + Math.abs(t.amount), 0)))}`)
  const d = await dreNov(PROFIT)
  console.log(`[dre nov profit · grupos] ${[...d].sort().map(([g, x]) => `${g}=${brl(x.v)}(${x.n})`).join(' · ')}`)
  const tot = await totaisDaDre(PROFIT)
  console.log(`[dre nov profit · computeDreResult] receitaBruta ${brl(tot.receitaBruta ?? 0)} · receitaLiquida ${brl(tot.receitaLiquida ?? 0)}`)
  const f = await fluxoNov(PROFIT)
  console.log(`[fluxo nov profit] ${f.linhas} linhas · entradas ${brl(f.entradas)} · saídas ${brl(f.saidas)}`)
  // ⭐ a tela de Vendas: VendaDiaria que CRUZA o mês, distribuída pela MESMA montarDias da rota /vendas (sem PDV na Profit)
  const vs = await db.vendaDiaria.findMany({ where: { companyId: PROFIT, ...whereCruzaOMes(new Date('2026-11-01T00:00:00Z'), new Date('2026-12-01T00:00:00Z')) }, select: { dataCompetencia: true, dataCompetenciaFim: true, meio: true, valorLiquido: true } })
  const prim = await db.regraRecebimento.findFirst({ where: { companyId: PROFIT }, orderBy: { vigenteDe: 'asc' }, select: { vigenteDe: true } })
  const dias = montarDias({ de: '2026-11-01', ate: '2026-11-30', pdv: new Map(), extrato: vs.map((v) => ({ dia: v.dataCompetencia.toISOString().slice(0, 10), fim: v.dataCompetenciaFim.toISOString().slice(0, 10), total: v.valorLiquido, meio: v.meio })), hoje: '2026-12-07', moduleInicio: prim ? prim.vigenteDe.toISOString().slice(0, 10) : null })
  console.log(`[vendas nov profit · montarDias da tela] ${vs.length} registros · R$ ${brl(r2(dias.reduce((a, d) => a + (d.total ?? 0), 0)))}`)
  const t = await textosComDefeito()
  console.log(`[b] com �: descrição ${t.desc.length} · contraparte ${t.cp.length} · conta ${t.contas.length} · regra ${t.regras.length}`)
  const rs = await regrasSujas()
  const g = await duasGrafias()
  console.log(`[c] regras por pagador sujas: ${rs.sujas.length} de ${rs.todas.length} · pagadores com 2 grafias: ${g.pagadores.length} (${g.linhas.length} linhas com prefixo)`)
  for (const c of [PROFIT, CACULA]) {
    const conc = await db.transaction.count({ where: { bankAccount: { companyId: c }, status: 'RECONCILED' } })
    console.log(`[conciliadas] ${c === PROFIT ? 'profit' : 'caçula'}: ${conc}`)
  }
}

async function atoA() {
  await exigirEmpresaNesteBanco(db, PROFIT)
  const p = await presasDoA()
  const soma = r2(p.reduce((a, t) => a + Math.abs(t.amount), 0))
  console.log(`[a] universo: ${p.length} linhas · R$ ${brl(soma)} (autorizado: ${ESPERADO_A.linhas} · R$ ${brl(ESPERADO_A.valor)})`)
  if (p.length !== ESPERADO_A.linhas || Math.abs(soma - ESPERADO_A.valor) > 0.005) throw new Error('UNIVERSO_DIFERENTE_DO_AUTORIZADO')
  const antesDre = await dreNov(PROFIT); const antesFluxo = await fluxoNov(PROFIT); const antesTot = await totaisDaDre(PROFIT)
  console.log(`[a] DRE nov (computeDreResult): receitaBruta ${brl(antesTot.receitaBruta ?? 0)} · receitaLiquida ${brl(antesTot.receitaLiquida ?? 0)}`)
  if (!gravar) { console.log('[a] PREVIEW — nada gravado (use --gravar)'); return }
  await db.$transaction(async (tx) => {
    for (const t of p) {
      await tx.transaction.update({ where: { id: t.id }, data: dadosDeSairDoAguardandoPar(t.notes) })
      await tx.auditLog.create({ data: { companyId: PROFIT, ...quem, action: 'UPDATE', entityType: 'Transaction', entityId: t.id, metadata: JSON.stringify({ ato: 'v12-a', lei: 'R131 ②', de: { pendingTransfer: true, notes: t.notes }, para: { pendingTransfer: false } }) } })
    }
  })
  const depoisDre = await dreNov(PROFIT); const depoisFluxo = await fluxoNov(PROFIT); const depoisTot = await totaisDaDre(PROFIT)
  const deltas = Object.keys({ ...antesTot, ...depoisTot }).map((k) => [k, r2((depoisTot[k] ?? 0) - (antesTot[k] ?? 0))] as const).filter(([, d]) => d !== 0)
  console.log(`[a] DRE nov (computeDreResult) — totais que mudaram: ${deltas.map(([k, d]) => `${k} ${d > 0 ? '+' : ''}${brl(d)}`).join(' · ') || 'nenhum'}`)
  console.log(`[a] receitaBruta nov: ${brl(antesTot.receitaBruta ?? 0)} → ${brl(depoisTot.receitaBruta ?? 0)}`)
  const grupos = new Set([...antesDre.keys(), ...depoisDre.keys()])
  const mudou = [...grupos].map((g) => [g, r2((depoisDre.get(g)?.v ?? 0) - (antesDre.get(g)?.v ?? 0))] as const).filter(([, d]) => d !== 0)
  console.log(`[a] DRE nov — o que mudou: ${mudou.map(([g, d]) => `${g} ${d > 0 ? '+' : ''}${brl(d)}`).join(' · ') || 'nada'}`)
  console.log(`[a] RECEITA_BRUTA nov: ${brl(antesDre.get('RECEITA_BRUTA')?.v ?? 0)} → ${brl(depoisDre.get('RECEITA_BRUTA')?.v ?? 0)}`)
  console.log(`[a] fluxo nov entradas: ${brl(antesFluxo.entradas)} → ${brl(depoisFluxo.entradas)} (Δ ${brl(r2(depoisFluxo.entradas - antesFluxo.entradas))}) · saídas ${brl(antesFluxo.saidas)} → ${brl(depoisFluxo.saidas)}`)
  const ok = mudou.length === 1 && mudou[0][0] === 'RECEITA_BRUTA' && Math.abs(mudou[0][1] - ESPERADO_A.valor) < 0.005
    && Math.abs(r2((depoisTot.receitaBruta ?? 0) - (antesTot.receitaBruta ?? 0)) - ESPERADO_A.valor) < 0.005
    && deltas.every(([, d]) => Math.abs(d - ESPERADO_A.valor) < 0.005)
  console.log(`[a] TESTE-OURO: ${ok ? 'OK — a DRE de novembro subiu EXATOS R$ 2.692,20 e nada mais' : 'FALHOU'}`)
}

async function atoB() {
  for (const c of [PROFIT, CACULA]) await exigirEmpresaNesteBanco(db, c)
  const t = await textosComDefeito()
  type Cura = { onde: string; id: string; de: string; para: string; resolvido: boolean }
  const curas: Cura[] = [
    ...t.desc.map((x) => ({ onde: 'transaction.description', id: x.id, de: x.description, ...(() => { const r = curaDoAlfabeto(x.description); return { para: r.curado, resolvido: r.resolvido } })() })),
    ...t.cp.map((x) => ({ onde: 'transaction.counterpartyName', id: x.id, de: x.counterpartyName!, ...(() => { const r = curaDoAlfabeto(x.counterpartyName!); return { para: r.curado, resolvido: r.resolvido } })() })),
    ...t.contas.map((x) => ({ onde: 'bankAccount.name', id: x.id, de: x.name, ...(() => { const r = curaDoAlfabeto(x.name); return { para: r.curado, resolvido: r.resolvido } })() })),
    ...t.regras.map((x) => ({ onde: 'aiLearningRule.padrao', id: x.id, de: x.padrao, ...(() => { const r = curaDoAlfabeto(x.padrao); return { para: r.curado, resolvido: r.resolvido } })() })),
  ]
  for (const c of curas) console.log(`[b] ${c.onde} ${c.id}: "${c.de}" → ${c.resolvido ? `"${c.para}"` : 'NÃO RESOLVIDO (fica listado, nunca chutado)'}`)
  const antes = await Promise.all([PROFIT, CACULA].map(contabilidade))
  if (!gravar) { console.log(`[b] PREVIEW — ${curas.filter((c) => c.resolvido).length} curáveis · ${curas.filter((c) => !c.resolvido).length} não resolvidas · nada gravado (use --gravar)`); return }
  await db.$transaction(async (tx) => {
    for (const c of curas.filter((x) => x.resolvido)) {
      if (c.onde === 'transaction.description') await tx.transaction.update({ where: { id: c.id }, data: { description: c.para } })
      else if (c.onde === 'transaction.counterpartyName') await tx.transaction.update({ where: { id: c.id }, data: { counterpartyName: c.para } })
      else if (c.onde === 'bankAccount.name') await tx.bankAccount.update({ where: { id: c.id }, data: { name: c.para } })
      else await tx.aiLearningRule.update({ where: { id: c.id }, data: { padrao: c.para } })
      const companyId = c.onde.startsWith('transaction')
        ? (await tx.transaction.findUnique({ where: { id: c.id }, select: { bankAccount: { select: { companyId: true } } } }))?.bankAccount?.companyId
        : c.onde === 'bankAccount.name' ? (await tx.bankAccount.findUnique({ where: { id: c.id }, select: { companyId: true } }))?.companyId
          : (await tx.aiLearningRule.findUnique({ where: { id: c.id }, select: { companyId: true } }))?.companyId
      if (companyId) await tx.auditLog.create({ data: { companyId, ...quem, action: 'UPDATE', entityType: c.onde.split('.')[0], entityId: c.id, metadata: JSON.stringify({ ato: 'v12-b', lei: 'R132 ②', campo: c.onde, de: c.de, para: c.para }) } })
    }
  })
  const depois = await Promise.all([PROFIT, CACULA].map(contabilidade))
  console.log(`[b] PROVA conciliadas e somas por conta ANTES = DEPOIS ao centavo: ${antes.join('#') === depois.join('#') ? 'OK' : 'FALHOU'}`)
  const resto = await textosComDefeito()
  console.log(`[b] com � depois: descrição ${resto.desc.length} · contraparte ${resto.cp.length} · conta ${resto.contas.length} · regra ${resto.regras.length}`)
}

async function atoC() {
  await exigirEmpresaNesteBanco(db, PROFIT)
  const { todas, sujas } = await regrasSujas()
  const g = await duasGrafias()
  console.log(`[c] universo: ${sujas.length} regras sujas · ${g.pagadores.length} pagadores com 2 grafias (autorizado: ${ESPERADO_C.regras} · ${ESPERADO_C.pagadores})`)
  if (sujas.length !== ESPERADO_C.regras || g.pagadores.length !== ESPERADO_C.pagadores) throw new Error('UNIVERSO_DIFERENTE_DO_AUTORIZADO')
  type Plano = { id: string; de: string; para: string; acao: 'RENOMEIA' | 'FUNDE' | 'CONFLITO'; com?: string }
  const plano: Plano[] = sujas.map((r) => {
    const para = counterpartyRulePattern(r.padrao)
    const ja = todas.find((x) => x.id !== r.id && x.padrao === para)
    if (!ja) return { id: r.id, de: r.padrao, para, acao: 'RENOMEIA' }
    return ja.categoryId === r.categoryId ? { id: r.id, de: r.padrao, para, acao: 'FUNDE', com: ja.id } : { id: r.id, de: r.padrao, para, acao: 'CONFLITO', com: ja.id }
  })
  const ini = (s: string) => s.replace(/([A-Za-zÀ-ú])[A-Za-zÀ-ú]+/g, '$1.') // LGPD: iniciais no log
  for (const p of plano) console.log(`[c] regra ${p.id}: "${ini(p.de)}" → "${ini(p.para)}" · ${p.acao}${p.com ? ` (com ${p.com})` : ''}`)
  console.log(`[c] grafias: ${g.linhas.length} linhas de ${g.pagadores.length} pagadores ganham o nome sem a operação`)
  if (!gravar) { console.log('[c] PREVIEW — nada gravado (use --gravar)'); return }
  await db.$transaction(async (tx) => {
    for (const p of plano) {
      if (p.acao === 'RENOMEIA') await tx.aiLearningRule.update({ where: { id: p.id }, data: { padrao: p.para } })
      else if (p.acao === 'FUNDE') {
        const suja = sujas.find((x) => x.id === p.id)!
        await tx.aiLearningRule.update({ where: { id: p.com! }, data: { vezesAplicada: { increment: suja.vezesAplicada ?? 0 } } })
        await tx.transaction.updateMany({ where: { classifiedByRuleId: p.id }, data: { classifiedByRuleId: p.com! } })
        await tx.aiLearningRule.delete({ where: { id: p.id } })
      }
      if (p.acao !== 'CONFLITO') await tx.auditLog.create({ data: { companyId: PROFIT, ...quem, action: 'UPDATE', entityType: 'AiLearningRule', entityId: p.id, metadata: JSON.stringify({ ato: 'v12-c', lei: 'R131 ③', acao: p.acao, com: p.com ?? null }) } })
    }
    for (const id of g.linhas) {
      const t = await tx.transaction.findUnique({ where: { id }, select: { counterpartyName: true } })
      if (!t?.counterpartyName) continue
      await tx.transaction.update({ where: { id }, data: { counterpartyName: nomeSemOperacao(t.counterpartyName) } })
    }
    await tx.auditLog.create({ data: { companyId: PROFIT, ...quem, action: 'UPDATE', entityType: 'Transaction', entityId: 'v12-c-grafias', metadata: JSON.stringify({ ato: 'v12-c', lei: 'R131 ③', linhas: g.linhas.length, pagadores: g.pagadores.length }) } })
  })
  const depois = await regrasSujas(); const g2 = await duasGrafias()
  console.log(`[c] depois: regras sujas ${depois.sujas.length} · pagadores com 2 grafias ${g2.pagadores.length} · conflitos não tocados ${plano.filter((p) => p.acao === 'CONFLITO').length}`)
}

/** R132 ④ — só leitura: a regra re-roda na leitura da caixa; as 2 entradas da Conta Única do print têm que chegar armadas */
async function atoE() {
  await exigirEmpresaNesteBanco(db, CACULA)
  const { rows } = await lerCaixa(CACULA, db)
  const alvo = rows.filter((r) => /GARANTIA/i.test(r.description ?? '') && r.type === 'CREDIT')
  const ps = await palpitesDaCaixa(CACULA, alvo, db)
  for (const r of alvo) {
    const p = ps.get(r.id)
    console.log(`[e] ${r.date.toISOString().slice(0, 10)} +${brl(r.amount)} "${r.description}" → ${p ? `${p.titulo} · ${p.familia} · ${p.confianca}` : 'SEM PALPITE'}`)
  }
}

const atos: Record<string, () => Promise<void>> = { medir, a: atoA, b: atoB, c: atoC, e: atoE }
;(async () => {
  try {
    if (!atos[modo]) throw new Error('MODO_INVALIDO')
    await atos[modo]()
  } catch (e) {
    // ⛔ nunca a mensagem crua (a do Prisma carrega a URI com a senha) — só o código/nome
    const x = e as { code?: string; message?: string; name?: string }
    const seguro = ['UNIVERSO_DIFERENTE_DO_AUTORIZADO', 'MODO_INVALIDO'].includes(x.message ?? '') ? x.message : (x.code ?? x.name ?? 'erro')
    console.error(`[v12] ABORTOU: ${seguro}`)
    process.exitCode = 1
  } finally {
    await db.$disconnect()
  }
})()
void (null as unknown as Prisma.TransactionClient)
