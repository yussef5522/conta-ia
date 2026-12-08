// ⭐ SALA 5 — marcar fatura PAGA à mão (recebido fora do Asaas). Sprint Admin 3, 07/12/2026.
// A MESMA porta do webhook e do retry (`pagarFatura`), carimbada MANUAL + o gerenciador + o motivo.
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/db'
import { exigirOwner, lerCorpo, responder } from '@/lib/admin/guarda'
import { pagarFatura } from '@/lib/cobranca/fatura'

const schema = z.object({ motivo: z.string().trim().min(5, 'Motivo obrigatório (mínimo 5 caracteres)').max(300) })

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = await exigirOwner(req)
  if (!g.ok) return g.response
  const p = schema.safeParse(await lerCorpo(req))
  if (!p.success) return NextResponse.json({ erro: p.error.issues[0]?.message ?? 'Pedido inválido' }, { status: 400 })
  const { id } = await params
  return responder(async () => {
    const r = await pagarFatura(prisma, {
      faturaId: id, origem: 'MANUAL', por: g.dono.id, em: new Date(), eventoOrigem: 'ADMIN', gerenciadorId: g.dono.id,
      detalhe: { motivo: p.data.motivo, quem: g.dono.name },
    })
    if (!r.ok) return { ok: false as const, status: 409, erro: r.erro }
    if (r.jaEstavaPaga) return { ok: false as const, status: 409, erro: 'A fatura já estava paga — nada mudou.' }
    return { ok: true as const, reativou: r.reativou }
  })
}
