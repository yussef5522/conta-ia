// ⭐ R134 — trocar o cartão SEM cobrar (tokenização dedicada do Asaas).
// ⛔⛔ O número do cartão passa SÓ em memória a caminho do Asaas: nunca banco, nunca log. Este arquivo não tem console.*
// e o erro de validação devolve só o NOME do campo (nunca o valor). Decisão do dono 08/12 (emenda da R134).
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/db'
import { gatewayAsaas } from '@/lib/cobranca/gateway'
import { trocarCartao } from '@/lib/cobranca/cliente-acoes'
import { cobrancaDoPedido, ipDoPedido } from '../_comum'

const so = (s: string) => s.replace(/\D/g, '')
const schema = z.object({
  numero: z.string().transform(so).pipe(z.string().min(13).max(19)),
  nomeNoCartao: z.string().trim().min(2).max(60),
  mesValidade: z.string().transform(so).pipe(z.string().regex(/^(0?[1-9]|1[0-2])$/)),
  anoValidade: z.string().transform(so).pipe(z.string().regex(/^(\d{2}|\d{4})$/)),
  cvv: z.string().transform(so).pipe(z.string().min(3).max(4)),
  titular: z.object({
    nome: z.string().trim().min(2).max(80),
    email: z.string().trim().email(),
    cpfCnpj: z.string().transform(so).pipe(z.string().regex(/^(\d{11}|\d{14})$/)),
    cep: z.string().transform(so).pipe(z.string().length(8)),
    numeroEndereco: z.string().trim().min(1).max(10),
    telefone: z.string().transform(so).pipe(z.string().min(10).max(11)),
  }),
})

export async function POST(req: NextRequest) {
  const { user, cobranca } = await cobrancaDoPedido(req)
  if (!user) return NextResponse.json({ erro: 'Não autenticado' }, { status: 401 })
  let corpo: unknown
  try { corpo = await req.json() } catch { return NextResponse.json({ erro: 'Pedido inválido' }, { status: 400 }) }
  const p = schema.safeParse(corpo)
  if (!p.success) return NextResponse.json({ erro: `Confira o campo: ${p.error.issues[0]?.path.join('.') || 'cartão'}` }, { status: 400 })
  const r = await trocarCartao(prisma, gatewayAsaas, cobranca, p.data, ipDoPedido(req), user.sub, new Date())
  if (!r.ok) return NextResponse.json({ erro: r.erro, ...(r.code ? { code: r.code } : {}) }, { status: r.status }) // R170 ④b: CARTAO_VENCIDO vem com nome
  return NextResponse.json({ ok: true, ultimos4: r.ultimos4, bandeira: r.bandeira, validade: r.validade, faturasNaFila: r.faturasNaFila })
}
