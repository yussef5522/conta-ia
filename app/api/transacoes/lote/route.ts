import { NextRequest, NextResponse } from 'next/server'
import { ZodError } from 'zod'
import { getAuthUser } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { conferirVendaEmSweep, confirmouVendaEmSweep } from '@/lib/cdb/trava-da-venda'
import { transacaoLoteClassificacaoSchema } from '@/lib/validations/transacao-lote'
import { montarUpdateClassificacaoManual } from '@/lib/transacoes/classificar'
import { recomputeVendasSeVenda } from '@/lib/vendas/recompute-hook'
import { mensagemSegura } from '@/lib/security/erro-seguro'
import { portaDoLote } from '@/lib/transacoes/porta-do-lote'

// PATCH /api/transacoes/lote
// Atualiza a categoria de várias transações em uma única chamada.
// Body: { transactionIds: string[], categoryId: string | null }
//
// Multi-tenancy:
//   1. Categoria (se fornecida) precisa pertencer a uma empresa do usuário.
//   2. updateMany com filtro por bankAccount.company.users — IDs de outras
//      empresas são silenciosamente ignorados (refletido em naoEncontradas).
//
// Sempre seta classificationSource='MANUAL' e limpa os metadados de IA.
// NÃO cria/atualiza AiLearningRule — isso vem na sub-etapa 4.6.
export async function PATCH(request: NextRequest) {
  const user = await getAuthUser(request)
  if (!user) return NextResponse.json({ erro: 'Não autenticado' }, { status: 401 })

  try {
    const body = await request.json()
    const data = transacaoLoteClassificacaoSchema.parse(body)

    // ⭐ 18/12 — a MESMA chave do gesto de uma linha (PUT /api/transacoes/:id), na empresa das linhas
    const lote = await portaDoLote(request, data.transactionIds, 'transaction.update')
    if (lote.erro) return lote.erro
    if (!lote.companyId) return NextResponse.json({ atualizadas: 0, naoEncontradas: data.transactionIds.length })

    // ⛔ a categoria é da EMPRESA DAS LINHAS — antes valia qualquer empresa do usuário (categoria cruzada)
    if (data.categoryId) {
      const cat = await prisma.category.findFirst({
        where: {
          id: data.categoryId,
          companyId: lote.companyId,
        },
      })
      if (!cat) return NextResponse.json({ erro: 'Categoria inválida' }, { status: 400 })
    }

    // Categorias ANTES do update (pra o gatilho de venda pegar venda→não-venda).
    const antes = await prisma.transaction.findMany({
      where: { id: { in: data.transactionIds }, bankAccount: { company: { users: { some: { userId: user.sub } } } } },
      select: { categoryId: true, description: true, type: true, bankAccount: { select: { companyId: true } } },
    })

    // ⛔ R170 ② — o sweep do CDB nunca é venda: o lote passa pela MESMA porta do PATCH. Uma linha
    // de sweep no lote com categoria de receita, sem a dupla confirmação, recusa o lote INTEIRO
    // (nada gravado pela metade — o dono tira a linha ou confirma).
    if (data.categoryId) {
      for (const companyId of new Set(antes.map((t) => t.bankAccount?.companyId).filter((c): c is string => !!c))) {
        const trava = await conferirVendaEmSweep(prisma, {
          companyId, categoryId: data.categoryId,
          linhas: antes.filter((t) => t.bankAccount?.companyId === companyId),
          confirmado: confirmouVendaEmSweep(body),
        })
        if (trava.recusa) return NextResponse.json(trava.recusa, { status: 422 })
      }
    }

    const result = await prisma.transaction.updateMany({
      where: {
        id: { in: data.transactionIds },
        bankAccount: { company: { users: { some: { userId: user.sub } } } },
      },
      data: montarUpdateClassificacaoManual(data.categoryId),
    })

    // GATILHO DE VENDAS (fail-soft): por empresa afetada, recompute se a categoria
    // (antiga ou nova) é venda. Nunca global, nunca derruba a resposta.
    const empresas = new Set(antes.map((t) => t.bankAccount?.companyId).filter((c): c is string => !!c))
    for (const companyId of empresas) {
      const catsDaEmpresa = antes.filter((t) => t.bankAccount?.companyId === companyId).map((t) => t.categoryId)
      await recomputeVendasSeVenda(prisma, companyId, [...catsDaEmpresa, data.categoryId], 'POST /api/transacoes/lote')
    }

    return NextResponse.json({
      atualizadas: result.count,
      naoEncontradas: data.transactionIds.length - result.count,
    })
  } catch (error) {
    if (error instanceof ZodError) {
      const campos: Record<string, string> = {}
      error.errors.forEach((e) => { if (e.path[0]) campos[e.path[0] as string] = e.message })
      return NextResponse.json({ erro: 'Dados inválidos', campos }, { status: 400 })
    }
    console.error('[TRANSACOES PATCH lote] Erro:', mensagemSegura(error))
    return NextResponse.json({ erro: 'Erro interno do servidor' }, { status: 500 })
  }
}
