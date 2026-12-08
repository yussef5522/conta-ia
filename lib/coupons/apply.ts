// ⭐⭐ O RESGATE DE CUPOM — porta única (Sprint 1.7 · reescrita no Sprint Admin v3, 08/12/2026; lei R141).
//
// Numa transação SÓ (ou tudo, ou nada):
//   1. re-valida DENTRO da transação (o servidor é a fonte da verdade);
//   2. INSERT CouponRedemption (snapshot + a assinatura que recebeu o efeito);
//   3. currentUses += 1 (e EXHAUSTED gravado ao bater o limite);
//   4. ⭐ R141③ o EFEITO na assinatura: os campos que a régua JÁ lê (descontoTipo/descontoValor/descontoAte ·
//      mesesGratisAte) + o carimbo CUPOM:<CÓDIGO> + o plano + a duração pendente (`efeitoDoCupom`);
//   5. ⭐ R141④ o rastro COUPON_REDEEMED pela porta `gravarRastro` — AWAITADO, na mesma transação (morreu o
//      `void prisma.gerenciadorAuditLog.create` fire-and-forget). gerenciadorId nulo: quem resgata é o cliente
//      no cadastro, não um gerenciador (o userId vai no metadata).
//
// ⛔ Sem assinatura em TRIAL pra carregar o efeito (ex.: quem entra por convite), o cupom NÃO é consumido:
// gastar um uso de um cupom limitado sem efeito nenhum é promessa quebrada.

import { Prisma, type PrismaClient } from '@prisma/client'
import { prisma as prismaPadrao } from '@/lib/db'
import { gravarRastro, type OrigemDoPedido } from '@/lib/admin/rastro'
import { validateCoupon } from './validate'
import { normalizeCouponCode, type CouponInvalidReason } from './types'
import { efeitoDoCupom, carimboDoCupom } from './efeito'
import { mensagemSegura } from '@/lib/security/erro-seguro'

export const ACAO_RESGATE = 'COUPON_REDEEMED'

export type CouponRedeemResult =
  | {
      success: true
      redemption: {
        id: string
        couponId: string
        codeSnapshot: string
        typeSnapshot: string
        valueSnapshot: number
      }
      efeito: Record<string, unknown>
    }
  | { success: false; reason: CouponInvalidReason | 'SEM_ASSINATURA' }

export interface RedeemContext {
  ipAddress?: string | null
  userAgent?: string | null
  agora?: Date
  db?: PrismaClient
}

class Recusa extends Error {
  constructor(public reason: CouponInvalidReason | 'SEM_ASSINATURA') {
    super(reason)
  }
}

export async function redeemCoupon(rawCode: string, userId: string, ctx: RedeemContext = {}): Promise<CouponRedeemResult> {
  const db = ctx.db ?? prismaPadrao
  const agora = ctx.agora ?? new Date()
  const code = normalizeCouponCode(rawCode)
  const origem: OrigemDoPedido = { ipAddress: ctx.ipAddress ?? null, userAgent: ctx.userAgent ?? null }
  try {
    return await db.$transaction(async (tx) => {
      const validation = await validateCoupon(code, userId, agora, tx)
      if (!validation.valid) throw new Recusa(validation.reason)
      const { coupon } = validation
      const sub = await tx.subscription.findUnique({ where: { userId }, select: { id: true, status: true, trialEndsAt: true, companyId: true } })
      if (!sub || sub.status !== 'TRIAL') throw new Recusa('SEM_ASSINATURA')

      const created = await tx.couponRedemption.create({
        data: {
          couponId: coupon.id, userId, subscriptionId: sub.id,
          codeSnapshot: coupon.code, typeSnapshot: coupon.type, valueSnapshot: coupon.value,
          ipAddress: origem.ipAddress, userAgent: origem.userAgent,
        },
      })
      const updated = await tx.coupon.update({
        where: { id: coupon.id },
        data: { currentUses: { increment: 1 } },
        select: { currentUses: true, maxUses: true },
      })
      if (updated.maxUses !== null && updated.currentUses >= updated.maxUses) {
        await tx.coupon.update({ where: { id: coupon.id }, data: { status: 'EXHAUSTED' } })
      }

      const efeito = efeitoDoCupom(coupon, sub)
      await tx.subscription.update({ where: { id: sub.id }, data: { ...efeito, originCouponId: coupon.id } })

      const efeitoSerial = { ...efeito, mesesGratisAte: efeito.mesesGratisAte?.toISOString() ?? undefined }
      await gravarRastro(tx, {
        gerenciadorId: null, acao: ACAO_RESGATE, entidade: { tipo: 'Coupon', id: coupon.id },
        metadata: {
          code: coupon.code, origem: carimboDoCupom(coupon.code), userId, subscriptionId: sub.id, companyId: sub.companyId,
          type: coupon.type, value: coupon.value, duracao: coupon.duracao, duracaoMeses: coupon.duracaoMeses, plano: coupon.planoCodigo ?? 'todos',
          efeito: efeitoSerial, redemptionId: created.id,
        },
        origem,
      })
      return {
        success: true as const,
        redemption: {
          id: created.id, couponId: created.couponId, codeSnapshot: created.codeSnapshot,
          typeSnapshot: created.typeSnapshot, valueSnapshot: Number(created.valueSnapshot),
        },
        efeito: efeitoSerial,
      }
    })
  } catch (err) {
    if (err instanceof Recusa) {
      // R141② "grava quando tocado": a tentativa achou o cupom vencido/esgotado → o banco acompanha (best-effort:
      // a leitura já calcula; gravar só alinha o rótulo)
      if (err.reason === 'EXPIRED' || err.reason === 'EXHAUSTED') {
        await db.coupon.updateMany({ where: { code, status: 'ACTIVE' }, data: { status: err.reason } }).catch(() => {})
      }
      return { success: false, reason: err.reason }
    }
    // corrida: 2 resgates simultâneos → @@unique([couponId,userId])
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      return { success: false, reason: 'ALREADY_USED' }
    }
    console.error('[redeemCoupon] erro', mensagemSegura(err))
    return { success: false, reason: 'NOT_FOUND' } // fail-safe genérico
  }
}
