// ESTOQUE FASE 0 item 5 — dados da tela RECEBIMENTOS. Fila (AGUARDANDO_MERCADORIA)
// que nasce vazia e enche sozinha; históricas num filtro à parte (visíveis, sem ação).
// Só LÊ.

import { naoSeRecebePorChave, type NaoSeRecebe } from '../recebimentos/nao-se-recebe'
import type { NaSefaz } from '@/components/recebimentos/tipos'

/** a prova da régua → o selo da linha (3/110111 cancelada · 2 negada · 650/651 cancelada ou negada) */
const naSefazDe = (r: NaoSeRecebe | undefined): NaSefaz => (!r ? null : r.prova === 'CSIT_2' ? 'NEGADA' : r.prova === 'REJEICAO_650_651' ? 'CANCELADA_OU_NEGADA' : 'CANCELADA')
import { idsRecusados } from '../recusa-nota'
import { normalizarBusca } from '@/lib/busca-texto'
import { naturezaDasNotas, type NaturezaDaLinha } from '../recebimentos/natureza-da-fila'
import { autorizacaoDoXml, diaBr, situacaoDoPrazo, EVENTOS_CONCLUSIVOS, type SituacaoDoPrazo } from '../recebimentos/prazo-sefaz'
import { manifestacoesPorChave, saudeDaSefaz, type EstadoDaManifestacao, type SaudeDaSefaz } from './saude'
import type { PrismaClient, Prisma } from '@prisma/client'
import { janelaDoMesBrasil } from '@/lib/periodo/mes-corrente'
import { combinadosDasNotas } from '../ponte/combinado'
import { chavesComCienciaAceita, estaACaminho } from '../recebimentos/a-caminho'
import { diasQueExistem, type DiaDoMes, type Parcela } from '../recebimentos/painel-da-fila'
import { ehGrave, lerSaudeDoRobo, ondeRespostaUtil } from './alarme'
import { prisma as defaultPrisma } from '@/lib/db'
import { historiasDasNotas, type Historia, type RefDaHistoria } from '../recebimentos/historia-da-nota'

type Db = PrismaClient | Prisma.TransactionClient

const nNFdaChave = (chave: string) => (chave.length === 44 ? String(Number(chave.slice(25, 34))) : null)

export interface RecebimentoCard {
  id: string
  chave: string
  emitNome: string | null
  emitCnpj: string | null
  vNF: number | null
  dataEmissao: string | null
  nItens: number
  /** ⭐ 23/12 (B1/B2) — a régua única do "não se recebe" */
  naSefaz: NaSefaz
  esperandoDias: number | null
  adiada: boolean // "deixar pra depois" — silencia o badge (fica na fila, cinza)
  motivoAdiada: string | null
  /** ⭐ R178 ① + R187 — o que a nota declara ser (trilho, selos, par e o gesto possível) */
  natureza: NaturezaDaLinha
  /** ⭐ R183 — o prazo SEFAZ (90 dias da autorização); o chip só acende com ≤ 30 dias */
  prazo: SituacaoDoPrazo
  /** ⭐ R185 — quantos itens da nota já têm mapa (código ou nome) — "pronta · x/y" medido, nunca desenhado */
  mapeados: number
  /** ⭐ R235 ③ (v4 · parte 2) — só resumo + Ciência aceita + sem itens (`a-caminho.ts`) */
  aCaminho: boolean
  /** ⭐ R234 ③ · R236 ② (v4 · parte 2) — as parcelas que VALEM hoje (XML ou ajustadas — `combinadosDasNotas`), `YYYY-MM-DD` */
  parcelas: Parcela[]
  /** ⭐ R235 ④ · R234 ① (v4 · parte 2) — quando o robô BAIXOU a nota (o "dia de chegada" do agrupar e do gráfico) */
  chegouEm: string
}

/** ⭐ R178 ② — nota ARQUIVADA (fora da fila, reversível em 1 clique) */
export interface ArquivadaCard {
  nfeId: string
  chave: string
  emitNome: string | null
  vNF: number | null
  dataEmissao: string | null
  /** R194 ② — a coluna ITENS da aba arquivadas */
  nItens: number
  motivo: string
  origem: string
  arquivadaEm: string
  parNfeId: string | null
  parProva: string | null
  /** ⭐ A4 (22/12) — a data do cancelamento pelo fornecedor (evento 110111 guardado), quando o motivo é esse */
  canceladaEm: string | null
  /** ⭐ R238 ② (v4) — cancelada ou negada (a régua única, qualquer motivo de arquivo) não oferece desarquivar */
  podeDesarquivar: boolean
  prazo: SituacaoDoPrazo
  /** ⭐ R178 ③ — a manifestação desta nota, na hora REAL (agendada · enviada · rejeitada) — null = nenhuma */
  manifestacao: EstadoDaManifestacao | null
}

export interface RecebidaCard {
  /** ⭐ R194 ① — a aba RECEBIDAS é a régua do cartão: NF-e conferida E entrada manual, na MESMA lista */
  tipo: 'NFE' | 'MANUAL'
  /** NFE: o id da nota · MANUAL: o id da entrada manual */
  nfeId: string
  conferenceId: string | null
  chave: string
  nNF: string | null
  emitNome: string | null
  vNF: number | null
  /** R194 ② — EMISSÃO da nota (entrada manual: a data dela) e ITENS */
  dataEmissao: string | null
  nItens: number
  confirmadoEm: string | null
  divergente: boolean
  /** ⭐ R238 ③ (v4) — nota JÁ recebida que a régua única diz que não se recebe: só o selo (o passado não se reprocessa) */
  naoSeRecebe: SeloDoNaoSeRecebe | null
  /** ⭐ R246 ① (v4 · parte 4) — o DIA do recebimento no fuso da empresa (NF-e: a conferência; manual: a data dela) — o grupo da aba */
  dia: string | null
  /** ⭐ R246 ① — a história (estoque · conta · banco): a MESMA função do recibo (`historiasDasNotas`), em lote pra lista inteira */
  historia: Historia | null
}

/** o selo do "não se recebe" pra tela: o motivo (rótulo de ROTULO_ARQUIVO) e o dia da prova, quando datada */
export interface SeloDoNaoSeRecebe { motivo: NaoSeRecebe['motivo']; em: string | null }
export const seloDoNaoSeRecebe = (r: NaoSeRecebe | undefined | null): SeloDoNaoSeRecebe | null =>
  r ? { motivo: r.motivo, em: r.em?.toISOString() ?? null } : null

export interface RecebimentosData {
  dataCorte: string | null
  ultimoDownload: string | null
  fila: RecebimentoCard[]
  arquivadas: ArquivadaCard[]
  /** ⭐ R181 ③ — o card de saúde da SEFAZ */
  saudeSefaz: SaudeDaSefaz
  /** ⭐ o ritmo REAL da fila (últimos 90 dias): dias da emissão até a conferência */
  ritmo: { medianaDias: number | null; p95Dias: number | null; amostra: number }
  recebidas: RecebidaCard[]
  historicasCount: number
  historicasPeriodo: { de: string | null; ate: string | null }
  /** ⭐ R234 ① (v4 · parte 2) — CHEGOU × RECEBIDA por dia do mês, no dia do BRASIL; dia futuro não existe. [] sem mês */
  porDia: DiaDoMes[]
  /** ⭐ R232 ② (v4 · parte 2) — o alarme do robô (S1 · S3 · S6) acende a pílula: o fato de cada grave; [] = calma */
  alarmeDoRobo: Array<{ invariante: string; fato: string }>
  /** hoje no Brasil (`YYYY-MM-DD`) — o relógio só EXIBE: a tela recorta vencido/esta semana por ele */
  hoje: string
}

/**
 * ⭐⭐⭐ "RECEBIDAS" É FLUXO E ABRE NO MÊS (14/09/2026) — a régua dos dois tempos.
 *
 * **Medido em prod:** **123 conferências desde sempre · 80 em setembro.** A lista crescia
 * pra sempre, e o card dizia um número que não responde pergunta nenhuma do mês.
 *
 * ⛔⛔ **E A FILA NÃO ENTRA NISSO.** "Na fila" e "pra depois" são **TRABALHO PENDENTE**,
 * não fluxo — a mesma classe dos Pendentes de classificação. Recortar por mês esconderia
 * a nota de agosto esperando conferência, que é exatamente como 21 notas ficaram
 * invisíveis. ⚠️ A trava mora aqui: o `mes` só alcança `recebidas`.
 */
export async function listRecebimentos(
  companyId: string,
  db: Db = defaultPrisma,
  agora = new Date(),
  /** `YYYY-MM` — recorta SÓ as recebidas. `null` = todas (o histórico inteiro). */
  mes?: string | null,
): Promise<RecebimentosData> {
  // ⭐ A1 (v4 · parte 2) — o mês das recebidas é o do BRASIL (21:30 de 31/12 conta em dezembro)
  const janela = mes ? janelaDoMesBrasil(mes) : null
  // ⚡ A7 (v4 · parte 2) — o que é novo nesta tela corre EM PARALELO com as leituras de sempre (nunca depois delas):
  // o mês do gráfico e o alarme do robô começam agora e só são lidos no fim
  const doMes = adiantar(janela ? lerDoMes(db, companyId, janela) : Promise.resolve(null))
  const alarme = adiantar(alarmeDoRoboDaTela(db, companyId, agora))
  const [state, ultimoLog, filaNotas, itemCounts, histAgg, adiadas, recebidasNotas, conferencias] = await Promise.all([
    db.stockSefazState.findUnique({ where: { companyId }, select: { dataCorte: true } }),
    db.stockSefazLog.findFirst({ where: { companyId }, orderBy: { criadoEm: 'desc' }, select: { criadoEm: true } }),
    db.stockNfe.findMany({
      // ⛔ nota RECUSADA sai da fila ativa — a régua é uma só (`idsRecusados`), pra a
      // próxima tela não esquecer de filtrar (a lição da ficha arquivada, 01/09).
      where: { companyId, status: 'AGUARDANDO_MERCADORIA', id: { notIn: [...(await idsRecusados(db, companyId))] } },
      orderBy: { dataEmissao: 'asc' },
      select: { id: true, chave: true, emitNome: true, emitCnpj: true, vNF: true, dataEmissao: true, cSitNFe: true, temXmlCompleto: true, criadoEm: true },
    }),
    db.stockNfeItem.groupBy({ by: ['nfeId'], where: { companyId }, _count: { _all: true } }),
    db.stockNfe.aggregate({ where: { companyId, status: 'HISTORICA' }, _count: { _all: true }, _min: { dataEmissao: true }, _max: { dataEmissao: true } }),
    db.stockNfeAdiada.findMany({ where: { companyId }, select: { nfeId: true, motivo: true } }),
    db.stockNfe.findMany({
      where: { companyId, status: 'CONFIRMADA' },
      orderBy: { atualizadoEm: 'desc' },
      // ⚠️ o `take` é só um teto de carga; quem recorta é a CONFERÊNCIA (abaixo), e a
      // nota sem conferência no mês cai fora no filtro logo depois
      take: 300,
      select: { id: true, chave: true, emitNome: true, vNF: true, dataEmissao: true, cSitNFe: true },
    }),
    /**
     * ⚠️ O RECORTE VAI NA **CONFERÊNCIA**, não na nota: `confirmadoEm` é *"quando eu
     * recebi"* — o fato que aconteceu no tempo. A `dataEmissao` é quando o FORNECEDOR
     * emitiu, e nota de agosto conferida em setembro é recebimento DE SETEMBRO.
     */
    db.stockReceiptConference.findMany({
      where: {
        companyId,
        status: { in: ['CONFIRMADA', 'DIVERGENTE_ACEITA'] },
        ...(janela ? { confirmadoEm: { gte: janela.de, lt: janela.ate } } : {}),
      },
      select: { id: true, nfeId: true, status: true, confirmadoEm: true },
    }),
  ])

  // a caminho (R235 ③) e as parcelas que valem (R234 ③), em lote — junto com a natureza
  const [naturezas, cienciaAceita, combinados] = await Promise.all([
    naturezaDasNotas(db, companyId, filaNotas.map((n) => n.id)),
    chavesComCienciaAceita(db, companyId, filaNotas.filter((n) => !n.temXmlCompleto).map((n) => n.chave)),
    combinadosDasNotas(companyId, filaNotas, db),
  ])
  const arqRows = await db.stockNfeArquivamento.findMany({ where: { companyId, ativa: { not: null } }, orderBy: { arquivadaEm: 'desc' } })
  // ⭐ R183 — prazo derivado do XML (dhRecbto) + se já existe manifestação CONCLUSIVA registrada
  const comPrazo = [...filaNotas.map((n) => n.id), ...arqRows.map((a) => a.nfeId)]
  const xmls = await db.stockNfe.findMany({ where: { companyId, id: { in: comPrazo } }, select: { id: true, chave: true, docXml: true } })
  const conclusivas = new Set((await db.stockSefazEvent.findMany({
    where: { companyId, status: 'ENVIADO', tpEvento: { in: [...EVENTOS_CONCLUSIVOS] }, chave: { in: xmls.map((x) => x.chave) } }, select: { chave: true },
  })).map((e) => e.chave))
  const hoje = diaBr(agora)
  const prazoDe = new Map(xmls.map((x) => [x.id, situacaoDoPrazo(autorizacaoDoXml(x.docXml), hoje, conclusivas.has(x.chave))]))
  const semPrazo: SituacaoDoPrazo = { estado: 'DESCONHECIDO' }
  const manifs = await manifestacoesPorChave(db, companyId, arqRows.map((a) => a.chave))
  const arqNotas = new Map((await db.stockNfe.findMany({
    where: { companyId, id: { in: arqRows.map((a) => a.nfeId) } }, select: { id: true, emitNome: true, vNF: true, dataEmissao: true, cSitNFe: true },
  })).map((n) => [n.id, n]))
  // ⭐ R194 ② — ITENS com número nas abas arquivadas e recebidas (contagem do banco, nunca do XML de cabeça)
  const contarItens = async (ids: string[]) => new Map(ids.length
    ? (await db.stockNfeItem.groupBy({ by: ['nfeId'], where: { companyId, nfeId: { in: ids } }, _count: { _all: true } })).map((g) => [g.nfeId, g._count._all])
    : [])
  const itensArq = await contarItens(arqRows.map((a) => a.nfeId))
  // ⭐ 23/12 (B3) — o DD/MM do selo: o dia do evento 110111 ou da 1ª rejeição 650/651 (a régua única); sem prova datada, sem data
  // ⭐ R238 ② (v4) — a régua corre em TODA arquivada: a que não se recebe não oferece desarquivar (qualquer motivo)
  const barradasArq = await naoSeRecebePorChave(db, companyId, arqRows.map((a) => ({ chave: a.chave, cSitNFe: arqNotas.get(a.nfeId)?.cSitNFe ?? null })))
  const ehMotivoDeCancelada = (m: string) => m === 'CANCELADA_PELO_FORNECEDOR' || m === 'CANCELADA_OU_NEGADA'
  const arquivadas: ArquivadaCard[] = arqRows.map((a) => ({
    nItens: itensArq.get(a.nfeId) ?? 0,
    nfeId: a.nfeId, chave: a.chave, emitNome: arqNotas.get(a.nfeId)?.emitNome ?? null, vNF: arqNotas.get(a.nfeId)?.vNF ?? null,
    dataEmissao: arqNotas.get(a.nfeId)?.dataEmissao?.toISOString() ?? null, motivo: a.motivo, origem: a.origem,
    arquivadaEm: a.arquivadaEm.toISOString(), parNfeId: a.parNfeId, parProva: a.parProva, canceladaEm: ehMotivoDeCancelada(a.motivo) ? barradasArq.get(a.chave)?.em?.toISOString() ?? null : null,
    podeDesarquivar: !barradasArq.has(a.chave),
    prazo: prazoDe.get(a.nfeId) ?? semPrazo,
    manifestacao: manifs.get(a.chave) ?? null,
  }))

  const itensPorNfe = new Map(itemCounts.map((g) => [g.nfeId, g._count._all]))
  // ⭐ R185 — itens já mapeados por nota da fila (mapa por código OU por nome do mesmo fornecedor)
  const itensDaFila = filaNotas.length ? await db.stockNfeItem.findMany({ where: { companyId, nfeId: { in: filaNotas.map((n) => n.id) } }, select: { nfeId: true, cProd: true, xProd: true } }) : []
  const cnpjsDaFila = [...new Set(filaNotas.map((n) => n.emitCnpj).filter((c): c is string => !!c))]
  const [mapasCod, mapasNome] = cnpjsDaFila.length ? await Promise.all([
    db.stockSupplierProduct.findMany({ where: { companyId, supplierCnpj: { in: cnpjsDaFila } }, select: { supplierCnpj: true, cProd: true } }),
    db.stockSupplierProdutoNome.findMany({ where: { companyId, supplierCnpj: { in: cnpjsDaFila } }, select: { supplierCnpj: true, xProdNormalizado: true } }),
  ]) : [[], []]
  const temCod = new Set(mapasCod.map((m) => `${m.supplierCnpj}|${m.cProd}`))
  const temNome = new Set(mapasNome.map((m) => `${m.supplierCnpj}|${m.xProdNormalizado}`))
  const cnpjDe = new Map(filaNotas.map((n) => [n.id, n.emitCnpj ?? '']))
  const mapeadosPorNfe = new Map<string, number>()
  for (const it of itensDaFila) {
    const c = cnpjDe.get(it.nfeId) ?? ''
    if ((it.cProd && temCod.has(`${c}|${it.cProd}`)) || temNome.has(`${c}|${normalizarBusca(it.xProd ?? '')}`)) mapeadosPorNfe.set(it.nfeId, (mapeadosPorNfe.get(it.nfeId) ?? 0) + 1)
  }
  // ⭐ o ritmo REAL (90 dias): emissão → conferência
  const conf90 = await db.stockReceiptConference.findMany({ where: { companyId, status: { in: ['CONFIRMADA', 'DIVERGENTE_ACEITA'] }, confirmadoEm: { gte: new Date(agora.getTime() - 90 * 86_400_000) } }, select: { nfeId: true, confirmadoEm: true } })
  const emissoes = new Map((conf90.length ? await db.stockNfe.findMany({ where: { companyId, id: { in: conf90.map((c) => c.nfeId) } }, select: { id: true, dataEmissao: true } }) : []).map((n) => [n.id, n.dataEmissao]))
  const dias = conf90.map((c) => { const e = emissoes.get(c.nfeId); return e && c.confirmadoEm ? Math.max(0, Math.floor((c.confirmadoEm.getTime() - e.getTime()) / 86_400_000)) : null }).filter((d): d is number => d != null).sort((a, b) => a - b)
  const quantil = (q: number) => (dias.length ? dias[Math.min(dias.length - 1, Math.ceil(q * dias.length) - 1)] : null)
  const adiadaPorNfe = new Map(adiadas.map((a) => [a.nfeId, a.motivo]))
  const confPorNfe = new Map(conferencias.map((c) => [c.nfeId, c]))

  const naoSeRecebeFila = await naoSeRecebePorChave(db, companyId, filaNotas)
  const fila: RecebimentoCard[] = filaNotas.map((n) => ({
    id: n.id,
    chave: n.chave,
    emitNome: n.emitNome,
    emitCnpj: n.emitCnpj,
    vNF: n.vNF,
    dataEmissao: n.dataEmissao?.toISOString() ?? null,
    nItens: itensPorNfe.get(n.id) ?? 0,
    naSefaz: naSefazDe(naoSeRecebeFila.get(n.chave)),
    esperandoDias: n.dataEmissao ? Math.floor((agora.getTime() - n.dataEmissao.getTime()) / 86_400_000) : null,
    adiada: adiadaPorNfe.has(n.id),
    motivoAdiada: adiadaPorNfe.get(n.id) ?? null,
    natureza: naturezas.get(n.id) ?? { trilho: 'COMPRA', selos: [], par: null, parNegado: null, gesto: null, compraConferenciaId: null },
    prazo: prazoDe.get(n.id) ?? semPrazo,
    mapeados: mapeadosPorNfe.get(n.id) ?? 0,
    aCaminho: estaACaminho({ temXmlCompleto: n.temXmlCompleto, nItens: itensPorNfe.get(n.id) ?? 0, cienciaAceita: cienciaAceita.has(n.chave) }),
    parcelas: (combinados.get(n.id)?.parcelas ?? []).map((p) => ({ dVenc: p.dVenc.toISOString().slice(0, 10), valor: p.valor })),
    chegouEm: n.criadoEm.toISOString(),
  }))

  // ⭐ R194 ① — com mês, a régua é a CONFERÊNCIA do mês inteira (o `take` de carga nunca corta a aba)
  const notasRecebidas = janela
    ? await db.stockNfe.findMany({ where: { companyId, status: 'CONFIRMADA', id: { in: conferencias.map((c) => c.nfeId) } }, orderBy: { atualizadoEm: 'desc' }, select: { id: true, chave: true, emitNome: true, vNF: true, dataEmissao: true, cSitNFe: true } })
    : recebidasNotas
  const itensRec = await contarItens(notasRecebidas.map((n) => n.id))
  // ⭐ R238 ③ (v4) — só LÊ: a recebida que não se recebe ganha o selo; conta, estoque e lançamento não mudam
  const barradasRec = await naoSeRecebePorChave(db, companyId, notasRecebidas)
  const recebidasNfe: RecebidaCard[] = notasRecebidas
    // ⭐ com mês, só a nota cuja CONFERÊNCIA caiu no mês — a nota sem conferência na
    // janela não é "recebida neste mês", ainda que esteja confirmada há tempos
    .filter((n) => !janela || confPorNfe.has(n.id))
    .map((n) => {
    const conf = confPorNfe.get(n.id)
    return {
      tipo: 'NFE' as const,
      nfeId: n.id,
      conferenceId: conf?.id ?? null,
      chave: n.chave,
      nNF: nNFdaChave(n.chave),
      emitNome: n.emitNome,
      vNF: n.vNF,
      dataEmissao: n.dataEmissao?.toISOString() ?? null,
      nItens: itensRec.get(n.id) ?? 0,
      confirmadoEm: conf?.confirmadoEm?.toISOString() ?? null,
      divergente: conf?.status === 'DIVERGENTE_ACEITA',
      naoSeRecebe: seloDoNaoSeRecebe(barradasRec.get(n.chave)),
      dia: conf?.confirmadoEm ? diaBr(conf.confirmadoEm) : null,
      historia: null as Historia | null,
    }
  })

  // ⭐ R194 ① — a entrada manual do mês é recebimento do mês: entra na lista com o selo do que é (a mesma janela)
  const manuais = await db.stockEntradaManual.findMany({
    where: { companyId, ...(janela ? { data: { gte: janela.de, lt: janela.ate } } : {}) },
    orderBy: { data: 'desc' },
    select: { id: true, fornecedorNome: true, valorTotal: true, data: true, criadoEm: true },
  })
  const itensManuais = new Map(manuais.length
    ? (await db.stockEntradaManualItem.groupBy({ by: ['entradaId'], where: { companyId, entradaId: { in: manuais.map((m) => m.id) } }, _count: { _all: true } })).map((g) => [g.entradaId, g._count._all])
    : [])
  const recebidas: RecebidaCard[] = [
    ...recebidasNfe,
    ...manuais.map((m) => ({
      tipo: 'MANUAL' as const, nfeId: m.id, conferenceId: null, chave: '', nNF: null, emitNome: m.fornecedorNome,
      vNF: m.valorTotal, dataEmissao: m.data.toISOString(), nItens: itensManuais.get(m.id) ?? 0, confirmadoEm: m.criadoEm.toISOString(), divergente: false, naoSeRecebe: null,
      dia: diaBr(m.data), historia: null as Historia | null,
    })),
  ]
  // ⚡ B3 — a história da lista INTEIRA num lote só (número fixo de consultas, nunca uma por nota)
  const refs: RefDaHistoria[] = recebidas.flatMap((r): RefDaHistoria[] => r.tipo === 'MANUAL' ? [{ tipo: 'MANUAL', entradaId: r.nfeId }] : r.conferenceId ? [{ tipo: 'NFE', nfeId: r.nfeId, conferenceId: r.conferenceId }] : [])
  const historias = await historiasDasNotas(db, companyId, refs)
  for (const r of recebidas) r.historia = historias.get(r.nfeId) ?? null

  const lido = await receber(doMes)
  const porDia = janela && lido ? chegouERecebidaPorDia(janela, diaBr(agora), lido, recebidasNfe) : []
  const alarmeDoRobo = await receber(alarme)

  return {
    porDia,
    alarmeDoRobo,
    hoje: diaBr(agora),
    dataCorte: state?.dataCorte?.toISOString().slice(0, 10) ?? null,
    ultimoDownload: ultimoLog?.criadoEm?.toISOString() ?? null,
    fila,
    arquivadas,
    saudeSefaz: await saudeDaSefaz(db, companyId, agora),
    ritmo: { medianaDias: quantil(0.5), p95Dias: quantil(0.95), amostra: dias.length },
    recebidas,
    historicasCount: histAgg._count._all,
    historicasPeriodo: {
      de: histAgg._min.dataEmissao?.toISOString().slice(0, 10) ?? null,
      ate: histAgg._max.dataEmissao?.toISOString().slice(0, 10) ?? null,
    },
  }
}

/**
 * ⭐⭐ R234 ① (v4 · parte 2) — CHEGOU × RECEBIDA por dia, no dia do BRASIL.
 *   chegou   = nota que o robô BAIXOU no dia (`criadoEm`), fora as HISTÓRICAS (a carga do corte não é chegada);
 *   recebida = a MESMA lista das recebidas NF-e do mês (a conferência do dia) — a soma dos dias fecha com a aba ao
 *              centavo por construção (a entrada manual fica no cartão RECEBIDAS, não no gráfico — a lei P4);
 *   sem download = dia sem NENHUMA resposta útil do robô (`ondeRespostaUtil`, a régua do alarme S1).
 * Dia futuro não existe (`diasQueExistem`).
 */
/** as 2 leituras do mês do gráfico (as chegadas e as respostas úteis do robô) — começam no topo, em paralelo */
async function lerDoMes(db: Db, companyId: string, janela: { de: Date; ate: Date }) {
  const [chegadas, uteis] = await Promise.all([
    db.stockNfe.findMany({ where: { companyId, status: { not: 'HISTORICA' }, criadoEm: { gte: janela.de, lt: janela.ate } }, select: { criadoEm: true, vNF: true } }),
    db.stockSefazLog.findMany({ where: { criadoEm: { gte: janela.de, lt: janela.ate }, OR: ondeRespostaUtil(companyId) }, select: { criadoEm: true } }),
  ])
  return { chegadas, uteis }
}

/** uma promessa que começa agora e é lida depois: o erro fica guardado (nunca "rejeição sem dono") e volta no `receber` */
type Adiantada<T> = Promise<{ ok: true; v: T } | { ok: false; e: unknown }>
const adiantar = <T>(p: Promise<T>): Adiantada<T> => p.then((v) => ({ ok: true as const, v }), (e) => ({ ok: false as const, e }))
const receber = async <T>(p: Adiantada<T>): Promise<T> => { const r = await p; if (r.ok) return r.v; throw r.e }

function chegouERecebidaPorDia(
  janela: { mes: string }, hoje: string,
  { chegadas, uteis }: { chegadas: Array<{ criadoEm: Date; vNF: number | null }>; uteis: Array<{ criadoEm: Date }> },
  recebidasNfe: ReadonlyArray<{ vNF: number | null; confirmadoEm: string | null }>,
): DiaDoMes[] {
  const dias = diasQueExistem(janela.mes, hoje)
  if (!dias.length) return []
  const comDownload = new Set(uteis.map((l) => diaBr(l.criadoEm)))
  const acc = new Map(dias.map((d) => [d, { dia: d, chegaram: 0, chegou: 0, recebidas: 0, recebida: 0, semDownload: !comDownload.has(d) }]))
  for (const n of chegadas) { const a = acc.get(diaBr(n.criadoEm)); if (a) { a.chegaram++; a.chegou += n.vNF ?? 0 } }
  for (const r of recebidasNfe) { const a = r.confirmadoEm ? acc.get(diaBr(new Date(r.confirmadoEm))) : undefined; if (a) { a.recebidas++; a.recebida += r.vNF ?? 0 } }
  const r2 = (n: number) => Math.round(n * 100) / 100
  return [...acc.values()].map((d) => ({ ...d, chegou: r2(d.chegou), recebida: r2(d.recebida) }))
}

/**
 * ⭐ R232 ② (v4 · parte 2) — a pílula segue o alarme do robô: os GRAVES (S1 · S3 · S6) da MESMA leitura do juiz
 * (`lerSaudeDoRobo`), com o fato em palavras. Só para quem o robô atende (certificado ATIVO): empresa sem certificado
 * não tem robô e não acende nada. Manifestação rejeitada é número, não alarme (fica no "ver").
 */
async function alarmeDoRoboDaTela(db: Db, companyId: string, agora: Date): Promise<Array<{ invariante: string; fato: string }>> {
  const temCert = await db.stockCertificate.count({ where: { companyId, status: 'ATIVO' } })
  if (!temCert) return []
  const l = await lerSaudeDoRobo(db, companyId, agora)
  return l.checks.filter(ehGrave).map((c) => ({ invariante: c.invariante, fato: fatoDoAlarme(c.invariante, l) }))
}

/** o fato do alarme, curto (≤ 8 palavras — R190): "sem download há 5 dias" · "3 NSU parados" · "lote suspenso" */
export function fatoDoAlarme(inv: string, l: { horasSemBoa: number | null; aBuscarParados: number; falharam: number }): string {
  if (inv === 'S1') {
    if (l.horasSemBoa === null) return 'nenhum download ainda'
    return l.horasSemBoa >= 48 ? `sem download há ${Math.floor(l.horasSemBoa / 24)} dias` : `sem download há ${l.horasSemBoa} h`
  }
  if (inv === 'S3') { const n = l.aBuscarParados + l.falharam; return `${n} ${n === 1 ? 'NSU parado' : 'NSU parados'}` }
  if (inv === 'S6') return 'lote suspenso'
  return inv
}
