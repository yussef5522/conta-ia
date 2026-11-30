// Sprint 5.0.3.0b — Saved Views: 4 views fixas hardcoded.
//
// Views customizadas (CRUD + tabela SavedView no Prisma) ficam pra 5.0.3.0c.
// Nesta sprint as 4 views são definidas em código + funcionam via URL state.
//
// Cada view tem uma função pura `buildFilters(now)` que retorna os campos
// do PayableFilterState que ela aplica. Caller faz merge com state atual
// (ou substitui — semântica decidida no hook useSavedView).

import type { PayableFilterState } from '@/components/contas-pagar/PayableFilters'
import { chaveDoDiaEmBrasilia } from '@/lib/datas/relogio-de-brasilia'

/** IDs estáveis das 4 views — usados em URL `?view=<id>`. */
export type SavedViewId = 'todas' | 'vencidas' | 'a-vencer-7d' | 'pagas-mes'

export const SAVED_VIEW_IDS: ReadonlyArray<SavedViewId> = [
  'todas',
  'vencidas',
  'a-vencer-7d',
  'pagas-mes',
]

/** Configuração ESTENDIDA do filter state pra suportar dataField. */
export interface PayableFilterStateExt extends PayableFilterState {
  /** dueDate (default), paymentDate, date, competenceDate */
  dataField?: 'dueDate' | 'paymentDate' | 'date' | 'competenceDate'
  sortBy?: 'dueDate' | 'paymentDate' | 'amount' | 'description' | 'createdAt'
  sortDir?: 'asc' | 'desc'
}

export interface SavedViewDef {
  id: SavedViewId
  name: string
  /** Função pura — retorna os filtros aplicados pela view. */
  buildFilters: (now: Date) => PayableFilterStateExt
}

// ────────────────────────────────────────────────────────────────────
// Date helpers (inline pra não puxar date-fns só por isso)
// ────────────────────────────────────────────────────────────────────

function formatISODate(d: Date): string {
  // YYYY-MM-DD em UTC (consistente com `input[type=date]` HTML)
  const y = d.getUTCFullYear()
  const m = String(d.getUTCMonth() + 1).padStart(2, '0')
  const day = String(d.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function addDays(d: Date, n: number): Date {
  const next = new Date(d)
  next.setUTCDate(next.getUTCDate() + n)
  return next
}

function startOfMonthUTC(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1))
}

function endOfMonthUTC(d: Date): Date {
  // Dia 0 do mês seguinte = último dia do mês atual
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0))
}

// ────────────────────────────────────────────────────────────────────
// As 4 SAVED VIEWS — fonte da verdade
// ────────────────────────────────────────────────────────────────────

export const SAVED_VIEWS: ReadonlyArray<SavedViewDef> = [
  {
    id: 'todas',
    name: 'Todas',
    buildFilters: () => ({
      q: '',
      dataDe: '',
      dataAte: '',
      status: 'TODOS',
      vencidasOnly: false,
      dataField: 'dueDate',
      sortBy: 'dueDate',
      sortDir: 'desc',
    }),
  },
  {
    id: 'vencidas',
    name: 'Vencidas',
    buildFilters: () => ({
      q: '',
      dataDe: '',
      dataAte: '',
      status: 'PENDING',
      vencidasOnly: true,
      dataField: 'dueDate',
      sortBy: 'dueDate',
      sortDir: 'asc', // mais antiga primeiro (mais crítica)
    }),
  },
  {
    id: 'a-vencer-7d',
    name: 'A vencer 7d',
    buildFilters: (now) => ({
      q: '',
      // ⭐ R92/R96 (30/11) — o dia do BRASIL (às 22h de BRT o UTC já é amanhã); o atalho "7d" da
      // barra da lei v5 é ESTA mesma função
      dataDe: formatISODate(chaveDoDiaEmBrasilia(now)),
      dataAte: formatISODate(addDays(chaveDoDiaEmBrasilia(now), 7)),
      status: 'PENDING',
      vencidasOnly: false,
      dataField: 'dueDate',
      sortBy: 'dueDate',
      sortDir: 'asc',
    }),
  },
  {
    /**
     * ⛔⛔ **26/09 — ELA ERA A TERCEIRA DEFINIÇÃO DE "PAGAS NO MÊS", com a régua ANTIGA.**
     *
     * Achada na prova em prod: o bundle trazia `"Pagas no mês"` ao lado de `"Pagas · "`, e
     * os dois nomes davam **números diferentes** — a view usava `status: 'RECONCILED'` sem
     * escopo, então o `lifecycleScope` seguia excluindo a conciliada e ela entregava **33**
     * enquanto o cartão ao lado dizia **229**. *O mesmo nome, dois números* é exatamente a
     * doença que o cartão de hoje conserta.
     *
     * ⭐ Agora ela manda o **escopo** — a MESMA porta dos cards (`whereDoStatus`), então não
     * há como divergir. ⚠️ E as datas saíram: o escopo já recorta o mês por `paymentDate`;
     * manter `dataDe/dataAte` seria uma segunda régua de período no mesmo pedido.
     */
    id: 'pagas-mes',
    name: 'Pagas no mês',
    buildFilters: () => ({
      q: '',
      dataDe: '',
      dataAte: '',
      status: 'TODOS',
      escopo: 'PAGA',
      vencidasOnly: false,
      // ⭐ a ordenação continua pela data do PAGAMENTO — é a pergunta da view
      dataField: 'paymentDate',
      sortBy: 'paymentDate',
      sortDir: 'desc',
    }),
  },
]

export function isValidSavedViewId(id: string | null): id is SavedViewId {
  return id !== null && SAVED_VIEW_IDS.includes(id as SavedViewId)
}

export function getSavedView(id: SavedViewId): SavedViewDef {
  const view = SAVED_VIEWS.find((v) => v.id === id)
  if (!view) {
    // Defesa em profundidade — tipo já garante isso
    throw new Error(`Saved view "${id}" not found`)
  }
  return view
}

/**
 * Compara state atual com filtros da view — se EXATAMENTE iguais,
 * a view está ativa. Caso contrário, "Custom" (nenhuma chip ativa).
 *
 * Ignora `q` (busca textual livre — não invalida a view).
 */
export function findActiveSavedView(
  current: Partial<PayableFilterStateExt>,
  now: Date,
): SavedViewId | null {
  for (const view of SAVED_VIEWS) {
    const expected = view.buildFilters(now)
    if (
      current.dataDe === expected.dataDe &&
      current.dataAte === expected.dataAte &&
      current.status === expected.status &&
      current.vencidasOnly === expected.vencidasOnly &&
      (current.dataField ?? 'dueDate') === expected.dataField
    ) {
      return view.id
    }
  }
  return null
}
