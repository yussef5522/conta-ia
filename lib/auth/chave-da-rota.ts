// ⭐ A PORTA DA CASA pra rota que devolve resposta em vez de lançar (18/12/2026, conserto do Financeiro A3/A5).
//
// É o MESMO par de sempre — `getAuthContext(request, empresaId)` + `ctx.requirePermission(chave)` —
// embrulhado pro formato de quem retorna cedo (`if (porta.erro) return porta.erro`), igual ao
// `requireStock` do estoque. ⛔ Ela substitui o `userCompany.findFirst` (só vínculo): membro da empresa
// SEM a chave recebia o dado de dinheiro inteiro (o papel só-estoque via os cartões).
//
// Respostas: 401 `AUTH_REQUIRED` (o cliente já sabe mandar pro login) · 403 `FORBIDDEN` com a chave
// que faltou · não-membro também é 403 (o `getAuthContext` não acha papel nesta empresa).

import { NextResponse, type NextRequest } from 'next/server'
import { getAuthContext, AuthenticationError, ForbiddenError, type AuthContext } from '@/lib/auth/rbac'

export async function chaveDaRota(
  request: NextRequest,
  empresaId: string,
  chave: string,
): Promise<{ ctx: AuthContext; erro?: undefined } | { erro: NextResponse; ctx?: undefined }> {
  try {
    const ctx = await getAuthContext(request, empresaId)
    ctx.requirePermission(chave)
    return { ctx }
  } catch (e) {
    if (e instanceof AuthenticationError) {
      return { erro: NextResponse.json({ erro: 'Sessão expirada ou não autenticado', code: 'AUTH_REQUIRED' }, { status: 401 }) }
    }
    if (e instanceof ForbiddenError) {
      return { erro: NextResponse.json({ erro: e.message, code: 'FORBIDDEN', permission: e.permission }, { status: 403 }) }
    }
    throw e
  }
}
