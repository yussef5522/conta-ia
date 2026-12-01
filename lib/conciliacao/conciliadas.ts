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

export const LOTE_DAS_CONCILIADAS = 100
export const FILTROS_DAS_CONCILIADAS = ['todas', 'comConta', 'grupos', 'avulsas', 'comDiferenca'] as const
export type FiltroDasConciliadas = (typeof FILTROS_DAS_CONCILIADAS)[number]
export type TipoDaConciliada = 'par' | 'grupo' | 'avulsa'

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
}

export interface ContagensDasConciliadas { todas: number; comConta: number; grupos: number; avulsas: number; comDiferenca: number }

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
export function ondeConciliada(companyId: string, avulsaIds: readonly string[]): Prisma.TransactionWhereInput {
  return {
    bankAccount: { companyId },
    OR: [
      { reconciledFrom: { some: NAO_E_FILHO_DA_DIFERENCA } },
      ...(avulsaIds.length ? [{ id: { in: [...avulsaIds] } }] : []),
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
  reconciledFrom: { id: string; origin: string; reconcileGroupId: string | null; description: string; amount: number; supplier: { razaoSocial: string; nomeFantasia: string | null } | null }[]
}

function classificar(l: Indice, ehAvulsa: boolean) {
  const contas = l.reconciledFrom.filter((r) => !ehFilhoDaDiferenca(r) && r.origin !== 'ADJUSTMENT')
  const ajustes = l.reconciledFrom.filter((r) => r.origin === 'ADJUSTMENT')
  const tipo: TipoDaConciliada | null = contas.length > 1 ? 'grupo' : contas.length === 1 ? 'par' : ehAvulsa ? 'avulsa' : null
  const soma = contas.reduce((s, c) => s + Math.abs(c.amount), 0)
  const temDiferenca = tipo !== 'avulsa' && tipo !== null && (ajustes.length > 0 || Math.abs(r2(Math.abs(l.amount) - soma)) >= 0.01)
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
  if (f === 'comConta') return tipo !== 'avulsa'
  if (f === 'grupos') return tipo === 'grupo'
  if (f === 'avulsas') return tipo === 'avulsa'
  return temDiferenca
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
    select: {
      id: true, date: true, amount: true, type: true, description: true,
      reconciledFrom: { select: { id: true, origin: true, reconcileGroupId: true, description: true, amount: true, supplier: { select: { razaoSocial: true, nomeFantasia: true } } } },
    },
  })

  // ── a busca: extrato · conta · fornecedor · valor · nº da nota ──
  const q = (p.busca ?? '').trim()
  let achados = indice
  if (q) {
    const notas = new Set(await idsDaNota(db, p.companyId, q))
    const v = valorDoTermo(q)
    const bateValor = (n: number) => v != null && Math.abs(Math.abs(n) - v) <= 0.005
    achados = indice.filter((l) => casaBusca(l.description ?? '', q) || bateValor(l.amount)
      || l.reconciledFrom.some((c) => casaBusca(c.description ?? '', q) || casaBusca(c.supplier?.nomeFantasia ?? c.supplier?.razaoSocial ?? '', q) || bateValor(c.amount) || notas.has(c.id)))
  }

  const contagens: ContagensDasConciliadas = { todas: 0, comConta: 0, grupos: 0, avulsas: 0, comDiferenca: 0 }
  const lista: { l: Indice; tipo: TipoDaConciliada; temDiferenca: boolean }[] = []
  for (const l of achados) {
    const c = classificar(l, avulsaPorTx.has(l.id))
    if (!c.tipo) continue
    contagens.todas++
    if (c.tipo !== 'avulsa') contagens.comConta++
    if (c.tipo === 'grupo') contagens.grupos++
    if (c.tipo === 'avulsa') contagens.avulsas++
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
      select: { id: true, bankAccount: { select: { id: true, name: true } }, category: { select: { id: true, name: true } } },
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
    const valor = l.type === 'DEBIT' ? -Math.abs(l.amount) : Math.abs(l.amount)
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
    else {
      const cats = new Set(contasDTO.map((c) => c.categoria?.id ?? ''))
      categoria = cats.size === 1 ? contasDTO[0].categoria : null
    }

    let diferenca: ConciliadaDTO['diferenca'] = null
    if (tipo !== 'avulsa') {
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

    const quem = tipo === 'avulsa' ? (av?.confirmadoPorId ? nomeDoUsuario.get(av.confirmadoPorId) ?? null : null) : rastro?.quem ?? null
    const quando = tipo === 'avulsa' ? av?.criadoEm.toISOString() ?? null : rastro?.quando.toISOString() ?? null

    const partes = ['a linha volta pra mesa']
    if (tipo === 'avulsa') partes.push('a categoria fica')
    else partes.push(contas.length === 1 ? 'a conta reabre' : `${contas.length} contas reabrem`)
    const saiDoDre = r2(ajustes.reduce((s, a) => s + Math.abs(a.amount), 0))
    if (saiDoDre >= 0.01) partes.push(`${fmt(saiDoDre)} sai do DRE`)

    return {
      linhaId: l.id, tipo, data: l.date.toISOString(),
      banco: { id: linha?.bankAccount?.id ?? null, nome: linha?.bankAccount?.name ?? '' },
      descricao: l.description, valor,
      contas: contasDTO, categoria, categoriaDaLinha: linha?.category?.id ?? null, diferenca,
      avulsa: tipo === 'avulsa' ? { motivo: av?.motivo ?? null } : null,
      quem, quando, efeitoDoDesfazer: partes.join(' · '),
    }
  })
}

/**
 * ⭐ O período que a vista abre: o MÊS da conciliada mais recente — o dado decide, não o relógio
 * (no dia 1º o mês corrente está vazio e a porta diria "0", que é uma afirmação falsa).
 */
export async function periodoPadrao(db: PrismaClient, companyId: string): Promise<{ de: string; ate: string } | null> {
  const avulsaIds = (await db.conciliacaoAvulsaConfirmada.findMany({ where: { companyId }, select: { transactionId: true } })).map((a) => a.transactionId)
  const ultima = await db.transaction.findFirst({ where: ondeConciliada(companyId, avulsaIds), orderBy: { date: 'desc' }, select: { date: true } })
  if (!ultima) return null
  const [a, m] = ultima.date.toISOString().slice(0, 7).split('-').map(Number)
  const fim = new Date(Date.UTC(a, m, 0)).getUTCDate()
  const mm = String(m).padStart(2, '0')
  return { de: `${a}-${mm}-01`, ate: `${a}-${mm}-${String(fim).padStart(2, '0')}` }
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
  if (c.tipo === 'avulsa') return c.categoriaDaLinha === nova ? [] : [c.linhaId]
  const conta = c.contas.find((x) => x.id === contaId) ?? (c.tipo === 'par' ? c.contas[0] : undefined)
  if (!conta || conta.categoria?.id === nova) return []
  const herdou = c.tipo === 'par' && c.categoriaDaLinha != null && c.categoriaDaLinha === (conta.categoria?.id ?? null)
  return herdou ? [conta.id, c.linhaId] : [conta.id]
}
