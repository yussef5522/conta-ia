// ⭐ A1 (sprint "conserto único", 22/12/2026) — a RÉGUA do item escolhido NA TELA.
// Quando a linha "item novo" é mapeada (ou a linha mapeada é trocada) pra um item que JÁ EXISTE, a tela pede aqui o
// catálogo, o histórico de custo e o último custo confirmado desse item — pela MESMA `reguaDaLinha` que a trava do
// confirmar usa. Sem isso a tela julgava com a régua vazia da carga e o servidor devolvia 422 sem a tela perguntar.
// ⛔ Só LÊ: nada é mapeado aqui.
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { guardStock } from '@/lib/stock/require-stock'
import { reguaDaLinha } from '@/lib/stock/recebimentos/catalogo-db'

interface Params { params: Promise<{ id: string; nfeId: string }> }

export async function GET(request: NextRequest, { params }: Params) {
  const { id: companyId, nfeId } = await params
  const a = await guardStock(request, companyId, 'stock.view')
  if (a.erro) return a.erro
  const url = new URL(request.url)
  const nfeItemId = url.searchParams.get('nfeItemId') ?? ''
  const itemId = url.searchParams.get('itemId') ?? ''
  if (!nfeItemId || !itemId) return NextResponse.json({ erro: 'Qual linha e qual item?' }, { status: 400 })
  const nfe = await prisma.stockNfe.findFirst({ where: { id: nfeId, companyId }, select: { emitCnpj: true } })
  const linha = nfe ? await prisma.stockNfeItem.findFirst({ where: { id: nfeItemId, nfeId, companyId }, select: { cProd: true } }) : null
  const item = await prisma.stockItem.findFirst({ where: { id: itemId, companyId }, select: { id: true } })
  if (!nfe || !linha || !item) return NextResponse.json({ erro: 'Nota, linha ou item não encontrado nesta empresa.' }, { status: 404 })
  // o MESMO cnpj que a tela manda no confirmar (`conference.ts`: emitente do XML, senão o da nota)
  const emit = await prisma.stockNfeEmit.findUnique({ where: { nfeId }, select: { cnpj: true } })
  const regua = await reguaDaLinha(prisma, { companyId, supplierCnpj: (emit?.cnpj ?? nfe.emitCnpj ?? '').replace(/\D/g, ''), cProd: linha.cProd || null, itemId })
  return NextResponse.json({ regua })
}
