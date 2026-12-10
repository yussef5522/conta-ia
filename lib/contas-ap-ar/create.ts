// Sprint 4.0.1.a — orquestrador de criação de PAYABLE/RECEIVABLE.
//
// Cria Transaction com lifecycle=PAYABLE ou RECEIVABLE.
// NÃO atualiza balance (lançamento pendente não afeta caixa).
// NÃO chama auto-categorizer ainda (Sprint 4.0.2 — quando wizard pós-OFX rodar).

import { categoriaPelaRegra } from '@/lib/contas-pagar/regra-do-fornecedor'
import { meioPelaRegra } from '@/lib/contas-pagar/meio'
import { prisma } from '@/lib/db'
import { reAncorarContas } from '@/lib/balance/recalcular'
import { logAudit } from '@/lib/audit'
import { recomputeVendasSeVenda } from '@/lib/vendas/recompute-hook'
import type { AuthContext } from '@/lib/auth/rbac'
import {
  validateLifecycleState,
  defaultTypeFromLifecycle,
  type Lifecycle,
} from '@/lib/lifecycle'

export interface CreateContaInput {
  companyId: string
  lifecycle: Extract<Lifecycle, 'PAYABLE' | 'RECEIVABLE'>
  description: string
  amount: number
  dueDate: Date
  bankAccountId?: string | null
  categoryId?: string | null
  supplierId?: string | null
  customerId?: string | null
  competenceDate?: Date | null
  notes?: string | null
  /** Sprint Fix-Caixa-Vinculo (08/06/2026): se preenchido, "lança já paga":
   *  cria EFFECTED em vez de PAYABLE + atualiza balance da conta. Exige
   *  bankAccountId. Se ausente, comportamento clássico: PAYABLE futura
   *  SEM vínculo de conta (bankAccountId zerado pra não criar estado órfão). */
  paymentDate?: Date | null
  /** Marca de ORIGEM da conta. Default 'MANUAL' (o form do financeiro).
   *  A ponte do estoque passa 'ESTOQUE_NF' — é o que permite auditar e provar,
   *  depois, que só aquele fluxo escreveu aqui (juiz F1). Campo já era String
   *  livre no schema; nenhum ALTER. */
  origin?: string
  /** ⭐ R159① — "como vamos pagar" (boleto · pix · dinheiro · cartao). Vazio → a regra; sem regra → null. */
  meioPlanejado?: string | null
}

export class ContaCreateError extends Error {
  constructor(public readonly reason: string, public readonly status: number = 422) {
    super(reason)
    this.name = 'ContaCreateError'
  }
}

export async function createContaPendente(
  input: CreateContaInput,
  ctx: AuthContext,
) {
  // Sprint Fix-Caixa-Vinculo (08/06/2026): se o user informou paymentDate +
  // bankAccountId no form, "lança já paga" → cria EFFECTED + atualiza balance.
  // Senão, força bankAccountId=null pra não criar estado órfão (PAYABLE
  // grudada numa conta sem ter sido paga — sintoma da Sprint Bug Caixa).
  const lancaJaPaga = input.paymentDate != null && input.bankAccountId != null
  const lifecycleEfetivo = lancaJaPaga ? 'EFFECTED' : input.lifecycle
  const bankAccountIdEfetivo = lancaJaPaga ? input.bankAccountId : null
  const paymentDateEfetivo = lancaJaPaga ? input.paymentDate : null
  const statusEfetivo = lancaJaPaga ? 'RECONCILED' : 'PENDING'

  // Sprint 13 — fix "This page couldn't load":
  // Rejeita tx órfã do multi-tenant guard. Sem nenhum vínculo (bankAccount,
  // category, supplier, customer, employee), a tx fica invisível na
  // listagem (filtro OR exige ≥1 vínculo) E PATCH/DELETE retornam 404
  // ("Conta não encontrada") porque a mesma guard bloqueia o lookup.
  // Resultado UX no navegador: "This page couldn't load" pós-ação.
  const hasLink =
    input.bankAccountId != null ||
    input.categoryId != null ||
    input.supplierId != null ||
    input.customerId != null
  if (!hasLink) {
    throw new ContaCreateError(
      'Defina ao menos uma categoria, fornecedor ou conta bancária — sem isso a conta fica invisível na listagem.',
      400,
    )
  }

  // 1. Validações de lifecycle (sob estado final)
  const validation = validateLifecycleState({
    lifecycle: lifecycleEfetivo,
    status: statusEfetivo,
    paymentDate: paymentDateEfetivo,
    dueDate: input.dueDate,
    bankAccountId: bankAccountIdEfetivo,
  })
  if (!validation.valid) {
    throw new ContaCreateError(validation.error ?? 'lifecycle inválido')
  }

  // 2. Se bankAccountId informado, valida pertence à empresa
  if (input.bankAccountId) {
    const bank = await prisma.bankAccount.findFirst({
      where: { id: input.bankAccountId, companyId: input.companyId },
      select: { id: true },
    })
    if (!bank) {
      throw new ContaCreateError(
        'Conta bancária não pertence à empresa',
        404,
      )
    }
  }

  // 3. Cross-check: PAYABLE não aceita customerId, RECEIVABLE não aceita supplierId
  if (input.lifecycle === 'PAYABLE' && input.customerId) {
    throw new ContaCreateError('PAYABLE usa supplierId (fornecedor), não customerId')
  }
  if (input.lifecycle === 'RECEIVABLE' && input.supplierId) {
    throw new ContaCreateError('RECEIVABLE usa customerId (cliente), não supplierId')
  }

  // 4. Cria Transaction (+ atualiza balance atomic se lança-já-paga)
  const type = defaultTypeFromLifecycle(input.lifecycle)
  if (!type) {
    throw new ContaCreateError('lifecycle não mapeia para CREDIT/DEBIT')
  }

  // ⭐ R157③ (10/12) — a REGRA POR FORNECEDOR: conta a pagar com fornecedor e sem categoria nasce com a
  // categoria que o DONO mandou lembrar (porta única `categoriaPelaRegra`; declarada pelo usuário manda)
  const categoriaEfetiva = input.lifecycle === 'PAYABLE'
    ? await categoriaPelaRegra(prisma, input.supplierId, input.categoryId)
    : input.categoryId ?? null
  // ⭐ R159① — o meio: declarado manda; senão a regra por fornecedor (com rastro `meioRegraId`); só PAYABLE/DEBIT
  const meioEfetivo = input.lifecycle === 'PAYABLE'
    ? await meioPelaRegra(prisma, input.supplierId, input.meioPlanejado)
    : { meioPlanejado: null, meioRegraId: null }

  const transaction = await prisma.$transaction(async (tx) => {
    const created = await tx.transaction.create({
      data: {
        // Lifecycle e datas
        lifecycle: lifecycleEfetivo,
        dueDate: input.dueDate,
        // `date` reflete pagamento real se já paga; senão dueDate
        date: paymentDateEfetivo ?? input.dueDate,
        competenceDate: input.competenceDate ?? input.dueDate,
        paymentDate: paymentDateEfetivo,
        // Conteúdo
        description: input.description,
        amount: input.amount,
        type,
        // Estados
        status: statusEfetivo,
        origin: input.origin ?? 'MANUAL',
        // FKs — bankAccountId só preenchido se lança-já-paga
        bankAccountId: bankAccountIdEfetivo,
        categoryId: categoriaEfetiva,
        ...meioEfetivo,
        supplierId: input.supplierId ?? null,
        customerId: input.customerId ?? null,
        notes: input.notes ?? null,
      },
      include: {
        category: { select: { id: true, name: true, color: true } },
        supplier: { select: { id: true, razaoSocial: true } },
        customer: { select: { id: true, razaoSocial: true } },
        bankAccount: { select: { id: true, name: true, bankName: true } },
      },
    })

    // Sprint Fix-Caixa-Vinculo: se lançada já paga, o saldo muda.
    // ⭐ item 4 (30/09): re-ancora em vez de somar delta. Conta "lançada já paga" com
    // vencimento retroativo é o caso comum aqui (o dono lança a nota que já pagou) —
    // ou seja, a porta que MAIS driftava, e em silêncio.
    if (lancaJaPaga && bankAccountIdEfetivo) {
      await reAncorarContas(tx, [bankAccountIdEfetivo])
    }
    return created
  })

  // 5. Audit
  await logAudit(ctx, {
    action: 'CREATE',
    entityType: input.lifecycle === 'PAYABLE' ? 'AccountPayable' : 'AccountReceivable',
    entityId: transaction.id,
    metadata: {
      description: transaction.description,
      amount: transaction.amount,
      dueDate: transaction.dueDate?.toISOString() ?? null,
      lifecycle: transaction.lifecycle,
    },
  })

  // GATILHO DO MOTOR DE VENDAS (25/08) — aqui, e não em cada rota: este é o criador
  // ÚNICO de PAYABLE/RECEIVABLE (contas a pagar, contas a receber, duplicar e a ponte
  // do estoque passam todos por aqui). Só morde no "lança já paga" com categoria de
  // venda numa conta com regra — nos outros casos a tx nasce sem bankAccountId e o
  // motor nem enxerga. fail-soft: nunca derruba a criação da conta.
  await recomputeVendasSeVenda(prisma, input.companyId, [categoriaEfetiva], 'createContaPendente')

  return transaction
}
