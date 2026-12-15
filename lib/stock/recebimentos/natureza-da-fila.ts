// R178 ① + R187 — o lado BANCO dos detectores: monta `NotaParaNatureza` pra fila e pro
// universo mínimo onde o par pode morar (as chaves que o refNFe cita + as notas do mesmo
// emitente com o mesmo valor). A decisão é toda do `natureza.ts` (puro).
import type { PrismaClient, Prisma } from '@prisma/client'
import { naoEParVivos } from './nao-e-par'
import { chavesReferenciadas, gestoDoPar, naturezaDaNota, type GestoDoPar, type Natureza, type NotaParaNatureza } from './natureza'

type Db = PrismaClient | Prisma.TransactionClient

export interface NaturezaDaLinha extends Natureza {
  gesto: GestoDoPar | null
  /** ⭐ R191 ④ — a conferência da compra já recebida (o "ver a compra" abre o recibo dela) */
  compraConferenciaId: string | null
}

const SEL = { id: true, chave: true, emitCnpj: true, vNF: true, tpNF: true, status: true, docXml: true, dataEmissao: true } as const

export async function naturezaDasNotas(db: Db, companyId: string, nfeIds: string[]): Promise<Map<string, NaturezaDaLinha>> {
  const out = new Map<string, NaturezaDaLinha>()
  if (!nfeIds.length) return out
  const base = await db.stockNfe.findMany({ where: { companyId, id: { in: nfeIds } }, select: SEL })
  const refsDe = new Map(base.map((n) => [n.id, chavesReferenciadas(n.docXml)]))
  const chavesCitadas = [...new Set([...refsDe.values()].flat())]
  const cnpjs = [...new Set(base.map((n) => n.emitCnpj).filter((c): c is string => !!c))]
  const valores = [...new Set(base.map((n) => n.vNF).filter((v): v is number => v != null && v > 0))]

  const vizinhas = await db.stockNfe.findMany({
    where: {
      companyId, id: { notIn: nfeIds },
      OR: [
        ...(chavesCitadas.length ? [{ chave: { in: chavesCitadas } }] : []),
        ...(cnpjs.length && valores.length ? [{ emitCnpj: { in: cnpjs }, vNF: { in: valores } }] : []),
        // a vizinha que cita uma nota da fila (refNFe no outro lado)
        ...(cnpjs.length ? [{ emitCnpj: { in: cnpjs }, tpNF: '0' }] : []),
      ],
    },
    select: SEL,
  })
  const todas = [...base, ...vizinhas]
  const itens = await db.stockNfeItem.findMany({ where: { companyId, nfeId: { in: todas.map((n) => n.id) } }, select: { nfeId: true, cfop: true } })
  const cfopsDe = new Map<string, string[]>()
  for (const i of itens) if (i.cfop) cfopsDe.set(i.nfeId, [...(cfopsDe.get(i.nfeId) ?? []), i.cfop])

  const universo: NotaParaNatureza[] = todas.map((n) => ({
    id: n.id, chave: n.chave, emitCnpj: n.emitCnpj, vNF: n.vNF, tpNF: n.tpNF, status: n.status, dataEmissao: n.dataEmissao,
    cfops: cfopsDe.get(n.id) ?? [], refs: refsDe.get(n.id) ?? chavesReferenciadas(n.docXml),
  }))
  const negados = await naoEParVivos(db, companyId, todas.map((n) => n.id))
  const nats = universo.slice(0, base.length).map((n) => ({ id: n.id, nat: naturezaDaNota(n, universo, negados) }))
  const compras = nats.filter((x) => x.nat.par && gestoDoPar(x.nat.par) === 'PROPOR_ESTORNO').map((x) => x.nat.par!.outraId)
  const confs = compras.length
    ? await db.stockReceiptConference.findMany({ where: { companyId, nfeId: { in: compras } }, select: { id: true, nfeId: true } })
    : []
  const confDe = new Map(confs.map((c) => [c.nfeId, c.id]))
  for (const { id, nat } of nats) {
    const gesto = nat.par ? gestoDoPar(nat.par) : null
    out.set(id, { ...nat, gesto, compraConferenciaId: gesto === 'PROPOR_ESTORNO' ? confDe.get(nat.par!.outraId) ?? null : null })
  }
  return out
}
