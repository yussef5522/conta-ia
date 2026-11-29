// ⭐⭐ A MESA DE DOIS LIVROS — os extras da lei v2 (pares ⇄, rastro, ritmo, regras, frequentes,
// abertas). Casca fina: a régua mora em `lib/conciliacao/mesa-extras.ts`. As linhas da mesa
// continuam vindo de `/api/conciliacao/caixa` (uma leitura só, R87).
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { getAuthContext } from '@/lib/auth/rbac'
import { lerExtrasDaMesa } from '@/lib/conciliacao/mesa-extras'

export async function GET(request: NextRequest) {
  const empresaId = new URL(request.url).searchParams.get('empresaId') ?? ''
  const ctx = await getAuthContext(request, empresaId)
  if (!ctx) return NextResponse.json({ erro: 'Sessão expirada ou não autenticado' }, { status: 401 })
  if (!ctx.permissions.some((k) => k === '*' || k === 'transaction.view')) {
    return NextResponse.json({ erro: 'Sem permissão.', permission: 'transaction.view' }, { status: 403 })
  }
  try {
    return NextResponse.json(await lerExtrasDaMesa(prisma, empresaId))
  } catch {
    console.error('[conciliacao/mesa] falhou ao ler os extras')
    return NextResponse.json({ erro: 'Não consegui ler os pares e o rastro — a mesa segue sem eles.' }, { status: 500 })
  }
}
