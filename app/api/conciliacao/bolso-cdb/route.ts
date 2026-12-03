// ⭐⭐ R127 (03/12, lei v11 TELA 1G) — "informar posição inicial →" do bolso do CDB. A posição que o dono lê
// no app do banco vira a ÂNCORA do bolso (evento com valor anterior/novo, quem e quando) + o log de
// auditoria. ⛔ O saldo do bolso nunca é digitado: é a posição + Σ das pernas DEPOIS dela.
// O banco vem da LINHA (o bolso é por empresa + banco) — nunca de um texto que a tela mande.
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/db'
import { getAuthContext } from '@/lib/auth/rbac'
import { bancoDaConta } from '@/lib/cdb/detect'
import { informarPosicaoInicial, saldoDoBolso } from '@/lib/cdb/bolso'

const schema = z.object({
  empresaId: z.string().min(1),
  txId: z.string().min(1),
  valor: z.number().finite().nonnegative(),
  data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
})

export async function POST(request: NextRequest) {
  const p = schema.safeParse(await request.json().catch(() => null))
  if (!p.success) return NextResponse.json({ erro: 'Informe o valor e o dia da posição.' }, { status: 400 })
  const ctx = await getAuthContext(request, p.data.empresaId)
  if (!ctx) return NextResponse.json({ erro: 'Sessão expirada ou não autenticado' }, { status: 401 })
  if (!ctx.permissions.some((k) => k === '*' || k === 'transaction.update')) {
    return NextResponse.json({ erro: 'Sem permissão.', permission: 'transaction.update' }, { status: 403 })
  }
  const tx = await prisma.transaction.findFirst({
    where: { id: p.data.txId, bankAccount: { companyId: p.data.empresaId } },
    select: { bankAccount: { select: { name: true, bankName: true } } },
  })
  if (!tx?.bankAccount) return NextResponse.json({ erro: 'Linha do extrato não encontrada.' }, { status: 404 })
  try {
    const r = await informarPosicaoInicial(prisma, ctx, {
      companyId: p.data.empresaId, banco: bancoDaConta(tx.bankAccount), valor: p.data.valor, data: new Date(`${p.data.data}T00:00:00.000Z`),
    })
    return NextResponse.json({ ok: true, saldo: await saldoDoBolso(prisma, r.bolsoId) })
  } catch (e) {
    console.error('[conciliacao/bolso-cdb] não gravou a posição', { empresaId: p.data.empresaId, erro: e instanceof Error ? e.name : 'erro' })
    return NextResponse.json({ erro: 'A posição não gravou — nada foi alterado; dá pra tentar de novo.' }, { status: 500 })
  }
}
