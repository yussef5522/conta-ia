// ⭐ A PORTA DO LOTE de Movimentações (18/12/2026, conserto do Financeiro A4).
//
// O gesto de UMA linha (`PUT /api/transacoes/:id`) acha a empresa pela conta da transação e exige
// `transaction.update` NELA. O lote (`PATCH /api/transacoes/lote` e `/lote/status`) só conferia o VÍNCULO
// (`company.users.some`) — membro só-estoque reclassificava ou ignorava linha de extrato em massa.
// ⭐ Agora o lote passa pela MESMA chave, na empresa das linhas.
//
// ⛔ Lote é de UMA empresa (a tela de Movimentações mostra uma por vez). Linhas de duas empresas = 400:
// sem isso, a chave conferida numa empresa autorizaria gravar na outra.

import type { NextRequest, NextResponse } from 'next/server'
import { NextResponse as Resposta } from 'next/server'
import { prisma } from '@/lib/db'
import { chaveDaRota } from '@/lib/auth/chave-da-rota'

export async function portaDoLote(
  request: NextRequest,
  transactionIds: string[],
  chave: string,
): Promise<{ companyId: string | null; erro?: undefined } | { erro: NextResponse; companyId?: undefined }> {
  const contas = await prisma.transaction.findMany({
    where: { id: { in: transactionIds }, bankAccountId: { not: null } },
    select: { bankAccount: { select: { companyId: true } } },
  })
  const empresas = [...new Set(contas.map((t) => t.bankAccount?.companyId).filter((c): c is string => !!c))]
  if (empresas.length > 1) {
    return { erro: Resposta.json({ erro: 'O lote tem linhas de mais de uma empresa — escolha linhas de uma empresa só.' }, { status: 400 }) }
  }
  if (empresas.length === 0) return { companyId: null }
  const porta = await chaveDaRota(request, empresas[0], chave)
  if (porta.erro) return { erro: porta.erro }
  return { companyId: empresas[0] }
}
