/**
 * ⭐⭐⭐ R167 ① — A CASA DAS TAXAS DO CONTRATO (lei `docs/vendas-referencia-v2.html`, 12/12/2026).
 *
 * pix % · cartão débito % · cartão crédito %, com VIGÊNCIA (uma versão por `vigenteDe`) e RASTRO
 * (`audit_log`: quem · quando · de→para). PORTA ÚNICA de escrita: `gravarTaxasDoContrato`.
 *
 * ⛔ A TELA NUNCA INVENTA TAXA: campo vazio é `null` ("— %"), nunca 0. Sem taxa, a conferência é no
 * BRUTO e diz isso (`ausência ≠ zero`). O 0 % é uma afirmação do dono ("o dinheiro não paga taxa").
 */
import { z } from 'zod'
import type { NextRequest } from 'next/server'
import type { Prisma, PrismaClient } from '@prisma/client'
import { logAudit } from '@/lib/audit'
import type { AuthContext } from '@/lib/auth/rbac'

type Db = PrismaClient | Prisma.TransactionClient

const pct = z.number().min(0, 'taxa não é negativa').lt(100, 'taxa é menor que 100%').nullable()

export const taxasSchema = z.object({
  vigenteDe: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'vigência no formato AAAA-MM-DD'),
  pixPct: pct,
  debitoPct: pct,
  creditoPct: pct,
})
export type EntradaDasTaxas = z.infer<typeof taxasSchema>

export interface VersaoDasTaxas {
  vigenteDe: string
  pixPct: number | null
  debitoPct: number | null
  creditoPct: number | null
}

const dia = (d: Date) => d.toISOString().slice(0, 10)

export async function lerTaxasDoContrato(db: Db, companyId: string): Promise<VersaoDasTaxas[]> {
  const v = await db.taxasDoContrato.findMany({ where: { companyId }, orderBy: { vigenteDe: 'asc' } })
  return v.map((x) => ({ vigenteDe: dia(x.vigenteDe), pixPct: x.pixPct, debitoPct: x.debitoPct, creditoPct: x.creditoPct }))
}

/** PURA — a versão VIGENTE num dia (a última com `vigenteDe ≤ dia`); `null` = nenhuma cadastrada até ali */
export function taxasVigentesEm(versoes: readonly VersaoDasTaxas[], d: string): VersaoDasTaxas | null {
  let atual: VersaoDasTaxas | null = null
  for (const v of versoes) if (v.vigenteDe <= d && (atual == null || v.vigenteDe >= atual.vigenteDe)) atual = v
  return atual
}

/**
 * ⭐ A PORTA — grava a versão da vigência (a do mesmo dia é substituída; outra data = versão nova, a
 * história fica). Rastro no MESMO `$transaction`: o `antes` e o `depois` de cada campo.
 */
export async function gravarTaxasDoContrato(db: PrismaClient, ctx: AuthContext, companyId: string, entrada: EntradaDasTaxas, request?: NextRequest) {
  const e = taxasSchema.parse(entrada)
  const vigenteDe = new Date(`${e.vigenteDe}T00:00:00.000Z`)
  return db.$transaction(async (tx) => {
    const antes = await tx.taxasDoContrato.findUnique({ where: { companyId_vigenteDe: { companyId, vigenteDe } } })
    const dados = { pixPct: e.pixPct, debitoPct: e.debitoPct, creditoPct: e.creditoPct }
    const v = antes
      ? await tx.taxasDoContrato.update({ where: { id: antes.id }, data: dados })
      : await tx.taxasDoContrato.create({ data: { companyId, vigenteDe, ...dados } })
    await logAudit(ctx, {
      action: antes ? 'UPDATE' : 'CREATE', entityType: 'TaxasDoContrato', entityId: v.id,
      metadata: {
        vigenteDe: e.vigenteDe,
        antes: antes ? { pixPct: antes.pixPct, debitoPct: antes.debitoPct, creditoPct: antes.creditoPct } : null,
        depois: dados,
      },
      request,
    }, tx)
    return { vigenteDe: e.vigenteDe, ...dados }
  })
}
