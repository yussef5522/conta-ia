/**
 * ⭐⭐ R93 — A BUSCA ACHA SEMPRE (30/11/2026, lei P24; filha da R86).
 *
 * ⛔ O campo PROMETIA "fornecedor, descrição, nota…" e o nº da nota não achava nada — e valor e
 * vencimento também não. Agora a MESMA caixa de busca acha por nome, descrição, VALOR, VENCIMENTO
 * (dd/mm ou dd/mm/aaaa) e Nº DA NOTA (o nNF da chave de 44 dígitos do vínculo do estoque) e — R161 ⑥ — o `numeroNota` gravado pela porta de criar.
 * Zero resultado diz PORQUÊ e oferece criar avulsa (a tela).
 */
import type { PrismaClient } from '@prisma/client'
import { diaEmBrasilia } from '@/lib/datas/relogio-de-brasilia'

/** "48.112" / "48112" / "nf 48112" → "48112" (só quando parece número de nota: 3–9 dígitos) */
export function numeroDeNota(q: string): string | null {
  const t = q.trim().toLowerCase().replace(/^n[ºo°.]?\s*f?e?\s*/i, '').replace(/^nf-?e?\s*/, '')
  if (!/^\d{1,3}(\.\d{3})+$|^\d{3,9}$/.test(t)) return null
  return String(Number(t.replace(/\./g, '')))
}

/** "1.234,56" / "259,92" / "259.92" → número (dinheiro) */
export function valorDaBusca(q: string): number | null {
  const t = q.trim().replace(/^r\$\s*/i, '')
  if (!/^\d{1,3}(\.\d{3})*,\d{1,2}$|^\d+,\d{1,2}$|^\d+\.\d{1,2}$/.test(t)) return null
  const n = t.includes(',') ? Number(t.replace(/\./g, '').replace(',', '.')) : Number(t)
  return Number.isFinite(n) && n > 0 ? n : null
}

/** "18/11" / "18/11/2026" → YYYY-MM-DD (ano de Brasília quando falta) */
export function vencimentoDaBusca(q: string, agora: Date = new Date()): string | null {
  const m = q.trim().match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?$/)
  if (!m) return null
  const ano = m[3] ?? diaEmBrasilia(agora).slice(0, 4)
  const d = `${ano}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`
  return Number.isNaN(Date.parse(`${d}T00:00:00Z`)) ? null : d
}

/** as contas cujo vínculo de estoque tem a NF com este número (o nNF mora nas posições 26–34 da chave) */
export async function idsDaNota(db: PrismaClient, companyId: string, q: string): Promise<string[]> {
  const n = numeroDeNota(q)
  if (!n) return []
  const pad = n.padStart(9, '0')
  const rows = await db.$queryRaw<Array<{ transactionId: string }>>`
    SELECT "transactionId" FROM stock_payable_link
    WHERE "companyId" = ${companyId} AND chave IS NOT NULL AND length(chave) = 44 AND substr(chave, 26, 9) = ${pad}`
  return rows.map((r) => r.transactionId)
}

/** o fragmento extra da busca (OR) — entra no MESMO OR do texto em `buildPayableListWhere` */
export function orDaBusca(q: string, ids: readonly string[], agora: Date = new Date()): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = []
  if (ids.length) out.push({ id: { in: [...ids] } })
  // ⭐ R161 ⑭ — "abrir a existente →": o id da conta (cuid) acha ELA (o deep link cai aqui quando a linha não veio no lote)
  if (/^c[a-z0-9]{20,32}$/.test(q.trim())) out.push({ id: q.trim() })
  // ⭐ R161 ⑥ — o nº da nota que a PORTA grava (`numeroNota`, normalizado pelo MESMO `numeroDeNota`)
  const n = numeroDeNota(q)
  const cru = q.trim()
  if (n) out.push({ numeroNota: n })
  if (cru && cru !== n) out.push({ numeroNota: cru })
  const v = valorDaBusca(q)
  if (v != null) out.push({ amount: { gte: v - 0.005, lte: v + 0.005 } })
  const d = vencimentoDaBusca(q, agora)
  if (d) out.push({ dueDate: { gte: new Date(`${d}T00:00:00Z`), lt: new Date(Date.parse(`${d}T00:00:00Z`) + 86_400_000) } })
  return out
}

export function porqueZeroNaBusca(q: string, total: number): string {
  return total === 0
    ? 'Não há nenhuma conta aberta agora.'
    : `Nenhuma das ${total} contas tem «${q.trim()}» no nome, valor, vencimento ou nº de nota.`
}
