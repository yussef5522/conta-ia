// Sprint 5.0.3.0a-fix — Duplicar PAYABLE.
//
// Cria nova PAYABLE com mesmos campos da original, exceto:
//   - paymentDate = null (sempre vira pendente)
//   - status = 'PENDING'
//   - dueDate = original.dueDate + 1 mês (default — user pode editar depois)
//   - dedupHash = null (não pareia com import OFX)
//   - origin = 'MANUAL' (perde traço de IMPORT_EXCEL/OFX)

import { categoriaPelaRegra } from '@/lib/contas-pagar/regra-do-fornecedor'
import { meioPelaRegra } from '@/lib/contas-pagar/meio'
import { exigirCategoriaNaOrigem, CategoriaObrigatoriaError } from '@/lib/contas-pagar/categoria-na-origem'
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { getAuthContext } from '@/lib/auth/rbac'
import { handleApiError } from '@/lib/api/handle-error'
import { logAudit } from '@/lib/audit'
import { isInPayableScope } from '@/lib/contas-pagar/lifecycle-scope'

interface Params {
  params: Promise<{ id: string }>
}

function addOneMonth(d: Date): Date {
  const next = new Date(d)
  next.setUTCMonth(next.getUTCMonth() + 1)
  return next
}

export async function POST(request: NextRequest, { params }: Params) {
  try {
    const { id } = await params
    const original = await prisma.transaction.findUnique({
      where: { id },
      include: {
        supplier: { select: { companyId: true } },
        employee: { select: { companyId: true } },
        category: { select: { companyId: true } },
        bankAccount: { select: { companyId: true } },
      },
    })
    if (!original) {
      return NextResponse.json(
        { erro: 'Conta não encontrada', code: 'TX_NOT_FOUND' },
        { status: 404 },
      )
    }
    // Bug-fix 28/05/2026: aceita EFFECTED que nasceu como PAYABLE
    if (!isInPayableScope(original)) {
      return NextResponse.json(
        {
          erro: 'Conta fora do escopo de Contas a Pagar',
          code: 'NOT_PAYABLE_SCOPE',
        },
        { status: 422 },
      )
    }
    const companyId =
      original.supplier?.companyId ??
      original.employee?.companyId ??
      original.category?.companyId ??
      original.bankAccount?.companyId
    if (!companyId) {
      return NextResponse.json(
        { erro: 'Conta sem empresa identificável', code: 'NO_COMPANY' },
        { status: 422 },
      )
    }

    const ctx = await getAuthContext(request, companyId)
    ctx.requirePermission('transaction.create')

    const novaDueDate = original.dueDate
      ? addOneMonth(original.dueDate)
      : new Date()

    const nova = await prisma.$transaction(async (tx) => {
      // ⭐ R177 — a cópia também NASCE com categoria: a da original, ou a regra do fornecedor; faltou → recusa com nome
      const categoria = await categoriaPelaRegra(tx, original.supplierId, original.categoryId)
      exigirCategoriaNaOrigem({ categoryId: categoria.categoryId, descricao: original.description })
      const created = await tx.transaction.create({
        data: {
          // bankAccountId fica NULL (PAYABLE pendente)
          // ⭐ R157③ — a original sem nome herda a regra por fornecedor (porta única)
          ...categoria,
          // ⭐ R159 — a cópia leva o meio da original (declarado manda), senão a regra
          ...(await meioPelaRegra(tx, original.supplierId, original.meioPlanejado)),
          supplierId: original.supplierId,
          employeeId: original.employeeId,
          date: novaDueDate,
          description: original.description,
          amount: original.amount,
          type: original.type, // DEBIT
          status: 'PENDING',
          origin: 'MANUAL',
          lifecycle: 'PAYABLE',
          dueDate: novaDueDate,
          paymentDate: null,
          competenceDate: null,
          notes: original.notes ? `${original.notes} (duplicada)` : 'duplicada',
          dedupHash: null,
          classificationSource: 'MANUAL',
        },
      })
      await logAudit(
        ctx,
        {
          action: 'CREATE',
          entityType: 'Transaction',
          entityId: created.id,
          metadata: {
            duplicatedFrom: id,
            description: created.description,
            amount: created.amount,
            source: 'contas-a-pagar duplicar',
          },
          request,
        },
        tx,
      )
      return created
    })

    return NextResponse.json({ conta: nova }, { status: 201 })
  } catch (error) {
    if (error instanceof CategoriaObrigatoriaError) return NextResponse.json({ erro: error.message, code: error.code, campo: error.campo }, { status: 400 })
    return handleApiError(error)
  }
}
