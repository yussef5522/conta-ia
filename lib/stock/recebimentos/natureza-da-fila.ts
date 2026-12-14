// R178 ① + R187 — o lado BANCO dos detectores: monta `NotaParaNatureza` pra fila e pro
// universo mínimo onde o par pode morar (as chaves que o refNFe cita + as notas do mesmo
// emitente com o mesmo valor). A decisão é toda do `natureza.ts` (puro).
import type { PrismaClient, Prisma } from '@prisma/client'
import { chavesReferenciadas, gestoDoPar, naturezaDaNota, type GestoDoPar, type Natureza, type NotaParaNatureza } from './natureza'

type Db = PrismaClient | Prisma.TransactionClient

export interface NaturezaDaLinha extends Natureza {
  gesto: GestoDoPar | null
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
  for (const n of universo.slice(0, base.length)) {
    const nat = naturezaDaNota(n, universo)
    out.set(n.id, { ...nat, gesto: nat.par ? gestoDoPar(nat.par) : null })
  }
  return out
}
