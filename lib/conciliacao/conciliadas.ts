/**
 * ⭐⭐⭐ R114 — A CONCILIADA MORA NA MESA: o leitor da vista "✓ conciliadas" (01/12/2026, lei v6).
 *
 * A unidade é a LINHA DO BANCO que foi resolvida por casamento (par 1:1, grupo N:1) ou por decisão
 * do dono (avulsa). Por isso:
 *   · o GRUPO chega INTEIRO — ele é UMA linha do banco com N contas, nunca N itens que um corte de
 *     página parte ao meio (o bug da tela antiga, que montava o grupo no navegador a partir da
 *     página atual de 25);
 *   · a AVULSA entra no MESMO índice — ela aparece sempre que casa com o filtro, tenha a busca
 *     achado par ou não (na tela antiga ela sumia junto com a seção de pares).
 * A busca acha por EXTRATO, conta, fornecedor, VALOR e Nº DA NOTA (a antiga só olhava a descrição
 * da conta). Rolagem contínua: lotes de 100 com cursor (R97) — nada de 25/página.
 *
 * ⚠️ O índice leve do período é lido inteiro e filtrado aqui (a `casaBusca` da casa: caixa e acento,
 * igual em SQLite e Postgres); só o LOTE de 100 é hidratado. Filtrar no app uma lista já paginada
 * perderia item fora da página — a armadilha do `take` que esta casa já pagou quatro vezes.
 */
import type { PrismaClient, Prisma } from '@prisma/client'
import { casaBusca } from '@/lib/busca-texto'
import { idsDaNota, valorDaBusca } from '@/lib/contas-pagar/busca'
import { ehFilhoDaDiferenca } from './diferenca-financeira'
import { WHERE_ORIGEM_DO_EXTRATO } from './origem-do-extrato'
import { anteriorDoRastro, type EsperadoDoDesfazer } from './desfazer-da-mesa'
import { diaDoBrasil } from '@/lib/margem/dia'

export const LOTE_DAS_CONCILIADAS = 100
/**
 * ⭐⭐ v7 R118 (01/12) — A VISTA CONTA TUDO: os 7 tipos com chip. Cada linha do banco tem UM tipo só
 * (a régua anti-dupla: a precedência de `tipoDaLinha`) — por isso o contador da porta É a soma dos
 * chips. ⛔ O mock da lei somou a avulsa duas vezes (ela tem categoria e caía também em "só
 * categoria"); aqui ela é avulsa e nada mais.
 */
export const CHIPS_DA_VISTA = ['casamento', 'avulsa', 'parcela', 'fatura', 'aporte', 'transferencia', 'categoria'] as const
export type ChipDaVista = (typeof CHIPS_DA_VISTA)[number]
export const FILTROS_DAS_CONCILIADAS = ['todas', ...CHIPS_DA_VISTA, 'comDiferenca'] as const
export type FiltroDasConciliadas = (typeof FILTROS_DAS_CONCILIADAS)[number]
export type TipoDaConciliada = 'par' | 'grupo' | 'avulsa' | 'parcela' | 'fatura' | 'aporte' | 'transferencia' | 'categoria'
export const chipDoTipo = (t: TipoDaConciliada): ChipDaVista => (t === 'par' || t === 'grupo' ? 'casamento' : t)
/** ⭐ o desfazer de cada tipo (lei: DESFAZER_POR_TIPO) — transferência é o unpair; o resto, a porta da mesa */
export const DESFAZER_DO_TIPO: Readonly<Record<ChipDaVista, { modo: 'mesa' | 'unpair'; esperado: EsperadoDoDesfazer | null }>> = {
  casamento: { modo: 'mesa', esperado: 'CASAMENTO' }, avulsa: { modo: 'mesa', esperado: 'AVULSA' },
  parcela: { modo: 'mesa', esperado: 'PARCELA' }, fatura: { modo: 'mesa', esperado: 'FATURA' }, aporte: { modo: 'mesa', esperado: 'APORTE' },
  transferencia: { modo: 'unpair', esperado: null }, categoria: { modo: 'mesa', esperado: 'CATEGORIA' },
}

export interface PedidoDasConciliadas {
  companyId: string
  /** YYYY-MM-DD — o dia do EXTRATO */
  de: string
  ate: string
  bancoId?: string | null
  busca?: string | null
  filtro?: FiltroDasConciliadas
  cursor?: string | null
  limite?: number
}

export interface ContaCasadaDTO {
  id: string
  descricao: string
  valor: number
  vencimento: string | null
  nota: string | null
  categoria: { id: string; nome: string } | null
}

export interface ConciliadaDTO {
  linhaId: string
  tipo: TipoDaConciliada
  data: string
  banco: { id: string | null; nome: string }
  descricao: string
  /** com sinal: saída negativa */
  valor: number
  contas: ContaCasadaDTO[]
  /** par: a da conta · avulsa: a da linha · grupo: a comum a todas (null se misturadas) */
  categoria: { id: string; nome: string } | null
  /** a categoria da LINHA do banco (a que o Fluxo de Caixa lê — herdada da conta no casar) */
  categoriaDaLinha: string | null
  diferenca: { valor: number; motivo: string | null; destino: string | null; filho: boolean } | null
  avulsa: { motivo: string | null } | null
  quem: string | null
  quando: string | null
  /** R115 · 2.4 — o efeito em números DAQUELA linha, pra confirmação inline */
  efeitoDoDesfazer: string
  /** ⭐ R118 — o chip do tipo, o ALVO visível dos tipos novos e como se desfaz */
  chip: ChipDaVista
  alvo: string | null
  transferGroupId: string | null
  desfazer: { modo: 'mesa' | 'unpair'; esperado: EsperadoDoDesfazer | null }
}

export type ContagensDasConciliadas = Record<'todas' | ChipDaVista | 'comDiferenca', number>
const contagensZeradas = (): ContagensDasConciliadas => ({ todas: 0, casamento: 0, avulsa: 0, parcela: 0, fatura: 0, aporte: 0, transferencia: 0, categoria: 0, comDiferenca: 0 })

export interface RespostaDasConciliadas {
  itens: ConciliadaDTO[]
  proximo: string | null
  contagens: ContagensDasConciliadas
}

const r2 = (n: number) => Math.round(n * 100) / 100
const fmt = (n: number) => n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/**
 * ⛔ REGRA 13 — `NOT startsWith` sobre coluna NULLABLE é lógica de três valores: o par comum tem
 * `reconcileGroupId = NULL`, e `NOT (NULL LIKE 'dif-%')` é NULL → a linha SUMIRIA. O nulo é
 * declarado PRIMEIRO, explícito.
 */
const NAO_E_FILHO_DA_DIFERENCA: Prisma.TransactionWhereInput = {
  OR: [{ reconcileGroupId: null }, { NOT: { reconcileGroupId: { startsWith: 'dif-' } } }],
}

/** o `where` da conciliada: linha da empresa com casamento OU com avulsa confirmada */
/**
 * ⭐⭐ R118 — O UNIVERSO: a linha do EXTRATO (a porta `WHERE_ORIGEM_DO_EXTRATO`, a mesma da caixa)
 * resolvida por QUALQUER caminho. ⛔ É a união EXATA dos 7 tipos de `tipoDaLinha` — toda linha que
 * entra aqui ganha um tipo, e por isso `count(universo)` = soma dos chips (o contador da porta).
 */
export function ondeConciliada(companyId: string, avulsaIds: readonly string[]): Prisma.TransactionWhereInput {
  return {
    bankAccount: { companyId },
    ...WHERE_ORIGEM_DO_EXTRATO,
    OR: [
      { reconciledFrom: { some: { AND: [NAO_E_FILHO_DA_DIFERENCA, { NOT: { origin: 'ADJUSTMENT' } }] } } },
      ...(avulsaIds.length ? [{ id: { in: [...avulsaIds] } }] : []),
      { loanInstallmentPayments: { some: {} } },
      { isCardPayment: true, businessCreditCardId: { not: null } },
      { investmentContribution: { isNot: null } },
      { transferGroupId: { not: null } },
      { status: 'RECONCILED', categoryId: { not: null } },
    ],
  }
}

const diaIni = (d: string) => new Date(`${d}T00:00:00.000Z`)
const diaFim = (d: string) => new Date(`${d}T23:59:59.999Z`)

/** ⭐ a porta "✓ conciliadas · N" (N do período) + o "desde o começo" */
export async function contarConciliadas(db: PrismaClient, companyId: string, de: string, ate: string): Promise<{ noPeriodo: number; desdeOComeco: number }> {
  const avulsaIds = (await db.conciliacaoAvulsaConfirmada.findMany({ where: { companyId }, select: { transactionId: true } })).map((a) => a.transactionId)
  const onde = ondeConciliada(companyId, avulsaIds)
  const [noPeriodo, desdeOComeco] = await Promise.all([
    db.transaction.count({ where: { AND: [onde, { date: { gte: diaIni(de), lte: diaFim(ate) } }] } }),
    db.transaction.count({ where: onde }),
  ])
  return { noPeriodo, desdeOComeco }
}

interface Indice {
  id: string; date: Date; amount: number; type: string; description: string
  status: string; categoryId: string | null; isCardPayment: boolean; businessCreditCardId: string | null; transferGroupId: string | null; transferDirection: string | null
  reconciledFrom: { id: string; origin: string; reconcileGroupId: string | null; description: string; amount: number; supplier: { razaoSocial: string; nomeFantasia: string | null } | null }[]
  loanInstallmentPayments: { installment: { number: number; loan: { lender: string; contractNumber: string | null } } }[]
  investmentContribution: { contract: { nome: string } } | null
  category: { name: string } | null
  businessCreditCard: { name: string } | null
}
const SELECT_DO_INDICE = {
  id: true, date: true, amount: true, type: true, description: true,
  status: true, categoryId: true, isCardPayment: true, businessCreditCardId: true, transferGroupId: true, transferDirection: true,
  reconciledFrom: { select: { id: true, origin: true, reconcileGroupId: true, description: true, amount: true, supplier: { select: { razaoSocial: true, nomeFantasia: true } } } },
  loanInstallmentPayments: { select: { installment: { select: { number: true, loan: { select: { lender: true, contractNumber: true } } } } } },
  investmentContribution: { select: { contract: { select: { nome: true } } } },
  category: { select: { name: true } },
  businessCreditCard: { select: { name: true } },
} as const

/**
 * ⭐ R118 — UM tipo por linha, nesta ORDEM (a régua anti-dupla): casamento → avulsa → parcela →
 * fatura → aporte → transferência → só categoria. O vínculo mais forte primeiro.
 */
export function tipoDaLinha(l: Pick<Indice, 'reconciledFrom' | 'loanInstallmentPayments' | 'isCardPayment' | 'businessCreditCardId' | 'investmentContribution' | 'transferGroupId' | 'status' | 'categoryId'>, ehAvulsa: boolean): TipoDaConciliada | null {
  const contas = l.reconciledFrom.filter((r) => !ehFilhoDaDiferenca(r) && r.origin !== 'ADJUSTMENT')
  if (contas.length > 1) return 'grupo'
  if (contas.length === 1) return 'par'
  if (ehAvulsa) return 'avulsa'
  if (l.loanInstallmentPayments.length) return 'parcela'
  if (l.isCardPayment && l.businessCreditCardId) return 'fatura'
  if (l.investmentContribution) return 'aporte'
  if (l.transferGroupId) return 'transferencia'
  if (l.status === 'RECONCILED' && l.categoryId) return 'categoria'
  return null
}

function classificar(l: Indice, ehAvulsa: boolean) {
  const contas = l.reconciledFrom.filter((r) => !ehFilhoDaDiferenca(r) && r.origin !== 'ADJUSTMENT')
  const ajustes = l.reconciledFrom.filter((r) => r.origin === 'ADJUSTMENT')
  const tipo = tipoDaLinha(l, ehAvulsa)
  const soma = contas.reduce((s, c) => s + Math.abs(c.amount), 0)
  const temDiferenca = (tipo === 'par' || tipo === 'grupo') && (ajustes.length > 0 || Math.abs(r2(Math.abs(l.amount) - soma)) >= 0.01)
  return { tipo, contas, temDiferenca }
}

/** "1123" (inteiro) também é valor — o dono digita como lê; "700,47" vem pela régua da casa */
function valorDoTermo(q: string): number | null {
  const v = valorDaBusca(q)
  if (v != null) return v
  return /^\d{1,7}$/.test(q.trim()) ? Number(q.trim()) : null
}

export function passaNoFiltro(tipo: TipoDaConciliada, temDiferenca: boolean, f: FiltroDasConciliadas): boolean {
  if (f === 'todas') return true
  if (f === 'comDiferenca') return temDiferenca
  return chipDoTipo(tipo) === f
}

export const cursorDe = (i: { date: Date; id: string }) => `${i.date.toISOString()}|${i.id}`

export async function lerConciliadas(db: PrismaClient, p: PedidoDasConciliadas): Promise<RespostaDasConciliadas> {
  const limite = Math.min(Math.max(p.limite ?? LOTE_DAS_CONCILIADAS, 1), LOTE_DAS_CONCILIADAS)
  const filtro = p.filtro ?? 'todas'
  const avulsas = await db.conciliacaoAvulsaConfirmada.findMany({ where: { companyId: p.companyId }, select: { transactionId: true, motivo: true, criadoEm: true, confirmadoPorId: true } })
  const avulsaPorTx = new Map(avulsas.map((a) => [a.transactionId, a]))

  const indice: Indice[] = await db.transaction.findMany({
    where: {
      AND: [
        ondeConciliada(p.companyId, [...avulsaPorTx.keys()]),
        { date: { gte: diaIni(p.de), lte: diaFim(p.ate) } },
        ...(p.bancoId ? [{ bankAccountId: p.bancoId }] : []),
      ],
    },
    select: SELECT_DO_INDICE,
  }) as unknown as Indice[]

  // ── a busca: extrato · conta · fornecedor · valor · nº da nota ──
  const q = (p.busca ?? '').trim()
  let achados = indice
  if (q) {
    const notas = new Set(await idsDaNota(db, p.companyId, q))
    const v = valorDoTermo(q)
    const bateValor = (n: number) => v != null && Math.abs(Math.abs(n) - v) <= 0.005
    // ⭐ R118 — a busca também acha pelo ALVO dos tipos novos (contrato, cartão, investimento, categoria)
    const doAlvo = (l: Indice) => [l.category?.name, l.businessCreditCard?.name, l.investmentContribution?.contract.nome,
      ...l.loanInstallmentPayments.map((p) => `${p.installment.loan.lender} ${p.installment.loan.contractNumber ?? ''}`)].some((t) => !!t && casaBusca(t, q))
    achados = indice.filter((l) => casaBusca(l.description ?? '', q) || bateValor(l.amount) || doAlvo(l)
      || l.reconciledFrom.some((c) => casaBusca(c.description ?? '', q) || casaBusca(c.supplier?.nomeFantasia ?? c.supplier?.razaoSocial ?? '', q) || bateValor(c.amount) || notas.has(c.id)))
  }

  const contagens = contagensZeradas()
  const lista: { l: Indice; tipo: TipoDaConciliada; temDiferenca: boolean }[] = []
  for (const l of achados) {
    const c = classificar(l, avulsaPorTx.has(l.id))
    if (!c.tipo) continue
    contagens.todas++
    contagens[chipDoTipo(c.tipo)]++
    if (c.temDiferenca) contagens.comDiferenca++
    if (passaNoFiltro(c.tipo, c.temDiferenca, filtro)) lista.push({ l, tipo: c.tipo, temDiferenca: c.temDiferenca })
  }
  lista.sort((a, b) => b.l.date.getTime() - a.l.date.getTime() || (a.l.id < b.l.id ? 1 : a.l.id > b.l.id ? -1 : 0))
  const inicio = p.cursor ? lista.findIndex((x) => cursorDe(x.l) === p.cursor) + 1 : 0
  const lote = lista.slice(Math.max(inicio, 0), Math.max(inicio, 0) + limite)
  const proximo = Math.max(inicio, 0) + limite < lista.length && lote.length ? cursorDe(lote[lote.length - 1].l) : null

  return { itens: await hidratar(db, p.companyId, lote, avulsaPorTx), proximo, contagens }
}

async function hidratar(
  db: PrismaClient, companyId: string,
  lote: { l: Indice; tipo: TipoDaConciliada }[],
  avulsaPorTx: Map<string, { motivo: string | null; criadoEm: Date; confirmadoPorId: string | null }>,
): Promise<ConciliadaDTO[]> {
  if (!lote.length) return []
  const linhaIds = lote.map((x) => x.l.id)
  const [linhas, filhos] = await Promise.all([
    db.transaction.findMany({
      where: { id: { in: linhaIds } },
      select: {
        id: true, date: true, bankAccountId: true, transferGroupId: true, paidInvoiceMonth: true,
        bankAccount: { select: { id: true, name: true } }, category: { select: { id: true, name: true } },
        businessCreditCard: { select: { name: true } },
        investmentContribution: { select: { competencia: true, contract: { select: { nome: true } } } },
        loanInstallmentPayments: { select: { installment: { select: { id: true, number: true, loan: { select: { lender: true, contractNumber: true } } } } } },
      },
    }),
    db.transaction.findMany({
      where: { reconciledWithId: { in: linhaIds } },
      select: {
        id: true, reconciledWithId: true, origin: true, reconcileGroupId: true, description: true, amount: true, dueDate: true,
        category: { select: { id: true, name: true } },
      },
      orderBy: { amount: 'desc' },
    }),
  ])
  /**
   * ⚠️ O ajuste de grupo antigo (B.4.1) nasce com `reconciledWithId = NULL` — só o `reconcileGroupId`
   * o liga ao casamento. Ele entra pela porta do grupo, senão o "sai do DRE" mentiria por omissão.
   */
  const gruposDasContas = [...new Set(filhos.filter((f) => f.origin !== 'ADJUSTMENT' && f.reconcileGroupId && !f.reconcileGroupId.startsWith('dif-')).map((f) => f.reconcileGroupId!))]
  if (gruposDasContas.length) {
    const soltos = await db.transaction.findMany({
      where: { reconcileGroupId: { in: gruposDasContas }, origin: 'ADJUSTMENT', reconciledWithId: null },
      select: { id: true, reconciledWithId: true, origin: true, reconcileGroupId: true, description: true, amount: true, dueDate: true, category: { select: { id: true, name: true } } },
    })
    for (const a of soltos) {
      const dono = filhos.find((f) => f.reconcileGroupId === a.reconcileGroupId && f.origin !== 'ADJUSTMENT')
      if (dono) filhos.push({ ...a, reconciledWithId: dono.reconciledWithId })
    }
  }
  const contaIds = filhos.filter((f) => f.origin !== 'ADJUSTMENT').map((f) => f.id)
  const [links, auditorias, usuarios] = await Promise.all([
    contaIds.length ? db.stockPayableLink.findMany({ where: { companyId, transactionId: { in: contaIds } }, select: { transactionId: true, chave: true } }) : [],
    contaIds.length
      ? db.auditLog.findMany({ where: { companyId, entityType: 'Reconciliation', action: 'UPDATE', entityId: { in: contaIds } }, orderBy: { timestamp: 'desc' }, select: { entityId: true, userName: true, timestamp: true, metadata: true } })
      : [],
    (() => {
      const ids = lote.map((x) => avulsaPorTx.get(x.l.id)?.confirmadoPorId).filter((x): x is string => !!x)
      return ids.length ? db.user.findMany({ where: { id: { in: [...new Set(ids)] } }, select: { id: true, name: true } }) : []
    })(),
  ])
  const linhaPorId = new Map(linhas.map((l) => [l.id, l]))

  // ── ⭐ R118 — o que os TIPOS NOVOS precisam: o outro lado do par, os pedaços da parcela, o rastro ──
  const grupos = [...new Set(linhas.map((l) => l.transferGroupId).filter((g): g is string => !!g))]
  const parcelasIds = [...new Set(linhas.flatMap((l) => l.loanInstallmentPayments.map((p) => p.installment.id)))]
  const [outrosLados, pedacos, rastrosDaLinha] = await Promise.all([
    grupos.length ? db.transaction.findMany({ where: { transferGroupId: { in: grupos } }, select: { id: true, transferGroupId: true, amount: true, transferDirection: true, date: true, bankAccount: { select: { name: true } } } }) : [],
    parcelasIds.length ? db.loanInstallmentPayment.findMany({ where: { installmentId: { in: parcelasIds } }, select: { installmentId: true, transaction: { select: { id: true, date: true, bankAccountId: true } } } }) : [],
    db.auditLog.findMany({ where: { companyId, entityType: 'Transaction', entityId: { in: linhaIds } }, orderBy: { timestamp: 'desc' }, select: { entityId: true, userName: true, timestamp: true, metadata: true } }),
  ])
  // ⚠️ as DUAS pontas do par podem estar no mesmo lote — o outro lado é a ponta do grupo que NÃO é a linha
  const outroLadoDe = (grupo: string, linhaId: string) => outrosLados.find((o) => o.transferGroupId === grupo && o.id !== linhaId)
  const rastroPorLinha = new Map<string, typeof rastrosDaLinha>()
  for (const r of rastrosDaLinha) rastroPorLinha.set(r.entityId, [...(rastroPorLinha.get(r.entityId) ?? []), r])
  /** o GESTO vivo da linha: o mais novo que não é desfazer nem a nota do antes (um desfazer antes dele = não há) */
  const gestoVivo = (id: string) => {
    for (const r of rastroPorLinha.get(id) ?? []) {
      let m: Record<string, unknown> = {}
      try { m = r.metadata ? JSON.parse(r.metadata) : {} } catch { m = {} }
      if (m.gesto === 'DESFAZER' || m.gesto === 'DESFAZER_PAR') return null
      if (m.gesto === 'ANTES_DO_GESTO') continue
      return { quem: r.userName, quando: r.timestamp }
    }
    return null
  }
  const mes = (ym: string | null) => (ym ? `${['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'][Number(ym.slice(5, 7)) - 1]}/${ym.slice(0, 4)}` : '—')
  const dm = (d: Date) => `${d.toISOString().slice(8, 10)}/${d.toISOString().slice(5, 7)}`
  const nomeDaCategoria = new Map<string, string>()
  const anteriores = new Map<string, string | null | undefined>()
  for (const { l, tipo } of lote) if (tipo === 'categoria') anteriores.set(l.id, anteriorDoRastro((rastroPorLinha.get(l.id) ?? []).map((r) => r.metadata)))
  const idsAnteriores = [...anteriores.values()].filter((x): x is string => !!x)
  if (idsAnteriores.length) for (const c of await db.category.findMany({ where: { id: { in: idsAnteriores } }, select: { id: true, name: true } })) nomeDaCategoria.set(c.id, c.name)
  const notaDe = new Map(links.filter((k) => k.chave && k.chave.length === 44).map((k) => [k.transactionId, String(Number(k.chave!.slice(25, 34)))]))
  /** o casamento VIVO de cada conta: o último UPDATE de Reconciliation que não é um desfazer */
  const casouPor = new Map<string, { quem: string; quando: Date; motivo: string | null }>()
  for (const a of auditorias) {
    if (casouPor.has(a.entityId)) continue
    let meta: Record<string, unknown> = {}
    try { meta = a.metadata ? JSON.parse(a.metadata) : {} } catch { meta = {} }
    if (meta.undone) continue
    casouPor.set(a.entityId, { quem: a.userName, quando: a.timestamp, motivo: typeof meta.motivoDaDiferenca === 'string' ? meta.motivoDaDiferenca : null })
  }
  const nomeDoUsuario = new Map(usuarios.map((u) => [u.id, u.name]))

  return lote.map(({ l, tipo }) => {
    const linha = linhaPorId.get(l.id)
    const meus = filhos.filter((f) => f.reconciledWithId === l.id)
    const contas = meus.filter((f) => f.origin !== 'ADJUSTMENT')
    const ajustes = meus.filter((f) => f.origin === 'ADJUSTMENT')
    // ⚠️ a transferência é `TRANSFER` dos dois lados — o sentido mora em `transferDirection`
    const sai = l.type === 'DEBIT' || (l.type === 'TRANSFER' && l.transferDirection === 'OUT')
    const valor = sai ? -Math.abs(l.amount) : Math.abs(l.amount)
    const contasDTO: ContaCasadaDTO[] = contas.map((c) => ({
      id: c.id, descricao: c.description, valor: Math.abs(c.amount),
      vencimento: c.dueDate ? c.dueDate.toISOString().slice(0, 10) : null,
      nota: notaDe.get(c.id) ?? null,
      categoria: c.category ? { id: c.category.id, nome: c.category.name } : null,
    }))
    const rastro = contas.map((c) => casouPor.get(c.id)).find((x) => !!x) ?? null
    const av = avulsaPorTx.get(l.id)

    let categoria: ConciliadaDTO['categoria'] = null
    if (tipo === 'avulsa') categoria = linha?.category ? { id: linha.category.id, nome: linha.category.name } : null
    else if (tipo === 'par' || tipo === 'grupo') {
      const cats = new Set(contasDTO.map((c) => c.categoria?.id ?? ''))
      categoria = cats.size === 1 ? contasDTO[0].categoria : null
    }

    let diferenca: ConciliadaDTO['diferenca'] = null
    if (tipo === 'par' || tipo === 'grupo') {
      const dif = r2(Math.abs(l.amount) - contasDTO.reduce((s, c) => s + c.valor, 0))
      const filho = ajustes.find((a) => ehFilhoDaDiferenca(a)) ?? ajustes[0] ?? null
      if (Math.abs(dif) >= 0.01 || filho) {
        const motivoDoFilho = filho ? (/^juros/i.test(filho.description) ? 'juros' : /^multa/i.test(filho.description) ? 'multa' : 'ajuste') : null
        diferenca = {
          valor: Math.abs(dif) >= 0.01 ? dif : r2(Math.abs(filho!.amount)),
          motivo: rastro?.motivo ? rastro.motivo.toLowerCase() : motivoDoFilho,
          destino: filho?.category?.name ?? null,
          filho: !!filho,
        }
      }
    }

    const casamento = tipo === 'par' || tipo === 'grupo'
    const vivo = casamento || tipo === 'avulsa' ? null : gestoVivo(l.id)
    const quem = tipo === 'avulsa' ? (av?.confirmadoPorId ? nomeDoUsuario.get(av.confirmadoPorId) ?? null : null) : casamento ? rastro?.quem ?? null : vivo?.quem ?? null
    const quando = tipo === 'avulsa' ? av?.criadoEm.toISOString() ?? null : casamento ? rastro?.quando.toISOString() ?? null : vivo?.quando.toISOString() ?? null

    // ── ⭐ R118 — o ALVO visível e o efeito do desfazer de cada tipo (o que volta, em palavras do dono) ──
    let alvo: string | null = null
    const partes = tipo === 'transferencia' ? ['as duas linhas voltam pra mesa'] : ['a linha volta pra mesa']
    if (tipo === 'avulsa') partes.push('a categoria fica')
    else if (casamento) {
      partes.push(contas.length === 1 ? 'a conta reabre' : `${contas.length} contas reabrem`)
      const saiDoDre = r2(ajustes.reduce((s, a) => s + Math.abs(a.amount), 0))
      if (saiDoDre >= 0.01) partes.push(`${fmt(saiDoDre)} sai do DRE`)
    } else if (tipo === 'parcela') {
      const p = linha?.loanInstallmentPayments[0]?.installment
      const doDia = p ? pedacos.filter((x) => x.installmentId === p.id && x.transaction.bankAccountId === linha?.bankAccountId && x.transaction.date.getTime() === linha?.date.getTime()).length : 1
      alvo = p ? `contrato ${p.loan.lender} · parcela nº ${p.number}${doDia > 1 ? ` · ${doDia} pedaços do dia` : ''}` : null
      partes.push(p ? `a parcela nº ${p.number} reabre` : 'a parcela reabre')
      if (doDia > 1) partes.push(`os ${doDia} pedaços do dia voltam juntos`)
    } else if (tipo === 'fatura') {
      alvo = `${linha?.businessCreditCard?.name ?? 'cartão'} · fatura ${mes(linha?.paidInvoiceMonth ?? null)}`
      partes.push(`a fatura ${mes(linha?.paidInvoiceMonth ?? null)} reabre no cartão`)
    } else if (tipo === 'aporte') {
      alvo = `${linha?.investmentContribution?.contract.nome ?? 'contrato'} · aporte ${mes(linha?.investmentContribution?.competencia ?? null)}`
      partes.push('o aporte sai do contrato')
    } else if (tipo === 'transferencia') {
      const o = linha?.transferGroupId ? outroLadoDe(linha.transferGroupId, l.id) : undefined
      alvo = o ? `par: ${o.transferDirection === 'IN' ? 'entrada' : 'saída'} ${fmt(Math.abs(o.amount))} na ${o.bankAccount?.name ?? 'outra conta'} · ${dm(o.date)}` : 'par: o outro lado da transferência'
      partes.push('o pareador não sugere este par de novo')
    } else if (tipo === 'categoria') {
      alvo = `categoria dada: ${linha?.category?.name ?? '—'}`
      const ant = anteriores.get(l.id)
      partes.push(ant === undefined ? 'sem categoria — a anterior não foi guardada à época' : ant ? `a categoria volta pra ${nomeDaCategoria.get(ant) ?? 'a anterior'}` : 'sem categoria, como estava antes')
    }
    if (tipo === 'categoria') categoria = linha?.category ? { id: linha.category.id, nome: linha.category.name } : null

    return {
      linhaId: l.id, tipo, data: l.date.toISOString(),
      banco: { id: linha?.bankAccount?.id ?? null, nome: linha?.bankAccount?.name ?? '' },
      descricao: l.description, valor,
      contas: contasDTO, categoria, categoriaDaLinha: linha?.category?.id ?? null, diferenca,
      avulsa: tipo === 'avulsa' ? { motivo: av?.motivo ?? null } : null,
      quem, quando, efeitoDoDesfazer: partes.join(' · '),
      chip: chipDoTipo(tipo), alvo, transferGroupId: linha?.transferGroupId ?? null, desfazer: DESFAZER_DO_TIPO[chipDoTipo(tipo)],
    }
  })
}

/**
 * ⭐⭐ v7 R118 · 3.4 — o período que a vista abre: os ÚLTIMOS 30 DIAS, rolante (hoje e os 29 antes,
 * no dia do BRASIL). ⛔ A v6 abria "o mês da conciliada mais recente" — e no dia 1º de dezembro a
 * porta abria dezembro com um número pequeno (medido em prod, 01/12). O relógio só diz "hoje".
 */
export function ultimos30Dias(agora: Date = new Date()): { de: string; ate: string } {
  const ate = diaDoBrasil(agora)
  const de = new Date(Date.parse(`${ate}T12:00:00Z`) - 29 * 86_400_000).toISOString().slice(0, 10)
  return { de, ate }
}
export async function periodoPadrao(_db: PrismaClient, _companyId: string): Promise<{ de: string; ate: string } | null> {
  return ultimos30Dias()
}

/**
 * ⭐⭐ R114 · 1.3 — TROCAR A CATEGORIA SEM DESFAZER O CASAMENTO: quais registros a troca toca.
 * Grava pela porta de hoje (`PUT /api/transacoes/[id]`, a classificação manual com rastro — R85);
 * o vínculo não é tocado. A CONTA é o que o DRE lê; a LINHA do banco é o que o Fluxo de Caixa lê, e
 * ela só acompanha quando a categoria dela foi HERDADA desta conta (era a mesma) — categoria que o
 * dono pôs na linha à parte não é sobrescrita.
 */
export function alvosDaTrocaDeCategoria(
  c: Pick<ConciliadaDTO, 'tipo' | 'linhaId' | 'categoriaDaLinha' | 'contas'>, contaId: string | null, nova: string,
): string[] {
  if (c.tipo === 'avulsa' || c.tipo === 'categoria') return c.categoriaDaLinha === nova ? [] : [c.linhaId]
  // ⭐ R118 — parcela/fatura/aporte/transferência NÃO têm categoria (não são despesa): nada a trocar
  if (c.tipo !== 'par' && c.tipo !== 'grupo') return []
  const conta = c.contas.find((x) => x.id === contaId) ?? (c.tipo === 'par' ? c.contas[0] : undefined)
  if (!conta || conta.categoria?.id === nova) return []
  const herdou = c.tipo === 'par' && c.categoriaDaLinha != null && c.categoriaDaLinha === (conta.categoria?.id ?? null)
  return herdou ? [conta.id, c.linhaId] : [conta.id]
}
