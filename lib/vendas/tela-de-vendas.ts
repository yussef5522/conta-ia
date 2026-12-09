/**
 * ⭐⭐⭐ R143 — A TELA VIVA, montada de UMA função (lei `docs/vendas-referencia-v1.html`).
 *
 * Cada órgão lê a sua porta — e nenhuma é reescrita aqui:
 *   vendido/dias/cartões/meios/dia típico → `lerDiasDeVenda` (a dona única, R142)
 *   caiu no banco                        → `caiuNoBanco` (a régua do FLUXO)
 *   recebido / a caminho                 → `montarFaixa` sobre as linhas do EXTRATO
 *   hoje ao vivo / por hora              → `montarAoVivo` (a MESMA régua do ao-vivo da Suit, P-6)
 *   top produtos                         → `stock_venda_linha` (o PDV — só leitura)
 *   perfil                               → `regra_recebimento` (R145)
 * A PONTE do balcão ao banco (PDV → taxas → VENDA → prazo → BANCO) fecha ao centavo POR
 * CONSTRUÇÃO: cada degrau é a diferença dos seus vizinhos medidos.
 */
import type { PrismaClient } from '@prisma/client'
import { lerDiasDeVenda, caiuNoBanco, type LinhaDaDona } from './leitura-das-vendas'
import { montarCartoes, diaTipico, diaTipicoDaSemana, segundaDaSemana, composicaoDoVendido, vendidoDoPeriodo, type DiaDeVenda } from './dia-a-dia'
import { montarFaixa } from './recebido'
import { mesVizinho, janelaDoMes } from '@/lib/periodo/mes-corrente'
import { montarAoVivo } from '@/lib/suit/ao-vivo'
import { totaisDoPdvPorDia } from '@/lib/stock/vendas/total-do-pdv'
import { ORIGEM_EXTRATO, ORIGEM_MANUAL } from './venda-do-pdv'
import { rotuloDoMeio } from './meio'
import { montarRecibo } from './recibo-do-banco'

const DIA_MS = 86_400_000
const dia = (d: Date) => d.toISOString().slice(0, 10)
const dt = (s: string) => new Date(`${s}T00:00:00.000Z`)
const mais = (s: string, n: number) => dia(new Date(dt(s).getTime() + n * DIA_MS))
const round2 = (n: number) => Math.round((n + 1e-9) * 100) / 100

export interface Recorte { de: string; ate: string; mes: string | null; ehMesInteiro: boolean }

/** o período ANTERIOR comparável (Shopify): mês corrente × os MESMOS dias do mês anterior */
export function periodoAnterior(r: Recorte, hoje: string): { de: string; ate: string; rotulo: string } {
  if (r.mes && r.ehMesInteiro) {
    const prev = mesVizinho(r.mes, -1)
    const j = janelaDoMes(prev)
    const de = dia(j.de)
    const ultimo = dia(new Date(j.ate.getTime() - DIA_MS))
    const emCurso = hoje >= r.de && hoje <= r.ate
    if (!emCurso) return { de, ate: ultimo, rotulo: 'mês anterior' }
    const ate = mais(de, Number(hoje.slice(8, 10)) - 1)
    return { de, ate: ate > ultimo ? ultimo : ate, rotulo: 'mesmos dias do mês anterior' }
  }
  const n = Math.round((dt(r.ate).getTime() - dt(r.de).getTime()) / DIA_MS) + 1
  if (n === 1) return { de: mais(r.de, -7), ate: mais(r.de, -7), rotulo: 'mesmo dia da semana passada' }
  if (n <= 7 && r.de === segundaDaSemana(r.de)) return { de: mais(r.de, -7), ate: mais(r.ate, -7), rotulo: 'semana passada' }
  return { de: mais(r.de, -n), ate: mais(r.de, -1), rotulo: 'período anterior' }
}

const variacao = (atual: number | null, antes: number | null): number | null =>
  atual == null || antes == null || antes === 0 ? null : (atual - antes) / antes

export interface DegrauDaPonte { qual: 'pdv' | 'taxas' | 'venda' | 'deAntes' | 'praDepois' | 'outros' | 'banco'; rotulo: string; valor: number; total: boolean }

export interface ConferenciaDoDia {
  dia: string
  pdv: number
  banco: number | null
  selo: 'BATE' | 'DIFERE' | 'AGUARDANDO' | 'NO_BLOCO'
  difPct: number | null
  caiuEm: { conta: string; dia: string }[]
}

export async function lerTelaDeVendas(db: PrismaClient, companyId: string, r: Recorte, hoje: string, agora: Date) {
  const segAtual = segundaDaSemana(hoje)
  const segPassada = mais(segAtual, -7)
  const ant = periodoAnterior(r, hoje)

  const [leitura, semPassada, caiu, caiuAnt, leituraAnt, regras, contas, ultimaLinha, temPdvDb, temSuit] = await Promise.all([
    lerDiasDeVenda(db, companyId, r.de, r.ate, hoje),
    lerDiasDeVenda(db, companyId, segPassada, mais(segAtual, -1), hoje),
    caiuNoBanco(db, companyId, r.de, r.ate),
    caiuNoBanco(db, companyId, ant.de, ant.ate),
    lerDiasDeVenda(db, companyId, ant.de, ant.ate, hoje),
    db.regraRecebimento.findMany({ where: { companyId }, orderBy: [{ vigenteDe: 'asc' }, { meio: 'asc' }] }),
    db.bankAccount.findMany({ where: { companyId }, select: { id: true, name: true, isActive: true } }),
    db.transaction.findFirst({
      where: { bankAccount: { companyId }, bankAccountId: { in: (await db.regraRecebimento.findMany({ where: { companyId }, select: { bankAccountId: true } })).map((x) => x.bankAccountId) } },
      orderBy: { date: 'desc' }, select: { date: true },
    }),
    db.stockVendaImport.count({ where: { companyId } }),
    db.suitPedido.count({ where: { companyId } }),
  ])
  const nomeConta = new Map(contas.map((c) => [c.id, c.name]))
  const dias = leitura.dias

  const cartoes = montarCartoes({ dias, hoje, ehMesInteiro: r.ehMesInteiro, diasSemanaPassada: semPassada.dias })
  const vendido = cartoes.find((c) => c.qual === 'periodo')?.valor ?? null
  const vendidoAnt = vendidoDoPeriodo(leituraAnt.dias)
  const extratoAte = ultimaLinha ? dia(ultimaLinha.date) : null

  const faixa = montarFaixa({ vendido, linhas: leitura.linhasDoExtrato, de: r.de, ate: r.ate, extratoAte })

  // ── a ponte (no clique do "caiu no banco") ──────────────────────────────────────
  const pdvStock = await totaisDoPdvPorDia(companyId, dt(r.de), new Date(dt(r.ate).getTime() + DIA_MS), db)
  const pdvTotal = pdvStock.size ? round2([...pdvStock.values()].reduce((s, p) => s + p.vendeu, 0)) : null
  const { deAntes, praDepois } = await prazosDaPonte(db, companyId, r)
  const ponte: DegrauDaPonte[] = []
  if (vendido != null) {
    if (pdvTotal != null) {
      ponte.push({ qual: 'pdv', rotulo: 'PDV', valor: pdvTotal, total: true })
      ponte.push({ qual: 'taxas', rotulo: 'taxas', valor: round2(vendido - pdvTotal), total: false })
    }
    ponte.push({ qual: 'venda', rotulo: 'venda', valor: vendido, total: true })
    const prazo = round2(caiu.total - vendido)
    ponte.push({ qual: 'deAntes', rotulo: 'de antes', valor: deAntes, total: false })
    ponte.push({ qual: 'praDepois', rotulo: 'pra depois', valor: round2(-praDepois), total: false })
    const outros = round2(prazo - deAntes + praDepois)
    if (Math.abs(outros) >= 0.005) ponte.push({ qual: 'outros', rotulo: 'outros', valor: outros, total: false })
    ponte.push({ qual: 'banco', rotulo: 'banco', valor: caiu.total, total: true })
  }

  // ── banco × PDV, dia a dia ─────────────────────────────────────────────────────
  const conferencia = await conferirBancoXPdv(db, companyId, dias, pdvStock, leitura.linhasDoExtrato, nomeConta)

  // ── top produtos (o PDV) ───────────────────────────────────────────────────────
  const grupos = await db.stockVendaLinha.groupBy({
    by: ['nomeSuitable'],
    where: { companyId, data: { gte: dt(r.de), lt: new Date(dt(r.ate).getTime() + DIA_MS) } },
    _sum: { valorTotal: true, quantidade: true },
  })
  const topProdutos = grupos
    .map((g) => ({ nome: g.nomeSuitable, valor: round2(g._sum.valorTotal ?? 0), unidades: g._sum.quantidade ?? 0 }))
    .sort((a, b) => b.valor - a.valor)
  const pedidosDoPeriodo = temSuit
    ? await db.suitPedido.count({ where: { companyId, dia: { gte: r.de, lte: r.ate }, sumidoEm: null, status: { notIn: ['abandoned', 'cancelled'] } } })
    : null

  // ── hoje ao vivo (Suit) / hoje pelo extrato (sem PDV) ──────────────────────────
  let aoVivo: null | {
    fonte: 'SUIT'; agora: string; dia: string; vendido: number; pedidos: number; ticket: number | null
    mesmoDiaPassado: { dia: string; valor: number; pct: number | null } | null
    porHora: { hora: string; valor: number | null; atual: boolean }[]; pico: { hora: string; valor: number } | null; fechado: boolean
  } | { fonte: 'EXTRATO'; dia: string; vendido: number; mesmoDiaPassado: { dia: string; valor: number; pct: number | null } } = null
  if (temSuit) {
    const v = await montarAoVivo(db, companyId, agora, { atualizado: null, guarda: new Map() })
    const porHora = v.curva.map((c) => ({ hora: c.hora, valor: c.hojeCent == null ? null : c.hojeCent / 100, atual: c.atual }))
    const pico = porHora.reduce<{ hora: string; valor: number } | null>((a, h) => (h.valor != null && (a == null || h.valor > a.valor) ? { hora: h.hora, valor: h.valor } : a), null)
    aoVivo = {
      fonte: 'SUIT', agora: v.agora, dia: v.dia, vendido: v.vendidoCent / 100, pedidos: v.pedidos,
      ticket: v.ticketCent == null ? null : v.ticketCent / 100,
      mesmoDiaPassado: v.mesmoDiaPassado ? { dia: v.mesmoDiaPassado.dia, valor: v.mesmoDiaPassado.cent / 100, pct: v.mesmoDiaPassado.pct } : null,
      porHora, pico: pico && pico.valor > 0 ? pico : null, fechado: !!v.fechado,
    }
  } else {
    const [h, h7] = await Promise.all([caiuNoBanco(db, companyId, hoje, hoje), caiuNoBanco(db, companyId, mais(hoje, -7), mais(hoje, -7))])
    aoVivo = { fonte: 'EXTRATO', dia: hoje, vendido: h.total, mesmoDiaPassado: { dia: mais(hoje, -7), valor: h7.total, pct: variacao(h.total, h7.total) } }
  }

  // ── perfil (R145) e manuais (R143 ⑫) ───────────────────────────────────────────
  const perfil = regras.map((x) => ({
    id: x.id, contaId: x.bankAccountId, conta: nomeConta.get(x.bankAccountId) ?? '(conta)', meio: x.meio, rotuloMeio: rotuloDoMeio(x.meio),
    diasUteisAtraso: x.diasUteisAtraso, recebeSabDom: x.recebeSabDom,
    vigenteDe: dia(x.vigenteDe), vigenteAte: x.vigenteAte ? dia(x.vigenteAte) : null, confirmado: x.confirmadoPeloDono,
  }))
  const manuais = await db.vendaDiaria.findMany({
    where: { companyId, origem: ORIGEM_MANUAL, dataCompetencia: { gte: dt(r.de), lte: dt(r.ate) } },
    orderBy: { dataCompetencia: 'desc' },
    select: { id: true, dataCompetencia: true, meio: true, valorLiquido: true, motivo: true, criadoPor: true },
  })

  return {
    recorte: r, hoje, moduleInicio: leitura.moduleInicio,
    dias, cartoes,
    vendido, anterior: { ...ant, vendido: vendidoAnt, caiu: caiuAnt.total, pctVendido: variacao(vendido, vendidoAnt), pctCaiu: variacao(caiu.total, caiuAnt.total) },
    caiu: caiu.total,
    faixa,
    meios: composicaoDoVendido(dias).map((m) => ({ ...m, rotuloMeio: rotuloDoMeio(m.meio) })),
    diaTipico: diaTipico(dias),
    semanaTipica: diaTipicoDaSemana(dias),
    ponte,
    /** ⭐ v1.2/v1.3 — o RECIBO do ⓘ do "caiu no banco" (a ponte em equação morreu da tela) */
    recibo: montarRecibo({ ponte, vendido, caiu: caiu.total, recorte: r, hoje, comPdvEscrito: dias.some((x) => x.fonte === 'PDV') }),
    conferencia,
    topProdutos: topProdutos.slice(0, 5), produtosNoPeriodo: topProdutos.length,
    pedidosDoPeriodo,
    ticketDoPeriodo: pedidosDoPeriodo && vendido != null && pdvTotal != null ? round2(pdvTotal / pedidosDoPeriodo) : null,
    aoVivo,
    temPdv: temPdvDb > 0 || temSuit > 0,
    extratoAte, extratoAtrasado: extratoAte != null && extratoAte < (r.ate < hoje ? r.ate : mais(hoje, -1)),
    perfil,
    contas: contas.filter((c) => c.isActive).map((c) => ({ id: c.id, nome: c.name })),
    manuais: manuais.map((m) => ({ id: m.id, dia: dia(m.dataCompetencia), meio: m.meio, rotuloMeio: rotuloDoMeio(m.meio), valor: m.valorLiquido, motivo: m.motivo, criadoPor: m.criadoPor })),
    cobertura: {
      comPdv: dias.filter((d) => d.fonte === 'PDV').length,
      peloExtrato: dias.filter((d) => d.estimado && d.total != null).length,
      pedemImport: dias.filter((d) => d.pedeImport).length,
    },
  }
}

export type TelaDeVendas = Awaited<ReturnType<typeof lerTelaDeVendas>>

/**
 * O prazo, aberto em dois: o que ENTROU no período e era venda de ANTES (tx no período, venda
 * antes do `de`) e o que foi vendido no período e cai DEPOIS (venda no período, tx depois do `ate`).
 * Só pelos vínculos da dona (`venda_diaria_transacao`) — nunca por data chutada.
 */
async function prazosDaPonte(db: PrismaClient, companyId: string, r: Recorte) {
  const de = dt(r.de)
  const ateFim = new Date(`${r.ate}T23:59:59.999Z`)
  const doPeriodo = await db.vendaDiaria.findMany({
    where: { companyId, origem: ORIGEM_EXTRATO, dataCompetencia: { gte: de, lte: ateFim } },
    select: { origens: { select: { transactionId: true, valor: true } } },
  })
  const deAntesLinks = await db.vendaDiaria.findMany({
    where: { companyId, origem: ORIGEM_EXTRATO, dataCompetencia: { lt: de }, dataCompetenciaFim: { gte: new Date(de.getTime() - 40 * DIA_MS) } },
    select: { origens: { select: { transactionId: true, valor: true } } },
  })
  const ids = [...new Set([...doPeriodo, ...deAntesLinks].flatMap((v) => v.origens.map((o) => o.transactionId)))]
  const txs = ids.length ? await db.transaction.findMany({ where: { id: { in: ids } }, select: { id: true, date: true } }) : []
  const quando = new Map(txs.map((t) => [t.id, t.date.getTime()]))
  let praDepois = 0
  for (const v of doPeriodo) for (const o of v.origens) if ((quando.get(o.transactionId) ?? 0) > ateFim.getTime()) praDepois += o.valor
  let deAntes = 0
  for (const v of deAntesLinks) for (const o of v.origens) {
    const t = quando.get(o.transactionId)
    if (t != null && t >= de.getTime() && t <= ateFim.getTime()) deAntes += o.valor
  }
  return { deAntes: round2(deAntes), praDepois: round2(praDepois) }
}

/** ⑨ banco × PDV — cada dia com PDV ganha o selo: bate ✓ ao centavo · difere N% (sem julgar) */
async function conferirBancoXPdv(
  db: PrismaClient,
  companyId: string,
  dias: DiaDeVenda[],
  pdvStock: Map<string, { vendeu: number }>,
  linhasDoExtrato: LinhaDaDona[],
  nomeConta: Map<string, string>,
): Promise<ConferenciaDoDia[]> {
  const unicos = new Map<string, number>()
  const blocos: { ini: string; fim: string }[] = []
  for (const l of linhasDoExtrato) {
    const a = dia(l.dataCompetencia), b = dia(l.dataCompetenciaFim)
    if (a === b) unicos.set(a, round2((unicos.get(a) ?? 0) + l.valorLiquido))
    else blocos.push({ ini: a, fim: b })
  }
  const candidatos = dias.filter((d) => d.fonte === 'PDV' || pdvStock.has(d.dia))
  if (candidatos.length === 0) return []
  // de onde caiu (conta + dia em que o dinheiro entrou) — pelos vínculos da dona
  const linhas = await db.vendaDiaria.findMany({
    where: { companyId, origem: ORIGEM_EXTRATO, dataCompetencia: { in: candidatos.map((d) => dt(d.dia)) } },
    select: { dataCompetencia: true, dataCompetenciaFim: true, origens: { select: { transactionId: true } } },
  })
  const ids = [...new Set(linhas.flatMap((l) => l.origens.map((o) => o.transactionId)))]
  const txs = ids.length
    ? await db.transaction.findMany({ where: { id: { in: ids }, bankAccount: { companyId } }, select: { id: true, date: true, bankAccountId: true } })
    : []
  const txPor = new Map(txs.map((t) => [t.id, t]))
  const caiuEmPorDia = new Map<string, { conta: string; dia: string }[]>()
  for (const l of linhas) {
    const d = dia(l.dataCompetencia)
    if (d !== dia(l.dataCompetenciaFim)) continue
    const lista = caiuEmPorDia.get(d) ?? []
    for (const o of l.origens) {
      const t = txPor.get(o.transactionId)
      if (!t) continue
      const item = { conta: nomeConta.get(t.bankAccountId ?? '') ?? '(conta)', dia: dia(t.date) }
      if (!lista.some((x) => x.conta === item.conta && x.dia === item.dia)) lista.push(item)
    }
    caiuEmPorDia.set(d, lista)
  }
  const out: ConferenciaDoDia[] = []
  for (const d of candidatos) {
    const pdv = d.fonte === 'PDV' ? (d.total ?? 0) : (pdvStock.get(d.dia)?.vendeu ?? 0)
    const noBloco = blocos.some((b) => d.dia >= b.ini && d.dia <= b.fim)
    const banco = unicos.get(d.dia) ?? null
    let selo: ConferenciaDoDia['selo'] = 'AGUARDANDO'
    let difPct: number | null = null
    if (noBloco) selo = 'NO_BLOCO'
    else if (banco != null) {
      selo = Math.abs(banco - pdv) < 0.005 ? 'BATE' : 'DIFERE'
      difPct = pdv > 0 ? (banco - pdv) / pdv : null
    }
    out.push({ dia: d.dia, pdv: round2(pdv), banco, selo, difPct, caiuEm: (caiuEmPorDia.get(d.dia) ?? []).sort((a, b) => a.dia.localeCompare(b.dia)) })
  }
  return out.sort((a, b) => b.dia.localeCompare(a.dia))
}
