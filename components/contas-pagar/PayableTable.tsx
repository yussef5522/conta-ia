'use client'

// Sprint 5.0.3.0a — Tabela densa pra /contas-a-pagar.
//
// Usa @tanstack/react-table v8 (headless) — colunas + sort + selection.
// Sprint 5.0.3.0b adicionará: bulk actions (selection já está pronto),
// saved views (column order/hidden state).
// Sprint 5.0.3.0c: edit inline, column reorder/hide via drag.
//
// Layout: tarja lateral colorida (cor = payableVisualStatus), 12 colunas,
// linha hover, click → modal detalhe (placeholder), click no menu ⋯ → actions.

import { useState, useMemo, Fragment } from 'react'
import type { EscopoEmAberto } from '@/lib/contas-pagar/rotulo-do-tempo'
import {
  secoesDasLinhas,
  ordenadoPorVencimento,
  type SecaoDaTabela,
  type TotalDoEstado,
} from '@/lib/contas-pagar/secoes-da-tabela'
import {
  useReactTable,
  getCoreRowModel,
  getSortedRowModel,
  flexRender,
  type ColumnDef,
  type SortingState,
  type RowSelectionState,
  type VisibilityState,
  type ColumnOrderState,
  type Header,
} from '@tanstack/react-table'
import type { DensityLevel } from '@/lib/contas-pagar/use-table-preferences'
// Sprint 5.0.3.0d (d1) — Column reorder drag
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import {
  SortableContext,
  arrayMove,
  useSortable,
  horizontalListSortingStrategy,
  sortableKeyboardCoordinates,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { GripVertical, Search } from 'lucide-react'
// Sprint 5.0.3.0c (c3) — Edit inline
import { EditableCell } from './cells/EditableCell'
import {
  CategoryComboboxCell,
  type CategoryOption,
} from './cells/CategoryComboboxCell'
import type { EditableField } from '@/lib/contas-pagar/use-edit-cell'
import {
  ArrowUpDown,
  MoreHorizontal,
  Check,
  Pencil,
  RotateCcw,
  Copy,
  Trash2,
  Banknote,
  History,
  Repeat,
} from 'lucide-react'
import { FAIXA_DO_GRUPO, CHIP_DE_ORIGEM, origemDaConta } from '@/lib/contas-pagar/pele-das-contas'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Badge } from '@/components/ui/badge'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { formatBRL } from '@/lib/format/money'
import { textoDoPrazo } from '@/lib/contas-pagar/escopo'
import {
  payableVisualStatus,
  payableStatusLabel,
  PAYABLE_STATUS_COLOR,
  type PayableVisualStatus,
} from './payable-status'

export interface PayableRow {
  id: string
  description: string
  amount: number
  dueDate: string | null
  paymentDate: string | null
  status: string
  notes: string | null
  category: { id: string; name: string; color: string } | null
  supplier: {
    id: string
    razaoSocial: string
    nomeFantasia: string | null
  } | null
  employee: { id: string; nome: string } | null
  bankAccount: { id: string; name: string; bankName: string | null } | null
  /** ⭐ veio da ponte do estoque? então dá pra abrir a NOTA que gerou esta conta (30/08) */
  notaOrigem?: { nfeId: string; nNF: string | null; href: string } | null
  /** ⭐ lei v3 (30/11) — de onde veio (R94); só a tela nova lê */
  origin?: string | null
  recurringScheduleId?: string | null
  /** ⭐ R161 — a porta rápida: nº da nota, irmãs do rateio, parcela, conta prevista e a nota anexada */
  numeroNota?: string | null
  grupoDaNota?: string | null
  installmentNumber?: number | null
  installmentTotal?: number | null
  contaPrevista?: { id: string; name: string } | null
  notaAnexo?: { href: string } | null
}

/**
 * ⭐ "VER NOTA DE ORIGEM" (30/08/2026) — o caminho de volta da ponte estoque→financeiro.
 *
 * A dívida mora aqui, num lugar só; a MERCADORIA mora no estoque. Este link é o que
 * permite as duas coisas serem verdade ao mesmo tempo: o dono vê o boleto e, num toque,
 * o que veio no caminhão — sem decorar número de nota nem caçar na tela de Recebimentos.
 *
 * ⚠️ `stopPropagation` porque a linha inteira é clicável (abre o painel da conta): sem
 * isso o clique no link abriria as duas coisas ao mesmo tempo.
 */
/** ⭐ lei v3 (R94) — de onde veio, na cara (a NF já tem o link dela) */
function ChipDeOrigem({ row }: { row: PayableRow }) {
  const o = origemDaConta(row)
  if (o === 'NF') return null
  const c = CHIP_DE_ORIGEM[o]
  const txt = o === 'FOLHA' ? 'FOLHA · LOTE' : o === 'REPETE' ? 'REPETE' : 'MANUAL'
  return <span className="ml-1.5 shrink-0 whitespace-nowrap rounded-full px-[7px] py-px text-[9.5px] font-extrabold tracking-[.04em]" style={{ background: c.fundo, color: c.tinta }} data-chip-origem={o}>{txt}</span>
}

function LinkNotaOrigem({ nota }: { nota: NonNullable<PayableRow['notaOrigem']> }) {
  return (
    <a
      href={nota.href}
      onClick={(e) => e.stopPropagation()}
      title="Ver a nota que gerou esta conta"
      className="ml-1.5 inline-flex shrink-0 items-center gap-0.5 rounded border border-sky-200 bg-sky-50 px-1.5 py-px text-[10px] font-medium text-sky-700 hover:bg-sky-100"
    >
      {nota.nNF ? `NF ${nota.nNF}` : 'nota'} ↗
    </a>
  )
}

interface Props {
  rows: PayableRow[]
  onRowClick?: (row: PayableRow) => void
  /**
   * ⭐⭐ 21/10 — AS MEDIDAS POR ESTADO, pro cabeçalho de seção mostrar o subtotal do estado
   * INTEIRO (o MESMO número do cartão do topo), nunca a soma das linhas da página — **e o
   * MESMO rótulo, computado pelo servidor** (23/10: um relógio só manda).
   *
   * ⚠️ `undefined` desliga as seções — a lista fica plana, como antes.
   */
  totaisPorEstado?: Partial<Record<EscopoEmAberto, TotalDoEstado>>
  /**
   * ⭐⭐ "Selecionar todas" = **O FILTRO INTEIRO** (23/10, item 3 do dono). `undefined` mantém
   * o gesto antigo (só as linhas da página) — é o que os outros chamadores esperam.
   */
  selecaoDoFiltro?: {
    /** `NENHUMA | PARCIAL | TODAS | CARREGANDO` — quem decide é a PÁGINA, que tem a seleção */
    estado: 'NENHUMA' | 'PARCIAL' | 'TODAS' | 'CARREGANDO'
    marcarTodas: () => void
    limpar: () => void
  }
  /** Efetivar pagamento COM banco (atualiza saldo) — Sprint 4.0.1.a */
  onEfetivar?: (row: PayableRow) => void
  /** Edit modal — Sprint 5.0.3.0a-fix */
  onEdit?: (row: PayableRow) => void
  /** Marcar como paga (sem banco) — Sprint 5.0.3.0a-fix */
  onMarkPaid?: (row: PayableRow) => void
  /** Marcar como NÃO paga (PATCH paymentDate=null) — Sprint 5.0.3.0a-fix */
  onMarkUnpaid?: (row: PayableRow) => void
  /** Duplicar (POST cria nova com dueDate+1mês) — Sprint 5.0.3.0a-fix */
  onDuplicate?: (row: PayableRow) => void
  /** Excluir (com ConfirmDialog no parent) — Sprint 5.0.3.0a-fix */
  onDelete?: (row: PayableRow) => void
  /** ⭐ lei v3 (30/11) — R94 histórico da conta e R91 agendar repetição (menu da linha: 6 → 8) */
  onHistorico?: (row: PayableRow) => void
  onAgendarRepeticao?: (row: PayableRow) => void
  /** ⭐ lei v3 — a coluna CONTA DE SAÍDA, as faixas coloridas que recolhem e os chips de origem */
  leiV3?: boolean
  selection: RowSelectionState
  onSelectionChange: (s: RowSelectionState) => void
  // Sprint 5.0.3.0c (c2) — Density + column visibility/order
  /** Density level — aplica classe CSS no <table>. Default 'normal'. */
  density?: DensityLevel
  /** IDs das colunas escondidas (passa pra VisibilityState do @tanstack/react-table). */
  hiddenColumns?: string[]
  /** Ordem das colunas (passa pra ColumnOrderState). Default = ordem natural. */
  columnOrder?: string[]
  /** Callback de reorder via drag — Sprint 5.0.3.0d (d1). */
  onColumnOrderChange?: (newOrder: string[]) => void
  /** True desabilita drag (mobile). */
  disableDrag?: boolean
  // Sprint 5.0.3.0c (c3) — Edit Inline
  /** Categorias disponíveis pro combobox de edit. */
  categoryOptions?: CategoryOption[]
  /** API do hook useEditCell — passada pelos cell renderers. */
  editCell?: {
    isEditing: (rowId: string, field: EditableField) => boolean
    isSaving: (rowId: string, field: EditableField) => boolean
    hasError: (rowId: string, field: EditableField) => boolean
    startEdit: (rowId: string, field: EditableField) => void
    save: (
      rowId: string,
      field: EditableField,
      newValue: unknown,
      prevValue: unknown,
    ) => void
    cancel: () => void
  }
}

function formatDate(d: string | null): string {
  if (!d) return '—'
  return new Date(d).toLocaleDateString('pt-BR', { timeZone: 'UTC' })
}

/**
 * ⭐ P3 DA REFERÊNCIA — o selo `⚠ sem banco` na coluna de CATEGORIA.
 *
 * **O pedido do dono:** *"Selo «⚠ sem banco» discreto na coluna de categoria (a família
 * dos R$ 66 mil invisíveis de 17/10)."* A pílula copia o `.semb` do arquivo versionado
 * (9,5px · peso 800 · 2/7px · raio 999 · 6px de margem · nowrap), com o par de token da
 * casa (`--fam-ambar-bg` / `--fam-ambar-ink`) **em vez do hex**, pra ele inverter nos dois
 * temas de graça.
 *
 * ⚠️⚠️ **MEDIÇÃO QUE O DONO PRECISA SABER, e ela está escrita aqui de propósito:**
 * **conta a pagar NASCE SEM `bankAccountId`** — a ponte do estoque (24/08) e o
 * `createContaPendente` gravam `bankAccountId: null`, e o número já foi medido duas vezes
 * neste projeto (*"110 PAYABLE da empresa, ZERO com conta bancária"* em 15/10 · *"115 em
 * aberto, ZERO"* em 06/10). **Logo o selo tende a aparecer em TODA linha em aberto.**
 *
 * ⛔ Implementei a lei como ela está escrita, e **não afrouxei por conta própria** — mas
 * fica dito: móvel fixo em 100% das linhas deixa de ser sinal. Se ele quiser que o selo
 * marque só a EXCEÇÃO, a decisão é dele (a referência mostra 2 de 13 na amostra, o que
 * sugere que o autor esperava exceção).
 */
function SeloSemBanco({ row }: { row: PayableRow }) {
  if (row.bankAccount) return null
  return (
    <span
      className="ml-1.5 whitespace-nowrap rounded-full px-[7px] py-[2px] text-[9.5px] font-extrabold"
      style={{ background: 'var(--fam-ambar-bg)', color: 'var(--fam-ambar-ink)' }}
      title="esta conta não diz de qual banco ela sai — o pagamento dela não aparece em nenhum saldo"
      data-testid="selo-sem-banco"
    >
      ⚠ sem banco
    </span>
  )
}

function favorecidoLabel(row: PayableRow): string {
  return (
    row.supplier?.nomeFantasia ??
    row.supplier?.razaoSocial ??
    row.employee?.nome ??
    '—'
  )
}

function statusBadge(s: PayableVisualStatus) {
  const c = PAYABLE_STATUS_COLOR[s]
  return (
    <Badge
      variant="outline"
      className={`text-[10px] uppercase tracking-wide border-0 ${c.badgeBg} ${c.badgeText}`}
    >
      {payableStatusLabel(s)}
    </Badge>
  )
}

export function PayableTable({
  rows,
  onRowClick,
  onEfetivar,
  onEdit,
  onMarkPaid,
  onMarkUnpaid,
  onDuplicate,
  onDelete,
  selection,
  onSelectionChange,
  density = 'normal',
  hiddenColumns = [],
  columnOrder = [],
  categoryOptions = [],
  editCell,
  onColumnOrderChange,
  disableDrag = false,
  totaisPorEstado,
  selecaoDoFiltro,
  onHistorico,
  onAgendarRepeticao,
  leiV3 = false,
}: Props) {
  const [sorting, setSorting] = useState<SortingState>([
    { id: 'dueDate', desc: false },
  ])
  /** ⭐ lei v3 — as faixas recolhidas (R95: colapsar grupos) */
  const [recolhidas, setRecolhidas] = useState<Set<string>>(new Set())

  // Sprint 5.0.3.0c (c2) — Visibility state derivado de hiddenColumns
  const columnVisibility: VisibilityState = Object.fromEntries(
    hiddenColumns.map((id) => [id, false]),
  )

  const columns: ColumnDef<PayableRow>[] = [
    {
      id: 'select',
      /**
       * ⛔⛔⛔ **"SELECIONAR TODAS" ALCANÇA O FILTRO INTEIRO — era `toggleAllPageRowsSelected`
       * (23/10).** Com 81 contas em 2 páginas (limit 50), este checkbox marcava **50** e
       * **não existia caminho nenhum** que alcançasse as 81: pra chegar lá o dono tinha que
       * trocar de página e marcar de novo. ⚠️ As AÇÕES sempre agiram sobre a seleção inteira
       * (`selectedIds` é um `Record` que sobrevive à paginação, e o `/bulk` recebe os ids
       * explícitos) — **o gargalo era o GESTO**, nunca a gravação.
       *
       * ⚠️ `undefined` mantém o comportamento de página pros outros chamadores: a tabela não
       * decide sozinha que existe um filtro inteiro pra alcançar.
       */
      header: ({ table }) =>
        selecaoDoFiltro ? (
          <Checkbox
            checked={
              selecaoDoFiltro.estado === 'TODAS'
                ? true
                : selecaoDoFiltro.estado === 'PARCIAL'
                  ? 'indeterminate'
                  : false
            }
            disabled={selecaoDoFiltro.estado === 'CARREGANDO'}
            onCheckedChange={(v) =>
              v ? selecaoDoFiltro.marcarTodas() : selecaoDoFiltro.limpar()
            }
            aria-label="Selecionar todas as contas do filtro"
            data-testid="select-todas-do-filtro"
          />
        ) : (
          <Checkbox
            checked={table.getIsAllPageRowsSelected()}
            onCheckedChange={(v) => table.toggleAllPageRowsSelected(!!v)}
            aria-label="Selecionar todas"
          />
        ),
      cell: ({ row }) => (
        <Checkbox
          checked={row.getIsSelected()}
          onCheckedChange={(v) => row.toggleSelected(!!v)}
          onClick={(e) => e.stopPropagation()}
          aria-label="Selecionar linha"
        />
      ),
      enableSorting: false,
      size: 40,
    },
    {
      id: 'status',
      header: 'Status',
      accessorFn: (row) =>
        payableVisualStatus({
          status: row.status,
          dueDate: row.dueDate,
          paymentDate: row.paymentDate,
        }),
      cell: ({ getValue }) => statusBadge(getValue() as PayableVisualStatus),
    },
    {
      id: 'dueDate',
      header: 'Vencimento',
      accessorKey: 'dueDate',
      cell: ({ row }) => {
        const r = row.original
        if (editCell) {
          return (
            <EditableCell
              type="date"
              value={r.dueDate ?? ''}
              isEditing={editCell.isEditing(r.id, 'dueDate')}
              isSaving={editCell.isSaving(r.id, 'dueDate')}
              hasError={editCell.hasError(r.id, 'dueDate')}
              onStartEdit={() => editCell.startEdit(r.id, 'dueDate')}
              onSave={(v) =>
                editCell.save(r.id, 'dueDate', v, r.dueDate)
              }
              onCancel={editCell.cancel}
              aria={`Editar vencimento de ${favorecidoLabel(r)}`}
            />
          )
        }
        /**
         * ⭐⭐ O PRAZO VIROU TEXTO DA DATA (13/09) — decisão do dono.
         *
         * *"'Vence em 2 dias' é informação da COLUNA de vencimento (pode ficar como texto
         * pequeno na data, ex. '14/09 · em 2d'), nunca um status/filtro/stat próprio."*
         * ⛔ A informação não se perdeu — ela saiu de onde mentia (um 4º status que era
         * subconjunto de "a pagar") e foi pra onde pertence.
         */
        const prazo = textoDoPrazo(r.dueDate)
        return (
          <span className="text-xs tabular-nums">
            {formatDate(r.dueDate)}
            {prazo && (
              <span className="ml-1 text-[10px] font-normal text-muted-foreground">· {prazo}</span>
            )}
          </span>
        )
      },
    },
    {
      id: 'paymentDate',
      header: 'Pagamento',
      accessorKey: 'paymentDate',
      cell: ({ row }) => (
        <span className="text-xs tabular-nums text-muted-foreground">
          {formatDate(row.original.paymentDate)}
        </span>
      ),
    },
    {
      id: 'favorecido',
      header: 'Favorecido',
      accessorFn: (row) => favorecidoLabel(row),
      cell: ({ getValue }) => (
        <span className="max-w-[200px] truncate inline-block">
          {getValue() as string}
        </span>
      ),
    },
    {
      id: 'description',
      header: 'Descrição',
      accessorKey: 'description',
      cell: ({ row }) => {
        const r = row.original
        if (editCell) {
          return (
            <span className="max-w-[250px] truncate inline-block text-muted-foreground">
              <EditableCell
                type="text"
                value={r.description}
                isEditing={editCell.isEditing(r.id, 'description')}
                isSaving={editCell.isSaving(r.id, 'description')}
                hasError={editCell.hasError(r.id, 'description')}
                onStartEdit={() => editCell.startEdit(r.id, 'description')}
                onSave={(v) =>
                  editCell.save(r.id, 'description', v, r.description)
                }
                onCancel={editCell.cancel}
                aria={`Editar descrição de ${favorecidoLabel(r)}`}
              />
              {r.notaOrigem && <LinkNotaOrigem nota={r.notaOrigem} />}
              {leiV3 && <ChipDeOrigem row={r} />}
            </span>
          )
        }
        return (
          <span className="max-w-[280px] inline-flex items-center text-muted-foreground">
            <span className="truncate">{r.description}</span>
            {r.notaOrigem && <LinkNotaOrigem nota={r.notaOrigem} />}
            {leiV3 && <ChipDeOrigem row={r} />}
          </span>
        )
      },
    },
    {
      id: 'category',
      header: 'Categoria',
      accessorFn: (row) => row.category?.name ?? '',
      cell: ({ row }) => {
        const r = row.original
        if (editCell) {
          return (
            <span className="inline-flex items-center">
              <CategoryComboboxCell
                currentId={r.category?.id ?? null}
                currentName={r.category?.name ?? null}
                isEditing={editCell.isEditing(r.id, 'categoryId')}
                isSaving={editCell.isSaving(r.id, 'categoryId')}
                hasError={editCell.hasError(r.id, 'categoryId')}
                options={categoryOptions}
                onStartEdit={() => editCell.startEdit(r.id, 'categoryId')}
                onSave={(v) =>
                  editCell.save(r.id, 'categoryId', v, r.category?.id ?? null)
                }
                onCancel={editCell.cancel}
              />
              <SeloSemBanco row={r} />
            </span>
          )
        }
        return (
          <span className="inline-flex items-center">
            {r.category ? (
              <span className="flex items-center gap-1.5 text-xs">
                <span
                  className="inline-block h-1.5 w-1.5 rounded-full"
                  style={{ backgroundColor: r.category.color }}
                />
                {r.category.name}
              </span>
            ) : (
              <span className="text-muted-foreground">—</span>
            )}
            <SeloSemBanco row={r} />
          </span>
        )
      },
    },
    ...(leiV3 ? [{
      id: 'contaSaida',
      header: 'Conta de saída',
      accessorFn: (row: PayableRow) => row.bankAccount?.name ?? '',
      cell: ({ row }: { row: { original: PayableRow } }) => {
        const r = row.original
        if (r.bankAccount) return <span className="whitespace-nowrap text-[12px] text-muted-foreground" data-conta-saida>{r.bankAccount.name}</span>
        return r.paymentDate
          ? <span className="whitespace-nowrap rounded-full px-[9px] py-[3px] text-[10.5px] font-extrabold" style={{ background: 'var(--fam-ambar-bg)', color: 'var(--fam-ambar-ink)' }} data-conta-saida="sem-banco">⚠ sem banco</span>
          : <span className="whitespace-nowrap text-[12px] text-muted-foreground/70" data-conta-saida="a-declarar">a declarar</span>
      },
    } as ColumnDef<PayableRow>] : []),
    {
      id: 'amount',
      header: () => <span className="block text-right">Valor</span>,
      accessorKey: 'amount',
      cell: ({ row }) => {
        const r = row.original
        // Sprint Cor-Valor-Status (07/06/2026): cor do valor segue o mesmo
        // status visual da palavra (paid=verde, overdue=vermelho, warn=âmbar,
        // pending=neutro). Antes era hardcoded vermelho em todos os estados.
        const visualForAmount = payableVisualStatus({
          status: r.status,
          dueDate: r.dueDate,
          paymentDate: r.paymentDate,
        })
        const amountColor = PAYABLE_STATUS_COLOR[visualForAmount].amountText
        if (editCell) {
          return (
            <span className={`block text-right tabular-nums font-medium ${amountColor}`}>
              − R${' '}
              <EditableCell
                type="number"
                value={String(r.amount)}
                isEditing={editCell.isEditing(r.id, 'amount')}
                isSaving={editCell.isSaving(r.id, 'amount')}
                hasError={editCell.hasError(r.id, 'amount')}
                onStartEdit={() => editCell.startEdit(r.id, 'amount')}
                onSave={(v) =>
                  editCell.save(r.id, 'amount', v, r.amount)
                }
                onCancel={editCell.cancel}
                aria={`Editar valor de ${favorecidoLabel(r)}`}
              />
            </span>
          )
        }
        return (
          <span className={`block text-right tabular-nums font-medium ${amountColor}`}>
            − {formatBRL(r.amount)}
          </span>
        )
      },
    },
    {
      id: 'actions',
      header: '',
      enableSorting: false,
      size: 40,
      cell: ({ row }) => {
        const visual = payableVisualStatus({
          status: row.original.status,
          dueDate: row.original.dueDate,
          paymentDate: row.original.paymentDate,
        })
        const isPaid = visual === 'paid'
        /**
         * ⭐⭐⭐ "PROCURAR NO EXTRATO" À VISTA (13/09/2026) — o dono: *"nenhuma linha tem
         * à vista (a porta de 10/09 existe mas não aparece aqui)"*.
         *
         * Ele estava certo: o deep-link nasceu em 10/09 **dentro do menu ⋮**, que é o
         * mesmo que não existir — a 7ª volta da "porta sem maçaneta", e a lição de 30/08
         * (*"ação escondida sem afordância não existe, principalmente no celular"*).
         *
         * ⭐ Aparece em **VENCIDA** e em **PAGA** — e toda paga desta tela é
         * *paga-sem-vínculo* por construção (a conciliada sai daqui pela decisão de
         * 28/05). ⛔ Não aparece em A PAGAR: conta que ainda não venceu não tem pagamento
         * pra procurar, e oferecer ali treinaria o dono a ignorar o botão.
         * ⚠️ É o MESMO deep-link do item do menu — o card mora num lugar só.
         */
        const procurarNoExtrato = visual === 'overdue' || isPaid
        return (
          <div onClick={(e) => e.stopPropagation()} className="flex items-center justify-end gap-0.5">
            {procurarNoExtrato && (
              <Button asChild variant="ghost" size="icon" className="h-7 w-7 text-[#534AB7] hover:bg-violet-50"
                title="Procurar no extrato" data-testid={`row-procurar-extrato-${row.original.id}`}>
                <a href={`/conciliacao?conta=${row.original.id}`} aria-label={`Procurar no extrato: ${favorecidoLabel(row.original)}`}>
                  <Search className="h-3.5 w-3.5" />
                </a>
              </Button>
            )}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7"
                  aria-label="Ações da conta"
                  aria-haspopup="menu"
                  data-testid={`row-actions-${row.original.id}`}
                >
                  <MoreHorizontal className="h-3.5 w-3.5" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                {onEdit && (
                  <DropdownMenuItem
                    onSelect={() => onEdit(row.original)}
                    data-testid="row-action-edit"
                  >
                    <Pencil className="mr-2 h-3.5 w-3.5" />
                    Editar
                  </DropdownMenuItem>
                )}
                {!isPaid && onMarkPaid && (
                  <DropdownMenuItem
                    onSelect={() => onMarkPaid(row.original)}
                    data-testid="row-action-mark-paid"
                  >
                    <Check className="mr-2 h-3.5 w-3.5 text-emerald-600" />
                    Marcar como paga
                  </DropdownMenuItem>
                )}
                {/* ⭐⭐ A PORTA DOS DOIS LADOS (10/09/2026): da CONTA pro mesmo card do
                    Find & Match, com as linhas candidatas do fornecedor dela.
                    ⛔ Deep-link, não um segundo painel — o card mora num lugar só.
                    ⚠️ "Marcar como paga" continua ali: procurar no extrato é a saída
                    HONESTA (o vínculo prova o pagamento), marcar na mão é a saída
                    rápida, e sumir com ela deixaria o dono sem caminho quando o
                    dinheiro saiu do cofre — que não tem extrato por natureza. */}
                {/* ⚠️ segue no menu também, e agora pra TODA linha: o botão à vista cobre
                    vencida e paga, e o menu continua sendo a saída pra quem está numa
                    conta a vencer e quer procurar assim mesmo. Mesma URL. */}
                {(
                  <DropdownMenuItem asChild data-testid="row-action-procurar-extrato">
                    <a href={`/conciliacao?conta=${row.original.id}`}>
                      <Search className="mr-2 h-3.5 w-3.5 text-[#534AB7]" />
                      Procurar no extrato…
                    </a>
                  </DropdownMenuItem>
                )}
                {isPaid && onMarkUnpaid && (
                  <DropdownMenuItem
                    onSelect={() => onMarkUnpaid(row.original)}
                    data-testid="row-action-mark-unpaid"
                  >
                    <RotateCcw className="mr-2 h-3.5 w-3.5 text-amber-600" />
                    Marcar como não paga
                  </DropdownMenuItem>
                )}
                {!isPaid && onEfetivar && (
                  <DropdownMenuItem
                    onSelect={() => onEfetivar(row.original)}
                    data-testid="row-action-efetivar"
                  >
                    <Banknote className="mr-2 h-3.5 w-3.5 text-sky-600" />
                    Efetivar com banco…
                  </DropdownMenuItem>
                )}
                {onHistorico && (
                  <DropdownMenuItem onSelect={() => onHistorico(row.original)} data-testid="row-action-historico">
                    <History className="mr-2 h-3.5 w-3.5" />
                    Histórico da conta
                  </DropdownMenuItem>
                )}
                {onAgendarRepeticao && !row.original.recurringScheduleId && (
                  <DropdownMenuItem onSelect={() => onAgendarRepeticao(row.original)} data-testid="row-action-agendar">
                    <Repeat className="mr-2 h-3.5 w-3.5" />
                    Agendar repetição
                  </DropdownMenuItem>
                )}
                {onDuplicate && (
                  <DropdownMenuItem
                    onSelect={() => onDuplicate(row.original)}
                    data-testid="row-action-duplicate"
                  >
                    <Copy className="mr-2 h-3.5 w-3.5" />
                    Duplicar
                  </DropdownMenuItem>
                )}
                {onDelete && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      onSelect={() => onDelete(row.original)}
                      className="text-red-600 focus:text-red-700 focus:bg-red-50 dark:focus:bg-red-950/30"
                      data-testid="row-action-delete"
                    >
                      <Trash2 className="mr-2 h-3.5 w-3.5" />
                      Excluir
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        )
      },
    },
  ]

  const table = useReactTable({
    data: rows,
    columns,
    state: {
      sorting,
      rowSelection: selection,
      columnVisibility,
      // Só passa columnOrder se foi customizada — senão deixa ordem natural
      ...(columnOrder.length > 0
        ? { columnOrder: columnOrder as ColumnOrderState }
        : {}),
    },
    onSortingChange: setSorting,
    onRowSelectionChange: (updater) => {
      const next =
        typeof updater === 'function' ? updater(selection) : updater
      onSelectionChange(next)
    },
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getRowId: (row) => row.id,
    enableRowSelection: true,
  })

  /**
   * ⭐⭐ AS SEÇÕES — montadas sobre as linhas **na ordem em que a tabela as desenha**.
   *
   * ⛔ Elas vivem AQUI e não no pai porque quem conhece a ordenação aplicada é este
   * componente: o pai teria que adivinhar a ordem, e um cabeçalho de faixa no lugar errado
   * é pior que nenhum. ⚠️ `ordenadoPorVencimento` é o que libera o agrupamento — fora da
   * ordem de data as faixas se intercalam e o subtotal da seção viraria parcial (o porquê
   * está escrito no dono da régua).
   */
  const linhasOrdenadas = table.getRowModel().rows
  const secoes: SecaoDaTabela[] | null = useMemo(
    () =>
      totaisPorEstado
        ? secoesDasLinhas(
            linhasOrdenadas.map((r) => r.original),
            totaisPorEstado,
            { porVencimento: ordenadoPorVencimento(sorting) },
          )
        : null,
    [linhasOrdenadas, totaisPorEstado, sorting],
  )
  /** ⭐ indexado pelo id da 1ª linha da seção — nunca por posição */
  const secaoQueComecaAqui = useMemo(() => {
    const m = new Map<string, SecaoDaTabela>()
    for (const s of secoes ?? []) if (s.ids[0]) m.set(s.ids[0], s)
    return m
  }, [secoes])
  /**
   * ⚠️ o `colSpan` do cabeçalho de seção é DERIVADO das colunas visíveis — número cravado
   * quebraria no dia em que o dono esconder uma coluna (e a lista tem esse gesto desde
   * 5.0.3.0c). O `-1` tira a célula da tarja, que tem `<td>` próprio.
   */
  const colunasVisiveis = table.getVisibleLeafColumns().length
  /** ⭐ lei v3 — as linhas das faixas recolhidas não desenham (o cabeçalho com o total fica) */
  const escondidas = useMemo(() => {
    const out = new Set<string>()
    for (const sc of secoes ?? []) if (recolhidas.has(sc.escopo)) for (const id of sc.ids) out.add(id)
    return out
  }, [secoes, recolhidas])

  // Sprint 5.0.3.0d (d1) — Setup do drag column reorder
  const FIXED_COLUMNS = ['select', 'status', 'amount', 'actions']
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  )

  const draggableHeaders = useMemo(() => {
    if (disableDrag || !onColumnOrderChange) return []
    return table
      .getHeaderGroups()[0]
      ?.headers.filter((h) => !FIXED_COLUMNS.includes(h.column.id))
      .map((h) => h.column.id) ?? []
  }, [table, disableDrag, onColumnOrderChange])

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event
    if (!over || active.id === over.id || !onColumnOrderChange) return

    const allIds = table.getHeaderGroups()[0]?.headers.map((h) => h.column.id) ?? []
    const oldIdx = allIds.indexOf(active.id as string)
    const newIdx = allIds.indexOf(over.id as string)
    if (oldIdx < 0 || newIdx < 0) return

    // Não permite mover FIXED columns
    if (FIXED_COLUMNS.includes(active.id as string)) return
    if (FIXED_COLUMNS.includes(over.id as string)) return

    const newOrder = arrayMove(allIds, oldIdx, newIdx)
    onColumnOrderChange(newOrder)
  }

  return (
    <div className="rounded-md border overflow-hidden bg-card">
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={handleDragEnd}
      >
        <table
          className={`w-full text-sm density-${density}`}
          data-testid="payable-table"
          data-density={density}
        >
          <thead>
            {table.getHeaderGroups().map((group) => (
              <SortableContext
                key={group.id}
                items={draggableHeaders}
                strategy={horizontalListSortingStrategy}
              >
                <tr className="border-b bg-muted/30">
                  <th className="w-1" aria-hidden="true" />
                  {group.headers.map((h) =>
                    FIXED_COLUMNS.includes(h.column.id) || disableDrag ? (
                      <FixedHeaderCell key={h.id} header={h} />
                    ) : (
                      <DraggableHeaderCell key={h.id} header={h} />
                    ),
                  )}
                </tr>
              </SortableContext>
            ))}
          </thead>
        <tbody>
          {table.getRowModel().rows.map((row, i) => {
            const visual = payableVisualStatus({
              status: row.original.status,
              dueDate: row.original.dueDate,
              paymentDate: row.original.paymentDate,
            })
            const stripeColor = PAYABLE_STATUS_COLOR[visual].stripe
            /**
             * ⭐⭐ A LINHA-CABEÇALHO DA FAIXA, injetada ANTES da 1ª linha de cada seção.
             *
             * ⚠️ Casada pelo **id da 1ª linha** da seção, não por índice: o índice muda com
             * ordenação, paginação e coluna escondida, e aí o cabeçalho apareceria no meio
             * da faixa anterior.
             */
            const secao = secaoQueComecaAqui.get(row.original.id)
            return (
              <Fragment key={row.id}>
                {secao && (
                  <tr
                    className={leiV3 ? 'border-y' : 'border-y bg-muted/50'}
                    style={leiV3 ? { background: FAIXA_DO_GRUPO[secao.escopo as keyof typeof FAIXA_DO_GRUPO]?.fundo } : undefined}
                    data-testid={`secao-${secao.escopo}`}
                    data-faixa-colorida={leiV3 ? secao.escopo : undefined}
                  >
                    <td className="w-1 p-0" aria-hidden="true" />
                    <td colSpan={colunasVisiveis} className="px-3 py-1.5">
                      <div className="flex items-center gap-2.5">
                        {/**
                          * ⭐ O CHECKBOX DA SEÇÃO — marca/desmarca as linhas DESTA faixa que
                          * estão carregadas. ⚠️ É o que ele pode fazer; a parcialidade é
                          * DITA ao lado quando a página corta a faixa.
                          */}
                        <Checkbox
                          checked={secao.ids.every((id) => selection[id])}
                          onCheckedChange={(v) => {
                            const marcar = !!v
                            const prox = { ...selection }
                            for (const id of secao.ids) {
                              if (marcar) prox[id] = true
                              else delete prox[id]
                            }
                            onSelectionChange(prox)
                          }}
                          aria-label={`Selecionar a faixa ${secao.rotulo}`}
                          onClick={(e) => e.stopPropagation()}
                        />
                        <span className="text-[11px] font-semibold uppercase tracking-wide"
                          style={leiV3 ? { color: FAIXA_DO_GRUPO[secao.escopo as keyof typeof FAIXA_DO_GRUPO]?.titulo, fontWeight: 800 } : undefined}>
                          {secao.rotulo}
                        </span>
                        <span className="text-[11px] text-muted-foreground tabular-nums">
                          {secao.contagem} {secao.contagem === 1 ? 'conta' : 'contas'} ·{' '}
                          {formatBRL(secao.subtotal)}
                          {/* ⛔ truncagem NUNCA silenciosa (a cicatriz do `take: 50`) */}
                          {secao.parcial && (
                            <span className="ml-1 text-amber-700 dark:text-amber-400">
                              · {secao.ids.length} nesta página
                            </span>
                          )}
                        </span>
                        {leiV3 && (
                          <button type="button" className="ml-auto px-2 text-[13px] font-extrabold text-muted-foreground"
                            onClick={(e) => { e.stopPropagation(); setRecolhidas((x) => { const n = new Set(x); if (n.has(secao.escopo)) n.delete(secao.escopo); else n.add(secao.escopo); return n }) }}
                            aria-label={recolhidas.has(secao.escopo) ? `abrir a faixa ${secao.rotulo}` : `recolher a faixa ${secao.rotulo}`}
                            data-recolher={secao.escopo}>{recolhidas.has(secao.escopo) ? '+' : '−'}</button>
                        )}
                      </div>
                    </td>
                  </tr>
                )}
              {!escondidas.has(row.original.id) && <tr
                className={`group border-b last:border-0 hover:bg-muted/30 transition-colors cursor-pointer ${
                  row.getIsSelected() ? 'bg-primary/5' : ''
                } ${i % 2 === 1 ? 'bg-muted/10' : ''}`}
                /**
                 * ⭐⭐ 21/10 — CLICAR NA LINHA SELECIONA.
                 *
                 * ⚠️ E isto **preenche um gesto morto, não rouba um existente**: medido, o
                 * `onRowClick` não tinha UM chamador — a linha era `cursor-pointer` e não
                 * fazia nada. O `onRowClick` segue respeitado pra quem passar um dia; sem
                 * ele, o clique alterna a seleção.
                 *
                 * ⛔ O link **NF ↗**, o checkbox e o menu de ações já param a propagação
                 * (desde a Fase 1, com o motivo escrito lá) — a nota continua abrindo.
                 */
                onClick={() => {
                  if (onRowClick) return onRowClick(row.original)
                  row.toggleSelected(!row.getIsSelected())
                }}
                data-testid={`payable-row-${row.original.id}`}
              >
                {/* Tarja lateral */}
                <td className={`w-1 p-0 ${stripeColor}`} aria-hidden="true" />
                {row.getVisibleCells().map((cell) => (
                  <td key={cell.id} className="px-3 py-2.5 align-middle">
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </td>
                ))}
              </tr>}
              </Fragment>
              )
            })}
          </tbody>
        </table>
      </DndContext>
    </div>
  )
}

// ─── Sprint 5.0.3.0d (d1) — Header cells ───────────────────────────────

interface HeaderCellProps {
  header: Header<PayableRow, unknown>
}

/** Header cell FIXO (não-draggable) — Status/Valor/Ações/Select. */
function FixedHeaderCell({ header }: HeaderCellProps) {
  const canSort = header.column.getCanSort()
  return (
    <th
      className="text-left px-3 py-2 text-xs uppercase tracking-wide font-medium text-muted-foreground"
      style={{ width: header.column.columnDef.size }}
    >
      {canSort ? (
        <button
          type="button"
          onClick={header.column.getToggleSortingHandler()}
          className="inline-flex items-center gap-1 hover:text-foreground transition-colors"
        >
          {flexRender(header.column.columnDef.header, header.getContext())}
          <ArrowUpDown
            className={`h-3 w-3 transition-opacity ${
              header.column.getIsSorted()
                ? 'opacity-100 text-primary'
                : 'opacity-40'
            }`}
          />
        </button>
      ) : (
        flexRender(header.column.columnDef.header, header.getContext())
      )}
    </th>
  )
}

/** Header cell DRAGGABLE — coluna pode ser reordenada via @dnd-kit. */
function DraggableHeaderCell({ header }: HeaderCellProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: header.column.id })

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
    cursor: isDragging ? 'grabbing' : undefined,
    width: header.column.columnDef.size,
    position: 'relative',
  }

  const canSort = header.column.getCanSort()

  return (
    <th
      ref={setNodeRef}
      style={style}
      className="text-left px-3 py-2 text-xs uppercase tracking-wide font-medium text-muted-foreground group/header"
      data-testid={`th-${header.column.id}`}
    >
      <div className="flex items-center gap-1">
        {/* Drag handle aparece no hover do header */}
        <button
          type="button"
          {...attributes}
          {...listeners}
          className="opacity-0 group-hover/header:opacity-100 transition-opacity cursor-grab active:cursor-grabbing -ml-1 p-0.5 text-muted-foreground/60 hover:text-foreground"
          aria-label={`Mover coluna ${header.column.id}`}
          data-testid={`drag-handle-${header.column.id}`}
          tabIndex={0}
        >
          <GripVertical className="h-3 w-3" />
        </button>
        {canSort ? (
          <button
            type="button"
            onClick={header.column.getToggleSortingHandler()}
            className="inline-flex items-center gap-1 hover:text-foreground transition-colors flex-1"
          >
            {flexRender(header.column.columnDef.header, header.getContext())}
            <ArrowUpDown
              className={`h-3 w-3 transition-opacity ${
                header.column.getIsSorted()
                  ? 'opacity-100 text-primary'
                  : 'opacity-40'
              }`}
            />
          </button>
        ) : (
          <span className="flex-1">
            {flexRender(header.column.columnDef.header, header.getContext())}
          </span>
        )}
      </div>
    </th>
  )
}
