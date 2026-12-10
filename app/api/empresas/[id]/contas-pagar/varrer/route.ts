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
 * ⭐⭐ R159 (10/12, lei docs/cap-referencia-v1-5.html) — o MEIO na MESMA passada:
 *   · `dar-meio` / `aplicar-outras-meio` / `desfazer-meio` — a mesma mecânica, pela porta `darMeio`/`devolverMeio`
 *   · `lembrar` guarda categoria, meio, ou os dois (`lembrarRegra` mescla com a regra viva)
 *   · GET `?fornecedor=<id>` — o que a ENTRADA mostra: a regra viva (vai preencher com rastro) e a sugestão por história
 */
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/db'
import { getAuthContext } from '@/lib/auth/rbac'
import { handleApiError } from '@/lib/api/handle-error'
import { darNomeAsContas, devolverNome, DarNomeError } from '@/lib/contas-pagar/dar-nome'
import { lerVarrer, lembrarRegra, desfazerRegra, outrasSemNomeDoFornecedor, outrasSemMeioDoFornecedor, sugestoesDeMeioPorHistoria, RegraError } from '@/lib/contas-pagar/regra-do-fornecedor'
import { darMeio, devolverMeio, DarMeioError } from '@/lib/contas-pagar/dar-meio'
import { MEIOS } from '@/lib/contas-pagar/meio'

type Params = { params: Promise<{ id: string }> }

export async function GET(request: NextRequest, { params }: Params) {
  try {
    const { id: companyId } = await params
    const ctx = await getAuthContext(request, companyId)
    ctx.requirePermission('transaction.view')
    const fornecedor = request.nextUrl.searchParams.get('fornecedor')
    if (fornecedor) {
      const sup = await prisma.supplier.findFirst({ where: { id: fornecedor, companyId }, select: { id: true } })
      if (!sup) return NextResponse.json({ erro: 'Fornecedor não encontrado nesta empresa', code: 'FORNECEDOR' }, { status: 404 })
      const [regra, sug] = await Promise.all([
        prisma.regraDoFornecedor.findUnique({ where: { ativa: sup.id }, select: { id: true, categoryId: true, meio: true } }),
        sugestoesDeMeioPorHistoria(prisma, companyId, [sup.id]),
      ])
      return NextResponse.json({ regra, sugestaoMeio: sug.get(sup.id) ?? null })
    }
    return NextResponse.json(await lerVarrer(prisma, companyId))
  } catch (error) {
    return handleApiError(error)
  }
}

const gesto = z.discriminatedUnion('acao', [
  z.object({ acao: z.literal('dar'), contaId: z.string().min(1), categoryId: z.string().min(1) }),
  z.object({ acao: z.literal('aplicar-outras'), supplierId: z.string().min(1), categoryId: z.string().min(1), exceto: z.array(z.string()).max(500).default([]) }),
  z.object({ acao: z.literal('lembrar'), supplierId: z.string().min(1), categoryId: z.string().min(1).optional(), meio: z.enum(MEIOS).optional() }),
  z.object({ acao: z.literal('dar-meio'), contaId: z.string().min(1), meio: z.enum(MEIOS) }),
  z.object({ acao: z.literal('aplicar-outras-meio'), supplierId: z.string().min(1), meio: z.enum(MEIOS), exceto: z.array(z.string()).max(500).default([]) }),
  z.object({ acao: z.literal('desfazer-meio'), ids: z.array(z.string().min(1)).min(1).max(500) }),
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
    if (g.acao === 'dar-meio') {
      const r = await darMeio(prisma, ctx, { companyId, ids: [g.contaId], meio: g.meio, request })
      const conta = await prisma.transaction.findUnique({ where: { id: g.contaId }, select: { supplierId: true } })
      const outras = conta?.supplierId ? await outrasSemMeioDoFornecedor(prisma, companyId, conta.supplierId, [g.contaId]) : []
      const regra = conta?.supplierId ? await prisma.regraDoFornecedor.findUnique({ where: { ativa: conta.supplierId }, select: { id: true, categoryId: true, meio: true } }) : null
      return NextResponse.json({ gravadas: r.gravadas, meio: g.meio, oferta: { supplierId: conta?.supplierId ?? null, outras: outras.length, regraViva: regra } })
    }
    if (g.acao === 'aplicar-outras-meio') {
      const ids = await outrasSemMeioDoFornecedor(prisma, companyId, g.supplierId, g.exceto)
      if (!ids.length) return NextResponse.json({ gravadas: [] })
      return NextResponse.json(await darMeio(prisma, ctx, { companyId, ids, meio: g.meio, request }))
    }
    if (g.acao === 'desfazer-meio') return NextResponse.json(await devolverMeio(prisma, ctx, { companyId, ids: g.ids, request }))
    if (g.acao === 'lembrar') return NextResponse.json(await lembrarRegra(prisma, ctx, { companyId, supplierId: g.supplierId, categoryId: g.categoryId ?? null, meio: g.meio ?? null }))
    if (g.acao === 'desfazer') return NextResponse.json(await devolverNome(prisma, ctx, { companyId, ids: g.ids, request }))
    return NextResponse.json(await desfazerRegra(prisma, ctx, { companyId, regraId: g.regraId }))
  } catch (error) {
    if (error instanceof DarNomeError) return NextResponse.json({ erro: error.message, code: error.code }, { status: error.status })
    if (error instanceof DarMeioError) return NextResponse.json({ erro: error.message, code: error.code }, { status: error.status })
    if (error instanceof RegraError) return NextResponse.json({ erro: error.message, code: error.code }, { status: error.status })
    return handleApiError(error)
  }
}
