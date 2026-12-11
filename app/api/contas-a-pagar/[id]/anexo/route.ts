/**
 * ⭐ R161 ⑪ — a nota da conta. GET lista (a conta e as irmãs do grupo enxergam a mesma nota);
 * POST (multipart, campo `arquivo`) anexa: PDF/JPG/PNG pelos bytes, teto 10 MB. Lib: `lib/contas-pagar/anexo.ts`.
 */
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { getAuthContext } from '@/lib/auth/rbac'
import { handleApiError } from '@/lib/api/handle-error'
import { contaDoAnexo, anexosDaConta, salvarAnexo, AnexoError, TETO_DO_ANEXO } from '@/lib/contas-pagar/anexo'

type Params = { params: Promise<{ id: string }> }

export async function GET(request: NextRequest, { params }: Params) {
  try {
    const { id } = await params
    const conta = await contaDoAnexo(prisma, id)
    if (!conta) return NextResponse.json({ erro: 'Conta não encontrada', code: 'TX_NOT_FOUND' }, { status: 404 })
    const ctx = await getAuthContext(request, conta.companyId)
    ctx.requirePermission('transaction.view')
    return NextResponse.json({ anexos: await anexosDaConta(prisma, conta) })
  } catch (error) {
    return handleApiError(error)
  }
}

export async function POST(request: NextRequest, { params }: Params) {
  try {
    const { id } = await params
    const conta = await contaDoAnexo(prisma, id)
    if (!conta) return NextResponse.json({ erro: 'Conta não encontrada', code: 'TX_NOT_FOUND' }, { status: 404 })
    const ctx = await getAuthContext(request, conta.companyId)
    ctx.requirePermission('transaction.update')
    const tam = Number(request.headers.get('content-length') ?? 0)
    if (tam > TETO_DO_ANEXO + 64 * 1024) return NextResponse.json({ erro: 'A nota passa de 10 MB.', code: 'GRANDE_DEMAIS', campos: { anexo: 'A nota passa de 10 MB.' } }, { status: 413 })
    const form = await request.formData()
    const f = form.get('arquivo')
    if (!f || typeof f === 'string') return NextResponse.json({ erro: 'Faltou o arquivo.', code: 'SEM_ARQUIVO', campos: { anexo: 'Faltou o arquivo.' } }, { status: 400 })
    const bytes = new Uint8Array(await f.arrayBuffer())
    const anexo = await salvarAnexo(prisma, ctx, conta, { nome: f.name, bytes })
    return NextResponse.json({ anexo }, { status: 201 })
  } catch (error) {
    if (error instanceof AnexoError) return NextResponse.json({ erro: error.message, code: error.code, campos: { anexo: error.message } }, { status: error.status })
    return handleApiError(error)
  }
}
