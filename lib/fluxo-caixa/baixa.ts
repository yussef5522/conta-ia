/**
 * ⭐⭐⭐ R150 — PAGO NÃO É VENCIDO: a BAIXA do radar (09/12/2026, lei `docs/fluxo-referencia-v1-2.html`).
 *
 * O painel VENCIDO mostrava faturas de set/out/nov e a parcela Caixa 35/37 que o dono afirma PAGAS:
 * a tela estava certa em não esconder — o DADO mentia (faltava a baixa). A cura NUNCA é esconder:
 * é CASAR com o extrato (prova) ou o dono declarar (pago por fora, com data, com rastro).
 *
 * ⛔⛔ R147④ de pé: a baixa grava SÓ a linha dela em `baixas_do_radar`. NUNCA cria/edita/apaga
 * transaction, NUNCA usa as pontes do cartão (`paidInvoiceMonth`) nem a do empréstimo
 * (`loan_installment_payments`) — as duas RECLASSIFICAM o débito no DRE e no fluxo. O débito que pagou
 * já saiu no mês em que saiu. O guard compara DRE + realizado do fluxo antes×depois.
 *
 * Esta é a ÚNICA porta: o leitor do radar (`lerItensDoRadar`) lê `baixasAtivas` daqui; as rotas gravam
 * por `baixar`/`desfazerBaixa`; o casamento automático é `casarComProvaUnica` (só prova ÚNICA e
 * EXATA vira baixa sozinha — vários ou nenhum exato = candidato pro clique do dono).
 */
import type { PrismaClient, Prisma } from '@prisma/client'
import { prisma as prismaPadrao } from '@/lib/db'
import { lerItensDoRadar, type ItemDoRadar } from './radar-de-tudo'
import { alvoDoItem, partesDoAlvoDaBaixa, destinoPadrao } from './alvo-da-baixa'

export { alvoDoItem, sobraDepoisDaBaixa, destinoPadrao, destinosPossiveis } from './alvo-da-baixa'

/** a janela DECLARADA ao redor do vencimento: paga adiantada até 5 dias; atrasada até 45 */
export const JANELA_ANTES = 5
export const JANELA_DEPOIS = 45
/** o aproximado (candidato, NUNCA baixa sozinho): ±3% — o pós-fixado debita diferente da estimativa */
export const TOLERANCIA_APROXIMADA = 0.03
export const MAX_CANDIDATOS = 8

export type OrigemDaBaixa = 'EXTRATO' | 'CASADA' | 'DONO'
/** R151 — null = baixa (pago). ROLOU/PARCIAL/PARCELOU = a fatura ROLOU (não é paga — rastro distinto) */
export type TipoDaRolagem = 'ROLOU' | 'PARCIAL' | 'PARCELOU'

export interface BaixaViva {
  id: string
  alvo: string
  valor: number
  pagoEm: string
  origem: OrigemDaBaixa
  txId: string | null
  criadaEm: string
  tipo: TipoDaRolagem | null
  /** R151 — a fatura que recebeu a rolagem ('cartao:<card>:<YYYY-MM>') */
  destino: string | null
  valorRolado: number | null
}

export interface Candidato {
  txId: string
  data: string
  descricao: string
  valor: number
  conta: string
  exato: boolean
}

const r2 = (n: number) => Math.round(n * 100) / 100
const dia = (d: Date) => d.toISOString().slice(0, 10)
const maisDias = (iso: string, n: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * 86_400_000)

/** as baixas VIVAS da empresa, por alvo (o leitor do radar desconta delas) */
export async function baixasAtivas(companyId: string, db: PrismaClient = prismaPadrao): Promise<Map<string, BaixaViva>> {
  const vivas = await db.baixaDoRadar.findMany({ where: { companyId, desfeitaEm: null }, orderBy: { criadaEm: 'desc' } })
  return new Map(vivas.map((b) => [b.alvo, paraViva(b)]))
}

function paraViva(b: { id: string; alvo: string; valor: number; pagoEm: Date; origem: string; txId: string | null; criadaEm: Date; tipo: string | null; destino: string | null; valorRolado: number | null }): BaixaViva {
  return {
    id: b.id, alvo: b.alvo, valor: b.valor, pagoEm: dia(b.pagoEm), origem: b.origem as OrigemDaBaixa, txId: b.txId, criadaEm: b.criadaEm.toISOString(),
    tipo: (b.tipo as TipoDaRolagem | null) ?? null, destino: b.destino ?? null, valorRolado: b.valorRolado ?? null,
  }
}

/** onde mora o débito que pode ter pago: conta de BANCO da empresa (investimento fora), débito efetivado,
 * fora do cartão e de qualquer ponte (pagamento de fatura / parcela já vinculados pagam OUTRA coisa) */
function whereDoDebitoLivre(companyId: string): Prisma.TransactionWhereInput {
  return {
    bankAccount: { companyId, accountType: { not: 'INVESTMENT' } },
    type: 'DEBIT',
    lifecycle: 'EFFECTED',
    businessCreditCardId: null,
    isCardPayment: false,
    loanInstallmentPaid: null,
    loanInstallmentPayments: { none: {} },
  }
}

/** os candidatos do extrato pra um vencido: exatos primeiro, depois ±3%, na janela declarada */
export async function candidatosDoExtrato(
  companyId: string,
  alvo: { valor: number; vence: string },
  db: PrismaClient = prismaPadrao,
): Promise<Candidato[]> {
  const v = Math.abs(alvo.valor)
  const tol = v * TOLERANCIA_APROXIMADA
  const [txs, usadas] = await Promise.all([
    db.transaction.findMany({
      where: {
        ...whereDoDebitoLivre(companyId),
        date: { gte: maisDias(alvo.vence, -JANELA_ANTES - 1), lte: maisDias(alvo.vence, JANELA_DEPOIS + 1) },
        OR: [{ amount: { gte: v - tol, lte: v + tol } }, { amount: { gte: -v - tol, lte: -v + tol } }],
      },
      select: { id: true, date: true, amount: true, description: true, bankAccount: { select: { name: true } } },
      orderBy: { date: 'asc' },
      take: 60,
    }),
    db.baixaDoRadar.findMany({ where: { companyId, txAtiva: { not: null } }, select: { txAtiva: true } }),
  ])
  const presas = new Set(usadas.map((u) => u.txAtiva))
  const ini = dia(maisDias(alvo.vence, -JANELA_ANTES)), fim = dia(maisDias(alvo.vence, JANELA_DEPOIS))
  return txs
    .filter((t) => !presas.has(t.id) && dia(t.date) >= ini && dia(t.date) <= fim)
    .map((t) => ({
      txId: t.id, data: dia(t.date), descricao: t.description.trim(), valor: r2(Math.abs(t.amount)),
      conta: t.bankAccount?.name?.trim() ?? '—', exato: Math.abs(Math.abs(t.amount) - v) <= 0.005,
    }))
    .sort((a, b) => Number(b.exato) - Number(a.exato) || Math.abs(a.valor - v) - Math.abs(b.valor - v) || (a.data < b.data ? -1 : 1))
    .slice(0, MAX_CANDIDATOS)
}

/** o que é baixável HOJE: os vencidos de cartão/empréstimo do radar + o resto parado de cartão */
export async function baixaveis(companyId: string, hoje: string, db: PrismaClient = prismaPadrao): Promise<ItemDoRadar[]> {
  const { itens, avisos } = await lerItensDoRadar(companyId, hoje, hoje, db)
  return [...itens.filter((i) => i.vence < hoje && alvoDoItem(i.id) != null), ...avisos.resto]
}

export class BaixaRecusada extends Error {
  constructor(public motivo: string) { super(motivo) }
}

/**
 * ⭐ A porta de GRAVAR. Recusa o que não está no painel hoje (alvo de outra empresa, não vencido,
 * já baixado), a prova que não é candidata (outra empresa, fora da janela, presa noutra baixa) e a
 * data do dono no futuro. ⛔ Grava UMA linha em `baixas_do_radar` — nada mais.
 */
export async function baixar(
  input: { companyId: string; alvo: string; origem: OrigemDaBaixa; hoje: string; txId?: string | null; pagoEm?: string | null; userId?: string | null },
  db: PrismaClient = prismaPadrao,
): Promise<BaixaViva> {
  const item = (await baixaveis(input.companyId, input.hoje, db)).find((i) => alvoDoItem(i.id) === input.alvo)
  if (!item) throw new BaixaRecusada('este vencido não está em aberto nesta empresa')
  let pagoEm: string
  let txId: string | null = null
  if (input.origem === 'DONO') {
    if (input.txId) throw new BaixaRecusada('pago por fora não tem débito do extrato')
    pagoEm = String(input.pagoEm ?? '')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(pagoEm) || Number.isNaN(Date.parse(pagoEm))) throw new BaixaRecusada('a data do pagamento é obrigatória')
    if (pagoEm > input.hoje) throw new BaixaRecusada('data no futuro')
    if (pagoEm < '2020-01-01') throw new BaixaRecusada('data inválida')
  } else {
    if (!input.txId) throw new BaixaRecusada('o débito do extrato é obrigatório')
    const c = (await candidatosDoExtrato(input.companyId, item, db)).find((x) => x.txId === input.txId)
    if (!c) throw new BaixaRecusada('este débito não é candidato deste vencido')
    if (input.origem === 'EXTRATO' && !c.exato) throw new BaixaRecusada('automático só com valor exato')
    txId = c.txId
    pagoEm = c.data
  }
  try {
    const b = await db.baixaDoRadar.create({
      data: {
        companyId: input.companyId, alvo: input.alvo, valor: item.valor, pagoEm: new Date(`${pagoEm}T12:00:00Z`),
        origem: input.origem, txId, porUserId: input.userId ?? null, ativa: input.alvo, txAtiva: txId,
      },
    })
    return paraViva(b)
  } catch (e) {
    // o índice único decide a corrida (2 cliques, 2 abas): UMA viva por alvo e UMA por débito
    if ((e as { code?: string })?.code === 'P2002') throw new BaixaRecusada('já baixado')
    throw e
  }
}

/** DESFAZER — a baixa vira rastro (carimbo), o vencido volta pro painel */
export async function desfazerBaixa(
  input: { companyId: string; id: string; userId?: string | null },
  db: PrismaClient = prismaPadrao,
): Promise<void> {
  const b = await db.baixaDoRadar.findFirst({ where: { id: input.id, companyId: input.companyId, desfeitaEm: null }, select: { id: true, tipo: true } })
  if (!b) throw new BaixaRecusada('baixa não encontrada ou já desfeita')
  const grupo = GRUPO_DO_ACORDO(b.id)
  if (b.tipo === 'PARCELOU' && (await db.parcelaFuturaPJ.count({ where: { companyId: input.companyId, grupo, realizadaTxId: { not: null } } })) > 0) {
    throw new BaixaRecusada('o banco já trouxe parcela deste acordo na fatura — desfazer pela fatura')
  }
  await db.$transaction(async (t) => {
    const r = await t.baixaDoRadar.updateMany({
      where: { id: b.id, companyId: input.companyId, desfeitaEm: null },
      data: { desfeitaEm: new Date(), desfeitaPor: input.userId ?? null, ativa: null, txAtiva: null },
    })
    if (r.count !== 1) throw new BaixaRecusada('baixa não encontrada ou já desfeita')
    // R151 s3 — desfazer APAGA o plano (as previsões são deste acordo e de mais ninguém)
    if (b.tipo === 'PARCELOU') await t.parcelaFuturaPJ.deleteMany({ where: { companyId: input.companyId, grupo, realizadaTxId: null } })
  })
}

export interface BaixaDoRastro extends BaixaViva {
  desfeitaEm: string | null
  /** o nome do que foi baixado (fatura do cartão · mês / contrato · parcela) */
  quem: string
  /** R151 — o mês curto da destino ("dez") e o plano do s3 (N parcelas, Σ, 1º e último mês) */
  destinoMes: string | null
  plano: { n: number; total: number; de: string; ate: string } | null
  /** a prova (EXTRATO/CASADA): a linha do extrato */
  prova: { data: string; descricao: string; valor: number; conta: string } | null
}

const MES3 = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']

/** as baixas da empresa pro rastro (vivas primeiro) — o ⓘ e o DESFAZER leem daqui. SÓ LEITURA. */
export async function lerBaixas(companyId: string, db: PrismaClient = prismaPadrao, limite = 20): Promise<BaixaDoRastro[]> {
  const linhas = await db.baixaDoRadar.findMany({ where: { companyId }, orderBy: [{ desfeitaEm: { sort: 'asc', nulls: 'first' } }, { criadaEm: 'desc' }], take: limite })
  if (linhas.length === 0) return []
  const cardIds = new Set<string>(), parcelaIds = new Set<string>()
  for (const b of linhas) {
    const [tipo, id] = b.alvo.split(':')
    if (tipo === 'cartao') cardIds.add(id)
    else if (tipo === 'parcela') parcelaIds.add(id)
  }
  const txIds = linhas.map((b) => b.txId).filter((x): x is string => !!x)
  const acordos = linhas.filter((b) => b.tipo === 'PARCELOU').map((b) => GRUPO_DO_ACORDO(b.id))
  const planos = acordos.length ? await db.parcelaFuturaPJ.findMany({ where: { companyId, grupo: { in: acordos } }, select: { grupo: true, mes: true, valor: true } }) : []
  const [cards, parcelas, txs] = await Promise.all([
    cardIds.size ? db.businessCreditCard.findMany({ where: { id: { in: [...cardIds] }, companyId }, select: { id: true, name: true } }) : [],
    parcelaIds.size ? db.loanInstallment.findMany({ where: { id: { in: [...parcelaIds] }, loan: { companyId } }, select: { id: true, number: true, loan: { select: { lender: true, termMonths: true } } } }) : [],
    txIds.length ? db.transaction.findMany({ where: { id: { in: txIds }, bankAccount: { companyId } }, select: { id: true, date: true, description: true, amount: true, bankAccount: { select: { name: true } } } }) : [],
  ])
  const nomeCartao = new Map(cards.map((c) => [c.id, c.name.trim()]))
  const nomeParcela = new Map(parcelas.map((p) => [p.id, `${p.loan.lender} · parcela ${p.number}/${p.loan.termMonths}`]))
  const txPor = new Map(txs.map((t) => [t.id, t]))
  return linhas.map((b) => {
    const [tipo, id, mes] = b.alvo.split(':')
    const quem = tipo === 'cartao' ? `fatura ${nomeCartao.get(id) ?? 'cartão'} · ${MES3[Number(mes.slice(5, 7)) - 1]}` : nomeParcela.get(id) ?? 'parcela'
    const t = b.txId ? txPor.get(b.txId) : undefined
    const doPlano = b.tipo === 'PARCELOU' ? planos.filter((p) => p.grupo === GRUPO_DO_ACORDO(b.id)).sort((x, y) => (x.mes < y.mes ? -1 : 1)) : []
    return {
      ...paraViva(b), desfeitaEm: b.desfeitaEm ? b.desfeitaEm.toISOString() : null, quem,
      destinoMes: b.destino ? MES3[Number(b.destino.slice(-2)) - 1] : null,
      plano: doPlano.length ? { n: doPlano.length, total: r2(doPlano.reduce((a, p) => a + p.valor, 0)), de: doPlano[0].mes, ate: doPlano.at(-1)!.mes } : null,
      prova: t ? { data: dia(t.date), descricao: t.description.trim(), valor: r2(Math.abs(t.amount)), conta: t.bankAccount?.name?.trim() ?? '—' } : null,
    }
  })
}

/**
 * ⭐ R150② — o CASAMENTO AUTOMÁTICO. Pra cada baixável: exatamente UM débito ao centavo na janela →
 * baixa com prova (origem EXTRATO). Vários exatos ou nenhum → NÃO baixa: vira candidato pro dono.
 * `gravar: false` = só mede (a sonda de prod roda assim).
 */
export async function casarComProvaUnica(
  companyId: string,
  hoje: string,
  db: PrismaClient = prismaPadrao,
  opts: { gravar: boolean; userId?: string | null } = { gravar: true },
): Promise<{ baixadas: Array<{ alvo: string; txId: string }>; semProva: Array<{ alvo: string; exatos: number; aproximados: number }> }> {
  const baixadas: Array<{ alvo: string; txId: string }> = []
  const semProva: Array<{ alvo: string; exatos: number; aproximados: number }> = []
  for (const item of await baixaveis(companyId, hoje, db)) {
    const alvo = alvoDoItem(item.id)!
    const cands = await candidatosDoExtrato(companyId, item, db)
    const exatos = cands.filter((c) => c.exato)
    if (exatos.length === 1) {
      try {
        if (opts.gravar) await baixar({ companyId, alvo, origem: 'EXTRATO', hoje, txId: exatos[0].txId, userId: opts.userId }, db)
        baixadas.push({ alvo, txId: exatos[0].txId })
      } catch (e) {
        // a prova foi presa por outro alvo nesta mesma passada (o índice único decide) → candidato
        if (!(e instanceof BaixaRecusada)) throw e
        semProva.push({ alvo, exatos: 1, aproximados: cands.length - 1 })
      }
    } else {
      semProva.push({ alvo, exatos: exatos.length, aproximados: cands.length - exatos.length })
    }
  }
  return { baixadas, semProva }
}

// ════════════════════════════════════════════════════════════════════════════════════════════════
// ⭐⭐⭐ R151 — A FATURA QUE ROLA (09/12/2026, lei `docs/fluxo-referencia-v1-2.html`).
// Fatura de cartão não paga no vencimento ROLA pro ciclo seguinte (o banco soma o saldo, com encargos,
// na fatura nova). "paguei ✓" mentiria; deixar no vencido contaria a dívida 2× quando a destino fechar.
// Os 3 sabores gravam pela MESMA tabela (o único `ativa` faz "baixada E rolada" ser impossível):
//   s1 ROLOU    → a fatura inteira vai pra destino (default: a PRÓXIMA do MESMO cartão).
//   s2 PARCIAL  → um débito do extrato pagou parte (prova) + o resto rolou: parcial + rolado = fatura AO CENTAVO.
//   s3 PARCELOU → o banco parcelou: N parcelas DO CONTRATO viram previsões do cartão (business_card_installments,
//                 grupo 'acordo:<id>' — a MESMA mecânica do cartão encerrado/Mercado Pago, R53) e entram no radar.
// ⛔ ZERO encargo calculado aqui: a destino vale o que o sistema tem (piso enquanto aberta, o real quando fechar);
// as parcelas são as do contrato. ⛔ NUNCA cria/edita/apaga transaction, NUNCA toca DRE.
// ════════════════════════════════════════════════════════════════════════════════════════════════

/** o grupo das previsões de um acordo de parcelamento (s3) — o desfazer apaga por ele */
export const GRUPO_DO_ACORDO = (baixaId: string) => `acordo:${baixaId}`
export const MAX_PARCELAS_DO_ACORDO = 48

const partesDoAlvo = partesDoAlvoDaBaixa

/** s2 — os débitos do extrato que podem ter pago PARTE da fatura: livres, na janela, MENORES que ela */
export async function candidatosParciais(
  companyId: string,
  alvo: { valor: number; vence: string },
  db: PrismaClient = prismaPadrao,
): Promise<Candidato[]> {
  const v = Math.abs(alvo.valor)
  const [txs, usadas] = await Promise.all([
    db.transaction.findMany({
      where: {
        ...whereDoDebitoLivre(companyId),
        date: { gte: maisDias(alvo.vence, -JANELA_ANTES - 1), lte: maisDias(alvo.vence, JANELA_DEPOIS + 1) },
        OR: [{ amount: { gt: 0.005, lt: v - 0.005 } }, { amount: { lt: -0.005, gt: -v + 0.005 } }],
      },
      select: { id: true, date: true, amount: true, description: true, bankAccount: { select: { name: true } } },
      orderBy: { amount: 'desc' },
      take: 200,
    }),
    db.baixaDoRadar.findMany({ where: { companyId, txAtiva: { not: null } }, select: { txAtiva: true } }),
  ])
  const presas = new Set(usadas.map((u) => u.txAtiva))
  const ini = dia(maisDias(alvo.vence, -JANELA_ANTES)), fim = dia(maisDias(alvo.vence, JANELA_DEPOIS))
  return txs
    .filter((t) => !presas.has(t.id) && dia(t.date) >= ini && dia(t.date) <= fim)
    .map((t) => ({ txId: t.id, data: dia(t.date), descricao: t.description.trim(), valor: r2(Math.abs(t.amount)), conta: t.bankAccount?.name?.trim() ?? '—', exato: false }))
    .sort((a, b) => b.valor - a.valor || (a.data < b.data ? -1 : 1))
    .slice(0, MAX_CANDIDATOS)
}

export type PedidoDeRolagem =
  | { sabor: 'TUDO'; destino?: string | null }
  | { sabor: 'PARTE'; destino?: string | null; txId: string; valorRolado: number }
  | { sabor: 'PARCELEI'; parcelas: Array<{ mes: string; valor: number }> }

/**
 * ⭐ A porta de ROLAR (R151). Recusa: alvo que não é fatura de cartão em aberto nesta empresa, destino de
 * OUTRO cartão / mês que não vem depois / destino já baixada, parcial que não é candidato, parcial + rolado
 * ≠ fatura ao centavo, plano sem parcela / com mês repetido, fora de ordem ou antes da fatura velha.
 * ⛔ Grava a linha em `baixas_do_radar` (+ as previsões do acordo no s3) — nada mais.
 */
export async function rolar(
  input: { companyId: string; alvo: string; hoje: string; userId?: string | null } & PedidoDeRolagem,
  db: PrismaClient = prismaPadrao,
): Promise<BaixaViva> {
  const origem = partesDoAlvo(input.alvo)
  if (!origem) throw new BaixaRecusada('só fatura de cartão rola')
  const item = (await baixaveis(input.companyId, input.hoje, db)).find((i) => alvoDoItem(i.id) === input.alvo)
  if (!item) throw new BaixaRecusada('esta fatura não está vencida em aberto nesta empresa')
  const quando = new Date(`${input.hoje}T12:00:00Z`)
  const base = { companyId: input.companyId, alvo: input.alvo, valor: item.valor, pagoEm: quando, porUserId: input.userId ?? null, ativa: input.alvo }

  const criar = async (data: Prisma.BaixaDoRadarUncheckedCreateInput, plano?: Array<{ mes: string; valor: number }>) => {
    try {
      const b = await db.$transaction(async (t) => {
        const b = await t.baixaDoRadar.create({ data })
        if (plano?.length) {
          await t.parcelaFuturaPJ.createMany({
            data: plano.map((p, k) => ({
              companyId: input.companyId, cardId: origem.cardId, grupo: GRUPO_DO_ACORDO(b.id),
              descricao: `parcelamento da fatura ${MES3[Number(origem.mes.slice(5, 7)) - 1]}/${origem.mes.slice(2, 4)}`,
              numero: k + 1, total: plano.length, valor: r2(p.valor), mes: p.mes,
              // ⚠️ sem compra de origem: o "de onde veio" é o ACORDO (a linha da baixa), não uma transaction
              origemTxId: GRUPO_DO_ACORDO(b.id),
            })),
          })
        }
        return b
      })
      return paraViva(b)
    } catch (e) {
      if (e instanceof BaixaRecusada) throw e
      if ((e as { code?: string })?.code === 'P2002') throw new BaixaRecusada('já resolvida (baixada ou rolada)')
      throw e
    }
  }

  if (input.sabor === 'PARCELEI') {
    const ps = input.parcelas ?? []
    if (ps.length === 0 || ps.length > MAX_PARCELAS_DO_ACORDO) throw new BaixaRecusada(`o plano tem de 1 a ${MAX_PARCELAS_DO_ACORDO} parcelas`)
    for (let k = 0; k < ps.length; k++) {
      if (!/^\d{4}-\d{2}$/.test(ps[k].mes)) throw new BaixaRecusada('mês da parcela inválido')
      if (!(ps[k].valor > 0.005) || !Number.isFinite(ps[k].valor)) throw new BaixaRecusada('valor da parcela tem que ser maior que zero')
      if (ps[k].mes <= origem.mes) throw new BaixaRecusada('a 1ª parcela vem depois da fatura parcelada')
      if (k > 0 && ps[k].mes <= ps[k - 1].mes) throw new BaixaRecusada('um mês por parcela, em ordem')
    }
    return criar({ ...base, origem: 'DONO', tipo: 'PARCELOU', txId: null, txAtiva: null }, ps)
  }

  const destino = input.destino ?? destinoPadrao(input.alvo)!
  const d = partesDoAlvo(destino)
  if (!d || d.cardId !== origem.cardId) throw new BaixaRecusada('a destino é uma fatura do MESMO cartão')
  if (d.mes <= origem.mes) throw new BaixaRecusada('a destino vem depois da fatura que rolou')
  if ((await baixasAtivas(input.companyId, db)).has(destino)) throw new BaixaRecusada('a fatura destino já está baixada — rolar pra ela esconderia a dívida')

  if (input.sabor === 'TUDO') {
    return criar({ ...base, origem: 'DONO', tipo: 'ROLOU', destino, valorRolado: item.valor, txId: null, txAtiva: null })
  }
  if (!input.txId) throw new BaixaRecusada('o débito parcial do extrato é obrigatório')
  const c = (await candidatosParciais(input.companyId, item, db)).find((x) => x.txId === input.txId)
  if (!c) throw new BaixaRecusada('este débito não é candidato a pagamento parcial desta fatura')
  const rolado = r2(Number(input.valorRolado))
  // ⛔ a validação dura do s2: parcial casado + rolado = fatura AO CENTAVO
  if (!Number.isFinite(rolado) || rolado <= 0 || Math.abs(r2(c.valor + rolado) - r2(item.valor)) > 0.005) {
    throw new BaixaRecusada(`parcial ${c.valor.toFixed(2)} + rolado ${Number.isFinite(rolado) ? rolado.toFixed(2) : '?'} ≠ fatura ${item.valor.toFixed(2)}`)
  }
  return criar({ ...base, origem: 'CASADA', tipo: 'PARCIAL', destino, valorRolado: rolado, txId: c.txId, txAtiva: c.txId, pagoEm: new Date(`${c.data}T12:00:00Z`) })
}

/** R151 — o que cada fatura DESTINO recebeu (o ⓘ "inclui rolagem X de <mês>" só LÊ isto) */
export function rolagensPorDestino(baixas: Map<string, BaixaViva>): Map<string, Array<{ valor: number; de: string }>> {
  const m = new Map<string, Array<{ valor: number; de: string }>>()
  for (const b of baixas.values()) {
    if (!b.destino || b.valorRolado == null) continue
    const de = b.alvo.split(':')[2] ?? ''
    m.set(b.destino, [...(m.get(b.destino) ?? []), { valor: b.valorRolado, de }])
  }
  return m
}
