// ⭐⭐ R179 ⑤ — "QUE PRODUTO É ESTE?" (lei docs/recebimentos-referencia-v3.html)
//
// Código novo do mesmo produto: SUGESTÃO rankeada por EAN (gravado desde agosto e nunca usado) +
// nome aproximado + histórico do fornecedor. ⛔ SEMPRE confirmada por gente: esta porta só ORDENA e
// diz o MOTIVO de cada candidato; nunca mapeia nada sozinha (heurística sugere, nunca decide).
// O botão e o lugar são os mesmos de hoje (pente 03:33 ④).
import type { PrismaClient, Prisma } from '@prisma/client'
import { normalizarBusca } from '@/lib/busca-texto'

type Db = PrismaClient | Prisma.TransactionClient

export interface Candidato {
  itemId: string
  nome: string
  unidadeControle: string
  /** EANs que já entraram mapeados neste item (por qualquer fornecedor) */
  eans: string[]
  /** nomes de nota já mapeados neste item (normalizados) */
  nomesVistos: string[]
  /** quantas notas DESTE fornecedor já trouxeram este item */
  comprasDoFornecedor: number
}

export type Motivo = 'EAN' | 'NOME' | 'FORNECEDOR' | 'BUSCA'
export interface Sugestao { itemId: string; nome: string; unidadeControle: string; pontos: number; motivos: Motivo[] }

const EAN_VALIDO = /^\d{8}$|^\d{12,14}$/
const tokens = (s: string) => new Set(normalizarBusca(s).split(/\s+/).filter((t) => t.length >= 3 && !/^\d+$/.test(t)))
export function parecenca(a: string, b: string): number {
  const ta = tokens(a), tb = tokens(b)
  if (!ta.size || !tb.size) return 0
  let comum = 0
  for (const t of ta) if (tb.has(t)) comum++
  return comum / Math.max(ta.size, tb.size)
}

/** PURO: ordena os candidatos pra linha da nota. `busca` = o que a pessoa digitou (nome, código ou EAN). */
export function rankear(linha: { cEAN: string | null; xProd: string }, candidatos: readonly Candidato[], busca = ''): Sugestao[] {
  const ean = linha.cEAN && EAN_VALIDO.test(linha.cEAN) ? linha.cEAN : null
  const q = busca.trim()
  const qEan = /^\d{8,14}$/.test(q) ? q : null
  const out: Sugestao[] = []
  for (const c of candidatos) {
    const motivos: Motivo[] = []
    let pontos = 0
    if ((ean && c.eans.includes(ean)) || (qEan && c.eans.includes(qEan))) { pontos += 100; motivos.push('EAN') }
    const nome = Math.max(parecenca(linha.xProd, c.nome), ...c.nomesVistos.map((n) => parecenca(linha.xProd, n)))
    if (nome >= 0.5) { pontos += Math.round(40 * nome); motivos.push('NOME') }
    if (c.comprasDoFornecedor > 0) { pontos += Math.min(20, 5 + c.comprasDoFornecedor); motivos.push('FORNECEDOR') }
    if (q && !qEan) {
      const nq = normalizarBusca(q)
      if (normalizarBusca(c.nome).includes(nq) || c.nomesVistos.some((n) => n.includes(nq))) { pontos += 30; motivos.push('BUSCA') }
      else if (!motivos.length) continue
    }
    if (pontos > 0) out.push({ itemId: c.itemId, nome: c.nome, unidadeControle: c.unidadeControle, pontos, motivos })
  }
  return out.sort((a, b) => b.pontos - a.pontos || a.nome.localeCompare(b.nome)).slice(0, 8)
}

/** O BANCO: monta os candidatos (itens ativos) com EANs, nomes vistos e histórico do fornecedor. */
export async function sugestoesQueProduto(db: Db, a: { companyId: string; nfeItemId: string; busca?: string }): Promise<Sugestao[]> {
  const linha = await db.stockNfeItem.findFirst({ where: { id: a.nfeItemId, companyId: a.companyId }, select: { cEAN: true, xProd: true, nfeId: true } })
  if (!linha) return []
  const nfe = await db.stockNfe.findUnique({ where: { id: linha.nfeId }, select: { emitCnpj: true } })
  const forn = nfe?.emitCnpj ?? ''
  const [itens, mapas, nomes] = await Promise.all([
    db.stockItem.findMany({ where: { companyId: a.companyId }, select: { id: true, nome: true, unidadeControle: true } }),
    db.stockSupplierProduct.findMany({ where: { companyId: a.companyId }, select: { supplierCnpj: true, cProd: true, itemId: true } }),
    db.stockSupplierProdutoNome.findMany({ where: { companyId: a.companyId }, select: { supplierCnpj: true, xProdNormalizado: true, itemId: true } }),
  ])
  const itemDoCodigo = new Map(mapas.map((m) => [`${m.supplierCnpj}|${m.cProd}`, m.itemId]))
  // EAN → item: as linhas de nota com EAN cujo (fornecedor, código) está mapeado
  const comEan = await db.stockNfeItem.findMany({ where: { companyId: a.companyId, cEAN: { not: null } }, select: { cEAN: true, cProd: true, nfeId: true } })
  const emitDe = new Map((await db.stockNfe.findMany({ where: { companyId: a.companyId, id: { in: [...new Set(comEan.map((x) => x.nfeId))] } }, select: { id: true, emitCnpj: true } })).map((n) => [n.id, n.emitCnpj ?? '']))
  const eansDe = new Map<string, Set<string>>()
  for (const x of comEan) {
    if (!x.cEAN || !EAN_VALIDO.test(x.cEAN) || !x.cProd) continue
    const it = itemDoCodigo.get(`${emitDe.get(x.nfeId)}|${x.cProd}`)
    if (it) eansDe.set(it, (eansDe.get(it) ?? new Set()).add(x.cEAN))
  }
  const nomesDe = new Map<string, string[]>()
  for (const n of nomes) nomesDe.set(n.itemId, [...(nomesDe.get(n.itemId) ?? []), n.xProdNormalizado])
  const comprasDe = new Map<string, number>()
  for (const m of mapas) if (m.supplierCnpj === forn) comprasDe.set(m.itemId, (comprasDe.get(m.itemId) ?? 0) + 1)
  for (const n of nomes) if (n.supplierCnpj === forn) comprasDe.set(n.itemId, (comprasDe.get(n.itemId) ?? 0) + 1)
  const candidatos: Candidato[] = itens.map((i) => ({
    itemId: i.id, nome: i.nome, unidadeControle: i.unidadeControle,
    eans: [...(eansDe.get(i.id) ?? [])], nomesVistos: nomesDe.get(i.id) ?? [], comprasDoFornecedor: comprasDe.get(i.id) ?? 0,
  }))
  return rankear({ cEAN: linha.cEAN, xProd: linha.xProd }, candidatos, a.busca ?? '')
}
