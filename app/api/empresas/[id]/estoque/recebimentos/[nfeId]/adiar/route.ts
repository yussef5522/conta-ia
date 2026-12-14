// ESTOQUE FASE 1 item 4 — "deixar pra depois" (toggle). Adia/reativa uma nota da fila:
// a nota FICA na fila, mas o badge "aguardando há X dias" silencia (decisão do dono).
// Reversível. Só escreve stock_nfe_adiada (isolado).

import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/db'
import { exigirNotaNaFila, respostaDoStatus } from '@/lib/stock/recebimentos/guarda-status'
import { guardStock } from '@/lib/stock/require-stock'

interface Params { params: Promise<{ id: string; nfeId: string }> }

const bodySchema = z.object({ adiar: z.boolean(), motivo: z.string().max(200).optional() })

export async function POST(request: NextRequest, { params }: Params) {
  const { id: companyId, nfeId } = await params
  const a = await guardStock(request, companyId, 'stock.operate')
  if (a.erro) return a.erro
  const user = a.user
  const parsed = bodySchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ erro: 'Payload inválido' }, { status: 400 })

  // ⭐ R178 ④ — a guarda única: fora da fila (recebida/arquivada/recusada) = 409, nada muda
  let nfe: { id: string; chave: string }
  try { nfe = await exigirNotaNaFila(prisma, companyId, nfeId) } catch (e) {
    const st = respostaDoStatus(e)
    if (st) return NextResponse.json(st.body, { status: st.status })
    throw e
  }

  if (parsed.data.adiar) {
    await prisma.stockNfeAdiada.upsert({
      where: { companyId_nfeId: { companyId, nfeId } },
      create: { companyId, nfeId, chave: nfe.chave, motivo: parsed.data.motivo ?? null, adiadaPorId: user.sub },
      update: { motivo: parsed.data.motivo ?? null },
    })
  } else {
    await prisma.stockNfeAdiada.deleteMany({ where: { companyId, nfeId } })
  }
  return NextResponse.json({ ok: true, adiada: parsed.data.adiar })
}
