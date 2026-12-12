// Sprint 5.0.2.0 + 5.0.2.3 — Confirma import Excel → cria Transactions PAYABLE.
//
// Body opcional: { rowOverrides?: Array<{ rowId, decision?, categoryId?, ... }> }
// Sem body: aplica decisões atuais do staging (INCLUDE → cria; EXCLUDE / NEEDS_REVIEW
// quando confidence baixo → pula).
//
// Fluxo:
//   1. Pra cada linha INCLUDE:
//      a. Resolve supplier (existente OU cria novo)
//      b. Resolve employee (existente OU cria novo)
//      c. Resolve category (existente OU cria nova com proposedCategoryName)
//      d. Cria Transaction lifecycle=PAYABLE + origin=IMPORT_EXCEL
//   2. Marca batch como CONFIRMED + importedAt
//   3. Retorna stats e summary pro banner de pós-import
//
// Sprint 5.0.2.3 — Atomicidade e idempotência:
//   * Tudo dentro de `prisma.$transaction()` com timeout 120s. Rollback completo
//     se algum erro NÃO-recuperável surgir (não deixa Supplier/Employee/Category
//     órfãos se falhar no Transaction.create).
//   * `P2002` (unique constraint) em `Transaction.create` → skip por duplicata
//     (incrementa `duplicateSkipped`) sem matar o batch. Acontece quando:
//     - Linha do batch tem dedupHash idêntico a transação já criada (re-confirm
//       após falha parcial)
//     - 2 linhas legítimas da planilha colidem em dedupHash (ex: 2 boletos
//       de aluguel iguais)
//     - Race / NULLS NOT DISTINCT inesperado
//   * Outras Prisma errors → rethrow → rollback completo.
//   * Retorno discrimina: created, duplicateSkipped, needsReviewSkipped,
//     excludedSkipped, noFavorecidoSkipped → UI mostra mensagem precisa.

import { categoriaPelaRegra } from '@/lib/contas-pagar/regra-do-fornecedor'
import { fraseDaCategoriaObrigatoria } from '@/lib/contas-pagar/categoria-na-origem'
import { meioPelaRegra, MEIOS } from '@/lib/contas-pagar/meio'
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/db'
import { getAuthContext } from '@/lib/auth/rbac'
import { handleApiError } from '@/lib/api/handle-error'
import {
  decideRowAction,
  isUniqueConstraintError,
} from '@/lib/excel-import/decide-row-action'
import {
  detectSkipMotivo,
  humanizarMotivoSkip,
} from '@/lib/excel-import/humanize-skip-reason'

// Sprint 5.0.2.3 — Node runtime + 60s timeout (loop pode demorar pra 5000 linhas)
export const runtime = 'nodejs'
export const maxDuration = 60

const overrideSchema = z.object({
  rowId: z.string().cuid(),
  decision: z.enum(['INCLUDE', 'EXCLUDE']).optional(),
  categoryId: z.string().cuid().optional(),
  supplierId: z.string().cuid().optional(),
  employeeId: z.string().cuid().optional(),
  /** ⭐ R159① — o meio escolhido na REVISÃO (null = o dono limpou) */
  meio: z.enum(MEIOS).nullable().optional(),
})
type RowOverride = z.infer<typeof overrideSchema>

const schema = z.object({
  rowOverrides: z.array(overrideSchema).optional(),
})

interface Params {
  params: Promise<{ id: string; batchId: string }>
}

// Tempo limite generoso pra batches grandes (5000 linhas).
// Cada Transaction.create + maybe Supplier/Employee/Category create
// gira em torno de 5-15ms; 5000×15ms = 75s, com folga 120s.
const TX_TIMEOUT_MS = 120_000
const TX_MAX_WAIT_MS = 10_000

export async function POST(request: NextRequest, { params }: Params) {
  try {
    const { id: companyId, batchId } = await params
    const ctx = await getAuthContext(request, companyId)
    ctx.requirePermission('transaction.create')

    const body = await request.json().catch(() => ({}))
    const parsed = schema.parse(body)
    const overridesById = new Map<string, RowOverride>()
    for (const ov of parsed.rowOverrides ?? []) {
      overridesById.set(ov.rowId, ov)
    }

    const batch = await prisma.excelImportBatch.findFirst({
      where: { id: batchId, companyId },
    })
    if (!batch) {
      return NextResponse.json(
        { erro: 'Batch não encontrado', code: 'BATCH_NOT_FOUND' },
        { status: 404 },
      )
    }
    if (batch.status === 'CONFIRMED') {
      return NextResponse.json(
        {
          erro: 'Batch já foi importado anteriormente',
          code: 'BATCH_ALREADY_CONFIRMED',
        },
        { status: 409 },
      )
    }

    const rows = await prisma.stagedPayableRow.findMany({
      where: { batchId },
      orderBy: { rowIndex: 'asc' },
    })

    // Sprint Reimport-DedupByData (defesa em profundidade): pré-carrega TODOS
    // os dedupHashes que já existem em transactions vivas da empresa. No loop,
    // se row.dedupHash bate, pula sem tentar create. Isso cobre o caso onde
    // PAYABLE não tem bankAccountId (constraint @@unique([bankAccountId,
    // dedupHash]) não dispara → P2002 não pega).
    const dedupHashesNoBatch = rows
      .map((r) => r.dedupHash)
      .filter((h): h is string => h !== null && h !== undefined)
    const existingDedupHashesSet = new Set<string>()
    if (dedupHashesNoBatch.length > 0) {
      const existing = await prisma.transaction.findMany({
        where: {
          bankAccount: { companyId },
          dedupHash: { in: dedupHashesNoBatch },
        },
        select: { dedupHash: true },
      })
      for (const t of existing) {
        if (t.dedupHash) existingDedupHashesSet.add(t.dedupHash)
      }
    }

    const t0 = Date.now()

    // ─── Wrap completo em $transaction pra rollback atômico ──────────────
    const result = await prisma.$transaction(
      async (tx) => {
        // Caches in-memory pra não criar Supplier/Employee/Category duplicado
        // dentro do mesmo confirm. Mapa nome lowercase → id.
        const supplierByName = new Map<string, string>()
        const employeeByName = new Map<string, string>()
        const categoryByName = new Map<string, string>()

        let createdTransactions = 0
        let createdSuppliers = 0
        let createdEmployees = 0
        let createdCategories = 0
        // Skips discriminados (5.0.2.3) — UI mostra detalhe humano
        let duplicateSkipped = 0
        let needsReviewSkipped = 0
        let excludedSkipped = 0
        let noFavorecidoSkipped = 0
        let paid = 0
        let pending = 0
        let totalAmountCents = 0
        // Sprint Import-Transparência: rastreia IDs por outcome pra não deletar
        // staged_rows + permitir resolução individual depois.
        const importedRowIds: string[] = []
        const skippedNeedsReviewRowIds: string[] = []
        const skippedNoFavorecidoRowIds: string[] = []
        const skippedDuplicateRowIds: string[] = []
        // ⭐ R177 — conta a pagar sem categoria (nem da planilha, nem da revisão, nem da regra) NÃO nasce: volta pra revisão COM NOME
        const skippedSemCategoriaRowIds: string[] = []
        // Sprint Resumo-Contador: rows excluídas via override no body do confirm
        // precisam ser persistidas como userDecision='EXCLUDE' no DB. Sem isso,
        // a query skippedRows (WHERE userDecision='NEEDS_REVIEW') retorna essas
        // rows também (porque continuam NEEDS_REVIEW no DB), inflando o
        // contador "puladas pelo sistema" e duplicando com "excluídas por você"
        // → total UI fica > total do arquivo.
        const excludedOverrideRowIds: string[] = []

        for (const row of rows) {
          const override = overridesById.get(row.id)
          const action = decideRowAction(row, override)
          if (action.kind === 'SKIP_EXCLUDED') {
            excludedSkipped++
            excludedOverrideRowIds.push(row.id)
            continue
          }
          if (action.kind === 'SKIP_NO_FAVORECIDO') {
            noFavorecidoSkipped++
            skippedNoFavorecidoRowIds.push(row.id)
            continue
          }
          if (action.kind === 'SKIP_NEEDS_REVIEW') {
            needsReviewSkipped++
            skippedNeedsReviewRowIds.push(row.id)
            continue
          }
          // Sprint Reimport-DedupByData: dedup EXPLÍCITO por dado. Se já
          // existe tx viva com mesmo dedupHash na empresa, pula sem criar.
          // Cobre o caso ALL_ALIVE/PARTIAL onde user re-importou a planilha
          // com algumas contas ainda no sistema.
          if (row.dedupHash && existingDedupHashesSet.has(row.dedupHash)) {
            duplicateSkipped++
            skippedDuplicateRowIds.push(row.id)
            continue
          }
          // action.kind === 'PROCEED' — segue criando supplier/employee/category/tx
          // rawFavorecido garantido não-nulo por decideRowAction.

          // ─── Resolve supplier OU employee ──────────────────────────────
          let supplierId: string | null =
            override?.supplierId ?? row.matchedSupplierId
          let employeeId: string | null =
            override?.employeeId ?? row.matchedEmployeeId

          if (!supplierId && !employeeId) {
            // rawFavorecido garantido não-vazio pelo decideRowAction acima
            const favName = (row.rawFavorecido as string).trim()
            const cacheKey = favName.toLowerCase()
            if (row.favorecidoType === 'EMPLOYEE') {
              const cached = employeeByName.get(cacheKey)
              if (cached) employeeId = cached
              else {
                const created = await tx.employee.create({
                  data: {
                    companyId,
                    nome: favName,
                    tipo: 'CLT',
                    ativo: true,
                  },
                })
                employeeId = created.id
                employeeByName.set(cacheKey, created.id)
                createdEmployees++
              }
            } else {
              // SUPPLIER ou ORGAO_PUBLICO
              const cached = supplierByName.get(cacheKey)
              if (cached) supplierId = cached
              else {
                const notes =
                  row.favorecidoType === 'ORGAO_PUBLICO'
                    ? 'tipo=ORGAO_PUBLICO'
                    : null
                const created = await tx.supplier.create({
                  data: {
                    companyId,
                    razaoSocial: favName,
                    notes,
                    isActive: true,
                  },
                })
                supplierId = created.id
                supplierByName.set(cacheKey, created.id)
                createdSuppliers++
              }
            }
          }

          // ─── Resolve category ─────────────────────────────────────────
          let categoryId: string | null =
            override?.categoryId ?? row.matchedCategoryId
          if (!categoryId && row.proposedCategoryName) {
            const name = row.proposedCategoryName.trim()
            const cached = categoryByName.get(name.toLowerCase())
            if (cached) categoryId = cached
            else {
              const created = await tx.category.create({
                data: {
                  companyId,
                  name,
                  type: 'EXPENSE',
                  dreGroup: 'OUTRAS_DESPESAS',
                  isActive: true,
                  isSystemDefault: false,
                },
              })
              categoryId = created.id
              categoryByName.set(name.toLowerCase(), created.id)
              createdCategories++
            }
          }

          // ─── Cria Transaction (com try/catch P2002) ────────────────────
          // Bug-fix 28/05/2026: linhas com pagamento já realizado (paymentDate)
          // viram EFFECTED imediatamente. Antes ficavam PAYABLE+paymentDate,
          // estado que VIOLA lib/lifecycle/index.ts:60-69 e fica invisível aos
          // relatórios (que filtram lifecycle='EFFECTED'). Veja
          // docs/sprints/bug-despesas-relatorios-audit.md.
          //
          // Sprint CSV Import (30/05/2026): se a linha tem lifecycle preenchido
          // (CACULA fast-path já decidiu + validateLifecycleState validou no
          // upload), respeitamos. Senão, lógica antiga via row.pagamento.
          const lifecycle: 'EFFECTED' | 'PAYABLE' =
            row.lifecycle === 'EFFECTED' || row.lifecycle === 'PAYABLE'
              ? row.lifecycle
              : row.pagamento
                ? 'EFFECTED'
                : 'PAYABLE'
          const isPaid = lifecycle === 'EFFECTED'
          // Sanity: PAYABLE com pagamento preenchido é estado inválido
          // (lib/lifecycle:60-69). Se cair aqui (não deveria), zera pagamento
          // pra não criar a regressão R$ 939k.
          const paymentDateSafe = lifecycle === 'EFFECTED' ? row.pagamento : null
          const txDate = paymentDateSafe ?? row.vencimento ?? new Date()
          // Sprint Trava-Permanente (16/06/2026) — regra 5.
          // Excel NUNCA traz bankAccountId (planilha não tem coluna de conta).
          // Se a linha viraria EFFECTED órfã (sem banco), marca cashCoded=true
          // pra significar "despesa em dinheiro" e cumprir a regra 5 de
          // validateLifecycleState. Sem isso, a constraint Postgres
          // effected_needs_bank_or_cash_or_reconcile rejeita o INSERT.
          //
          // TODO Fase 2 UI: ao invés de auto-cashCoded, perguntar no review
          // "De qual conta saiu esse pagamento?" e atribuir bankAccountId
          // (interpretação contábil mais correta). Hoje fica auto pra não
          // bloquear import.
          const isCashCodedFromOrphanEffected = isPaid // Excel sem bank + EFFECTED
          // ⭐ R157③ — sem centro de custo, a regra por fornecedor (porta única) dá a categoria
          const categoriaDaLinha = await categoriaPelaRegra(tx, supplierId, categoryId)
          // ⭐⭐ R177 — A CATEGORIA NASCE NA ORIGEM: a conta A PAGAR sem categoria não nasce (fica pra revisão, com o motivo)
          if (lifecycle === 'PAYABLE' && !categoriaDaLinha.categoryId) {
            needsReviewSkipped++
            skippedSemCategoriaRowIds.push(row.id)
            continue
          }
          try {
            await tx.transaction.create({
              data: {
                // bankAccountId nulo enquanto PAYABLE (Sprint 4.0.1.a)
                ...categoriaDaLinha,
                // ⭐ R159① — o meio: o da revisão manda, senão o do arquivo, senão a regra (com rastro)
                ...(await meioPelaRegra(tx, supplierId, override?.meio !== undefined ? override.meio : row.meio)),
                supplierId,
                employeeId,
                date: txDate,
                // rawFavorecido garantido não-nulo pelo decideRowAction.PROCEED
                description: row.rawDescricao ?? (row.rawFavorecido as string),
                amount: row.valor,
                type: 'DEBIT',
                status: isPaid ? 'RECONCILED' : 'PENDING',
                origin: 'IMPORT_EXCEL',
                lifecycle,
                dueDate: row.vencimento,
                paymentDate: paymentDateSafe,
                competenceDate: row.competencia,
                notes: row.rawNota ? `NF: ${row.rawNota}` : null,
                dedupHash: row.dedupHash,
                classificationSource: 'IMPORT_EXCEL',
                aiConfidence: row.categoryConfidence,
                // Trava regra 5: EFFECTED órfão do Excel vira cash-coded
                cashCoded: isCashCodedFromOrphanEffected,
                cashCodedAt: isCashCodedFromOrphanEffected ? new Date() : null,
              },
            })
            createdTransactions++
            importedRowIds.push(row.id)
            totalAmountCents += Math.round(row.valor * 100)
            if (isPaid) paid++
            else pending++
          } catch (err) {
            // P2002 = unique constraint violation (dedupHash + bankAccountId
            // OU recurringScheduleId + dueDate). Skip a linha sem matar batch.
            if (isUniqueConstraintError(err)) {
              duplicateSkipped++
              skippedDuplicateRowIds.push(row.id)
              const dedupShort = row.dedupHash?.slice(0, 8) ?? '(nulo)'
              console.warn(
                `[EXCEL-CONFIRM] skip duplicate batch=${batchId} ` +
                  `rowIndex=${row.rowIndex} dedupHash=${dedupShort}... ` +
                  `favorecido="${row.rawFavorecido?.slice(0, 40)}"`,
              )
              continue
            }
            // Outro erro → rethrow → rollback completo
            throw err
          }
        }

        await tx.excelImportBatch.update({
          where: { id: batchId },
          data: { status: 'CONFIRMED', importedAt: new Date() },
        })

        // Sprint Import-Transparência: NÃO deletar staged_rows. Marcar outcome
        // pra preservar evidência + permitir resolução individual posterior.
        // - IMPORTED: linha virou transaction (sucesso)
        // - NEEDS_REVIEW: continua igual (espera decisão humana via /resolve-row)
        // - EXCLUDE: continua igual (user já decidiu)
        // - DUPLICATE: marca como NEEDS_REVIEW pra user decidir o que fazer
        if (importedRowIds.length > 0) {
          await tx.stagedPayableRow.updateMany({
            where: { id: { in: importedRowIds } },
            data: { userDecision: 'IMPORTED' },
          })
        }
        // skippedDuplicateRowIds (e as sem categoria, R177) → marca como NEEDS_REVIEW (precisa atenção)
        if (skippedDuplicateRowIds.length + skippedSemCategoriaRowIds.length > 0) {
          await tx.stagedPayableRow.updateMany({
            where: { id: { in: [...skippedDuplicateRowIds, ...skippedSemCategoriaRowIds] } },
            data: { userDecision: 'NEEDS_REVIEW' },
          })
        }
        // Sprint Resumo-Contador: persiste override EXCLUDE no DB. Sem isso,
        // o contador de "puladas pelo sistema" duplica com "excluídas por você"
        // → total resumo > total arquivo (bug 35+21+13=69 visto pelo Yussef).
        if (excludedOverrideRowIds.length > 0) {
          await tx.stagedPayableRow.updateMany({
            where: { id: { in: excludedOverrideRowIds } },
            data: { userDecision: 'EXCLUDE' },
          })
        }
        // NEEDS_REVIEW + NO_FAVORECIDO já vêm com userDecision correto

        return {
          skippedSemCategoriaRowIds,
          createdTransactions,
          createdSuppliers,
          createdEmployees,
          createdCategories,
          duplicateSkipped,
          needsReviewSkipped,
          excludedSkipped,
          noFavorecidoSkipped,
          paid,
          pending,
          totalAmountCents,
        }
      },
      { timeout: TX_TIMEOUT_MS, maxWait: TX_MAX_WAIT_MS },
    )

    const elapsedMs = Date.now() - t0
    const totalSkipped =
      result.duplicateSkipped +
      result.needsReviewSkipped +
      result.excludedSkipped +
      result.noFavorecidoSkipped

    console.log(
      `[EXCEL-CONFIRM] company=${companyId} batch=${batchId} ` +
        `txs=${result.createdTransactions} paid=${result.paid} pending=${result.pending} ` +
        `suppliers_new=${result.createdSuppliers} employees_new=${result.createdEmployees} ` +
        `categories_new=${result.createdCategories} ` +
        `skip_dup=${result.duplicateSkipped} skip_review=${result.needsReviewSkipped} ` +
        `skip_excl=${result.excludedSkipped} skip_nofav=${result.noFavorecidoSkipped} ` +
        `total=R$${(result.totalAmountCents / 100).toFixed(2)} elapsed=${elapsedMs}ms`,
    )

    // Sprint Import-Transparência: busca staged_rows pulados pelo sistema com
    // dados completos pra UI mostrar imediatamente (em vez de só contador).
    // Excluded NÃO entra (user já decidiu — não é "silêncio").
    const skippedRowsRaw = await prisma.stagedPayableRow.findMany({
      where: {
        batchId,
        userDecision: { in: ['NEEDS_REVIEW'] },
      },
      orderBy: { rowIndex: 'asc' },
    })
    const semCategoria = new Set(result.skippedSemCategoriaRowIds)
    const skippedRows = skippedRowsRaw.map((r) => {
      const motivo = semCategoria.has(r.id) ? 'SEM_CATEGORIA' as const : detectSkipMotivo(r)
      return {
        rowId: r.id,
        rowIndex: r.rowIndex,
        favorecido: r.rawFavorecido ?? null,
        favorecidoConfidence: r.favorecidoConfidence ?? null,
        valor: r.valor,
        vencimento: r.vencimento ? r.vencimento.toISOString() : null,
        descricao: r.rawDescricao ?? null,
        motivo,
        motivoHumano: motivo === 'SEM_CATEGORIA' ? fraseDaCategoriaObrigatoria(r.rawDescricao ?? r.rawFavorecido) : humanizarMotivoSkip({
          motivo,
          favorecidoConfidence: r.favorecidoConfidence,
          rawFavorecido: r.rawFavorecido,
          duplicateOf: r.duplicateOf,
        }),
      }
    })

    return NextResponse.json({
      batchId,
      transactionsCreated: result.createdTransactions,
      paid: result.paid,
      pending: result.pending,
      suppliersCreated: result.createdSuppliers,
      employeesCreated: result.createdEmployees,
      categoriesCreated: result.createdCategories,
      // Skipped agregado (compat com UI Sprint 5.0.2.0) — mas inclui breakdown
      skipped: totalSkipped,
      skippedBreakdown: {
        duplicate: result.duplicateSkipped,
        needsReview: result.needsReviewSkipped,
        excluded: result.excludedSkipped,
        noFavorecido: result.noFavorecidoSkipped,
      },
      // Sprint Import-Transparência: lista detalhada das linhas puladas pelo
      // sistema (NEEDS_REVIEW/DUPLICATE/NO_FAVORECIDO). UI mostra cada uma com
      // motivo humano + 3 ações (importar mesmo, editar, excluir).
      skippedRows,
      totalAmount: result.totalAmountCents / 100,
      elapsedMs,
      summary: {
        periodStart: batch.periodStart,
        periodEnd: batch.periodEnd,
      },
    })
  } catch (error) {
    return handleApiError(error)
  }
}
