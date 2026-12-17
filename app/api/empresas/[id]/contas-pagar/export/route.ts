// Sprint 5.0.3.0b — Export CSV PT-BR de /contas-a-pagar.
//
// GET com mesmos query params da página + opcional `transactionIds` (csv)
// pra exportar APENAS as selecionadas (bulk action "Exportar selecionadas").
//
// Encoding: UTF-8 BOM + ; + CRLF — compatível com Excel BR.
// Filename: contas-pagar-{empresaSlug}-{YYYY-MM-DD}.csv

import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/db'
import { getAuthContext } from '@/lib/auth/rbac'
import { handleApiError } from '@/lib/api/handle-error'
import {
  buildPayableListWhere,
  buildPayableOrderBy,
  listPayableSchema,
} from '@/lib/contas-pagar/list-filters'
import {
  buildPayableCSV,
  buildCSVFilename,
  type ExportRow,
} from '@/lib/contas-pagar/csv-export'
import { idsDaNota } from '@/lib/contas-pagar/busca'

interface Params {
  params: Promise<{ id: string }>
}

export const runtime = 'nodejs'
export const maxDuration = 60

// Limite de linhas pra não estourar memória/timeout em export
const EXPORT_MAX_ROWS = 10_000

export async function GET(request: NextRequest, { params }: Params) {
  const { id: empresaId } = await params
  const sp = request.nextUrl.searchParams
  return exportar(request, empresaId, sp, sp.get('transactionIds')?.split(',').filter(Boolean) ?? [])
}

/**
 * ⭐ R203 ⑧ (16/12) — o CSV da SELEÇÃO leva TODAS as marcadas, inclusive as que nunca foram desenhadas na tela.
 * Os ids vão no CORPO (uma seleção de centenas de ids estoura o limite de URL do GET) e o recorte é só a posse +
 * o escopo de contas a pagar (`status=TODOS`): a seleção pode cruzar grupos (vencidas + pagas), e o filtro da
 * página não pode podar o que o dono marcou. Mesmo miolo do GET — uma régua só pro CSV.
 */
const corpoDoExport = z.object({ transactionIds: z.array(z.string().min(1)).min(1).max(EXPORT_MAX_ROWS) })
export async function POST(request: NextRequest, { params }: Params) {
  const { id: empresaId } = await params
  const p = corpoDoExport.safeParse(await request.json().catch(() => null))
  if (!p.success) return NextResponse.json({ erro: 'Dados inválidos.' }, { status: 400 })
  return exportar(request, empresaId, new URLSearchParams({ status: 'TODOS' }), p.data.transactionIds)
}

async function exportar(request: NextRequest, empresaId: string, sp: URLSearchParams, explicitIds: string[]) {
  try {

    const ctx = await getAuthContext(request, empresaId)
    ctx.requirePermission('transaction.view')

    // Carrega nome da empresa pro filename (slug)
    const empresa = await prisma.company.findUnique({
      where: { id: empresaId },
      select: { name: true, tradeName: true },
    })
    if (!empresa) {
      return NextResponse.json(
        { erro: 'Empresa não encontrada', code: 'EMPRESA_NOT_FOUND' },
        { status: 404 },
      )
    }
    const empresaLabel = empresa.tradeName ?? empresa.name

    // Parse filtros como na lista — escopo idêntico ao da página
    const input = listPayableSchema.parse({
      ...Object.fromEntries(sp.entries()),
      empresaId,
      // ⛔ E7 (16/12): o `limit` NÃO entra aqui — o schema da lista tem teto 500 e o 10.000 dava 400 em TODO export
      // desde 27/05. O teto do export é o `take: EXPORT_MAX_ROWS` do findMany; a paginação da lista não se aplica.
      limit: undefined,
      page: 1,
    })
    // ⭐ R93 (30/11) — o export exporta o que a busca achou (nº da nota incluso)
    if (input.q?.trim()) input.idsDaNota = await idsDaNota(prisma, empresaId, input.q)

    const where = buildPayableListWhere(input, new Date())
    const orderBy = buildPayableOrderBy(input)

    // transactionIds: bulk export (GET na query · POST no corpo)
    if (explicitIds.length > 0) {
      // Sobrescreve filtros — pega só estas IDs (mas mantém multi-tenant via where.OR)
      ;(where as Record<string, unknown>).id = { in: explicitIds }
    }

    const rows = await prisma.transaction.findMany({
      where,
      orderBy,
      take: EXPORT_MAX_ROWS,
      include: {
        category: {
          select: { id: true, name: true, color: true, dreGroup: true },
        },
        supplier: {
          select: { id: true, razaoSocial: true, nomeFantasia: true },
        },
        employee: { select: { id: true, nome: true } },
        bankAccount: {
          select: { id: true, name: true, bankName: true },
        },
      },
    })

    // Adapt Prisma row → ExportRow (datas viram ISO string pra CSV lib)
    const exportRows: ExportRow[] = rows.map((r) => ({
      id: r.id,
      description: r.description,
      amount: r.amount,
      dueDate: r.dueDate?.toISOString() ?? null,
      paymentDate: r.paymentDate?.toISOString() ?? null,
      status: r.status,
      notes: r.notes,
      category: r.category
        ? {
            id: r.category.id,
            name: r.category.name,
            color: r.category.color,
            dreGroup: r.category.dreGroup,
          }
        : null,
      supplier: r.supplier
        ? {
            id: r.supplier.id,
            razaoSocial: r.supplier.razaoSocial,
            nomeFantasia: r.supplier.nomeFantasia,
          }
        : null,
      employee: r.employee
        ? { id: r.employee.id, nome: r.employee.nome }
        : null,
      bankAccount: r.bankAccount
        ? {
            id: r.bankAccount.id,
            name: r.bankAccount.name,
            bankName: r.bankAccount.bankName,
          }
        : null,
      // favorecidoType: requires Supplier.notes parsing OR Employee.tipo —
      // por simplicidade nesta sprint deixamos null (UI mostra '' no CSV)
      favorecidoType: r.employee ? 'EMPLOYEE' : r.supplier ? 'SUPPLIER' : null,
    }))

    const csv = buildPayableCSV(exportRows)
    const filename = buildCSVFilename(empresaLabel, new Date())

    console.log(
      `[CSV-EXPORT] empresa=${empresaId} rows=${exportRows.length} filename="${filename}"`,
    )

    return new NextResponse(csv, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'X-Row-Count': String(exportRows.length),
      },
    })
  } catch (error) {
    return handleApiError(error)
  }
}
