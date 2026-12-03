// ⭐ SALA 3 — as ações da ASSINATURA na ficha (Sprint Admin 2, 02/12/2026; lei R107). OWNER + motivo + rastro
// na mesma transação. Grátis pra sempre = o MESMO motor do script do sprint 1 (`darCortesiaGranted`).
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/db'
import { exigirOwner, autorDe, lerCorpo, responder } from '@/lib/admin/guarda'
import { darDesconto, darMesesGratis, trocarPlano, encerrarTrial } from '@/lib/admin/acoes'
import { darCortesiaGranted, assinaturaDaEmpresa } from '@/lib/subscription/cortesia'

const motivo = z.string().trim().min(5, 'Motivo obrigatório (mínimo 5 caracteres)')
const schema = z.discriminatedUnion('acao', [
  z.object({ acao: z.literal('GRANTED'), motivo }),
  z.object({ acao: z.literal('DESCONTO'), tipo: z.enum(['PERCENT', 'FIXO']), valor: z.number().positive(), meses: z.number().int().min(1).max(36).nullable(), motivo }),
  z.object({ acao: z.literal('MESES_GRATIS'), meses: z.number().int().min(1).max(24), motivo }),
  z.object({ acao: z.literal('TROCAR_PLANO'), plano: z.string().min(1), motivo }),
  z.object({ acao: z.literal('ENCERRAR_TRIAL'), motivo }),
])

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = await exigirOwner(req)
  if (!g.ok) return g.response
  const p = schema.safeParse(await lerCorpo(req))
  if (!p.success) return NextResponse.json({ erro: p.error.issues[0]?.message ?? 'Pedido inválido' }, { status: 400 })
  const { id: companyId } = await params
  const autor = autorDe(g.dono)
  const b = p.data

  if (b.acao === 'GRANTED') {
    return responder(async () => {
      const r = await darCortesiaGranted(
        { companyId, motivo: b.motivo, quem: g.dono.name, gerenciadorId: g.dono.id, origem: g.dono.origem, via: 'ficha da empresa (admin)' },
        { confirmar: true },
      )
      switch (r.tipo) {
        case 'FEITO': return { ok: true as const, de: r.de, para: r.para, ganhaEmpresa: r.ganhaEmpresa }
        case 'JA_GRANTED': return { ok: false as const, status: 409, erro: 'Já é cortesia GRANTED.' }
        case 'EMPRESA_NAO_EXISTE': return { ok: false as const, status: 404, erro: 'Empresa não encontrada.' }
        case 'SEM_ASSINATURA': return { ok: false as const, status: 409, erro: 'Empresa sem assinatura — nada a liberar.' }
        default: return { ok: false as const, status: 400, erro: 'Motivo obrigatório (mínimo 5 caracteres).' }
      }
    })
  }

  const sub = await assinaturaDaEmpresa(prisma, companyId)
  if (!sub) return NextResponse.json({ erro: 'Empresa sem assinatura.' }, { status: 409 })
  return responder(async () => {
    switch (b.acao) {
      case 'DESCONTO': return darDesconto(prisma, autor, { subscriptionId: sub.id, tipo: b.tipo, valor: b.valor, meses: b.meses, motivo: b.motivo })
      case 'MESES_GRATIS': return darMesesGratis(prisma, autor, { subscriptionId: sub.id, meses: b.meses, motivo: b.motivo })
      case 'TROCAR_PLANO': return trocarPlano(prisma, autor, { subscriptionId: sub.id, planoCodigo: b.plano, motivo: b.motivo })
      case 'ENCERRAR_TRIAL': return encerrarTrial(prisma, autor, { subscriptionId: sub.id, motivo: b.motivo })
    }
  })
}
