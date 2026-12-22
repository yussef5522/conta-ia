// R179 ① ② — o lado BANCO do catálogo de embalagens e da sentinela (a decisão mora nos puros
// `embalagem.ts` e `sentinela.ts`).
//
// ⭐ O catálogo de um (fornecedor, código) é o que está gravado em `stock_embalagem`; enquanto nada
//    foi gravado, ele é DERIVADO do legado (mapa de hoje + fatores efetivos da história), com a
//    trava do dono: evidência contra → A_CONFIRMAR. Na primeira conferência o legado é gravado
//    inteiro (com o estado que tinha) + a embalagem conferida — nada se perde, nada se sobrescreve.
import type { PrismaClient, Prisma } from '@prisma/client'
import { catalogoDoLegado, chaveDaEmbalagem, mesmoFator, registrarNoCatalogo, type Embalagem } from './embalagem'
import { sentinelaDeCusto } from './sentinela'
import { normalizarUnidade } from '../unidade-de-entrada'
import { perguntaDaLinha, type ReguaDaLinha } from './pergunta-da-linha'

type Db = PrismaClient | Prisma.TransactionClient
const r4 = (n: number) => Math.round((n + 1e-12) * 10_000) / 10_000
const dia = (d: Date) => d.toISOString().slice(0, 10)

/** Os custos por unidade de estoque das últimas entradas do item (mais recente primeiro), sem as estornadas. */
export async function historicoDeCusto(db: Db, companyId: string, itemId: string, limite = 6): Promise<number[]> {
  const estornadas = (await db.stockMovement.findMany({ where: { companyId, itemId, tipo: 'ESTORNO', estornoDeId: { not: null } }, select: { estornoDeId: true } }))
    .map((m) => m.estornoDeId!)
  const movs = await db.stockMovement.findMany({
    where: { companyId, itemId, tipo: 'ENTRADA_NF', ...(estornadas.length ? { id: { notIn: estornadas } } : {}) },
    orderBy: [{ dataMovimento: 'desc' }, { id: 'desc' }],
    take: limite,
    select: { custoUnitario: true },
  })
  return movs.map((m) => m.custoUnitario).filter((c) => c > 0)
}

/** ⭐ B — o ÚLTIMO custo que alguém confirmou fora da banda pra este item (null = nunca). */
export async function ultimoCustoConfirmado(db: Db, companyId: string, itemId: string): Promise<number | null> {
  const r = await db.stockCustoConfirmado.findFirst({ where: { companyId, itemId }, orderBy: [{ confirmadoEm: 'desc' }, { id: 'desc' }], select: { custo: true } })
  return r?.custo ?? null
}

/** Os fatores EFETIVOS que a história gravou pra (fornecedor, código): quantidade do movimento ÷ qCom da linha. */
async function historicoDeFatores(db: Db, companyId: string, supplierCnpj: string, cProd: string, itemId: string) {
  const linhas = await db.stockNfeItem.findMany({
    where: { companyId, cProd, chave: { in: (await db.stockNfe.findMany({ where: { companyId, emitCnpj: supplierCnpj, status: 'CONFIRMADA' }, select: { chave: true } })).map((n) => n.chave) } },
    select: { chave: true, nItem: true, uCom: true, qCom: true, vProd: true },
  })
  if (!linhas.length) return []
  const movs = await db.stockMovement.findMany({
    where: { companyId, itemId, tipo: 'ENTRADA_NF', nfeChave: { in: [...new Set(linhas.map((l) => l.chave))] } },
    select: { nfeChave: true, nItem: true, quantidade: true, custoTotal: true, dataMovimento: true },
  })
  const out: Array<{ unidadeNota: string | null; fatorEfetivo: number; dia: string }> = []
  for (const m of movs) {
    const daNota = linhas.filter((l) => l.chave === m.nfeChave)
    const l = m.nItem != null ? daNota.find((x) => x.nItem === m.nItem)
      : daNota.length === 1 ? daNota[0]
      : daNota.find((x) => x.vProd != null && Math.abs(x.vProd - m.custoTotal) < 0.02)
    if (!l?.qCom || l.qCom <= 0) continue
    out.push({ unidadeNota: l.uCom, fatorEfetivo: r4(m.quantidade / l.qCom), dia: dia(m.dataMovimento) })
  }
  return out
}

export async function catalogoDoCodigo(db: Db, a: { companyId: string; supplierCnpj: string; cProd: string; itemId: string | null }): Promise<{ catalogo: Embalagem[]; gravado: boolean }> {
  const rows = await db.stockEmbalagem.findMany({ where: { companyId: a.companyId, supplierCnpj: a.supplierCnpj, cProd: a.cProd }, orderBy: [{ criadaEm: 'asc' }, { fator: 'desc' }] }) // ⚠️ desempate determinístico: 2 embalagens nascem no mesmo ms
  if (rows.length) {
    return {
      gravado: true,
      catalogo: rows.map((r) => ({
        unidadeNota: r.unidadeNota, fator: r.fator, estado: r.estado as Embalagem['estado'],
        ultimaConferencia: r.ultimaConferenciaEm ? dia(r.ultimaConferenciaEm) : null, origem: r.origem as Embalagem['origem'],
      })),
    }
  }
  const mapa = await db.stockSupplierProduct.findUnique({
    where: { companyId_supplierCnpj_cProd: { companyId: a.companyId, supplierCnpj: a.supplierCnpj, cProd: a.cProd } },
    select: { fatorConversao: true, unidadeNota: true, itemId: true },
  })
  const itemId = a.itemId ?? mapa?.itemId ?? null
  if (!mapa || !itemId) return { catalogo: [], gravado: false }
  const historico = await historicoDeFatores(db, a.companyId, a.supplierCnpj, a.cProd, itemId)
  // a sentinela sobre a ÚLTIMA entrada do código contra as anteriores do item
  const custos = await historicoDeCusto(db, a.companyId, itemId, 7)
  const custoSuspeito = custos.length >= 3 && sentinelaDeCusto(custos[0], custos.slice(1)).estado === 'FORA'
  return { gravado: false, catalogo: catalogoDoLegado({ mapa: { unidadeNota: mapa.unidadeNota, fator: mapa.fatorConversao }, historico, custoSuspeito }) }
}

/** Grava a conferência no catálogo: o legado (se ainda não gravado) + a embalagem conferida, CONFIRMADA. Nunca apaga. */
export async function registrarConferenciaNoCatalogo(tx: Db, a: {
  companyId: string; supplierCnpj: string; cProd: string; itemId: string; unidadeNota: string | null; fator: number; agora: Date; userId?: string | null
}): Promise<void> {
  const { catalogo } = await catalogoDoCodigo(tx, a)
  const novo = registrarNoCatalogo(catalogo, a.unidadeNota, a.fator, dia(a.agora))
  const u = normalizarUnidade(a.unidadeNota)
  for (const e of novo) {
    const conferida = e.unidadeNota === u && mesmoFator(e.fator, a.fator)
    const chave = chaveDaEmbalagem(e.unidadeNota, e.fator)
    await tx.stockEmbalagem.upsert({
      where: { companyId_supplierCnpj_cProd_chave: { companyId: a.companyId, supplierCnpj: a.supplierCnpj, cProd: a.cProd, chave } },
      create: {
        companyId: a.companyId, supplierCnpj: a.supplierCnpj, cProd: a.cProd, itemId: a.itemId, chave,
        unidadeNota: e.unidadeNota, fator: e.fator, estado: e.estado, origem: e.origem,
        ultimaConferenciaEm: conferida ? a.agora : e.ultimaConferencia ? new Date(`${e.ultimaConferencia}T12:00:00Z`) : null,
        conferidaPorId: conferida ? a.userId ?? null : null,
      },
      update: conferida ? { estado: 'CONFIRMADA', ultimaConferenciaEm: a.agora, conferidaPorId: a.userId ?? null, itemId: a.itemId } : {},
    })
  }
}

/** ⛔ R179 ① — a trava no SERVIDOR: linha com embalagem NOVA ou A_CONFIRMAR sem resposta humana não confirma. */
export class PerguntaDeEmbalagemError extends Error {
  readonly http = 422
  readonly codigo = 'PERGUNTA_DE_EMBALAGEM'
  constructor(readonly linhas: Array<{ nfeItemId: string; xProd: string; estado: EstadoPendente }>) {
    super(`Confira a embalagem: ${linhas.map((l) => l.xProd).join(' · ')}.`)
    this.name = 'PerguntaDeEmbalagemError'
  }
}

/** NOVA / A_CONFIRMAR (o catálogo) · SENTINELA (R192 ③: o custo fugiu da banda — a mesma pergunta, o mesmo gesto) */
export type EstadoPendente = 'NOVA' | 'A_CONFIRMAR' | 'SENTINELA'

/**
 * ⭐ PORTA ÚNICA DA RÉGUA (sprint "conserto único", 22/12) — o que a linha (fornecedor, código, item) sabe: o catálogo de
 * embalagens, o histórico de custo e o último custo confirmado. A MESMA régua alimenta a tela (carga da nota e a rota
 * `…/[nfeId]/regua` quando a linha é mapeada/trocada na tela) e a trava do confirmar. `itemId` null = item novo (sem história).
 */
export async function reguaDaLinha(db: Db, a: { companyId: string; supplierCnpj: string; cProd: string | null; itemId: string | null }): Promise<ReguaDaLinha> {
  const catalogo = a.supplierCnpj && a.cProd ? (await catalogoDoCodigo(db, { companyId: a.companyId, supplierCnpj: a.supplierCnpj, cProd: a.cProd, itemId: a.itemId })).catalogo : []
  if (!a.itemId) return { catalogo, historicoDeCusto: [], custoConfirmado: null }
  return { catalogo, historicoDeCusto: await historicoDeCusto(db, a.companyId, a.itemId), custoConfirmado: await ultimoCustoConfirmado(db, a.companyId, a.itemId) }
}

/** As linhas que ainda pedem resposta (vazio = pode confirmar). A decisão é a MESMA da tela (`perguntaDaLinha`). */
export async function perguntasDeEmbalagemPendentes(db: Db, a: {
  companyId: string; supplierCnpj: string
  linhas: Array<{ nfeItemId: string; xProd: string; cProd: string | null; uCom: string | null; fator: number; itemId: string | null; respondida?: boolean; vUnCom?: number }>
}): Promise<Array<{ nfeItemId: string; xProd: string; estado: EstadoPendente }>> {
  const out: Array<{ nfeItemId: string; xProd: string; estado: EstadoPendente }> = []
  if (!a.supplierCnpj) return out
  for (const l of a.linhas) {
    if (l.respondida) continue
    const regua = await reguaDaLinha(db, { companyId: a.companyId, supplierCnpj: a.supplierCnpj, cProd: l.cProd, itemId: l.itemId })
    const p = perguntaDaLinha({ uCom: l.uCom, vUnCom: l.vUnCom ?? 0, fator: l.fator, cProd: l.cProd, respondida: false, regua })
    if (p.estado) out.push({ nfeItemId: l.nfeItemId, xProd: l.xProd, estado: p.estado })
  }
  return out
}
