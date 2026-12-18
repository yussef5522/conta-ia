// ⭐⭐ CONTAS A RECEBER — a base da tela e o cartão ATRASADAS, com UM dono (18/12/2026, conserto do Financeiro B1).
//
// ⛔ O selo do menu "Contas a Receber" tinha régua própria (`dueDate < now` em UTC + "vencendo em 3 dias") e
// a tela conta ATRASADAS por `whereDoStatus('VENCIDA')` (dia do Brasil). Agora a rota da tela
// (`GET /api/contas-a-receber`) e o `/api/dashboard/badges` montam o `where` AQUI.

import { whereDoStatus } from '@/lib/contas-pagar/escopo'

/** a empresa da conta a receber pelos 4 ramos (conta a receber pode nascer sem conta bancária) */
export function baseDaContaAReceber(companyId: string): Record<string, unknown> {
  return {
    lifecycle: 'RECEIVABLE',
    OR: [
      { bankAccount: { companyId } },
      { customer: { companyId } },
      { supplier: { companyId } },
      { category: { companyId } },
    ],
  }
}

/**
 * o cartão ATRASADAS como a tela abre (padrão `status=PENDING`, sem filtro de data). ⚠️ AND explícito,
 * nunca spread: o fragmento do status e a base têm `OR` próprio — spread apagaria o multi-tenant.
 */
export function whereDoCartaoAtrasadas(companyId: string, now: Date = new Date()): Record<string, unknown> {
  return { AND: [{ ...baseDaContaAReceber(companyId), status: 'PENDING' }, whereDoStatus('VENCIDA', now)] }
}
