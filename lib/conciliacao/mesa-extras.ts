/**
 * ⭐⭐ A MESA DE DOIS LIVROS — o que ela lê ALÉM da caixa (29/11/2026, lei `docs/conciliacao-referencia.html`).
 *
 * ⛔ As linhas, os palpites, os casos e os contadores continuam vindo de `/api/conciliacao/caixa`
 * (a MESMA leitura do badge e da tela antiga) — esta lib só acrescenta o que a lei v2 pede e a
 * caixa não tinha: os PARES de lei (⇄, R76), o RASTRO de cada linha arquivada (R79), o RITMO real
 * do dono (R83), as REGRAS vivas (R80), as categorias FREQUENTES do tipo (R85) e TODAS as contas
 * abertas pra busca (R86, sem paginação escondendo conta).
 */
import { WHERE_PAGA_CASAVEL } from '@/lib/contas-pagar/pagar'
import type { PrismaClient } from '@prisma/client'
import { lerCaixa, paraLei } from './leitura-da-caixa'
import { estacaoDaLinha, comoFoiResolvida, type LinhaParaEstacao } from './caixa-de-entrada'
import type { EsperadoDoDesfazer } from './desfazer-da-mesa'
import { sugestoesDePar, diaDe, type ParSugerido } from '@/lib/transfers/pareador-de-lei'
import { caraDeDestino } from '@/lib/fluxo-caixa/fila'
import { TIPO_FAMILIA, lerPadraoDaFamilia, nomeDaFamilia } from './familia'
import { quasePalpitesPorNome, type QuasePalpite } from './quase-palpite'

export interface RastroDaLinha { quem: string; quando: string; gesto: string; efeito: string | null; sistema: boolean }
export interface ContaAberta {
  id: string; tipo: 'PAGAR' | 'RECEBER'; descricao: string; valor: number; vencimento: string | null
  fornecedor: string | null; origem: 'NF' | 'MANUAL'; categoria: string | null
  /** ⭐ R119 — o id da categoria da conta (a pílula mostra o nome e a troca parte dele) */
  categoriaId?: string | null
  /** ⭐ R99 — o Nº DA NOTA (nNF da chave do vínculo do estoque, R93): a busca da mesa acha por ele */
  nota?: string | null
  /** ⭐ R90 — paga por banco, esperando a linha do extrato (casável) */
  aguardandoExtrato?: boolean
  /** ⭐ R113/R119 — as categorias mais usadas DESTE credor (ids, mais usada primeiro): dar nome e trocar */
  catsDoCredor?: string[]
}
export interface RegraDaMesa { id: string; padrao: string; tipoMatch: string; categoria: string | null; categoryId: string | null; vezes: number; ativa: boolean; fonte: string
  /** ⭐ R123 — o nome da FAMÍLIA na tela ("a família · RECEBIMENTO PIX · entrada · sicredi") */
  rotulo?: string | null }
export interface Ritmo { porDia: number; recorde: number; porMinuto: number; dias: number }

export interface ExtrasDaMesa {
  pares: ParSugerido[]
  /** ⭐ R70 — linhas da caixa com cara de "minha conta" e SEM par de lei: "que conta é essa?" */
  desconhecidos: string[]
  rastro: Record<string, RastroDaLinha>
  /** ⭐ R79 — as últimas resolvidas, cada uma com quem · quando · gesto */
  arquivadas: Array<{ id: string; data: string; conta: string | null; descricao: string; valor: number; sentido: 'SAIDA' | 'ENTRADA'; resolvidaComo: string | null; desfazer: ComoDesfazer | null }>
  ritmo: Ritmo
  regras: RegraDaMesa[]
  frequentes: { EXPENSE: string[]; INCOME: string[] }
  abertas: ContaAberta[]
  /** ⭐ R99 — os quase-palpites POR NOME de cada linha da caixa (oferta, nunca gesto) */
  quase: Record<string, QuasePalpite[]>
}

/** ⭐ R83 — o ritmo REAL do dono, medido no rastro (nunca um número de catálogo) */
export function medirRitmo(momentos: readonly Date[]): Ritmo {
  const porDiaMap = new Map<string, number>()
  for (const m of momentos) porDiaMap.set(diaDe(m), (porDiaMap.get(diaDe(m)) ?? 0) + 1)
  const dias = porDiaMap.size
  const total = momentos.length
  const recorde = Math.max(0, ...porDiaMap.values())
  // por minuto: a mediana dos intervalos colados (< 10 min) entre gestos seguidos
  const ord = [...momentos].map((d) => d.getTime()).sort((a, b) => a - b)
  const gaps: number[] = []
  for (let i = 1; i < ord.length; i++) {
    const g = (ord[i] - ord[i - 1]) / 60_000
    if (g > 0 && g < 10) gaps.push(g)
  }
  gaps.sort((a, b) => a - b)
  const med = gaps.length ? gaps[Math.floor(gaps.length / 2)] : 0
  return {
    porDia: dias ? Math.round((total / dias) * 10) / 10 : 0,
    recorde,
    porMinuto: med > 0 ? Math.round((1 / med) * 10) / 10 : 0,
    dias,
  }
}

const GESTOS_DO_DONO = ['CASAR_PAGAR', 'CASAR_RECEBER', 'CATEGORIA', 'RECEBIMENTO_VENDA', 'PARCELA_EMPRESTIMO', 'APORTE_INVESTIMENTO', 'PGTO_CARTAO', 'ESTORNO', 'AVULSA_CONFIRMADA', 'IGNORAR', 'PAREAR_TRANSFERENCIA']

/** o sentido da linha do banco (TRANSFER pela direção) — um lugar só nesta lib */
function sentidoDe(r: { type: string }): 'SAIDA' | 'ENTRADA' {
  return r.type === 'CREDIT' ? 'ENTRADA' : r.type === 'DEBIT' ? 'SAIDA' : (r as { transferDirection?: string }).transferDirection === 'IN' ? 'ENTRADA' : 'SAIDA'
}

function lerMeta(m: string | null): Record<string, unknown> {
  if (!m) return {}
  try { const v = JSON.parse(m); return v && typeof v === 'object' ? v as Record<string, unknown> : {} } catch { return {} }
}

export async function lerExtrasDaMesa(db: PrismaClient, empresaId: string, agora: Date = new Date()): Promise<ExtrasDaMesa> {
  const { rows, corte, nomeConta } = await lerCaixa(empresaId, db)
  const naCaixa = new Set(rows.filter((r) => estacaoDaLinha(paraLei(r)) === 'CAIXA').map((r) => r.id))
  const arquivo = rows.filter((r) => !naCaixa.has(r.id)).map((r) => r.id)

  // ── R76: os pares de lei, com a ponta na caixa (a outra pode ser manual sem categoria) ──
  const de = corte ? diaDe(corte) : diaDe(new Date(agora.getTime() - 60 * 86_400_000))
  const todos = await sugestoesDePar(db, empresaId, { de, ate: diaDe(agora) }).catch(() => [] as ParSugerido[])
  const ids = [...new Set(todos.flatMap((p) => [p.debitoId, p.creditoId]))]
  const fora = ids.filter((id) => !naCaixa.has(id))
  const manuaisLivres = new Set(
    (fora.length
      ? await db.transaction.findMany({ where: { id: { in: fora }, origin: 'MANUAL', categoryId: null }, select: { id: true } })
      : []).map((t) => t.id),
  )
  const livre = (id: string) => naCaixa.has(id) || manuaisLivres.has(id)
  const pares = todos.filter((p) => livre(p.debitoId) && livre(p.creditoId) && (naCaixa.has(p.debitoId) || naCaixa.has(p.creditoId)))

  // ── R70: destino desconhecido — a MESMA cara da fila do fluxo, sem par de lei ──
  const empresa = await db.company.findUnique({ where: { id: empresaId }, select: { cnpj: true, name: true } })
  const comPar = new Set(pares.flatMap((p) => [p.debitoId, p.creditoId]))
  const desconhecidos = empresa
    ? rows.filter((r) => naCaixa.has(r.id) && !comPar.has(r.id) && caraDeDestino(r.description ?? '', r.type, empresa)).map((r) => r.id)
    : []

  // ── R79: o rastro da última decisão de cada linha arquivada ──
  const rastro: Record<string, RastroDaLinha> = {}
  if (arquivo.length) {
    const logs = await db.auditLog.findMany({
      where: { companyId: empresaId, entityType: 'Transaction', entityId: { in: arquivo } },
      select: { entityId: true, userName: true, userId: true, timestamp: true, metadata: true },
      orderBy: { timestamp: 'desc' },
    })
    for (const l of logs) {
      if (rastro[l.entityId]) continue
      const m = lerMeta(l.metadata)
      if (typeof m.gesto !== 'string') continue
      rastro[l.entityId] = {
        quem: l.userName || 'sistema', quando: l.timestamp.toISOString(), gesto: m.gesto,
        efeito: typeof m.efeito === 'string' ? m.efeito : null, sistema: l.userId == null,
      }
    }
  }

  const arquivadas = rows
    .filter((r) => !naCaixa.has(r.id))
    .sort((a, b) => b.date.getTime() - a.date.getTime())
    .slice(0, 40)
    .map((r) => ({
      id: r.id, data: diaDe(r.date), conta: nomeConta.get(r.bankAccountId ?? '') ?? null, descricao: r.description ?? '',
      valor: Math.abs(r.amount), sentido: sentidoDe(r),
      resolvidaComo: comoFoiResolvida(paraLei(r)),
      desfazer: comoDesfazer(paraLei(r)),
    }))

  // ── R83: o ritmo — gestos do DONO nos últimos 30 dias ──
  const desde30 = new Date(agora.getTime() - 30 * 86_400_000)
  const gestos = await db.auditLog.findMany({
    where: { companyId: empresaId, entityType: 'Transaction', userId: { not: null }, timestamp: { gte: desde30 }, metadata: { startsWith: '{"gesto"' } },
    select: { timestamp: true, metadata: true },
  })
  const ritmo = medirRitmo(gestos.filter((g) => GESTOS_DO_DONO.includes(String(lerMeta(g.metadata).gesto))).map((g) => g.timestamp))

  // ── R80: todas as regras (ativas E pausadas — o painel pausa e retoma) ──
  const regrasDb = await db.aiLearningRule.findMany({
    where: { companyId: empresaId },
    select: { id: true, padrao: true, tipoMatch: true, categoryId: true, vezesAplicada: true, isActive: true, fonte: true, category: { select: { name: true } } },
    orderBy: [{ isActive: 'desc' }, { vezesAplicada: 'desc' }],
  })
  const nomeDaConta = new Map((await db.bankAccount.findMany({ where: { companyId: empresaId }, select: { id: true, name: true } })).map((c) => [c.id, c.name]))
  const regras: RegraDaMesa[] = regrasDb.map((r) => {
    const f = r.tipoMatch === TIPO_FAMILIA ? lerPadraoDaFamilia(r.padrao) : null
    return {
      id: r.id, padrao: r.padrao, tipoMatch: r.tipoMatch, categoria: r.category?.name ?? null, categoryId: r.categoryId,
      vezes: r.vezesAplicada, ativa: r.isActive, fonte: r.fonte,
      rotulo: f ? nomeDaFamilia(f.prefixo, f.sentido, nomeDaConta.get(f.bankAccountId) ?? null) : null,
    }
  })

  // ── R85: as categorias MAIS USADAS de cada tipo (90 dias de linhas efetivas) ──
  const desde90 = new Date(agora.getTime() - 90 * 86_400_000)
  const uso = await db.transaction.groupBy({
    by: ['categoryId'],
    where: { bankAccount: { companyId: empresaId }, lifecycle: 'EFFECTED', date: { gte: desde90 }, categoryId: { not: null } },
    _count: { _all: true },
  })
  const cats = await db.category.findMany({ where: { companyId: empresaId, isActive: true }, select: { id: true, type: true } })
  const tipoDe = new Map(cats.map((c) => [c.id, c.type]))
  const ordenado = [...uso].sort((a, b) => b._count._all - a._count._all)
  const frequentes = {
    EXPENSE: ordenado.filter((u) => tipoDe.get(u.categoryId!) === 'EXPENSE').slice(0, 6).map((u) => u.categoryId!),
    INCOME: ordenado.filter((u) => tipoDe.get(u.categoryId!) === 'INCOME').slice(0, 6).map((u) => u.categoryId!),
  }

  // ── R86: TODAS as contas abertas (a pagar E a receber) — sem teto escondendo conta ──
  const abertasDb = await db.transaction.findMany({
    where: {
      // ⭐ R90 (30/11) — a conta PAGA por banco sem linha ("aguardando extrato") também casa aqui
      OR: [
        { lifecycle: { in: ['PAYABLE', 'RECEIVABLE'] }, status: 'PENDING', paymentDate: null, reconciledWithId: null, reconciledFrom: { none: {} } },
        WHERE_PAGA_CASAVEL,
      ],
      AND: [{ OR: [{ bankAccount: { companyId: empresaId } }, { supplier: { companyId: empresaId } }, { customer: { companyId: empresaId } }, { category: { companyId: empresaId } }] }],
    },
    select: {
      id: true, lifecycle: true, description: true, amount: true, dueDate: true, date: true, origin: true, supplierId: true,
      supplier: { select: { razaoSocial: true, nomeFantasia: true } }, category: { select: { id: true, name: true } },
    },
    orderBy: { dueDate: 'asc' },
  })
  const abertas: ContaAberta[] = abertasDb.map((c) => ({
    id: c.id, tipo: c.lifecycle === 'RECEIVABLE' ? 'RECEBER' : 'PAGAR',
    descricao: (c.description ?? '').trim() || '(sem descrição)', valor: Math.abs(c.amount),
    vencimento: (c.dueDate ?? c.date)?.toISOString().slice(0, 10) ?? null,
    fornecedor: c.supplier?.nomeFantasia ?? c.supplier?.razaoSocial ?? null,
    origem: c.origin === 'ESTOQUE_NF' ? 'NF' : 'MANUAL', categoria: c.category?.name ?? null, categoriaId: c.category?.id ?? null,
    ...(c.lifecycle === 'EFFECTED' ? { aguardandoExtrato: true } : {}),
  }))

  // ── R99: o Nº DA NOTA de cada aberta (o nNF mora nas posições 26–34 da chave, a régua da R93) ──
  const links = abertas.length
    ? await db.stockPayableLink.findMany({ where: { companyId: empresaId, transactionId: { in: abertas.map((a) => a.id) }, chave: { not: null } }, select: { transactionId: true, chave: true } })
    : []
  const notaDe = new Map(links.filter((k) => k.chave && k.chave.length === 44).map((k) => [k.transactionId, String(Number(k.chave!.slice(25, 34)))]))
  for (const a of abertas) a.nota = notaDe.get(a.id) ?? null

  // ── ⭐ R113 + R119: as frequentes DO CREDOR primeiro — pra dar nome (sem categoria) e pra trocar (com) ──
  const credorDe = new Map(abertasDb.filter((c) => c.supplierId).map((c) => [c.id, c.supplierId!]))
  if (credorDe.size) {
    const usoDoCredor = await db.transaction.groupBy({
      by: ['supplierId', 'categoryId'],
      where: { supplierId: { in: [...new Set(credorDe.values())] }, categoryId: { not: null }, category: { companyId: empresaId, isActive: true } },
      _count: { _all: true },
    })
    const porCredor = new Map<string, { id: string; n: number }[]>()
    for (const u of usoDoCredor) {
      const l = porCredor.get(u.supplierId!) ?? []
      l.push({ id: u.categoryId!, n: u._count._all }); porCredor.set(u.supplierId!, l)
    }
    for (const a of abertas) {
      const sup = credorDe.get(a.id)
      if (sup) a.catsDoCredor = (porCredor.get(sup) ?? []).sort((x, y) => y.n - x.n).slice(0, 3).map((x) => x.id)
    }
  }

  // ── R99: os quase-palpites por NOME de cada linha da caixa (a tela mostra no sem-palpite) ──
  const quase: Record<string, QuasePalpite[]> = {}
  for (const r of rows) {
    if (!naCaixa.has(r.id)) continue
    const q = quasePalpitesPorNome({ descricao: r.description ?? '', valor: Math.abs(r.amount), data: diaDe(r.date), sentido: sentidoDe(r) }, abertas)
    if (q.length) quase[r.id] = q
  }

  return { pares, desconhecidos, rastro, arquivadas, ritmo, regras, frequentes, abertas, quase }
}

/**
 * ⭐⭐ v7 R118 · 3.5 — COMO SE DESFAZ uma linha já resolvida: a MESMA precedência da vista
 * (`tipoDaLinha`): casamento → avulsa → parcela → fatura → aporte → transferência → categoria.
 * ⛔ A lista "já resolvidas ⌄" mostrava parcela/fatura/aporte SEM botão — o desfazer só existia no
 * "U" da última decisão da sessão. Ignorada fica sem botão aqui (o desfazer dela devolve a categoria
 * que o cliente lembra — a vista não tem como saber).
 */
export type ComoDesfazer = { modo: 'mesa'; esperado: EsperadoDoDesfazer } | { modo: 'unpair'; groupId: string }
export function comoDesfazer(l: Pick<LinhaParaEstacao, 'temReconciledFrom' | 'avulsaConfirmada' | 'temParcelaVinculada' | 'faturaVinculada' | 'temAporteVinculado' | 'transferGroupId' | 'ignoredAt' | 'categoryId'>): ComoDesfazer | null {
  if (l.temReconciledFrom) return { modo: 'mesa', esperado: 'CASAMENTO' }
  if (l.avulsaConfirmada) return { modo: 'mesa', esperado: 'AVULSA' }
  if (l.temParcelaVinculada) return { modo: 'mesa', esperado: 'PARCELA' }
  if (l.faturaVinculada) return { modo: 'mesa', esperado: 'FATURA' }
  if (l.temAporteVinculado) return { modo: 'mesa', esperado: 'APORTE' }
  if (l.transferGroupId) return { modo: 'unpair', groupId: l.transferGroupId }
  if (l.ignoredAt) return null
  if (l.categoryId) return { modo: 'mesa', esperado: 'CATEGORIA' }
  return null
}
