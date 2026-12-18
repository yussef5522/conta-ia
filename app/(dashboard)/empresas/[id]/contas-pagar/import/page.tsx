// Sprint 5.0.2.0 — Importador Excel de Contas a Pagar (server component).

import { resolveEmpresaAccess } from '@/lib/auth/resolve-empresa-access'
import { redirect, notFound } from 'next/navigation'
import { Header } from '@/components/layout/header'
import { prisma } from '@/lib/db'
import { verifyToken, COOKIE_NAME } from '@/lib/auth'
import { ImportExcelClient } from './import-excel-client'

interface Params {
  params: Promise<{ id: string }>
}

export const dynamic = 'force-dynamic'

export default async function ImportExcelPage({ params }: Params) {
  const { id: empresaId } = await params

  const { cookies } = await import('next/headers')
  const token = (await cookies()).get(COOKIE_NAME)?.value
  if (!token) redirect('/login')

  let user: { sub: string } | null = null
  try {
    user = await verifyToken(token)
  } catch {
    redirect('/login')
  }
  if (!user) redirect('/login')

  // ⭐ 18/12 (conserto do Financeiro) — a chave do gesto (importar Excel: upload/confirm), PARA A EMPRESA DO URL.
  // ⛔ Antes: só o vínculo (`company.users.some`) — o papel só-estoque abria o formulário com o dado.
  const acesso = await resolveEmpresaAccess({ empresaId, requirePermission: 'transaction.create' })
  if (acesso.kind !== 'ok') notFound()

  const empresa = await prisma.company.findFirst({
    where: { id: empresaId, users: { some: { userId: user.sub } } },
    select: { id: true, name: true, setor: true },
  })
  if (!empresa) notFound()

  return (
    <div className="space-y-6">
      <Header
        title="Importar Contas a Pagar (Excel)"
        description={`${empresa.name} · planilha do contador é parseada por IA, sem reformatação`}
      />
      <ImportExcelClient empresaId={empresaId} empresaNome={empresa.name} />
    </div>
  )
}
