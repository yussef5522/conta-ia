// ⭐⭐ R178 ② + R187 ② — o ARQUIVO da nota (lei docs/recebimentos-referencia-v3.html).
//   ARQUIVAR_PAR  — venda × devolução, as duas na fila; par PROVÁVEL exige `confirmoQueEPar`
//   DESARQUIVAR   — 1 clique, volta pra fila (o par volta inteiro; a recusa reabre junto)
// Tudo pela porta única `lib/stock/recebimentos/arquivar.ts`. ⛔ Nenhum evento SEFAZ nasce aqui.
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/db'
import { guardStock } from '@/lib/stock/require-stock'
import { arquivarPar, desarquivarNota } from '@/lib/stock/recebimentos/arquivar'
import { respostaDoStatus } from '@/lib/stock/recebimentos/guarda-status'

interface Params { params: Promise<{ id: string; nfeId: string }> }

const schema = z.discriminatedUnion('acao', [
  z.object({ acao: z.literal('ARQUIVAR_PAR'), parNfeId: z.string().min(1), confirmoQueEPar: z.boolean().optional() }),
  z.object({ acao: z.literal('DESARQUIVAR'), motivo: z.string().max(500).optional() }),
])

export async function POST(request: NextRequest, { params }: Params) {
  const { id: companyId, nfeId } = await params
  const a = await guardStock(request, companyId, 'stock.manage')
  if (a.erro) return a.erro
  const parsed = schema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ erro: 'Pedido inválido.' }, { status: 400 })
  try {
    if (parsed.data.acao === 'ARQUIVAR_PAR') {
      return NextResponse.json(await arquivarPar({ companyId, nfeId, parNfeId: parsed.data.parNfeId, confirmoQueEPar: parsed.data.confirmoQueEPar, userId: a.user!.sub }, prisma))
    }
    return NextResponse.json(await desarquivarNota({ companyId, nfeId, userId: a.user!.sub, motivo: parsed.data.motivo ?? null }, prisma))
  } catch (e) {
    const st = respostaDoStatus(e)
    if (st) return NextResponse.json(st.body, { status: st.status })
    throw e
  }
}
