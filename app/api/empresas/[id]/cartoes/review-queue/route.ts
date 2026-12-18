// Sprint Cartao-A-Classificar (14/08/2026) — GET stats da fila "A CLASSIFICAR".
// Pra a tela GRITAR (contador visível). ?cardId= filtra por cartão (pro lote).

import { NextRequest, NextResponse } from 'next/server'
import { chaveDaRota } from '@/lib/auth/chave-da-rota'
import { prisma } from '@/lib/db'
import { getReviewQueue } from '@/lib/credit-card-pj/review-queue'

interface Params { params: Promise<{ id: string }> }

export async function GET(request: NextRequest, { params }: Params) {
  const { id: companyId } = await params
  const porta = await chaveDaRota(request, companyId, 'transaction.view')
  if (porta.erro) return porta.erro

  const cardId = request.nextUrl.searchParams.get('cardId') ?? undefined
  const q = await getReviewQueue(prisma, companyId, cardId)
  return NextResponse.json(q)
}
