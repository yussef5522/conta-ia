// ⭐ R243 (v4 · parte 4, 25/12/2026) — BAIXAR O XML da nota, no recibo. Só LÊ o que o robô guardou (`stock_nfe.docXml`):
// o procNFe completo quando a SEFAZ liberou, ou só o resumo (resNFe) — o nome do arquivo diz qual. Ler é `stock.view`.
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { guardStock } from '@/lib/stock/require-stock'

interface Params { params: Promise<{ id: string; nfeId: string }> }

export async function GET(request: NextRequest, { params }: Params) {
  const { id: companyId, nfeId } = await params
  const a = await guardStock(request, companyId, 'stock.view')
  if (a.erro) return a.erro
  const nfe = await prisma.stockNfe.findFirst({ where: { id: nfeId, companyId }, select: { chave: true, docXml: true, temXmlCompleto: true } })
  if (!nfe?.docXml) return NextResponse.json({ erro: 'Esta nota não tem XML guardado.' }, { status: 404 })
  const nome = `${nfe.chave}${nfe.temXmlCompleto ? '' : '-resumo'}.xml`
  return new NextResponse(nfe.docXml, {
    status: 200,
    headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Content-Disposition': `attachment; filename="${nome}"`, 'Cache-Control': 'private, no-store' },
  })
}
