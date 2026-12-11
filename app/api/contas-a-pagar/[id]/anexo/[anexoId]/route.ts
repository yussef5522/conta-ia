/** ⭐ R161 ⑪ — abre a nota (inline: o navegador mostra o PDF/a foto). Mesma guarda de empresa da conta. */
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { getAuthContext } from '@/lib/auth/rbac'
import { handleApiError } from '@/lib/api/handle-error'
import { contaDoAnexo, lerAnexo } from '@/lib/contas-pagar/anexo'

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string; anexoId: string }> }) {
  try {
    const { id, anexoId } = await params
    const conta = await contaDoAnexo(prisma, id)
    if (!conta) return NextResponse.json({ erro: 'Conta não encontrada', code: 'TX_NOT_FOUND' }, { status: 404 })
    const ctx = await getAuthContext(request, conta.companyId)
    ctx.requirePermission('transaction.view')
    const a = await lerAnexo(prisma, conta, anexoId)
    if (!a) return NextResponse.json({ erro: 'Nota não encontrada', code: 'ANEXO_NOT_FOUND' }, { status: 404 })
    return new NextResponse(new Uint8Array(a.bytes), {
      status: 200,
      headers: {
        'Content-Type': a.mime,
        'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(a.nome)}`,
        'Cache-Control': 'private, max-age=300',
        'X-Content-Type-Options': 'nosniff',
      },
    })
  } catch (error) {
    return handleApiError(error)
  }
}
