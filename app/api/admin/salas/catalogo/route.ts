// ⭐ SALA 4 — CATÁLOGO: salvar com vigência (Sprint Admin 3, 07/12/2026; lei R105).
// Um POST = uma vigência: cada plano que mudou ganha VERSÃO nova; assinatura existente não é tocada.
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/db'
import { exigirOwner, autorDe, lerCorpo, responder } from '@/lib/admin/guarda'
import { mudarCatalogo } from '@/lib/planos/editar-catalogo'
import { ORDEM_DOS_PLANOS, type PlanoId } from '@/lib/planos/config'

const plano = z.object({
  codigo: z.enum(ORDEM_DOS_PLANOS as unknown as [string, ...string[]]),
  nome: z.string().trim().min(2).max(40),
  precoMensal: z.number().positive().max(100_000),
  limiteEmpresas: z.number().int().positive().nullable(),
  temIA: z.boolean(),
  ativo: z.boolean(),
})
const schema = z.object({
  planos: z.array(plano).min(1).max(ORDEM_DOS_PLANOS.length),
  mesesGratisNoAnual: z.number().int().min(0).max(11),
  motivo: z.string().trim().max(300).nullable().optional(),
})

export async function POST(req: NextRequest) {
  const g = await exigirOwner(req)
  if (!g.ok) return g.response
  const p = schema.safeParse(await lerCorpo(req))
  if (!p.success) return NextResponse.json({ erro: p.error.issues[0]?.message ?? 'Pedido inválido' }, { status: 400 })
  const autor = autorDe(g.dono)
  const planos = p.data.planos.map((x) => ({ ...x, codigo: x.codigo as PlanoId })) // o z.enum já conferiu
  return responder(() => mudarCatalogo(prisma, autor, { ...p.data, planos }))
}
