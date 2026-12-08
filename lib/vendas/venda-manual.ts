/**
 * ⭐⭐ R143 ⑫ — LANÇAR e EXCLUIR venda à mão (lei `docs/vendas-referencia-v1.html`).
 *
 * A venda lançada à mão é uma linha da DONA ÚNICA com `origem: 'MANUAL'` — soma no vendido do dia
 * (qualquer que seja a fonte do dia) e nunca é apagada pelo recompute (que só recria EXTRATO).
 * EXCLUIR existe — com RASTRO (`audit_log`: quem · quando · o que era). ⛔ Linha de PDV ou de
 * extrato NÃO se exclui por aqui: ela se corrige pela origem (o arquivo, a Suit, a conciliação).
 */
import type { PrismaClient } from '@prisma/client'
import type { NextRequest } from 'next/server'
import { z } from 'zod'
import { MEIOS } from './meio'
import { ORIGEM_MANUAL } from './venda-do-pdv'
import { logAudit } from '@/lib/audit'
import type { AuthContext } from '@/lib/auth/rbac'

export const vendaManualSchema = z.object({
  dia: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'informe o dia (AAAA-MM-DD)'),
  meio: z.enum(MEIOS as unknown as [string, ...string[]]),
  valor: z.number().positive('o valor da venda é maior que zero').max(10_000_000),
  motivo: z.string().trim().min(1, 'diga o que foi (ex.: "evento no salão")').max(200),
})

export class VendaNaoManualError extends Error {
  readonly status = 409
  constructor() {
    super('Só a venda lançada à mão se exclui aqui — a do PDV ou do extrato se corrige pela origem.')
    this.name = 'VendaNaoManualError'
  }
}

export async function lancarVendaManual(db: PrismaClient, ctx: AuthContext, companyId: string, entrada: z.infer<typeof vendaManualSchema>, request?: NextRequest) {
  const d = new Date(`${entrada.dia}T00:00:00.000Z`)
  return db.$transaction(async (tx) => {
    const v = await tx.vendaDiaria.create({
      data: {
        companyId, dataCompetencia: d, dataCompetenciaFim: d, meio: entrada.meio, tipo: 'VENDA',
        valorLiquido: Math.round(entrada.valor * 100) / 100, origem: ORIGEM_MANUAL, status: 'CONFIRMADO',
        isBloco: false, confirmadoPerfil: true, motivo: entrada.motivo, criadoPor: ctx.user.name,
      },
    })
    await logAudit(ctx, {
      action: 'CREATE', entityType: 'VendaDiaria', entityId: v.id,
      metadata: { origem: ORIGEM_MANUAL, dia: entrada.dia, meio: entrada.meio, valor: v.valorLiquido, motivo: entrada.motivo }, request,
    }, tx)
    return v
  })
}

export async function excluirVendaManual(db: PrismaClient, ctx: AuthContext, companyId: string, id: string, request?: NextRequest) {
  return db.$transaction(async (tx) => {
    const v = await tx.vendaDiaria.findFirst({ where: { id, companyId } })
    if (!v) throw Object.assign(new Error('venda não encontrada nesta empresa'), { status: 404 })
    if (v.origem !== ORIGEM_MANUAL) throw new VendaNaoManualError()
    await tx.vendaDiaria.delete({ where: { id: v.id } })
    await logAudit(ctx, {
      action: 'DELETE', entityType: 'VendaDiaria', entityId: v.id,
      metadata: { origem: v.origem, dia: v.dataCompetencia.toISOString().slice(0, 10), meio: v.meio, valor: v.valorLiquido, motivo: v.motivo, criadoPor: v.criadoPor, criadoEm: v.criadoEm.toISOString() },
      request,
    }, tx)
    return { id: v.id }
  })
}
