// ⭐ R150 (09/12/2026) — PAGO NÃO É VENCIDO: as portas inline do painel VENCIDO do fluxo de caixa.
//   GET  ?alvo=…   → os candidatos do extrato (exatos primeiro, ±3% depois, janela −5/+45 declarada)
//   POST CASAR     → baixa com a prova que o dono escolheu
//   POST PAGUEI    → pago por fora, com a data (rastro "baixa manual do dono")
//   POST AUTOMATICO→ só a prova ÚNICA e EXATA vira baixa sozinha
//   POST DESFAZER  → a baixa vira rastro, o vencido volta
// ⛔ Toda gravação passa por `lib/fluxo-caixa/baixa.ts` — grava SÓ `baixas_do_radar`, nunca transaction.

import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getAuthContext } from '@/lib/auth/rbac'
import { handleApiError } from '@/lib/api/handle-error'
import { baixar, baixaveis, candidatosDoExtrato, casarComProvaUnica, desfazerBaixa, alvoDoItem, BaixaRecusada } from '@/lib/fluxo-caixa/baixa'

interface Params { params: Promise<{ id: string }> }

/** o dia do Brasil (a mesma régua da tela) */
const hojeBr = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10)
const ALVO = z.string().regex(/^(cartao:[A-Za-z0-9_-]+:\d{4}-\d{2}|parcela:[A-Za-z0-9_-]+)$/)

export async function GET(request: NextRequest, { params }: Params) {
  try {
    const { id: companyId } = await params
    const ctx = await getAuthContext(request, companyId)
    ctx.requirePermission('transaction.view')
    const alvo = ALVO.parse(request.nextUrl.searchParams.get('alvo'))
    const item = (await baixaveis(companyId, hojeBr())).find((i) => alvoDoItem(i.id) === alvo)
    if (!item) return NextResponse.json({ erro: 'este vencido não está em aberto nesta empresa' }, { status: 404 })
    return NextResponse.json({ candidatos: await candidatosDoExtrato(companyId, item) })
  } catch (e) {
    return handleApiError(e)
  }
}

const schema = z.discriminatedUnion('acao', [
  z.object({ acao: z.literal('CASAR'), alvo: ALVO, txId: z.string().min(1).max(40) }),
  z.object({ acao: z.literal('PAGUEI'), alvo: ALVO, pagoEm: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }),
  z.object({ acao: z.literal('AUTOMATICO') }),
  z.object({ acao: z.literal('DESFAZER'), id: z.string().min(1).max(40) }),
])

export async function POST(request: NextRequest, { params }: Params) {
  try {
    const { id: companyId } = await params
    const ctx = await getAuthContext(request, companyId)
    ctx.requirePermission('transaction.update')
    const input = schema.parse(await request.json())
    const userId = ctx.user.id
    const hoje = hojeBr()
    try {
      if (input.acao === 'CASAR') return NextResponse.json(await baixar({ companyId, alvo: input.alvo, origem: 'CASADA', hoje, txId: input.txId, userId }))
      if (input.acao === 'PAGUEI') return NextResponse.json(await baixar({ companyId, alvo: input.alvo, origem: 'DONO', hoje, pagoEm: input.pagoEm, userId }))
      if (input.acao === 'AUTOMATICO') return NextResponse.json(await casarComProvaUnica(companyId, hoje, undefined, { gravar: true, userId }))
      await desfazerBaixa({ companyId, id: input.id, userId })
      return NextResponse.json({ ok: true })
    } catch (e) {
      if (e instanceof BaixaRecusada) return NextResponse.json({ erro: e.motivo }, { status: 409 })
      throw e
    }
  } catch (e) {
    return handleApiError(e)
  }
}
