/**
 * ⭐ R161 — as leituras da PORTA RÁPIDA (`lib/contas-pagar/porta-leituras.ts`). Só leem.
 *   GET ?parte=fornecedores           → os ATIVOS (combobox com busca; sem paginar)
 *   GET ?parte=costume                → os atalhos DO COSTUME (história real; PF iniciais)
 *   GET ?parte=parecidas&fornecedor=&valor= → mesmo fornecedor + mesmo valor em aberto (avisa, nunca bloqueia)
 */
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { getAuthContext } from '@/lib/auth/rbac'
import { handleApiError } from '@/lib/api/handle-error'
import { fornecedoresAtivos, doCostume, parecidasNaMesa } from '@/lib/contas-pagar/porta-leituras'

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id: companyId } = await params
    const ctx = await getAuthContext(request, companyId)
    ctx.requirePermission('transaction.view')
    const sp = request.nextUrl.searchParams
    const parte = sp.get('parte')
    if (parte === 'fornecedores') return NextResponse.json(await fornecedoresAtivos(prisma, companyId))
    if (parte === 'costume') return NextResponse.json({ atalhos: await doCostume(prisma, companyId) })
    if (parte === 'parecidas') {
      const valor = Number(sp.get('valor'))
      return NextResponse.json({ parecidas: await parecidasNaMesa(prisma, companyId, sp.get('fornecedor') ?? '', Number.isFinite(valor) ? valor : 0) })
    }
    return NextResponse.json({ erro: 'parte inválida', code: 'PARTE' }, { status: 400 })
  } catch (error) {
    return handleApiError(error)
  }
}
