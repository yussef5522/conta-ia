// ⭐ R79 — o "U" da mesa. Casca fina sobre `desfazerNaMesa`, que só chama as portas de volta que
// já existem (R87). O erro de domínio vira mensagem (nunca 500 mudo).
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/db'
import { getAuthContext } from '@/lib/auth/rbac'
import { desfazerNaMesa, DesfazerDaMesaError, ESPERADOS_DO_DESFAZER, type EsperadoDoDesfazer } from '@/lib/conciliacao/desfazer-da-mesa'
import { ReconciliationError } from '@/lib/conciliacao/reconcile'
import { DesfazerVinculoError } from '@/lib/loans/desfazer-vinculo'
import { DesfazerCasamentoError } from '@/lib/credit-card-pj/casar-pagamento'
import { AporteError } from '@/lib/investimentos/registrar-aporte'

const schema = z.object({ empresaId: z.string().min(1), txId: z.string().min(1), categoriaAnterior: z.string().nullable(), esperado: z.enum(ESPERADOS_DO_DESFAZER as [EsperadoDoDesfazer, ...EsperadoDoDesfazer[]]).optional() })

export async function POST(request: NextRequest) {
  const p = schema.safeParse(await request.json().catch(() => null))
  if (!p.success) return NextResponse.json({ erro: 'Pedido inválido.' }, { status: 400 })
  const ctx = await getAuthContext(request, p.data.empresaId)
  if (!ctx) return NextResponse.json({ erro: 'Sessão expirada ou não autenticado' }, { status: 401 })
  if (!ctx.permissions.some((k) => k === '*' || k === 'transaction.update')) {
    return NextResponse.json({ erro: 'Sem permissão.', permission: 'transaction.update' }, { status: 403 })
  }
  try {
    const r = await desfazerNaMesa(prisma, ctx, { companyId: p.data.empresaId, txId: p.data.txId, categoriaAnterior: p.data.categoriaAnterior, esperado: p.data.esperado })
    return NextResponse.json({ ok: true, ...r })
  } catch (e) {
    // ⛔ só erro de DOMÍNIO vira texto na tela — exceção do banco pode carregar detalhe interno
    const dominio = e instanceof DesfazerDaMesaError || e instanceof ReconciliationError || e instanceof DesfazerVinculoError || e instanceof DesfazerCasamentoError || e instanceof AporteError
    if (!dominio) console.error('[conciliacao/desfazer-na-mesa] falha inesperada')
    const msg = dominio ? (e as Error).message : 'Não consegui desfazer — nada foi alterado.'
    return NextResponse.json({ erro: msg }, { status: 422 })
  }
}
