// ⭐ R137 — "atualizar cartão" com fatura aberta: a página da fatura no Asaas (o número nunca passa por nós).
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { gatewayAsaas } from '@/lib/cobranca/gateway'
import { pagarComCartao } from '@/lib/cobranca/cliente-acoes'
import { cobrancaDoPedido } from '../_comum'

export async function POST(req: NextRequest) {
  const { user, cobranca } = await cobrancaDoPedido(req)
  if (!user) return NextResponse.json({ erro: 'Não autenticado' }, { status: 401 })
  const r = await pagarComCartao(prisma, gatewayAsaas, cobranca)
  if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: r.status })
  return NextResponse.json({ url: r.url })
}
