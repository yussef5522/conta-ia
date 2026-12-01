// GET /api/empresas/[id]/emprestimos/liberacao-candidata?contaId=&valor=&data=YYYY-MM-DD
//
// ⭐ R103 — a CONFERÊNCIA do contrato lido do PDF mostra, ANTES de salvar, a entrada do extrato em
// que a liberação vai ligar (faixa roxa da TELA 4). SÓ LEITURA. Mesma porta da rota de vincular
// (`candidatasDeLiberacao`) — o que a conferência promete é o que o passo de vincular oferece.

import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/db'
import { getAuthContext } from '@/lib/auth/rbac'
import { handleApiError } from '@/lib/api/handle-error'
import { candidatasDeLiberacao } from '@/lib/loans/candidatas-de-liberacao'

interface Params {
  params: Promise<{ id: string }>
}

const q = z.object({
  contaId: z.string().cuid(),
  valor: z.coerce.number().positive(),
  data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
})

export async function GET(request: NextRequest, { params }: Params) {
  try {
    const { id: empresaId } = await params
    const ctx = await getAuthContext(request, empresaId)
    ctx.requirePermission('transaction.view')
    const sp = request.nextUrl.searchParams
    const { contaId, valor, data } = q.parse({ contaId: sp.get('contaId'), valor: sp.get('valor'), data: sp.get('data') })
    const conta = await prisma.bankAccount.findUnique({ where: { id: contaId }, select: { companyId: true } })
    if (!conta || conta.companyId !== empresaId) {
      return NextResponse.json({ erro: 'Conta bancária inválida' }, { status: 400 })
    }
    const candidates = await candidatasDeLiberacao(prisma, {
      bankAccountId: contaId,
      principal: valor,
      disbursementDate: new Date(`${data}T12:00:00Z`),
    })
    return NextResponse.json({ candidates })
  } catch (error) {
    return handleApiError(error)
  }
}
