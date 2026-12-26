// ESTOQUE FASE 1 item 4 — RECIBO da conferência (persistido = URL estável, derivado do
// que já está gravado: conferência + itens + movimentos criados + duplicatas). Não é um
// modelo novo — é a leitura auditável do que aquele recebimento fez no estoque. Só LÊ.

import type { PrismaClient, Prisma } from '@prisma/client'
import { prisma as defaultPrisma } from '@/lib/db'
import { estadoDasParcelas, type ParcelaComEstado } from './ponte/estado-das-parcelas'
import { naoSeRecebe } from './recebimentos/nao-se-recebe'
import { historiasDasNotas, type Historia } from './recebimentos/historia-da-nota'
import { sentinelaDeCusto, JANELA } from './recebimentos/sentinela'
import { precoDaLinha, type PrecoDaLinha } from './recebimentos/preco-da-linha'

type Db = PrismaClient | Prisma.TransactionClient

const nNFdaChave = (chave: string) => (chave.length === 44 ? String(Number(chave.slice(25, 34))) : null)

export interface ReciboItem {
  xProd: string
  itemNome: string | null
  itemId: string | null
  qtdNota: number
  qtdRecebida: number | null
  unidadeNota: string | null
  divergencia: boolean
  motivo: string | null
  temFoto: boolean
  // do movimento gerado
  quantidade: number | null
  custoUnitario: number | null
  custoTotal: number | null
  /** ⭐ R243 ④ (v4 · parte 4) — a unidade de controle do item (o "+45,61 KG" da estação ESTOQUE) */
  unidadeControle: string | null
  /** ⭐ R243 ④ — o preço desta entrada contra o COSTUME de antes dela (a mediana da sentinela das entradas anteriores) */
  preco: PrecoDaLinha | null
}
export interface ReciboData {
  conferenceId: string
  nfeId: string
  chave: string
  nNF: string | null
  status: string // CONFIRMADA | DIVERGENTE_ACEITA
  divergente: boolean
  confirmadoEm: string | null
  fornecedor: { nome: string | null; cnpj: string | null }
  valorEntrada: number // Σ custoTotal dos movimentos (valor que ENTROU no estoque, vProd)
  vNF: number | null // total da nota (com impostos; ≠ valorEntrada quando há ST/frete)
  itens: ReciboItem[]
  /**
   * ⭐⭐ AS PARCELAS COM ESTADO (13/09) — *"é onde a pergunta 'o que houve com a 002?' nasce
   * e morre"* (dono). Antes eram três linhas mudas de valor e vencimento; agora cada uma diz
   * se está aberta, paga, por qual LINHA do extrato e com quanto de juros.
   *
   * ⚠️ Vêm de `estadoDasParcelas`, que por sua vez lê o `combinadoDaNota` — o dono único de
   * *"quais parcelas valem hoje"* desde 29/08. **Não relê a duplicata crua**: foi ler o XML
   * direto que fez o recibo mostrar 3 parcelas depois de uma renegociação pra 5.
   */
  parcelas: ParcelaComEstado[]
  conferidoPor: string | null
  /** ⭐ Parte 7.1 — a LINHA DO TEMPO da nota: quem conferiu e quando, movimentos, contas geradas, eventos SEFAZ, correções */
  linhaDoTempo: AtoDoRecibo[]
  /** ⭐ R179 ④ — as entradas VIVAS desta nota que "corrigir esta nota" pode estornar e relançar */
  /** ⭐ R238 ③ (v4) — a régua única diz que esta nota não se recebe: só o selo (o passado não se reprocessa) */
  naoSeRecebe: { motivo: 'CANCELADA_PELO_FORNECEDOR' | 'CANCELADA_OU_NEGADA'; em: string | null } | null
  /** ⭐ R243 (v4 · parte 4) — a história da nota (a MESMA função dos 3 pontos da aba recebidas) */
  historia: Historia | null
  /** a UF do emitente e quantos boletos o XML trouxe (a estação NOTA) */
  uf: string | null
  boletosNoXml: number
  /** existe XML guardado pra baixar (completo ou só o resumo) */
  temXml: boolean
  xmlCompleto: boolean
  corrigiveis: Array<{ movimentoId: string; xProd: string; itemNome: string | null; unidadeControle: string | null; quantidade: number; custoUnitario: number; fatorEfetivo: number | null; unidadeNota: string | null }>
}

export interface AtoDoRecibo { em: string; tipo: 'CONFERENCIA' | 'MOVIMENTO' | 'CONTA' | 'SEFAZ' | 'CORRECAO'; texto: string; quem: string | null }

const round2 = (n: number) => Math.round((n + 1e-9) * 100) / 100

export async function buildRecibo(companyId: string, conferenceId: string, db: Db = defaultPrisma): Promise<ReciboData | null> {
  const conf = await db.stockReceiptConference.findFirst({ where: { id: conferenceId, companyId }, select: { id: true, nfeId: true, chave: true, status: true, confirmadoEm: true, conferidoPorId: true } })
  if (!conf) return null

  const [nfe, confItens, movimentos, dups, emit, nDups, historias] = await Promise.all([
    db.stockNfe.findFirst({ where: { id: conf.nfeId, companyId }, select: { chave: true, emitNome: true, emitCnpj: true, vNF: true, cSitNFe: true, temXmlCompleto: true, docXml: true } }),
    db.stockConferenceItem.findMany({ where: { companyId, conferenceId }, orderBy: { criadoEm: 'asc' } }),
    db.stockMovement.findMany({ where: { companyId, receiptId: conferenceId }, select: { id: true, tipo: true, estornoDeId: true, nItem: true, itemId: true, quantidade: true, custoUnitario: true, custoTotal: true, criadoEm: true, criadoPorId: true, dataMovimento: true } }),
    estadoDasParcelas(companyId, conf.nfeId, db),
    db.stockNfeEmit.findUnique({ where: { nfeId: conf.nfeId }, select: { uf: true } }).catch(() => null),
    db.stockNfeDup.count({ where: { companyId, nfeId: conf.nfeId } }),
    historiasDasNotas(db, companyId, [{ tipo: 'NFE', nfeId: conf.nfeId, conferenceId: conf.id }]),
  ])

  const itemIds = [...new Set(confItens.map((c) => c.itemId).filter((i): i is string => !!i))]
  const items = itemIds.length ? await db.stockItem.findMany({ where: { companyId, id: { in: itemIds } }, select: { id: true, nome: true, unidadeControle: true } }) : []
  const nomePorItem = new Map(items.map((i) => [i.id, i.nome]))
  const unidadePorItem = new Map(items.map((i) => [i.id, i.unidadeControle]))
  const usuario = conf.conferidoPorId ? await db.user.findUnique({ where: { id: conf.conferidoPorId }, select: { name: true } }).catch(() => null) : null

  // movimento por item (1 ENTRADA_NF por item na conferência)
  // ⭐ R179 ④ — só as entradas VIVAS (a estornada sai; a relançada entra): o recibo mostra o que vale hoje
  const estornados = new Set(movimentos.filter((m) => m.tipo === 'ESTORNO' && m.estornoDeId).map((m) => m.estornoDeId!))
  const vivas = movimentos.filter((m) => m.tipo === 'ENTRADA_NF' && !estornados.has(m.id))
  const movPorItem = new Map<string, { quantidade: number; custoUnitario: number; custoTotal: number }>()
  for (const m of vivas) {
    const a = movPorItem.get(m.itemId)
    movPorItem.set(m.itemId, a ? { quantidade: a.quantidade + m.quantidade, custoUnitario: m.custoUnitario, custoTotal: a.custoTotal + m.custoTotal } : { quantidade: m.quantidade, custoUnitario: m.custoUnitario, custoTotal: m.custoTotal })
  }
  const precoPorItem = await precosContraOCostume(db, companyId, vivas)

  const itens: ReciboItem[] = confItens.map((c) => {
    const mov = c.itemId ? movPorItem.get(c.itemId) : undefined
    return {
      xProd: c.xProd,
      itemNome: c.itemId ? nomePorItem.get(c.itemId) ?? null : null,
      itemId: c.itemId,
      qtdNota: c.qtdNota,
      qtdRecebida: c.qtdRecebida,
      unidadeNota: c.unidadeNota,
      divergencia: c.divergencia,
      motivo: c.motivo,
      temFoto: !!c.fotoBase64,
      quantidade: mov?.quantidade ?? null,
      custoUnitario: mov?.custoUnitario ?? null,
      custoTotal: mov?.custoTotal ?? null,
      unidadeControle: c.itemId ? unidadePorItem.get(c.itemId) ?? null : null,
      preco: c.itemId ? precoPorItem.get(c.itemId) ?? null : null,
    }
  })

  return {
    conferenceId: conf.id,
    nfeId: conf.nfeId,
    chave: conf.chave,
    nNF: nNFdaChave(conf.chave),
    status: conf.status,
    divergente: conf.status === 'DIVERGENTE_ACEITA',
    confirmadoEm: conf.confirmadoEm?.toISOString() ?? null,
    fornecedor: { nome: nfe?.emitNome ?? null, cnpj: nfe?.emitCnpj ?? null },
    // ⚠️ o valor que ENTROU são as entradas vivas (a compensação da âncora de um "corrigir esta nota" não é entrada)
    valorEntrada: round2(vivas.reduce((s, m) => s + m.custoTotal, 0)),
    vNF: nfe?.vNF ?? null,
    itens,
    parcelas: dups,
    conferidoPor: usuario?.name ?? null,
    naoSeRecebe: await (async () => { const b = await naoSeRecebe(db, companyId, { chave: conf.chave, cSitNFe: nfe?.cSitNFe ?? null }); return b ? { motivo: b.motivo, em: b.em?.toISOString() ?? null } : null })(),
    linhaDoTempo: await linhaDoTempo(db, companyId, conf, movimentos, nomePorItem, usuario?.name ?? null),
    corrigiveis: await corrigiveis(db, companyId, conf.chave, vivas, confItens, nomePorItem, unidadePorItem),
    historia: historias.get(conf.nfeId) ?? null,
    uf: emit?.uf || null,
    boletosNoXml: nDups,
    temXml: !!nfe?.docXml,
    xmlCompleto: !!nfe?.temXmlCompleto,
  }
}

/**
 * ⭐ R243 ④ — o preço de cada entrada contra o COSTUME DE ANTES dela: a mesma sentinela da nota aberta (`sentinelaDeCusto` +
 * `precoDaLinha`), com o histórico das entradas ANTERIORES do item (sem as estornadas). Nota já recebida não se compara
 * com o que veio depois. Um item por vez (o recibo tem poucos itens).
 */
async function precosContraOCostume(db: Db, companyId: string, vivas: Array<{ itemId: string; custoUnitario: number; dataMovimento: Date; id: string }>): Promise<Map<string, PrecoDaLinha>> {
  const out = new Map<string, PrecoDaLinha>()
  for (const m of vivas) {
    if (out.has(m.itemId) || !(m.custoUnitario > 0)) continue
    const estornadas = (await db.stockMovement.findMany({ where: { companyId, itemId: m.itemId, tipo: 'ESTORNO', estornoDeId: { not: null } }, select: { estornoDeId: true } })).map((x) => x.estornoDeId!)
    const antes = await db.stockMovement.findMany({
      where: { companyId, itemId: m.itemId, tipo: 'ENTRADA_NF', dataMovimento: { lt: m.dataMovimento }, id: { notIn: [...estornadas, m.id] } },
      orderBy: [{ dataMovimento: 'desc' }, { id: 'desc' }], take: JANELA, select: { custoUnitario: true },
    })
    out.set(m.itemId, precoDaLinha(sentinelaDeCusto(m.custoUnitario, antes.map((x) => x.custoUnitario).filter((c) => c > 0))))
  }
  return out
}

type Mov = { id: string; tipo: string; estornoDeId: string | null; nItem: number | null; itemId: string; quantidade: number; custoUnitario: number; custoTotal: number; criadoEm: Date; criadoPorId: string | null; dataMovimento: Date }
const fmtQ = (n: number) => String(Number(n.toFixed(3))).replace('.', ',')
const fmtR = (n: number) => n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const ROT_EVENTO: Record<string, string> = { '210200': 'Confirmação', '210210': 'Ciência', '210220': 'Desconhecimento', '210240': 'Operação não Realizada' }

async function linhaDoTempo(db: Db, companyId: string, conf: { nfeId: string; chave: string; confirmadoEm: Date | null }, movs: Mov[], nomePorItem: Map<string, string>, conferidoPor: string | null): Promise<AtoDoRecibo[]> {
  const atos: AtoDoRecibo[] = []
  if (conf.confirmadoEm) atos.push({ em: conf.confirmadoEm.toISOString(), tipo: 'CONFERENCIA', texto: 'nota conferida e recebida', quem: conferidoPor })
  const extras = [...new Set([...nomePorItem.keys(), ...movs.map((m) => m.itemId)])].filter((i) => !nomePorItem.has(i))
  const nomes = new Map(nomePorItem)
  if (extras.length) for (const i of await db.stockItem.findMany({ where: { companyId, id: { in: extras } }, select: { id: true, nome: true } })) nomes.set(i.id, i.nome)
  const ROT: Record<string, string> = { ENTRADA_NF: 'entrada', ESTORNO: 'estorno', AJUSTE_CONTAGEM: 'ajuste da âncora da contagem' }
  for (const m of movs) atos.push({ em: m.criadoEm.toISOString(), tipo: 'MOVIMENTO', texto: `${ROT[m.tipo] ?? m.tipo.toLowerCase()} · ${nomes.get(m.itemId) ?? 'item'} ${m.quantidade > 0 ? '+' : ''}${fmtQ(m.quantidade)} · R$ ${fmtR(m.custoTotal)}`, quem: null })
  const links = await db.stockPayableLink.findMany({ where: { companyId, origem: 'NFE', refId: conf.nfeId }, select: { criadoEm: true, valor: true, dVenc: true, nDup: true } })
  for (const l of links) atos.push({ em: l.criadoEm.toISOString(), tipo: 'CONTA', texto: `conta a pagar${l.nDup ? ` (parcela ${l.nDup})` : ''} · R$ ${fmtR(l.valor)} · vence ${l.dVenc.toISOString().slice(0, 10).split('-').reverse().join('/')}`, quem: null })
  const evs = await db.stockSefazEvent.findMany({ where: { companyId, chave: conf.chave }, select: { criadoEm: true, atualizadoEm: true, tpEvento: true, status: true, cStat: true, xMotivo: true } })
  for (const e of evs) atos.push({ em: (e.status === 'ENVIADO' ? e.atualizadoEm : e.criadoEm).toISOString(), tipo: 'SEFAZ', texto: `SEFAZ · ${ROT_EVENTO[e.tpEvento] ?? e.tpEvento} · ${e.status === 'ENVIADO' ? 'registrada' : e.status === 'ERRO' ? `rejeitada${e.xMotivo ? `: ${e.xMotivo.replace(/^Rejei[cç][aã]o:\s*/i, '').slice(0, 80)}` : ''}` : e.status === 'NAO_ENVIADA' ? (e.xMotivo || 'não enviada') : e.status.toLowerCase()}`, quem: null })
  const corr = await db.stockNotaCorrigida.findMany({ where: { companyId, nfeId: conf.nfeId }, select: { criadoEm: true, itemId: true, fatorAntigo: true, fatorNovo: true, caso: true, saldoAntes: true, saldoDepois: true, criadoPorId: true } })
  const quem = new Map((await db.user.findMany({ where: { id: { in: corr.map((c) => c.criadoPorId).filter((x): x is string => !!x) } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]))
  for (const c of corr) atos.push({ em: c.criadoEm.toISOString(), tipo: 'CORRECAO', texto: `nota corrigida · ${nomes.get(c.itemId) ?? 'item'}: fator ${fmtQ(c.fatorAntigo)} → ${fmtQ(c.fatorNovo)} · ${c.caso === 'ANTERIOR' ? 'antes da última contagem (saldo de hoje mantido)' : `saldo ${fmtQ(c.saldoAntes)} → ${fmtQ(c.saldoDepois)}`}`, quem: c.criadoPorId ? quem.get(c.criadoPorId) ?? null : null })
  return atos.sort((a, b) => a.em.localeCompare(b.em))
}

async function corrigiveis(db: Db, companyId: string, chave: string, vivas: Mov[], confItens: Array<{ itemId: string | null; xProd: string; unidadeNota: string | null; qtdNota: number }>, nomePorItem: Map<string, string>, unidadePorItem: Map<string, string>): Promise<ReciboData['corrigiveis']> {
  const linhas = await db.stockNfeItem.findMany({ where: { companyId, chave }, select: { nItem: true, qCom: true, vProd: true, xProd: true, uCom: true } })
  return vivas.map((m) => {
    const l = m.nItem != null ? linhas.find((x) => x.nItem === m.nItem) : linhas.length === 1 ? linhas[0] : linhas.find((x) => x.vProd != null && Math.abs(x.vProd - m.custoTotal) < 0.02)
    const ci = confItens.find((c) => c.itemId === m.itemId)
    return {
      movimentoId: m.id, xProd: l?.xProd ?? ci?.xProd ?? '', itemNome: nomePorItem.get(m.itemId) ?? null,
      quantidade: m.quantidade, custoUnitario: m.custoUnitario, unidadeNota: l?.uCom ?? ci?.unidadeNota ?? null,
      unidadeControle: unidadePorItem.get(m.itemId) ?? null,
      fatorEfetivo: l?.qCom ? Math.round((m.quantidade / l.qCom) * 10_000) / 10_000 : null,
    }
  })
}
