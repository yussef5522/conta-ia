/** ⭐ editar / encerrar um contrato de investimento (25/09/2026) */
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getAuthContext } from '@/lib/auth/rbac'
import { prisma } from '@/lib/db'
import { ehTipoValido } from '@/lib/investimentos/contratos'
import { desfazerNaMesa } from '@/lib/conciliacao/desfazer-da-mesa'
import { logAudit } from '@/lib/audit'

const patch = z.object({
  nome: z.string().trim().min(1).max(80).optional(),
  tipo: z.string().refine(ehTipoValido, 'tipo desconhecido').optional(),
  valorParcela: z.number().positive().optional(),
  diaDoMes: z.number().int().min(1).max(31).optional(),
  totalParcelas: z.number().int().positive().nullable().optional(),
  parcelasPagasAoIniciar: z.number().int().min(0).nullable().optional(),
  bankAccountId: z.string().nullable().optional(),
  observacao: z.string().trim().max(200).nullable().optional(),
  ativo: z.boolean().optional(),
})

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string; contratoId: string }> }) {
  const { id: empresaId, contratoId } = await params
  const ctx = await getAuthContext(request, empresaId)
  if (!ctx) return NextResponse.json({ erro: 'Sessão expirada ou não autenticado' }, { status: 401 })
  ctx.requirePermission('transaction.update')

  const p = patch.safeParse(await request.json().catch(() => null))
  if (!p.success) return NextResponse.json({ erro: 'Dados inválidos.' }, { status: 400 })

  const existe = await prisma.investmentContract.findFirst({ where: { id: contratoId, companyId: empresaId }, select: { id: true } })
  if (!existe) return NextResponse.json({ erro: 'Contrato não encontrado.' }, { status: 404 })

  if (p.data.bankAccountId) {
    const ok = await prisma.bankAccount.findFirst({ where: { id: p.data.bankAccountId, companyId: empresaId }, select: { id: true } })
    if (!ok) return NextResponse.json({ erro: 'Conta bancária não é desta empresa.' }, { status: 400 })
  }

  await prisma.investmentContract.update({ where: { id: contratoId }, data: p.data })
  return NextResponse.json({ ok: true })
}

/**
 * ⭐⭐ v7 P34 (01/12) — EXCLUIR SEMPRE EXISTE (lei do dono), com a volta inteira dos aportes.
 *
 * ⛔ Antes: contrato com aporte era RECUSADO (409, "encerre em vez de apagar") — e nenhuma tela
 * tinha "encerrar". O contrato ficava sem saída. Agora cada aporte é desfeito pela MESMA porta da
 * vista e da mesa (`desfazerNaMesa`, esperado APORTE: o vínculo sai, a nota do rastro sai, o status
 * volta pela escada, o audit DESFAZER fica por linha) e SÓ ENTÃO o contrato é apagado — as linhas
 * voltam pra mesa sem resposta, nunca somem. A tela pede DUPLA confirmação dizendo esse efeito.
 */
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string; contratoId: string }> }) {
  const { id: empresaId, contratoId } = await params
  const ctx = await getAuthContext(request, empresaId)
  if (!ctx) return NextResponse.json({ erro: 'Sessão expirada ou não autenticado' }, { status: 401 })
  ctx.requirePermission('transaction.update')

  const c = await prisma.investmentContract.findFirst({
    where: { id: contratoId, companyId: empresaId },
    select: { id: true, nome: true, aportes: { select: { transactionId: true, valor: true } } },
  })
  if (!c) return NextResponse.json({ erro: 'Contrato não encontrado.' }, { status: 404 })
  for (const a of c.aportes) {
    await desfazerNaMesa(prisma, ctx, { companyId: empresaId, txId: a.transactionId, categoriaAnterior: null, esperado: 'APORTE' })
  }
  await prisma.investmentContract.delete({ where: { id: contratoId } })
  await logAudit(ctx, {
    action: 'DELETE', entityType: 'InvestmentContract', entityId: contratoId,
    metadata: { nome: c.nome, aportesDesfeitos: c.aportes.length, valorDesfeito: Math.round(c.aportes.reduce((s, a) => s + a.valor, 0) * 100) / 100 },
  }).catch(() => {})
  return NextResponse.json({ ok: true, aportesDesfeitos: c.aportes.length })
}
