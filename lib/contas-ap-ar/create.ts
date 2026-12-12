// Sprint 4.0.1.a — orquestrador de criação de PAYABLE/RECEIVABLE.
//
// Cria Transaction com lifecycle=PAYABLE ou RECEIVABLE.
// NÃO atualiza balance (lançamento pendente não afeta caixa).
// NÃO chama auto-categorizer ainda (Sprint 4.0.2 — quando wizard pós-OFX rodar).

import { categoriaPelaRegra } from '@/lib/contas-pagar/regra-do-fornecedor'
import { meioPelaRegra } from '@/lib/contas-pagar/meio'
import { exigirCategoriaNaOrigem, CategoriaObrigatoriaError, type RazaoSemCategoria } from '@/lib/contas-pagar/categoria-na-origem'
import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/db'
import { pagarContasEm } from '@/lib/contas-pagar/pagar'
import { numeroDeNota } from '@/lib/contas-pagar/busca'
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
  /** "lança já paga": com `bankAccountId`, a conta nasce PAGA. PAYABLE → pela porta única `pagarContasEm`
   *  (R90: banco = aguardando extrato · caixa/cofre = RECONCILED). RECEIVABLE → o caminho clássico. */
  paymentDate?: Date | null
  /** Marca de ORIGEM da conta. Default 'MANUAL' (o form do financeiro). A ponte do estoque passa 'ESTOQUE_NF'. */
  origin?: string
  /**
   * ⭐ R177 — a ÚNICA saída da categoria obrigatória (conta a pagar): a razão DITA (ESTOQUE_NF · restaurar da
   * lixeira). Sem ela, a conta a pagar sem categoria (nem declarada nem pela regra do fornecedor) é recusada com nome.
   */
  semCategoriaPorLei?: RazaoSemCategoria
  /** ⭐ R159① — "como vamos pagar" (boleto · pix · dinheiro · cartao). Vazio → a regra; sem regra → null. */
  meioPlanejado?: string | null
  /** ⭐ R161 ④ — a conta de saída PREVISTA (só PAYABLE). Coluna própria: nunca entra em saldo. */
  contaPrevistaId?: string | null
  /** ⭐ R161 ⑥ — o nº da nota, onde a busca da mesa lê */
  numeroNota?: string | null
  /** ⭐ R161 ⑬ — as irmãs do rateio */
  grupoDaNota?: string | null
  /** ⭐ R161 ⑤ — parcelada (o installmentGroupId que o schema já tem) e a série (o generator existente) */
  installmentNumber?: number | null
  installmentTotal?: number | null
  installmentGroupId?: string | null
  recurringScheduleId?: string | null
}

export class ContaCreateError extends Error {
  constructor(public readonly reason: string, public readonly status: number = 422, public readonly campo?: string) {
    super(reason)
    this.name = 'ContaCreateError'
  }
}

/** ⭐ R177 — PAYABLE: a régua do VÍNCULO só vale pras exceções tipadas (`semCategoriaPorLei`); o resto exige a
 *  CATEGORIA, conferida DEPOIS da regra do fornecedor (`exigirCategoriaNaOrigem`).
 *  ⭐ R161 ④ — A TRAVA HONESTA: vínculo é o que FICA gravado. PAYABLE = categoria OU fornecedor (a conta
 *  bancária saiu da lista: ela era descartada e deixava nascer a órfã). RECEIVABLE = categoria OU cliente,
 *  ou o banco quando a conta nasce recebida (aí ele fica gravado). */
export function temVinculo(input: Pick<CreateContaInput, 'lifecycle' | 'categoryId' | 'supplierId' | 'customerId' | 'bankAccountId' | 'paymentDate'>): boolean {
  if (input.lifecycle === 'PAYABLE') return !!input.categoryId || !!input.supplierId
  return !!input.categoryId || !!input.customerId || (input.paymentDate != null && !!input.bankAccountId)
}

/** o nº da nota normalizado do mesmo jeito que a BUSCA lê (`numeroDeNota`): "048.213" → "48213"; texto livre fica como veio */
export function numeroNotaGravavel(n: string | null | undefined): string | null {
  const t = (n ?? '').trim()
  if (!t) return null
  return numeroDeNota(t) ?? t.slice(0, 60)
}

export async function createContaPendente(
  input: CreateContaInput,
  ctx: AuthContext,
) {
  const transaction = await prisma.$transaction((trx) => criarContaEm(trx, input, ctx))
  // GATILHO DO MOTOR DE VENDAS (25/08) — aqui, e não em cada rota: este é o criador
  // ÚNICO de PAYABLE/RECEIVABLE (contas a pagar, contas a receber, a porta rápida e a ponte
  // do estoque passam todos por aqui; o DUPLICAR NÃO — ele cria pela própria rota). Só morde no
  // "lança já paga" com categoria de venda numa conta com regra. fail-soft: nunca derruba a criação.
  await recomputeVendasSeVenda(prisma, input.companyId, [transaction.categoryId], 'createContaPendente')
  return transaction
}

/**
 * ⭐ R161 — o NÚCLEO da criação, dentro de uma transação aberta pelo chamador (a porta rápida cria N contas
 * — rateio, parcelas, a série — num `$transaction` só: tudo ou nada). Mesmas travas, mesma auditoria.
 */
export async function criarContaEm(
  trx: Prisma.TransactionClient,
  input: CreateContaInput,
  ctx: AuthContext,
) {
  const ehPagar = input.lifecycle === 'PAYABLE'
  // RECEIVABLE: o "lança já recebida" clássico. PAYABLE: nasce PAYABLE e, se já paga, passa pela porta única.
  const pagaNoNascimento = input.paymentDate != null && input.bankAccountId != null
  const lancaJaPagaClassico = !ehPagar && pagaNoNascimento
  const lifecycleEfetivo = lancaJaPagaClassico ? 'EFFECTED' : input.lifecycle
  const bankAccountIdEfetivo = lancaJaPagaClassico ? input.bankAccountId : null
  const paymentDateEfetivo = lancaJaPagaClassico ? input.paymentDate : null
  const statusEfetivo = lancaJaPagaClassico ? 'RECONCILED' : 'PENDING'

  // ⭐ R177 — a conta a pagar comum vai pela categoria (depois da regra); só a exceção tipada cai no vínculo
  if ((!ehPagar || input.semCategoriaPorLei) && !temVinculo(input)) {
    throw new ContaCreateError(
      ehPagar ? 'Escolha a categoria ou o fornecedor.' : 'Escolha a categoria ou o cliente.',
      400,
      ehPagar ? 'categoriaOuFornecedor' : 'categoriaOuCliente',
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

  // 2. Contas bancárias informadas (a de pagamento e a prevista) pertencem à empresa
  for (const [id, campo] of [[input.bankAccountId, 'bankAccountId'], [input.contaPrevistaId, 'contaPrevistaId']] as const) {
    if (!id) continue
    const bank = await trx.bankAccount.findFirst({ where: { id, companyId: input.companyId }, select: { id: true } })
    if (!bank) throw new ContaCreateError('Conta bancária não pertence à empresa', 404, campo)
  }

  // 3. Cross-check: PAYABLE não aceita customerId, RECEIVABLE não aceita supplierId
  if (ehPagar && input.customerId) {
    throw new ContaCreateError('PAYABLE usa supplierId (fornecedor), não customerId')
  }
  if (!ehPagar && input.supplierId) {
    throw new ContaCreateError('RECEIVABLE usa customerId (cliente), não supplierId')
  }
  if (!ehPagar && input.contaPrevistaId) {
    throw new ContaCreateError('A conta prevista é só de conta a pagar', 422, 'contaPrevistaId')
  }

  // 4. Cria Transaction
  const type = defaultTypeFromLifecycle(input.lifecycle)
  if (!type) {
    throw new ContaCreateError('lifecycle não mapeia para CREDIT/DEBIT')
  }

  // ⭐ R157③ + R161 ⑨ — a REGRA POR FORNECEDOR: conta a pagar com fornecedor e sem categoria nasce com a
  // categoria que o DONO mandou lembrar + o RASTRO (`categoriaRegraId`), simétrico ao meio.
  const categoriaEfetiva = ehPagar
    ? await categoriaPelaRegra(trx, input.supplierId, input.categoryId)
    : { categoryId: input.categoryId ?? null, categoriaRegraId: null }
  // ⭐⭐ R177 — A CATEGORIA NASCE NA ORIGEM: declarada ou pela regra; faltou → recusa COM NOME (campo categoryId)
  if (ehPagar) {
    try { exigirCategoriaNaOrigem({ categoryId: categoriaEfetiva.categoryId, descricao: input.description, semCategoriaPorLei: input.semCategoriaPorLei }) }
    catch (err) { if (err instanceof CategoriaObrigatoriaError) throw new ContaCreateError(err.message, 400, 'categoryId'); throw err }
  }
  // ⭐ R159① — o meio: declarado manda; senão a regra por fornecedor (com rastro `meioRegraId`); só PAYABLE/DEBIT
  const meioEfetivo = ehPagar
    ? await meioPelaRegra(trx, input.supplierId, input.meioPlanejado)
    : { meioPlanejado: null, meioRegraId: null }

  const created = await trx.transaction.create({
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
      // FKs — bankAccountId só no "lança já recebida" (PAYABLE ganha a conta pela porta do pagar, abaixo)
      bankAccountId: bankAccountIdEfetivo,
      ...categoriaEfetiva,
      ...meioEfetivo,
      supplierId: input.supplierId ?? null,
      customerId: input.customerId ?? null,
      notes: input.notes ?? null,
      // ⭐ R161
      contaPrevistaId: ehPagar ? input.contaPrevistaId ?? null : null,
      numeroNota: numeroNotaGravavel(input.numeroNota),
      grupoDaNota: input.grupoDaNota ?? null,
      installmentNumber: input.installmentNumber ?? null,
      installmentTotal: input.installmentTotal ?? null,
      installmentGroupId: input.installmentGroupId ?? null,
      recurringScheduleId: input.recurringScheduleId ?? null,
    },
    select: { id: true },
  })

  if (lancaJaPagaClassico && bankAccountIdEfetivo) {
    // ⭐ item 4 (30/09): re-ancora em vez de somar delta.
    await reAncorarContas(trx, [bankAccountIdEfetivo])
  }

  // 5. Audit (dentro da transação: some junto se a criação desfizer)
  await logAudit(ctx, {
    action: 'CREATE',
    entityType: ehPagar ? 'AccountPayable' : 'AccountReceivable',
    entityId: created.id,
    metadata: {
      description: input.description,
      amount: input.amount,
      dueDate: input.dueDate.toISOString(),
      lifecycle: lifecycleEfetivo,
      ...(input.grupoDaNota ? { grupoDaNota: input.grupoDaNota } : {}),
      ...(input.installmentGroupId ? { parcela: `${input.installmentNumber}/${input.installmentTotal}` } : {}),
      ...(input.recurringScheduleId ? { recurringScheduleId: input.recurringScheduleId } : {}),
      ...(categoriaEfetiva.categoriaRegraId ? { categoriaRegraId: categoriaEfetiva.categoriaRegraId } : {}),
    },
  }, trx)

  // ⭐ R161 ③ — JÁ PAGUEI: a conta a pagar nasce e é paga pela PORTA ÚNICA (R90), na MESMA transação.
  if (ehPagar && pagaNoNascimento) {
    await pagarContasEm(trx, ctx, {
      companyId: input.companyId, ids: [created.id], paymentDate: input.paymentDate!, bankAccountId: input.bankAccountId, via: 'ja-paguei',
    })
  }

  return trx.transaction.findUniqueOrThrow({
    where: { id: created.id },
    include: {
      category: { select: { id: true, name: true, color: true } },
      supplier: { select: { id: true, razaoSocial: true } },
      customer: { select: { id: true, razaoSocial: true } },
      bankAccount: { select: { id: true, name: true, bankName: true, accountType: true } },
    },
  })
}
