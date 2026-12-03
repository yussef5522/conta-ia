// ⭐ SALA 3 — suspender (só-leitura) / reativar, MANUAL (Sprint Admin 2, 02/12/2026; lei R110).
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/db'
import { exigirOwner, autorDe, lerCorpo, responder } from '@/lib/admin/guarda'
import { suspenderEmpresa, reativarEmpresa } from '@/lib/admin/acoes'

const schema = z.object({ acao: z.enum(['SUSPENDER', 'REATIVAR']), motivo: z.string().trim().min(5, 'Motivo obrigatório (mínimo 5 caracteres)') })

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = await exigirOwner(req)
  if (!g.ok) return g.response
  const p = schema.safeParse(await lerCorpo(req))
  if (!p.success) return NextResponse.json({ erro: p.error.issues[0]?.message ?? 'Pedido inválido' }, { status: 400 })
  const { id } = await params
  const autor = autorDe(g.dono)
  return responder(() =>
    p.data.acao === 'SUSPENDER'
      ? suspenderEmpresa(prisma, autor, { companyId: id, motivo: p.data.motivo })
      : reativarEmpresa(prisma, autor, { companyId: id, motivo: p.data.motivo }),
  )
}
