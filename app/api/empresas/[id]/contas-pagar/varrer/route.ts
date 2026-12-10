/**
 * ⭐⭐⭐ R157 (10/12/2026, lei docs/cap-referencia-v1-3.html) — O VARRER: categoria sem sair da mesa.
 *
 * GET  → as abertas sem categoria (o MESMO número do banner), com sugestão SÓ com história e as regras vivas.
 * POST → os GESTOS do dono (nenhum nasce sozinho):
 *   · `dar`            — 1 clique no seletor: grava pela porta de sempre (`darNomeAsContas`) e devolve a OFERTA
 *                        ("aplicar às outras N deste fornecedor" · "lembrar para as próximas")
 *   · `aplicar-outras` — o dono aceitou: as outras abertas sem nome do fornecedor, pela mesma porta
 *   · `lembrar`        — a regra por fornecedor (`lembrarRegra`, rastro)
 *   · `desfazer`       — devolve o nome das contas (o "antes" sai do RASTRO, nunca do cliente)
 *   · `desfazer-regra` — carimba `desfeitaEm`
 */
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/db'
import { getAuthContext } from '@/lib/auth/rbac'
import { handleApiError } from '@/lib/api/handle-error'
import { darNomeAsContas, devolverNome, DarNomeError } from '@/lib/contas-pagar/dar-nome'
import { lerVarrer, lembrarRegra, desfazerRegra, outrasSemNomeDoFornecedor, RegraError } from '@/lib/contas-pagar/regra-do-fornecedor'

type Params = { params: Promise<{ id: string }> }

export async function GET(request: NextRequest, { params }: Params) {
  try {
    const { id: companyId } = await params
    const ctx = await getAuthContext(request, companyId)
    ctx.requirePermission('transaction.view')
    return NextResponse.json(await lerVarrer(prisma, companyId))
  } catch (error) {
    return handleApiError(error)
  }
}

const gesto = z.discriminatedUnion('acao', [
  z.object({ acao: z.literal('dar'), contaId: z.string().min(1), categoryId: z.string().min(1) }),
  z.object({ acao: z.literal('aplicar-outras'), supplierId: z.string().min(1), categoryId: z.string().min(1), exceto: z.array(z.string()).max(500).default([]) }),
  z.object({ acao: z.literal('lembrar'), supplierId: z.string().min(1), categoryId: z.string().min(1) }),
  z.object({ acao: z.literal('desfazer'), ids: z.array(z.string().min(1)).min(1).max(500) }),
  z.object({ acao: z.literal('desfazer-regra'), regraId: z.string().min(1) }),
])

export async function POST(request: NextRequest, { params }: Params) {
  try {
    const { id: companyId } = await params
    const ctx = await getAuthContext(request, companyId)
    ctx.requirePermission('transaction.update')
    const g = gesto.parse(await request.json())
    if (g.acao === 'dar') {
      const r = await darNomeAsContas(prisma, ctx, { companyId, ids: [g.contaId], categoryId: g.categoryId, via: 'contas-a-pagar', request })
      const conta = await prisma.transaction.findUnique({ where: { id: g.contaId }, select: { supplierId: true } })
      const outras = conta?.supplierId ? await outrasSemNomeDoFornecedor(prisma, companyId, conta.supplierId, [g.contaId]) : []
      const regra = conta?.supplierId ? await prisma.regraDoFornecedor.findUnique({ where: { ativa: conta.supplierId }, select: { id: true, categoryId: true } }) : null
      return NextResponse.json({ gravadas: r.gravadas, categoria: r.categoria, oferta: { supplierId: conta?.supplierId ?? null, outras: outras.length, regraViva: regra } })
    }
    if (g.acao === 'aplicar-outras') {
      const ids = await outrasSemNomeDoFornecedor(prisma, companyId, g.supplierId, g.exceto)
      if (!ids.length) return NextResponse.json({ gravadas: [] })
      const r = await darNomeAsContas(prisma, ctx, { companyId, ids, categoryId: g.categoryId, via: 'contas-a-pagar', request })
      return NextResponse.json({ gravadas: r.gravadas, categoria: r.categoria })
    }
    if (g.acao === 'lembrar') return NextResponse.json(await lembrarRegra(prisma, ctx, { companyId, supplierId: g.supplierId, categoryId: g.categoryId }))
    if (g.acao === 'desfazer') return NextResponse.json(await devolverNome(prisma, ctx, { companyId, ids: g.ids, request }))
    return NextResponse.json(await desfazerRegra(prisma, ctx, { companyId, regraId: g.regraId }))
  } catch (error) {
    if (error instanceof DarNomeError) return NextResponse.json({ erro: error.message, code: error.code }, { status: error.status })
    if (error instanceof RegraError) return NextResponse.json({ erro: error.message, code: error.code }, { status: error.status })
    return handleApiError(error)
  }
}
