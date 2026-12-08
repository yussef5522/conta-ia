// ⭐ R137 — "pagar com Pix agora": a MESMA cobrança da fatura aberta vira Pix (QR + copia e cola).
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { gatewayAsaas } from '@/lib/cobranca/gateway'
import { pagarComPix } from '@/lib/cobranca/cliente-acoes'
import { cobrancaDoPedido } from '../_comum'

export async function POST(req: NextRequest) {
  const { user, cobranca } = await cobrancaDoPedido(req)
  if (!user) return NextResponse.json({ erro: 'Não autenticado' }, { status: 401 })
  const r = await pagarComPix(prisma, gatewayAsaas, cobranca, new Date())
  if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: r.status })
  return NextResponse.json({ copiaECola: r.copiaECola, imagemBase64: r.imagemBase64, valor: r.valor })
}
