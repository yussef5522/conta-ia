// ⭐⭐ R179 ④ — "corrigir esta nota" (lei docs/recebimentos-referencia-v3.html). Mora no RECIBO.
//   PREVIEW — o caso (anterior/posterior à última contagem) e saldo/custo antes → depois, ANTES do clique
//   APLICAR — estorna e relança SÓ a nota (refaz a simulação dentro da transação), com rastro
// ⛔ Não toca os mapas nem o catálogo. Porta única: `lib/stock/recebimentos/corrigir-nota.ts`.
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/db'
import { guardStock } from '@/lib/stock/require-stock'
import { corrigirNota, previewCorrigirNota, CorrigirNotaError } from '@/lib/stock/recebimentos/corrigir-nota'

interface Params { params: Promise<{ id: string; nfeId: string }> }

const schema = z.object({
  acao: z.enum(['PREVIEW', 'APLICAR']),
  linhas: z.array(z.object({ movimentoId: z.string().min(1), fatorNovo: z.number().positive() })).min(1).max(100),
})

export async function POST(request: NextRequest, { params }: Params) {
  const { id: companyId, nfeId } = await params
  const a = await guardStock(request, companyId, 'stock.manage')
  if (a.erro) return a.erro
  const parsed = schema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ erro: 'Pedido inválido.' }, { status: 400 })
  try {
    if (parsed.data.acao === 'PREVIEW') return NextResponse.json({ preview: await previewCorrigirNota({ companyId, linhas: parsed.data.linhas }, prisma) })
    return NextResponse.json({ feito: await corrigirNota({ companyId, nfeId, userId: a.user!.sub, linhas: parsed.data.linhas }, prisma) })
  } catch (e) {
    if (e instanceof CorrigirNotaError) return NextResponse.json({ erro: e.message }, { status: e.http })
    throw e
  }
}
