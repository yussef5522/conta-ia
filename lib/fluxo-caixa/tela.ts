/**
 * ⭐⭐ A TELA DE FLUXO DE CAIXA v1 — O QUE O SERVIDOR MONTA (28/11/2026, lei `docs/fluxo-referencia.html`).
 *
 * Um leitor só pra tela inteira; cada pedaço nasce da porta dona dele:
 *   · entrou/saiu/categorias/dia a dia/6 meses → o motor (`lerDinheiroReal` + `agruparFluxo`), R67 dentro;
 *   · a curva do caixa → `serieDeSaldo` (a mesma da Mesa), com a lente da conta (R73);
 *   · o RADAR DE TUDO → `lerItensDoRadar` + `montarRadarDeTudo` (R147/R148, lei v1 — substituiu as 4 semanas);
 *   · os chips das contas → `contasDeCaixaComSaldo` (R149: a MESMA régua do SALDO HOJE; INVESTMENT à parte);
 *   · a fila → `montarFila` (R70/R71), as linhas A CLASSIFICAR do próprio motor.
 * A lente da conta (R73) recorta tudo o que é da conta: dia a dia, curva, categorias, fila.
 * ⛔ R72 (folga até o teto) e a LINHA DO FUTURO estão VETADAS pelo dono — nada aqui as calcula.
 */
import type { PrismaClient } from '@prisma/client'
import { prisma as prismaPadrao } from '@/lib/db'
import {
  lerDinheiroReal, whereTransferenciaPropria, SELECT_FLUXO, paraLinha, agruparFluxo, serieMensal,
  ultimosMeses, rotularLinha, CAT_SEM, type GrupoCategoria, type MesSerie, type Lancamento, type LinhaFluxo,
} from './motor'
import { serieDeSaldo, contasDeCaixaComSaldo } from '@/lib/balance/serie-de-saldo'
import { lerItensDoRadar, lerEntraPorDiaDaSemana, montarRadarDeTudo, fimDaJanela, type RadarDeTudo, type AvisosDoRadar, type EntraDoDia } from './radar-de-tudo'
import { montarFila, type CategoriaDaCasa } from './fila'
import { casarComProvaUnica, lerBaixas, type BaixaDoRastro } from './baixa'
import {
  fundoEHoje, r2, textoForaDaConta,
  type ForaDaConta, type ItemDaFila, type PontoDaCurva,
} from './regua-da-tela'

const MESES_GRAFICO = 6

export interface DiaDoFluxo { dia: string; entrou: number; saiu: number; lancamentos: Lancamento[] }

export interface TelaDoFluxo {
  mes: string
  hoje: string
  emAndamento: boolean
  contaId: string | null
  /** R149 — as contas de CAIXA (a régua do SALDO HOJE): Σ saldo = saldoHoje ao centavo */
  contas: Array<{ id: string; nome: string; saldo: number }>
  /** R149 — INVESTMENT (o CDB/bolso): chip próprio, FORA da soma */
  investimentos: Array<{ id: string; nome: string; saldo: number }>
  entrou: number
  saiu: number
  resultado: number
  nEntradas: number
  nSaidas: number
  /** entradas da receita (dreGroup RECEITA_BRUTA) — o "venda X" do card */
  venda: number
  /** capital das parcelas de empréstimo pagas no mês — o "X viraram dívida a menos" */
  dividaAMenos: number
  saldoHoje: number
  nContasDoSaldo: number
  curva: PontoDaCurva[]
  fundo: PontoDaCurva | null
  dias: DiaDoFluxo[]
  foraDaConta: ForaDaConta & { texto: string; renovacoesDoMes: Array<{ dia: string; entrou: number; saiu: number; diferenca: number; conta: string }> }
  informativas: GrupoCategoria[]
  totalInformativo: number
  serie: MesSerie[]
  saidas: GrupoCategoria[]
  entradas: GrupoCategoria[]
  /** R147/R148 — o radar de tudo que vem (sempre a empresa inteira, a partir de hoje) */
  radar: RadarDeTudo
  avisos: AvisosDoRadar
  /** R150 — o rastro das baixas (vivas primeiro; o ⓘ e o DESFAZER leem daqui) + quantas têm prova única */
  baixas: { lista: BaixaDoRastro[]; comProvaUnica: number }
  /** R148③ — o "entra ~": média por dia da semana (null = não deu pra ler; [] = sem amostra) */
  entra: EntraDoDia[] | null
  fila: ItemDaFila[]
  categorias: Array<{ id: string; nome: string; tipo: string }>
}

const isoDia = (d: Date) => d.toISOString().slice(0, 10)

/**
 * ⭐ A JANELA DA TELA (o mês do Brasil, o mês escolhido e a série de 6 meses) — extraída em 18/12/2026 pra a
 * capa dos Relatórios recortar o MESMO mês que a tela (conserto do Financeiro B2).
 */
export function janelaDoFluxo(agora: Date, mesPedido?: string | null) {
  const hojeBr = new Date(agora.getTime() - 3 * 3600_000)
  const hoje = isoDia(hojeBr)
  const mesCorrente = hoje.slice(0, 7)
  const mes = /^\d{4}-\d{2}$/.test(mesPedido ?? '') ? (mesPedido as string) : mesCorrente
  const [ano, m] = mes.split('-').map(Number)
  const inicioMes = new Date(Date.UTC(ano, m - 1, 1))
  const fimMes = new Date(Date.UTC(ano, m, 0, 23, 59, 59, 999))
  const meses = ultimosMeses(mes, MESES_GRAFICO)
  const inicioSerie = new Date(Date.UTC(Number(meses[0].slice(0, 4)), Number(meses[0].slice(5, 7)) - 1, 1))
  return { hoje, mesCorrente, mes, inicioMes, fimMes, meses, inicioSerie }
}

/**
 * ⭐⭐ ENTROU · SAIU · FALTOU/SOBROU do mês corrente — pelo MESMO caminho da tela (18/12/2026, B2).
 *
 * ⛔ A capa dos Relatórios tinha conta própria ("SALDO DEZEMBRO" = EFFECTED sem `whereFluxoCaixa`, mês em
 * UTC): em 17/12 dizia **−47.630,21** com a tela dizendo **faltou −59.135,64**. Agora as duas leem daqui:
 * a janela da tela (`janelaDoFluxo`), as linhas da SÉRIE pelo motor (`lerDinheiroReal`, R67 dentro — a
 * renovação de limite que cruza a virada do mês é achada na série, como na tela) recortadas no mês, e
 * `agruparFluxo` — o mesmo que dá o `entrou/saiu/resultado` de `lerTelaDoFluxo`.
 */
export async function lerResultadoDoMes(
  companyId: string,
  agora: Date = new Date(),
  db: PrismaClient = prismaPadrao,
): Promise<{ mes: string; entrou: number; saiu: number; resultado: number }> {
  const { mes, inicioMes, fimMes, inicioSerie } = janelaDoFluxo(agora, null)
  const serieReal = await lerDinheiroReal(companyId, { de: inicioSerie, ate: fimMes }, db)
  const cruas = await db.transaction.findMany({ where: serieReal.where, select: { ...SELECT_FLUXO, bankAccountId: true }, take: 100_000 })
  const doMes = cruas.map((t) => paraLinha(t)).filter((l) => l.date >= inicioMes && l.date <= fimMes)
  const f = agruparFluxo(doMes)
  return { mes, entrou: f.entrou, saiu: f.saiu, resultado: f.resultado }
}

export async function lerTelaDoFluxo(
  companyId: string,
  opts: { mes?: string | null; contaId?: string | null },
  agora: Date = new Date(),
  db: PrismaClient = prismaPadrao,
): Promise<TelaDoFluxo> {
  const { hoje, mesCorrente, mes, inicioMes, fimMes, meses, inicioSerie } = janelaDoFluxo(agora, opts.mes)

  const empresa = await db.company.findUniqueOrThrow({ where: { id: companyId }, select: { cnpj: true, name: true } })
  // ⭐ R149 — os chips saem da MESMA porta do SALDO HOJE (`contasDeCaixaComSaldo`); a inativa só aparece com saldo
  const [caixa, investDb] = await Promise.all([
    contasDeCaixaComSaldo(companyId, db),
    db.bankAccount.findMany({ where: { companyId, accountType: 'INVESTMENT' }, select: { id: true, name: true, isActive: true, balance: true } }),
  ])
  const visivel = (c: { isActive: boolean; balance: number | null }) => c.isActive || Math.abs(c.balance ?? 0) > 0.005
  const porNome = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name)
  const contasDb = caixa.contas.filter(visivel).sort(porNome)
  const investimentosDb = investDb.filter(visivel).sort(porNome)
  const contaId = opts.contaId && [...contasDb, ...investimentosDb].some((c) => c.id === opts.contaId) ? opts.contaId : null
  const daConta = contaId ? { bankAccountId: contaId } : {}

  // ── o motor (R67 dentro): a série de 6 meses e o mês ──
  const [serieReal, doMesReal] = await Promise.all([
    lerDinheiroReal(companyId, { de: inicioSerie, ate: fimMes }, db),
    lerDinheiroReal(companyId, { de: inicioMes, ate: fimMes }, db),
  ])
  const [cruas, transferencias, parcelasPagas, catsDb] = await Promise.all([
    db.transaction.findMany({
      where: { AND: [serieReal.where, daConta] },
      select: { ...SELECT_FLUXO, bankAccountId: true },
      take: 100_000,
    }),
    db.transaction.aggregate({
      where: { AND: [whereTransferenciaPropria(companyId, { de: inicioMes, ate: fimMes }), daConta] },
      _sum: { amount: true }, _count: true,
    }),
    db.loanInstallment.findMany({
      where: { loan: { companyId }, status: 'PAID', paidDate: { gte: inicioMes, lte: fimMes } },
      select: { amortization: true },
    }),
    db.category.findMany({ where: { companyId, isActive: true }, select: { id: true, name: true, type: true, dreGroup: true }, orderBy: { name: 'asc' } }),
  ])
  const linhas = cruas.map((t) => ({ ...paraLinha(t), bankAccountId: t.bankAccountId ?? '' }))
  const doMes = linhas.filter((l) => l.date >= inicioMes && l.date <= fimMes)
  const fluxo = agruparFluxo(doMes)
  const informativasIds = new Set(fluxo.informativas.flatMap((g) => g.lancamentos.map((x) => x.id)))
  const conta = (l: LinhaFluxo) => !informativasIds.has(l.id)

  // ── o dia a dia (R68): pares por dia, com os lançamentos pra abrir inline ──
  const porDia = new Map<string, DiaDoFluxo>()
  for (const l of doMes.filter(conta)) {
    const k = isoDia(l.date)
    const d = porDia.get(k) ?? { dia: k, entrou: 0, saiu: 0, lancamentos: [] }
    if (l.type === 'CREDIT') d.entrou = r2(d.entrou + Math.abs(l.amount))
    else if (l.type === 'DEBIT') d.saiu = r2(d.saiu + Math.abs(l.amount))
    d.lancamentos.push({ id: l.id, data: k, conta: l.contaNome.trim(), descricao: l.descricao, valor: l.type === 'DEBIT' ? -Math.abs(l.amount) : Math.abs(l.amount) })
    porDia.set(k, d)
  }
  const ultimoDia = mes === mesCorrente ? hoje : isoDia(fimMes)
  const dias: DiaDoFluxo[] = []
  for (let d = new Date(inicioMes); isoDia(d) <= ultimoDia && d <= fimMes; d = new Date(d.getTime() + 86_400_000)) {
    dias.push(porDia.get(isoDia(d)) ?? { dia: isoDia(d), entrou: 0, saiu: 0, lancamentos: [] })
  }

  // ── a curva do caixa (R68): do dia 1 do mês até hoje (ou o fim do mês olhado) ──
  let curva: PontoDaCurva[] = []
  let saldoHoje = 0, nContasDoSaldo = 0
  if (`${mes}-01` <= hoje) {
    const diasAteHoje = Math.round((Date.parse(`${hoje}T00:00:00Z`) - inicioMes.getTime()) / 86_400_000) + 1
    const s = await serieDeSaldo(companyId, { dias: Math.max(2, diasAteHoje), contaId }, agora, db)
    curva = s.pontos.filter((p) => p.dia.slice(0, 7) === mes)
    saldoHoje = s.saldoAgora
    nContasDoSaldo = s.contas
  }

  // ── R67: o que ficou fora, declarado ──
  const renovacoesDoMes = doMesReal.renovacoes.filter((r) => !contaId || r.bankAccountId === contaId)
  const nomeDaConta = Object.fromEntries([...contasDb, ...investimentosDb].map((c) => [c.id, c.name]))
  const foraDaConta: ForaDaConta = {
    renovacao: { total: r2(renovacoesDoMes.reduce((s, r) => s + r.entrou + r.saiu, 0)), pares: renovacoesDoMes.length },
    transferencias: { n: transferencias._count, total: r2(Math.abs(transferencias._sum.amount ?? 0)) },
  }

  // ── a fila viva (R70/R71): as linhas A CLASSIFICAR do próprio motor ──
  const aClassificar = doMes.filter((l) => conta(l) && rotularLinha(l).rotulo === CAT_SEM)
  const maisUsadas = (lado: GrupoCategoria[]) => lado
    .map((g) => catsDb.find((c) => c.name === g.rotulo)?.id)
    .filter((x): x is string => !!x)
    .slice(0, 6)
  const fila = await montarFila(db, {
    companyId, empresa, linhas: aClassificar.map((l) => ({ id: l.id, bankAccountId: l.bankAccountId, contaNome: l.contaNome, type: l.type, amount: l.amount, date: l.date, descricao: l.descricao })),
    renovacoes: renovacoesDoMes, categorias: catsDb as CategoriaDaCasa[],
    maisUsadas: { SAIDA: maisUsadas(fluxo.saidas), ENTRADA: maisUsadas(fluxo.entradas) },
    periodo: { de: inicioMes, ate: fimMes }, nomeDaConta,
  })

  // ── R147/R148 — o radar de tudo que vem: a empresa inteira, a partir de hoje (a lente da conta não recorta compromisso) ──
  const [doRadar, entra] = await Promise.all([
    lerItensDoRadar(companyId, hoje, fimDaJanela(hoje), db),
    lerEntraPorDiaDaSemana(companyId, hoje, db).catch(() => null),
  ])
  const radar = montarRadarDeTudo(doRadar.itens, hoje, caixa.saldoAgora)
  // R150 — as baixas (rastro + desfazer) e quantas têm PROVA ÚNICA esperando o casamento automático (só mede aqui:
  // a leitura nunca grava — a tela chama a porta de gravar)
  const [baixasLidas, medida] = await Promise.all([
    lerBaixas(companyId, db),
    casarComProvaUnica(companyId, hoje, db, { gravar: false }),
  ])
  const daReceita = doMes.filter((l) => conta(l) && l.type === 'CREDIT' && l.dreGroup === 'RECEITA_BRUTA')

  return {
    mes, hoje, emAndamento: mes === mesCorrente, contaId,
    contas: contasDb.map((c) => ({ id: c.id, nome: c.name.trim(), saldo: c.balance ?? 0 })),
    investimentos: investimentosDb.map((c) => ({ id: c.id, nome: c.name.trim(), saldo: c.balance ?? 0 })),
    entrou: fluxo.entrou, saiu: fluxo.saiu, resultado: fluxo.resultado,
    nEntradas: doMes.filter((l) => conta(l) && l.type === 'CREDIT').length,
    nSaidas: doMes.filter((l) => conta(l) && l.type === 'DEBIT').length,
    venda: r2(daReceita.reduce((s, l) => s + Math.abs(l.amount), 0)),
    dividaAMenos: r2(parcelasPagas.reduce((s, p) => s + (p.amortization ?? 0), 0)),
    saldoHoje: r2(saldoHoje), nContasDoSaldo,
    curva, fundo: fundoEHoje(curva).fundo, dias,
    foraDaConta: {
      ...foraDaConta, texto: textoForaDaConta(foraDaConta),
      renovacoesDoMes: renovacoesDoMes.map((r) => ({ dia: r.dia, entrou: r.entrou, saiu: r.saiu, diferenca: r.diferenca, conta: (nomeDaConta[r.bankAccountId] ?? '').trim() })),
    },
    informativas: fluxo.informativas, totalInformativo: fluxo.totalInformativo,
    serie: serieMensal(linhas, meses, agora),
    saidas: fluxo.saidas, entradas: fluxo.entradas,
    radar, avisos: doRadar.avisos, entra,
    baixas: { lista: baixasLidas, comProvaUnica: medida.baixadas.length },
    fila,
    categorias: catsDb.map((c) => ({ id: c.id, nome: c.name, tipo: c.type })),
  }
}
