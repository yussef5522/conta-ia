/**
 * ⭐⭐⭐ R147/R148 — O RADAR DE TUDO QUE VEM (08/12/2026, lei `docs/fluxo-referencia-v1-2.html`).
 *
 * A visão única do que tem pra pagar: as 4 FONTES lidas direto, cada uma pela porta dona dela —
 *   ⓐ contas → `whereContaAbertaDoRadar` (o MESMO where do radar do Contas a Pagar);
 *   ⓑ empréstimo → `loan_installments` não pagas, valor = payment − paidTotal (a régua do adaptador
 *     `de-outras-telas`), `isEstimate` (pós-fixado) leva "~";
 *   ⓒ cartão → `lerCarteira` (a porta do cartão): fechadas com saldo devedor (a régua do
 *     `fechadasNaoPagas`) + as futuras pelo ciclo — futuras são PISO (só parcelas conhecidas);
 *   ⓓ consórcio/capitalização → a regra `valorParcela` no `diaDoMes`, pulando o mês já pago.
 *
 * ⛔⛔ R147④ — LEITURA, NUNCA CONTA: aqui só há `findMany`/`lerCarteira`. Nada do que o radar lê vira
 * transaction, conta ou linha de DRE (a parcela já tem o split juros/principal; a fatura já tem as
 * compras) — contar de novo seria dupla contagem. O guard conta as tabelas antes e depois.
 * ⛔ R148 — futuro só FATO ou MARCADO: compromisso agendado entra sem "~"; parcela pós-fixada SEMPRE
 * "~"; "se nada entrar" é ARITMÉTICA (saldo de hoje − compromissos), nunca previsão de venda.
 */
import type { PrismaClient } from '@prisma/client'
import { prisma as prismaPadrao } from '@/lib/db'
import { whereContaAbertaDoRadar } from '@/lib/contas-pagar/radar'
import { CONTRATO_VISIVEL } from '@/lib/loans/ficha'
import { lerCarteira } from '@/lib/credit-card-pj/carteira'
import { datasDoCiclo, INICIO_DO_MODULO } from '@/lib/credit-card-pj/ciclo'
import { lerDiasDeVenda } from '@/lib/vendas/leitura-das-vendas'
import { mediaPorDiaDaSemana, MIN_AMOSTRAS_DO_DIA } from '@/lib/vendas/dia-a-dia'
import { baixasAtivas, rolagensPorDestino } from './baixa'
import { alvoDoItem, sobraDepoisDaBaixa } from './alvo-da-baixa'

export const RADAR_LE_E_NUNCA_GRAVA = true as const
export const DIAS_DO_RADAR = 14
export const SEMANAS_DO_RADAR = 8
/** a história do "entra ~" — a MESMA janela da Mesa (`SEMANAS_DE_HISTORIA`) */
export const SEMANAS_DA_MEDIA = 8

export const FONTES = ['conta', 'emprestimo', 'cartao', 'consorcio'] as const
export type Fonte = (typeof FONTES)[number]
export type PorFonte = Record<Fonte, number>

export interface ItemDoRadar {
  id: string
  fonte: Fonte
  /** YYYY-MM-DD — o dia de calendário do vencimento */
  vence: string
  valor: number
  /** o nome inteiro (painel do dia) */
  quem: string
  /** o nome curto (chip da semana) */
  curto: string
  /** R148① — parcela pós-fixada: valor estimado, SEMPRE com "~" */
  estimado: boolean
  href: string | null
  /** R151 — esta fatura RECEBEU rolagem (o ⓘ "inclui rolagem X de <mês>" só lê o vínculo; nada se soma) */
  rolagens?: Array<{ valor: number; de: string }>
}

export interface DiaDoRadarDeTudo { dia: string; porFonte: PorFonte; total: number; itens: ItemDoRadar[] }
export interface SemanaDoRadarDeTudo { de: string; ate: string; rotulo: string; total: number; porFonte: PorFonte; maiores: ItemDoRadar[]; estrela: boolean }
export interface MesDoRadar { mes: string; de: string; ate: string; porFonte: PorFonte; total: number }
export interface PontoSeNada { dia: string; saldo: number }

export interface RadarDeTudo {
  hoje: string
  dias: DiaDoRadarDeTudo[]
  vencido: { total: number; porFonte: PorFonte; itens: ItemDoRadar[] }
  semanas: SemanaDoRadarDeTudo[]
  esteMes: MesDoRadar
  proximoMes: MesDoRadar
  /** R148② — saldo de hoje − compromissos acumulados (vencidos FORA), com os marcos datados */
  seNadaEntrar: { saldoHoje: number; pontos: PontoSeNada[]; marcos: PontoSeNada[] }
  /** quantas parcelas de empréstimo da janela das semanas são estimadas (a lei: "11 de 15") */
  estimadas: { n: number; de: number }
}

// ── a aritmética: em CENTAVOS inteiros (somar float de dinheiro deriva) ──
const c = (v: number) => Math.round(v * 100)
const r = (cents: number) => cents / 100
const r2 = (v: number) => Math.round(v * 100) / 100
const zero = (): PorFonte => ({ conta: 0, emprestimo: 0, cartao: 0, consorcio: 0 })
function somar(itens: readonly ItemDoRadar[]): { porFonte: PorFonte; total: number } {
  const cents = { conta: 0, emprestimo: 0, cartao: 0, consorcio: 0 }
  for (const i of itens) cents[i.fonte] += c(i.valor)
  const porFonte = { conta: r(cents.conta), emprestimo: r(cents.emprestimo), cartao: r(cents.cartao), consorcio: r(cents.consorcio) }
  return { porFonte, total: r(cents.conta + cents.emprestimo + cents.cartao + cents.consorcio) }
}

// ── o calendário: dia de calendário em ISO, meio-dia UTC (nenhum fuso desloca o dia) ──
export const maisDias = (iso: string, d: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + d * 86_400_000).toISOString().slice(0, 10)
const dow = (iso: string) => new Date(`${iso}T12:00:00Z`).getUTCDay()
export const fimDoMes = (iso: string) => {
  const [a, m] = iso.split('-').map(Number)
  return new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10)
}
const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`
export function rotuloDaSemana(de: string, ate: string): string {
  return de.slice(5, 7) === ate.slice(5, 7) ? `${de.slice(8, 10)}–${ddmm(ate)}` : `${ddmm(de)}–${ddmm(ate)}`
}
/** o último dia da janela das semanas (domingo da 8ª semana) — o leitor lê até aqui */
export function fimDaJanela(hoje: string): string {
  const segunda = maisDias(hoje, -((dow(hoje) + 6) % 7))
  return maisDias(segunda, SEMANAS_DO_RADAR * 7 - 1)
}

const porValor = (a: ItemDoRadar, b: ItemDoRadar) => b.valor - a.valor || a.vence.localeCompare(b.vence)

/** PURA — monta o radar inteiro a partir dos itens das 4 fontes (os pinos da lei rodam aqui) */
export function montarRadarDeTudo(itens: readonly ItemDoRadar[], hoje: string, saldoHoje: number): RadarDeTudo {
  const vencidos = itens.filter((i) => i.vence < hoje).sort((a, b) => a.vence.localeCompare(b.vence))
  const abertos = itens.filter((i) => i.vence >= hoje)
  const doDia = (dia: string) => abertos.filter((i) => i.vence === dia).sort(porValor)
  const entre = (de: string, ate: string) => abertos.filter((i) => i.vence >= de && i.vence <= ate)

  const dias: DiaDoRadarDeTudo[] = Array.from({ length: DIAS_DO_RADAR }, (_, k) => {
    const dia = maisDias(hoje, k)
    const its = doDia(dia)
    return { dia, ...somar(its), itens: its }
  })

  const segunda = maisDias(hoje, -((dow(hoje) + 6) % 7))
  const semanas: SemanaDoRadarDeTudo[] = Array.from({ length: SEMANAS_DO_RADAR }, (_, k) => {
    const ini = maisDias(segunda, 7 * k)
    const ate = maisDias(ini, 6)
    const de = k === 0 ? hoje : ini
    const its = entre(de, ate)
    return { de, ate, rotulo: rotuloDaSemana(de, ate), ...somar(its), maiores: [...its].sort(porValor).slice(0, 3), estrela: false }
  })
  // R147⑤ — ★ a semana do MAIOR compromisso isolado da janela (a "bomba"): é onde o caixa leva o golpe
  const daJanela = semanas.flatMap((s) => entre(s.de, s.ate))
  const bomba = [...daJanela].sort(porValor)[0]
  if (bomba) {
    const s = semanas.find((x) => bomba.vence >= x.de && bomba.vence <= x.ate)
    if (s) s.estrela = true
  }

  const fim = fimDoMes(hoje)
  const proxIni = maisDias(fim, 1)
  const proxFim = fimDoMes(proxIni)
  const esteMes: MesDoRadar = { mes: hoje.slice(0, 7), de: hoje, ate: fim, ...somar(entre(hoje, fim)) }
  const proximoMes: MesDoRadar = { mes: proxIni.slice(0, 7), de: proxIni, ate: proxFim, ...somar(entre(proxIni, proxFim)) }

  // R148② — "se nada entrar": aritmética de fatos, dia a dia, até o fim do mês (ou o 14º dia, o que vier depois)
  const dia14 = maisDias(hoje, DIAS_DO_RADAR - 1)
  const horizonte = fim > dia14 ? fim : dia14
  const pontos: PontoSeNada[] = []
  let acum = c(saldoHoje)
  for (let d = hoje; d <= horizonte; d = maisDias(d, 1)) {
    for (const i of abertos) if (i.vence === d) acum -= c(i.valor)
    pontos.push({ dia: d, saldo: r(acum) })
  }
  const marcos = [...new Set([dia14, fim])].sort().map((d) => pontos.find((p) => p.dia === d)!).filter(Boolean)

  const emprestimosDaJanela = daJanela.filter((i) => i.fonte === 'emprestimo')
  return {
    hoje,
    dias,
    vencido: { ...somar(vencidos), itens: vencidos },
    semanas,
    esteMes,
    proximoMes,
    seNadaEntrar: { saldoHoje: r2(saldoHoje), pontos, marcos },
    estimadas: { n: emprestimosDaJanela.filter((i) => i.estimado).length, de: emprestimosDaJanela.length },
  }
}

// ── os nomes ──
const SUFIXO = /\b(LTDA\.?|S\/?A|EIRELI|ME|EPP|MEI|INDUSTRIA|IND\.?|COMERCIO|COM\.?|DE|DO|DA)\b\.?/gi
export function nomeCurto(nome: string): string {
  const limpo = nome.replace(SUFIXO, ' ').replace(/\s+/g, ' ').trim()
  const palavras = (limpo || nome).split(' ').slice(0, 2).join(' ')
  return palavras.toLowerCase().replace(/(^|\s)\S/g, (x) => x.toUpperCase())
}
const MES3 = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
const mesCurto = (ym: string) => MES3[Number(ym.slice(5, 7)) - 1]
const primeira = (s: string) => s.trim().split(/\s+/)[0] ?? s

export interface AvisosDoRadar {
  /** parcelas de cartão de meses que já passaram, sem fatura importada e sem baixa (a Profit: 4.692,67) */
  restoDeCartaoVencido: number | null
  /** R150 — o mesmo resto, por cartão+mês (cada pedaço é baixável na MESMA régua do vencido) */
  resto: ItemDoRadar[]
  /** a última data de extrato das contas de banco — null quando o mês corrente já tem extrato */
  extratoAte: string | null
}

export interface EntraDoDia { dow: number; media: number }

/**
 * O leitor das 4 fontes. ⛔ SÓ LEITURA — `findMany` e `lerCarteira`, nada mais (R147④).
 * `hoje` é o dia do Brasil (YYYY-MM-DD); lê os vencidos inteiros e o futuro até `ate`.
 */
export async function lerItensDoRadar(
  companyId: string,
  hoje: string,
  ate: string,
  db: PrismaClient = prismaPadrao,
): Promise<{ itens: ItemDoRadar[]; avisos: AvisosDoRadar }> {
  const ateDt = new Date(`${ate}T23:59:59.999Z`)
  const [contas, parcelas, carteira, contratos, ultimoExtrato, baixas] = await Promise.all([
    // ⓐ contas: o where do radar do Contas a Pagar (porta única)
    db.transaction.findMany({
      where: { AND: [whereContaAbertaDoRadar(companyId), { dueDate: { not: null, lte: ateDt } }] },
      select: { id: true, dueDate: true, amount: true, description: true, supplier: { select: { razaoSocial: true, nomeFantasia: true } }, employee: { select: { nome: true } } },
    }),
    // ⓑ empréstimo: a régua do adaptador de-outras-telas
    db.loanInstallment.findMany({
      where: { loan: { companyId, ...CONTRATO_VISIVEL }, status: { not: 'PAID' }, dueDate: { lte: ateDt } },
      select: { id: true, number: true, dueDate: true, payment: true, paidTotal: true, isEstimate: true, loan: { select: { id: true, lender: true, contractNumber: true, principal: true, termMonths: true } } },
    }),
    // ⓒ cartão: a porta do cartão
    lerCarteira(companyId, hoje, db as never),
    // ⓓ consórcio/capitalização: a regra + os meses já pagos
    db.investmentContract.findMany({
      where: { companyId, ativo: true },
      select: { id: true, nome: true, valorParcela: true, diaDoMes: true, totalParcelas: true, parcelasPagasAoIniciar: true, aportes: { select: { competencia: true } } },
    }),
    // o estado do extrato: o último lançamento das contas de BANCO (caixa e investimento fora)
    db.transaction.aggregate({
      where: { bankAccount: { companyId, accountType: { notIn: ['CASH', 'INVESTMENT'] } }, lifecycle: 'EFFECTED' },
      _max: { date: true },
    }),
    // R150 — as baixas vivas (PAGO NÃO É VENCIDO): a sobra é o que o radar ainda mostra
    baixasAtivas(companyId, db),
  ])
  /** o valor do item depois da baixa viva do alvo dele (0 = pago, some) */
  const vivo = (id: string, valor: number) => {
    const alvo = alvoDoItem(id)
    return alvo ? sobraDepoisDaBaixa(valor, baixas.get(alvo)) : valor
  }

  const itens: ItemDoRadar[] = []
  for (const t of contas) {
    const nome = t.supplier?.nomeFantasia?.trim() || t.supplier?.razaoSocial?.trim() || t.employee?.nome?.trim() || t.description.trim()
    itens.push({
      id: `conta:${t.id}`, fonte: 'conta', vence: t.dueDate!.toISOString().slice(0, 10), valor: r2(Math.abs(t.amount)),
      quem: nome, curto: t.supplier ? nomeCurto(nome) : nome.toLowerCase(), estimado: false, href: '/contas-a-pagar',
    })
  }
  for (const p of parcelas) {
    const valor = vivo(`parcela:${p.id}`, r2(Math.max(0, p.payment - (p.paidTotal ?? 0))))
    if (valor <= 0.005) continue
    const k = p.loan.principal >= 1000 ? ` ${Math.floor(p.loan.principal / 1000)}k` : ''
    itens.push({
      id: `parcela:${p.id}`, fonte: 'emprestimo', vence: p.dueDate.toISOString().slice(0, 10), valor,
      quem: `${p.loan.lender}${p.loan.contractNumber ? ` ${p.loan.contractNumber}` : ''} · parcela ${p.number}/${p.loan.termMonths}`,
      curto: `${primeira(p.loan.lender)}${k} #${p.number}`, estimado: p.isEstimate === true,
      href: `/empresas/${companyId}/emprestimos/${p.loan.id}`,
    })
  }
  const previstasPorCartao = new Map<string, Array<{ mes: string; valor: number }>>()
  const idsCartao = carteira.cartoes.map((x) => x.id)
  if (idsCartao.length) {
    const previstas = await db.parcelaFuturaPJ.findMany({
      where: { cardId: { in: idsCartao }, realizadaTxId: null, canceladaEm: null },
      select: { cardId: true, mes: true, valor: true },
    })
    for (const p of previstas) previstasPorCartao.set(p.cardId, [...(previstasPorCartao.get(p.cardId) ?? []), p])
  }
  const restoPor = new Map<string, ItemDoRadar>()
  const noResto = (cartao: { id: string; name: string }, mes: string, vence: string, valor: number, href: string) => {
    const id = `futura:${cartao.id}:${mes}`
    const cur = restoPor.get(id)
    if (cur) cur.valor = r2(cur.valor + valor)
    else restoPor.set(id, { id, fonte: 'cartao', vence, valor: r2(valor), quem: `fatura ${cartao.name.trim()} · ${mesCurto(mes)}`, curto: `fatura ${primeira(cartao.name)}`, estimado: false, href })
  }
  for (const cartao of carteira.cartoes) {
    const href = `/empresas/${companyId}/cartoes/${cartao.id}`
    for (const f of cartao.faturas) {
      // a régua do `fechadasNaoPagas` da carteira: desde o marco, fechada ou parcial, com saldo devedor
      if (f.mes < INICIO_DO_MODULO || (f.estado !== 'fechada' && f.estado !== 'parcial') || f.falta <= 0.005) continue
      const falta = vivo(`fatura:${cartao.id}:${f.mes}`, r2(f.falta))
      if (falta <= 0.005) continue
      itens.push({ id: `fatura:${cartao.id}:${f.mes}`, fonte: 'cartao', vence: f.vencimento, valor: falta, quem: `fatura ${cartao.name.trim()} · ${mesCurto(f.mes)}`, curto: `fatura ${primeira(cartao.name)}`, estimado: false, href })
    }
    for (const fut of cartao.futurasPorMes) {
      if (fut.valor <= 0.005) continue
      const vence = datasDoCiclo(fut.mes, cartao.closingDay, cartao.dueDay).vencimento
      // ⛔ futura é PISO, não fato: a que já passou do vencimento sem fatura importada é RESTO PARADO (aviso de
      // estado), nunca VENCIDO — medido na Profit em 08/12 (1 fatura antiga + parcelas de ago–out sem baixa)
      if (vence < hoje) { noResto(cartao, fut.mes, vence, fut.valor, href); continue }
      if (vence > ate) continue
      itens.push({ id: `futura:${cartao.id}:${fut.mes}`, fonte: 'cartao', vence, valor: r2(fut.valor), quem: `fatura ${cartao.name.trim()} · ${mesCurto(fut.mes)}`, curto: `fatura ${primeira(cartao.name)}`, estimado: false, href })
    }
    // o resto parado: parcela de mês que já passou, sem fatura importada nem baixa — a carteira não a vê
    const comFatura = new Set(cartao.faturas.map((f) => f.mes))
    for (const p of previstasPorCartao.get(cartao.id) ?? []) {
      if (p.mes < cartao.aberta.mes && !comFatura.has(p.mes)) noResto(cartao, p.mes, datasDoCiclo(p.mes, cartao.closingDay, cartao.dueDay).vencimento, p.valor, href)
    }
  }
  for (const k of contratos) {
    const pagos = new Set(k.aportes.map((a) => a.competencia))
    let restantes = k.totalParcelas != null ? Math.max(0, k.totalParcelas - (k.parcelasPagasAoIniciar ?? 0) - pagos.size) : Infinity
    for (let ym = hoje.slice(0, 7); `${ym}-01` <= ate && restantes > 0; ym = maisDias(fimDoMes(`${ym}-01`), 1).slice(0, 7)) {
      if (pagos.has(ym)) continue
      const ultimo = Number(fimDoMes(`${ym}-01`).slice(8, 10))
      const vence = `${ym}-${String(Math.min(Math.max(1, k.diaDoMes), ultimo)).padStart(2, '0')}`
      // a regra não é conta: o mês corrente que já passou do dia NÃO vira vencido (só fato vence)
      if (vence < hoje || vence > ate) continue
      itens.push({ id: `consorcio:${k.id}:${ym}`, fonte: 'consorcio', vence, valor: r2(k.valorParcela), quem: k.nome.trim(), curto: k.nome.trim(), estimado: false, href: `/empresas/${companyId}/investimentos` })
      restantes--
    }
  }

  // R151 — a destino de uma rolagem ganha o rastro (LEITURA do vínculo). ⛔ O valor dela NÃO muda: o
  // banco já soma a rolagem quando a fatura fecha — somar aqui seria encargo inventado / dívida 2×.
  const recebeu = rolagensPorDestino(baixas)
  const marcar = (i: ItemDoRadar) => { const r = recebeu.get(alvoDoItem(i.id) ?? ''); if (r) i.rolagens = r }
  for (const i of itens) marcar(i)
  for (const i of restoPor.values()) marcar(i)

  // R150 — o resto também desconta a baixa viva (a MESMA régua do vencido)
  const resto = [...restoPor.values()]
    .map((i) => ({ ...i, valor: vivo(i.id, i.valor) }))
    .filter((i) => i.valor > 0.005)
    .sort((a, b) => (a.vence < b.vence ? -1 : 1))
  const restoCents = resto.reduce((s, i) => s + c(i.valor), 0)
  const ultimo = ultimoExtrato._max.date ? ultimoExtrato._max.date.toISOString().slice(0, 10) : null
  return {
    itens,
    avisos: {
      restoDeCartaoVencido: restoCents > 0 ? r(restoCents) : null,
      resto,
      extratoAte: ultimo && ultimo < `${hoje.slice(0, 7)}-01` ? ultimo : null,
    },
  }
}

/** R148③ — o "entra ~": a média por dia da semana das últimas 8 semanas (a MESMA porta da Mesa), SEMPRE marcada */
export async function lerEntraPorDiaDaSemana(companyId: string, hoje: string, db: PrismaClient = prismaPadrao): Promise<EntraDoDia[]> {
  const { dias } = await lerDiasDeVenda(db, companyId, maisDias(hoje, -7 * SEMANAS_DA_MEDIA), maisDias(hoje, -1), hoje)
  return mediaPorDiaDaSemana(dias, hoje)
    .filter((m) => m.media != null && m.amostras >= MIN_AMOSTRAS_DO_DIA)
    .map((m) => ({ dow: m.dow, media: m.media! }))
}
