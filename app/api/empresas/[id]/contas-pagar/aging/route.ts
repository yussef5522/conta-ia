// ⭐⭐ R154 (10/12/2026, lei docs/cap-referencia-v1-3.html) — A ROTA AGING DEIXA DE SER ÓRFÃ: a tela de
// Contas a Pagar a chama para o QUANDO VENCE (semanas do mês + mês seguinte, Σ ≡ total em aberto) e o POR
// FORNECEDOR · MÊS (top 8, pago × a pagar). As faixas 0–7d/8–14d/15–30d/31+d vêm junto como medida de apoio,
// e o aging LEGADO das vencidas (Sprint 5.0.3.0c, 0-30/31-60/61-90/90+) continua no payload, na mesma régua.
//
// Só leitura. Multi-tenant pela porta da lista (`buildPayableListWhere` — o OR de 5 ramos; a cópia de 4 ramos
// que vivia aqui sem `customer` morreu).

import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { getAuthContext } from '@/lib/auth/rbac'
import { handleApiError } from '@/lib/api/handle-error'
import { computeAging } from '@/lib/contas-pagar/aging'
import { whereDoStatus } from '@/lib/contas-pagar/escopo'
import { lerQuandoVence, whereDasAbertasDosCards } from '@/lib/contas-pagar/quando-vence'
import { lerPorFornecedor } from '@/lib/contas-pagar/por-fornecedor'
import { lerComoVamosPagar } from '@/lib/contas-pagar/como-vamos-pagar'
import { diaEmBrasilia } from '@/lib/datas/relogio-de-brasilia'

interface Params {
  params: Promise<{ id: string }>
}

export const runtime = 'nodejs'

export async function GET(request: NextRequest, { params }: Params) {
  try {
    const { id: empresaId } = await params
    const ctx = await getAuthContext(request, empresaId)
    ctx.requirePermission('transaction.view')

    const now = new Date()
    const hoje = diaEmBrasilia(now)
    const mes = request.nextUrl.searchParams.get('mes') ?? hoje.slice(0, 7)
    if (!/^\d{4}-\d{2}$/.test(mes)) return NextResponse.json({ erro: 'mes inválido', code: 'MES' }, { status: 400 })

    const [quandoVence, porFornecedor, vencidas, comoVamosPagar] = await Promise.all([
      lerQuandoVence(prisma, empresaId, hoje),
      lerPorFornecedor(prisma, empresaId, mes, now),
      // o aging legado: as VENCIDAS da régua dos cards (o mesmo `whereDoStatus('VENCIDA')`)
      prisma.transaction.findMany({
        where: { AND: [whereDasAbertasDosCards(empresaId), whereDoStatus('VENCIDA', now)] },
        select: { status: true, dueDate: true, paymentDate: true, amount: true },
        take: 10_000,
      }),
      // ⭐ R159③ — a faixa COMO VAMOS PAGAR (as abertas da régua dos cards + o fato das pagas no caixa do mês)
      lerComoVamosPagar(prisma, empresaId, mes, now),
    ])

    return NextResponse.json({ quandoVence, porFornecedor, comoVamosPagar, mes, aging: computeAging(vencidas, now), computedAt: now.toISOString() })
  } catch (error) {
    return handleApiError(error)
  }
}
