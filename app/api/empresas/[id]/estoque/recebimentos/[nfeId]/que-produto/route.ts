// ⭐ R179 ⑤ — "Que produto é este?": sugestões rankeadas (EAN + nome + histórico do fornecedor).
// ⛔ Só SUGERE: nada é mapeado aqui — a pessoa escolhe e a conferência grava (sempre por gente).
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { guardStock } from '@/lib/stock/require-stock'
import { sugestoesQueProduto } from '@/lib/stock/recebimentos/que-produto'

interface Params { params: Promise<{ id: string; nfeId: string }> }

export async function GET(request: NextRequest, { params }: Params) {
  const { id: companyId } = await params
  const a = await guardStock(request, companyId, 'stock.view')
  if (a.erro) return a.erro
  const url = new URL(request.url)
  const nfeItemId = url.searchParams.get('nfeItemId') ?? ''
  if (!nfeItemId) return NextResponse.json({ erro: 'Qual linha da nota?' }, { status: 400 })
  const busca = (url.searchParams.get('q') ?? '').slice(0, 80)
  return NextResponse.json({ sugestoes: await sugestoesQueProduto(prisma, { companyId, nfeItemId, busca }) })
}
