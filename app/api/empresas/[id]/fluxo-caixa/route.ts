// FLUXO DE CAIXA — API da tela (25/08 → v1 de 28/11). SÓ LEITURA: lê o dinheiro real pelo motor
// (R67: a renovação de limite fica fora), a curva das contas, as semanas registradas e a fila.
// Toda a montagem mora em `lib/fluxo-caixa/tela.ts` — a rota só autentica e repassa.

import { NextRequest, NextResponse } from 'next/server'
import { getAuthContext } from '@/lib/auth/rbac'
import { handleApiError } from '@/lib/api/handle-error'
import { lerTelaDoFluxo } from '@/lib/fluxo-caixa/tela'

interface Params { params: Promise<{ id: string }> }

export async function GET(request: NextRequest, { params }: Params) {
  try {
    const { id: companyId } = await params
    const ctx = await getAuthContext(request, companyId)
    ctx.requirePermission('transaction.view')
    const sp = request.nextUrl.searchParams
    const tela = await lerTelaDoFluxo(companyId, { mes: sp.get('mes'), contaId: sp.get('conta') })
    return NextResponse.json(tela)
  } catch (e) {
    return handleApiError(e)
  }
}
