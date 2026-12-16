'use client'

// Sprint 4.0.1.a — Contas a Pagar (PAYABLE).
// Sprint 5.0.3.0a — Refator world-class: 4 stats / tabela densa / footer fixo /
// filtros / skeleton / 3 empty states. Componentes extraídos pra
// components/contas-pagar/*.tsx.
//
// Próximas sub-sprints:
//   5.0.3.0b — Saved views + bulk actions + export CSV
//   5.0.3.0c — Command palette (Cmd+K) + edit inline + density toggle + aging
//   5.0.3.0d — Polish: E2E + mobile + a11y

import { ESPERA_DA_BUSCA_MS, gravarNaUrl } from '@/lib/ui/busca-que-nao-pula'
import { useEffect, useState, useCallback, useMemo, useRef, Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import {
  Clock,
} from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import { Header } from '@/components/layout/header'
import { reportClientError } from '@/lib/dev/report-client-error'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { PayableSkeleton } from '@/components/contas-pagar/PayableSkeleton'
import { PayableEmptyState } from '@/components/contas-pagar/PayableEmptyState'
import { mesCorrente, rotuloDoMes } from '@/lib/periodo/mes-corrente'
/**
 * ⚠️⚠️ 26/09 — a frase *"as já conciliadas estão em Movimentações →"* MORREU (decisão do
 * dono: *"legenda de construção; quem precisar de conciliadas acha em Movimentações
 * sozinho"*), e com ela `NOTA_CONCILIADAS`/`hrefMovimentacoes` ficaram **sem chamador** —
 * removidos da lib, porque constante órfã é o que alguém religa por descuido.
 *
 * ⭐ **O que segura a promessa continua de pé:** os RÓTULOS honestos (`Pagas (sem
 * conciliar)`, `Em aberto e pagas sem vínculo`) seguem no dropdown de status. *A ressalva
 * fica; o que saiu foi a legenda permanente.*
 */
import { ROTULO_PAGAS } from '@/lib/contas-pagar/rotulos'
import { ehFaixaLegada, type FaixaLegada } from '@/lib/contas-pagar/faixa-legada'
import type {
  EscopoEmAberto,
  MedidaDoTempo,
} from '@/lib/contas-pagar/rotulo-do-tempo'
import {
  avisoDoTeto,
  type SelecaoDoFiltro,
} from '@/lib/contas-pagar/selecao-do-filtro'
import { FolhaEmLote, HistoricoDaConta } from '@/components/contas-pagar/lei/PecasDaLei'
// ⭐⭐⭐ v2 "A MESA" (16/12, lei docs/cap-referencia-v2.html) — as peças da tela
import { TopoDasContas, CartoesDasContas } from '@/components/contas-pagar/v2/Topo'
import { PainelDasContas } from '@/components/contas-pagar/v2/Painel'
import { VarrerNaMesa } from '@/components/contas-pagar/v2/Varrer'
import { PorFornecedor, OMesQueSeRepete, PonteDoFluxo } from '@/components/contas-pagar/v2/Embaixo'
import { useBaixarCsv } from '@/components/contas-pagar/ExportButton'
import { usePermissoes } from '@/lib/hooks/use-permissoes'
import { useEmpresaOpcional } from '@/lib/contexts/empresa-context'
import { PELE_DO_DIALOGO, BOTAO_DO_DIALOGO } from '@/components/contas-pagar/v2/pele-do-dialogo'
import { diaEmBrasilia } from '@/lib/datas/relogio-de-brasilia'
import { ROTULO_DO_MEIO, type Meio, type ComoVamosPagar } from '@/lib/contas-pagar/meio'
import type { Radar } from '@/lib/contas-pagar/radar'
import type { QuandoVence } from '@/lib/contas-pagar/quando-vence'
import type { LinhaDoFornecedor } from '@/lib/contas-pagar/por-fornecedor'
import type { Varrer } from '@/lib/contas-pagar/regra-do-fornecedor'
import { reguaDoCaixaNaSelecao } from '@/lib/contas-pagar/regua-do-caixa-na-selecao'
import { formatBRL } from '@/lib/format/money'
import {
  EMPTY_FILTERS,
  isFilterActive,
  type PayableFilterState,
} from '@/components/contas-pagar/PayableFilters'
import {
  type PayableRow,
} from '@/components/contas-pagar/PayableTable'
import {
  EfetivarDialog,
  type PayableForEfetivar,
  type BankAccountOption,
} from '@/components/contas-pagar/EfetivarDialog'
import { EditarContaDialog } from '@/components/contas-pagar/EditarContaDialog'
import { MarcarPagaDialog } from '@/components/contas-pagar/MarcarPagaDialog'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { useToast } from '@/components/ui/use-toast'
import { fetchJson } from '@/lib/http/fetch-json'
import { FiltroDaMesa } from '@/components/contas-pagar/lei/FiltroDaMesa'
import { ListaDaLei } from '@/components/contas-pagar/lei/ListaDaLei'
import {
  abaDoEscopo, gruposDaAba, contagemDasAbas, corpoDoDeclarar, lerFechados, paramsDoGrupo, CHAVE_DOS_GRUPOS,
  type Aba, type Grupo, type ColunaDaLei,
} from '@/lib/contas-pagar/lista-da-lei'
import { escopoDaUrl, escopoParaUrl, meioDaUrl, mesDaUrl } from '@/lib/contas-pagar/link-da-tela'
// Sprint 5.0.3.0b — Power features
import { BulkActionsBar } from '@/components/contas-pagar/BulkActionsBar'
import { MarkPaidBulkDialog } from '@/components/contas-pagar/MarkPaidBulkDialog'
// Sprint 5.0.3.0c (c2) — Density + Columns
import { DensityToggle } from '@/components/contas-pagar/DensityToggle'
import {
  ColumnsButton,
  type ColumnDef as ColumnVisibilityDef,
} from '@/components/contas-pagar/ColumnsButton'
import { useTablePreferences } from '@/lib/contas-pagar/use-table-preferences'
// Sprint 5.0.3.0c (c3) — Edit Inline
import {
  useEditCell,
  type EditableField,
} from '@/lib/contas-pagar/use-edit-cell'
import type { CategoryOption } from '@/components/contas-pagar/cells/CategoryComboboxCell'
import { CategoryCombobox } from '@/components/transacoes/category-combobox'
// Sprint 5.0.3.0c (c4) — Aging Dashboard
import {
  periodFromBucket,
  type AgingResult,
  type AgingBucketId,
} from '@/lib/contas-pagar/aging'
// Sprint 5.0.3.0c (c5) — Saved Views CRUD UI
import {
  useSavedViews,
  type CustomSavedView,
} from '@/lib/contas-pagar/use-saved-views'
import { NewViewModal } from '@/components/contas-pagar/NewViewModal'
import { RenameViewDialog } from '@/components/contas-pagar/RenameViewDialog'
import { useSavedView } from '@/lib/contas-pagar/use-saved-view'
import { podarSelecao, temSelecao } from '@/lib/contas-pagar/selecao-na-vista'
import {
  isValidSavedViewId,
  getSavedView,
  type SavedViewId,
  type PayableFilterStateExt,
} from '@/lib/contas-pagar/saved-views'

interface Empresa {
  id: string
  name: string
  tradeName: string | null
}

interface KPIs {
  totalPagas: number
  countPagas: number
  totalPendente: number
  countPendente: number
  /** ⭐ 26/09 — o 4º card, entre A PAGAR e VENCIDAS */
  totalVenceHoje: number
  countVenceHoje: number
  /** ⭐ 26/09 — a divisão honesta das pagas, na linha pequena do cartão */
  countPagasConciliadas: number
  countPagasNoCaixa: number
  countPagasAguardando: number
  totalVencido: number
  countVencido: number
  /**
   * ⚠️ `totalAVencer3d`/`countAVencer3d` MORRERAM aqui em 26/09 — o card deles foi removido
   * em 13/09 e os campos ficaram no tipo, sem ninguém desenhar. **Campo que ninguém usa é
   * o que alguém religa por descuido** (a lição do `?extratoId=` sem chamador, 10/09).
   */
}

interface Paginacao {
  total: number
  /**
   * ⭐⭐ O VALOR do filtro inteiro, ao lado da contagem (23/10, item 1 do dono).
   *
   * ⛔ **Agregado do SERVIDOR, nunca soma da página:** a lista pagina em 50, e somar as
   * carregadas faria o cabeçalho dizer R$ 52 mil num filtro de R$ 97 mil — *o número que o
   * dono usa pra decidir se paga*, errado por construção.
   *
   * ⚠️ `null` = **não medido**, nunca zero (zero afirmaria filtro sem dinheiro).
   */
  totalValor: number | null
  page: number
  limit: number
  totalPages: number
}

const EMPTY_KPIS: KPIs = {
  totalPagas: 0,
  countPagas: 0,
  totalPendente: 0,
  countPendente: 0,
  totalVenceHoje: 0,
  countVenceHoje: 0,
  countPagasConciliadas: 0,
  countPagasNoCaixa: 0,
  countPagasAguardando: 0,
  totalVencido: 0,
  countVencido: 0,
}

/**
 * ⭐ A faixa que veio da URL — **validada pelo dono da pergunta**, nunca castada.
 *
 * ⛔ `as FaixaLegada` deixaria `?faixa=xpto` virar um filtro que o servidor recusa (400) ou,
 * pior, uma lista vazia com cara de *"não tem conta nenhuma"*. Valor desconhecido cai em
 * `undefined` = a lista inteira, que é o default honesto.
 */
function faixaDaUrl(v: string | null): FaixaLegada | undefined {
  return v && ehFaixaLegada(v) ? v : undefined
}

export default function ContasAPagarPage() {
  return (
    <Suspense fallback={<PayableSkeleton />}>
      <ContasAPagarInner />
    </Suspense>
  )
}

function ContasAPagarInner() {
  const searchParams = useSearchParams()

  const [empresas, setEmpresas] = useState<Empresa[]>([])
  const [empresaId, setEmpresaId] = useState<string>(
    searchParams.get('empresaId') ?? '',
  )
  /**
   * ⭐ R203 ⑥ (16/12) — a tela OBEDECE o seletor global de empresa. Ele troca o CONTEXTO sem trocar a URL, e a tela
   * ficava na empresa velha até clicar de novo no menu. Trocou lá, troca aqui (e zera seleção e página, como a
   * troca pela URL já faz). Só reage a MUDANÇA do seletor: a 1ª leitura do contexto é a mesma da URL.
   */
  const seletor = useEmpresaOpcional()
  const ultimaDoSeletor = useRef<string | null>(null)
  useEffect(() => {
    const atual = seletor?.currentEmpresaId ?? null
    if (!atual) return
    const antes = ultimaDoSeletor.current
    ultimaDoSeletor.current = atual
    if (antes === null || antes === atual || atual === empresaId) return
    setEmpresaId(atual)
    setSelection({})
    setPage(1)
    setJaCarregou(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seletor?.currentEmpresaId])

  // Sprint 15 — Listener global window pra capturar QUALQUER erro JS
  // ou unhandledrejection que aconteça enquanto a tela está montada.
  // Isso pega causas que não passam pelo try/catch dos handlers (ex:
  // erro em um useEffect terceirizado, em Radix, em react-table, em
  // qualquer render).
  useEffect(() => {
    function onError(e: ErrorEvent) {
      reportClientError({
        context: 'window.onerror @/contas-a-pagar',
        error: e.error ?? e.message,
        extra: {
          filename: e.filename,
          lineno: e.lineno,
          colno: e.colno,
          type: 'error',
        },
      })
    }
    function onUnhandled(e: PromiseRejectionEvent) {
      reportClientError({
        context: 'window.unhandledrejection @/contas-a-pagar',
        error: e.reason,
        extra: { type: 'unhandledrejection' },
      })
    }
    window.addEventListener('error', onError)
    window.addEventListener('unhandledrejection', onUnhandled)
    return () => {
      window.removeEventListener('error', onError)
      window.removeEventListener('unhandledrejection', onUnhandled)
    }
  }, [])

  // Filtros — hydratam de URL na 1ª carga
  const [filters, setFilters] = useState<PayableFilterState>(() => ({
    q: searchParams.get('q') ?? '',
    dataDe: searchParams.get('dataDe') ?? '',
    dataAte: searchParams.get('dataAte') ?? '',
    status:
      (searchParams.get('status') as PayableFilterState['status']) ?? 'PENDING',
    // ⭐ a faixa do chip sobrevive ao F5 e é compartilhável, como o resto dos filtros.
    // ⚠️ VALIDADA pelo dono da pergunta (`ehFaixaLegada`), nunca castada cega: `?faixa=xpto`
    // tem que cair na lista inteira, não numa tela vazia ("erro disfarçado de vazio").
    faixa: faixaDaUrl(searchParams.get('faixa')),
    vencidasOnly: searchParams.get('vencidasOnly') === 'true',
    // ⭐ (16/12) a aba vem do link (radar, fita, mesa) — SÓ LER, pela lista fechada de `escopoDaUrl`;
    //   fora dela abre em Todas. É o mesmo efeito do clique na aba (`escolherAba`).
    escopo: escopoDaUrl(searchParams.get('escopo')),
    // ⭐ R203 ② — o meio também volta da URL (lista fechada)
    meio: meioDaUrl(searchParams.get('meio')),
  }))
  // Sprint 5.0.3.3 — Sincroniza state local com searchParams.empresaId.
  // Necessário porque WorkspaceSwitcher faz router.replace(?empresaId=X) e
  // o `useState(searchParams.get('empresaId'))` só roda no INIT. Sem este
  // effect, mudanças na URL via switcher não atualizavam o state local —
  // page continuava fetchando dados da empresa antiga ("precisava sair e voltar").
  useEffect(() => {
    const urlEmpresaId = searchParams.get('empresaId') ?? ''
    if (urlEmpresaId && urlEmpresaId !== empresaId) {
      setEmpresaId(urlEmpresaId)
      // Reseta state derivado da empresa (paginação + seleção)
      setSelection({})
      setPage(1)
      setJaCarregou(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams])

  // Busca textual debounce
  const [qDebounced, setQDebounced] = useState(filters.q)
  useEffect(() => {
    // ⭐ R189 ② — a lista filtra ~250 ms depois da ÚLTIMA tecla (nunca a cada letra)
    const id = setTimeout(() => setQDebounced(filters.q), ESPERA_DA_BUSCA_MS)
    return () => clearTimeout(id)
  }, [filters.q])

  const [items, setItems] = useState<PayableRow[]>([])
  const [kpis, setKpis] = useState<KPIs>(EMPTY_KPIS)
  /**
   * ⭐⭐ AS MEDIDAS POR ESTADO — medidas pelo SERVIDOR, com rótulo e tudo (21/10 · 23/10).
   *
   * ⛔ A tela **ecoa**; ela não conta nem datifica nada. Contagem, total e rótulo saem do
   * MESMO `whereDoStatus` dos cartões, no MESMO instante do relógio do servidor —
   * ***um relógio só manda***. Um cliente com a hora torta escreveria a data de uma janela
   * sobre o número de outra.
   */
  const [medidasDoTempo, setMedidasDoTempo] = useState<
    Partial<Record<EscopoEmAberto, MedidaDoTempo>>
  >({})
  /**
   * ⭐ O saldo de caixa de AGORA — a régua da barra da seleção.
   *
   * ⛔ `null` é *"não consegui ler"*, **nunca zero**: falhar em ler o caixa é ausência de
   * MEDIÇÃO, não caixa vazio — e zero faria a barra dizer coral *"pagando fica −R$ X"*,
   * mandando o dono não pagar uma conta que ele pode pagar.
   */
  const [saldoCaixa, setSaldoCaixa] = useState<number | null>(null)
  /**
   * ⭐⭐ O RECORTE DE FLUXO — padrão MÊS CORRENTE (14/09), nunca "desde sempre".
   *
   * ⚠️ Ele vive na URL (`?mes=`) pra sobreviver ao F5 e ser compartilhável, como o resto
   * dos filtros da casa. ⛔ E NÃO é `EMPTY_FILTERS`: limpar os filtros volta pro mês
   * corrente, não pro começo dos tempos — *"limpar período volta pro mês corrente"*.
   */
  const [mes, setMes] = useState(mesDaUrl(searchParams.get('mes')) ?? mesCorrente())
  const [paginacao, setPaginacao] = useState<Paginacao>({
    total: 0,
    // ⚠️ nasce `null`, nunca 0: antes da 1ª leitura o valor é "a apurar", não "zero"
    totalValor: null,
    page: 1,
    limit: 50,
    totalPages: 1,
  })
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  /**
   * ⭐⭐ R189 ② (13/12) — o ESQUELETO é só da PRIMEIRA carga. ⛔ Antes, todo refetch (cada busca, cada chip)
   * trocava a tela INTEIRA — cartões, barra com o campo da busca, lista — pelo esqueleto: o campo desmontava
   * (perdia o foco), a página encolhia e a rolagem voltava pro topo. Depois da 1ª carga a tela FICA e só a lista
   * mostra um "lendo" leve.
   */
  const [jaCarregou, setJaCarregou] = useState(false)
  const [selection, setSelection] = useState<Record<string, boolean>>({})
  /** ⭐ R189 ③ — a seleção está sendo PODADA pela vista nova (a barra de lote some até a poda fechar: nunca age no invisível) */
  const [podando, setPodando] = useState(false)
  /**
   * ⭐⭐⭐ O VALOR DE CADA ID QUE JÁ PASSOU PELA TELA — é isto que faz o total da barra ser
   * **o agregado do servidor por construção**, em vez da soma da página.
   *
   * ⛔⛔ A seleção atravessa páginas de propósito (o lote opera por id, nunca por página).
   * Somar só as linhas CARREGADAS fazia a barra imprimir um total que não fecha com o
   * rótulo ao lado dele — *número de dinheiro em tela sem régua é pior que ausência*. Cada
   * página carregada acumula aqui, e o "selecionar todas" traz `{id, amount}` do servidor:
   * ***a soma local É o agregado***, não uma 2ª conta.
   *
   * ⚠️ Id sem valor é **impossível por construção**: um id só entra na seleção vindo de uma
   * página carregada (que grava aqui) ou do `/ids` (que também grava). Não existe caminho
   * que selecione um id cujo valor a tela não tenha.
   */
  const [valorPorId, setValorPorId] = useState<Record<string, number>>({})
  /**
   * ⭐ O retrato do "selecionar todas" — os ids+valores do FILTRO INTEIRO, medidos pelo
   * servidor. `null` = o dono não usou o gesto nesta volta.
   */
  const [selecaoDoFiltro, setSelecaoDoFiltro] = useState<SelecaoDoFiltro | null>(null)
  const [selecionandoTodas, setSelecionandoTodas] = useState(false)
  const [bankAccounts, setBankAccounts] = useState<BankAccountOption[]>([])
  const [efetivar, setEfetivar] = useState<PayableForEfetivar | null>(null)
  // Sprint 5.0.3.0a-fix — dialogs de row actions
  const [editar, setEditar] = useState<PayableRow | null>(null)
  const [markPaid, setMarkPaid] = useState<PayableRow | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<PayableRow | null>(null)
  // Sprint 5.0.3.0b — bulk action dialogs
  const [bulkMarkPaidOpen, setBulkMarkPaidOpen] = useState(false)
  // ⭐ lei v3 (30/11) — o radar, o histórico da linha, a folha e os gestos novos da barra
  const [radar, setRadar] = useState<Radar | null>(null)
  // ⭐ v1.3 (10/12) — as leituras novas da mesa viva
  const [aging, setAging] = useState<{ quandoVence: QuandoVence; porFornecedor: LinhaDoFornecedor[]; comoVamosPagar: ComoVamosPagar; mes: string } | null>(null)
  // ⭐ R159 — o foco do VARRER: 'nome' (o banner) ou 'meio' (o "definir →" da faixa)
  const [focoDoVarrer, setFocoDoVarrer] = useState<'nome' | 'meio'>('nome')
  const [varrer, setVarrer] = useState<Varrer | null>(null)
  const [varrerAberto, setVarrerAberto] = useState(false)
  /** ⭐ R197 ④ — o dia do radar que está filtrando a mesa (liga/desliga) */
  const [diaAtivo, setDiaAtivo] = useState<string | null>(null)
  const [caixaAtiva, setCaixaAtiva] = useState<string | null>(null)
  const [historico, setHistorico] = useState<PayableRow | null>(null)
  const [folhaAberta, setFolhaAberta] = useState(false)
  const [barraV3, setBarraV3] = useState<'conta' | 'categoria' | null>(null)
  const [escolhaV3, setEscolhaV3] = useState('')
  // ⭐⭐ lei v5 (R96–R98) — a mesa da tabela e a lista dos 4 grupos-placar
  const [versao, setVersao] = useState(0)
  const [coluna, setColuna] = useState<{ c: ColunaDaLei; dir: 'asc' | 'desc' } | null>(null)
  const [linhaAberta, setLinhaAberta] = useState<string | null>(null)
  /** ⭐ R203 ⑦ — quem só pode ver não enxerga botão de escrita (a trava de verdade segue no servidor) */
  const { pode } = usePermissoes(empresaId || null)
  const escreve = pode('transaction.update')
  /** ⭐ R203 ③ — o teclado da mesa: J K anda · ↵ paga · X marca · / busca */
  const [focoId, setFocoId] = useState<string | null>(null)
  const refBusca = useRef<HTMLInputElement | null>(null)
  const teclado = useRef<{ foco: string | null; escreve: boolean }>({ foco: null, escreve: true })
  teclado.current = { foco: focoId, escreve }
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const alvo = e.target as HTMLElement | null
      if (alvo && (alvo.closest('input, textarea, select, [contenteditable="true"], [role="dialog"], [role="menu"], [role="listbox"]'))) return
      const k = e.key
      if (k === '/') { e.preventDefault(); refBusca.current?.focus(); return }
      const linhas = Array.from(document.querySelectorAll<HTMLElement>('[data-tela="contas-a-pagar"] [data-linha-da-lei]'))
      const ids = linhas.map((el) => el.dataset.linhaDaLei!).filter(Boolean)
      if (!ids.length) return
      const atual = teclado.current.foco
      const i = atual ? ids.indexOf(atual) : -1
      if (k === 'j' || k === 'J' || k === 'k' || k === 'K') {
        e.preventDefault()
        const prox = k.toLowerCase() === 'j' ? Math.min(ids.length - 1, i + 1) : Math.max(0, i < 0 ? 0 : i - 1)
        setFocoId(ids[prox]!)
        linhas[prox]?.scrollIntoView({ block: 'nearest' })
        return
      }
      if (!atual || i < 0) return
      if (k === 'x' || k === 'X') { e.preventDefault(); setSelection((s) => { const n = { ...s }; if (n[atual]) delete n[atual]; else n[atual] = true; return n }); return }
      if (k === 'Enter' && teclado.current.escreve) {
        const row = linhasVistas.current.get(atual)
        if (row && !row.paymentDate) { e.preventDefault(); setMarkPaid(row) }
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])
  // ⭐ R161 ⑭ — `?conta=<id>` ("abrir a existente →" / "criar e ir pra mesa"): lido UMA vez, antes de o
  // effect da URL reescrevê-la; abre ESSA linha e rola até ela. Não veio no lote → a busca pelo id a traz.
  const contaDoLink = useRef<string | null>(searchParams.get('conta'))
  useEffect(() => {
    const id = contaDoLink.current
    if (!id) return
    contaDoLink.current = null
    setLinhaAberta(id)
    let n = 0
    const t = setInterval(() => {
      const el = document.querySelector(`[data-linha-da-lei="${id}"]`)
      if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); clearInterval(t); return }
      n++
      if (n === 12) setFilters((f) => ({ ...f, q: id, status: 'TODOS' }))
      if (n > 48) clearInterval(t)
    }, 250)
    return () => clearInterval(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const [fechados, setFechados] = useState<Set<Grupo>>(() => new Set())
  const [totaisDosGrupos, setTotaisDosGrupos] = useState<Partial<Record<Grupo, { n: number; v: number }>>>({})
  const linhasVistas = useRef(new Map<string, PayableRow>())
  // ⭐ R97 — os grupos LEMBRAM aberto/fechado (por navegador; sem storage, todos abertos)
  useEffect(() => {
    let f = new Set<Grupo>()
    try { f = lerFechados(window.localStorage.getItem(CHAVE_DOS_GRUPOS)) } catch { /* sem storage: todos abertos */ }
    // ⭐ (16/12) o link que pede uma aba abre o grupo dela, como o clique (sem gravar a preferência)
    const doLink = escopoDaUrl(searchParams.get('escopo'))
    if (doLink) f.delete(doLink)
    setFechados(f)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const gravarFechados = useCallback((n: Set<Grupo>) => {
    setFechados(n)
    try { window.localStorage.setItem(CHAVE_DOS_GRUPOS, JSON.stringify([...n])) } catch { /* sem storage */ }
  }, [])
  // ⭐ o radar e o "dar nome" releem junto com a lista (pagou, lançou a folha, ligou repetição → o número muda)
  useEffect(() => {
    if (!empresaId) return
    let vivo = true
    void fetchJson<Radar>(`/api/empresas/${empresaId}/contas-pagar/radar`).then((r) => { if (vivo && r.ok && r.data) setRadar(r.data) })
    // ⭐ R154 — QUANDO VENCE + POR FORNECEDOR (a rota aging deixou de ser órfã) · R157 — o total do VARRER (o banner)
    void fetchJson<{ quandoVence: QuandoVence; porFornecedor: LinhaDoFornecedor[]; comoVamosPagar: ComoVamosPagar; mes: string }>(`/api/empresas/${empresaId}/contas-pagar/aging?mes=${mes}`).then((r) => { if (vivo && r.ok && r.data) setAging(r.data) })
    void fetchJson<Varrer>(`/api/empresas/${empresaId}/contas-pagar/varrer`).then((r) => { if (vivo && r.ok && r.data) setVarrer(r.data) })
    return () => { vivo = false }
    // ⭐ R203 ④ — o mês do topo governa o que é FLUXO (por fornecedor · pagas no caixa); o aberto não recorta
  }, [empresaId, items, versao, mes])
  // ⛔ R197 ④ (v2, 16/12) — o PainelDoDia MORREU: era uma 2ª lista das mesmas contas. O clique no dia FILTRA a mesa.
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false)
  const { toast } = useToast()

  // Sprint 5.0.3.0c (c2) — Table preferences (density + columns)
  const ALWAYS_VISIBLE_COLS = ['status', 'amount', 'actions']
  const ALL_COLUMNS: ColumnVisibilityDef[] = [
    { id: 'status', name: 'Status', alwaysVisible: true },
    { id: 'dueDate', name: 'Vencimento' },
    { id: 'paymentDate', name: 'Pagamento' },
    { id: 'favorecido', name: 'Favorecido' },
    { id: 'description', name: 'Descrição' },
    { id: 'category', name: 'Categoria' },
    { id: 'amount', name: 'Valor', alwaysVisible: true },
    { id: 'actions', name: 'Ações', alwaysVisible: true },
  ]
  const tablePrefs = useTablePreferences({
    storageKey: 'caixaos:contas-pagar:prefs',
    alwaysVisible: ALWAYS_VISIBLE_COLS,
    defaultColumnOrder: ALL_COLUMNS.map((c) => c.id),
  })

  // Sprint 5.0.3.0c (c3) — Edit Inline state
  const [categoryOptions, setCategoryOptions] = useState<CategoryOption[]>([])
  const [cellErrors, setCellErrors] = useState<
    Record<string, Set<EditableField>>
  >({})

  const editCellApi = useEditCell({
    empresaId,
    onOptimisticUpdate: (rowId, field, value) => {
      setItems((prev) =>
        prev.map((r) => {
          if (r.id !== rowId) return r
          if (field === 'description') return { ...r, description: value as string }
          if (field === 'amount') return { ...r, amount: value as number }
          if (field === 'dueDate') {
            const iso = (value as Date).toISOString()
            return { ...r, dueDate: iso }
          }
          if (field === 'categoryId') {
            const newCatId = value as string | null
            if (newCatId === null) return { ...r, category: null }
            // Se sentinel __create__, ainda não sabemos o id real — server retorna
            if (newCatId.startsWith('__create__:')) {
              const name = newCatId.replace('__create__:', '')
              return {
                ...r,
                category: { id: 'pending', name, color: '#999999' },
              }
            }
            const opt = categoryOptions.find((o) => o.id === newCatId)
            return {
              ...r,
              category: opt
                ? { id: opt.id, name: opt.name, color: '#888888' }
                : r.category,
            }
          }
          return r
        }),
      )
      // Limpa erro previo
      setCellErrors((prev) => {
        const next = { ...prev }
        if (next[rowId]) {
          const set = new Set(next[rowId])
          set.delete(field)
          if (set.size === 0) delete next[rowId]
          else next[rowId] = set
        }
        return next
      })
    },
    onRevert: (rowId, field, prevValue) => {
      setItems((prev) =>
        prev.map((r) => {
          if (r.id !== rowId) return r
          if (field === 'description')
            return { ...r, description: prevValue as string }
          if (field === 'amount') return { ...r, amount: prevValue as number }
          if (field === 'dueDate') return { ...r, dueDate: prevValue as string }
          if (field === 'categoryId') {
            // Não temos snapshot completo de category aqui — recarrega
            recarregar()
            return r
          }
          return r
        }),
      )
      // Marca erro
      setCellErrors((prev) => {
        const next = { ...prev }
        const set = new Set(next[rowId] ?? [])
        set.add(field)
        next[rowId] = set
        return next
      })
    },
    onError: (message) => {
      toast({ variant: 'destructive', title: 'Erro ao salvar', description: message })
    },
  })

  // Sprint contas-pagar/no-scroll-jump (07/06/2026) — Updates OTIMISTAS pras
  // ações de linha. Evita refetch+remount da lista que joga scroll pro topo.
  //
  // updateRowOptimistic: muda só os campos da row no estado (paga/desmarcar)
  // removeRowsOptimistic: remove rows do array sem refetch (excluir/bulk)
  //
  // Padrão idêntico ao da aba 💸 Retiradas (Sprint Retirada-Despesa-PF) e do
  // FindAndMatchPanel da Conciliação.
  const updateRowOptimistic = useCallback(
    (rowId: string, partial: Partial<PayableRow>) => {
      setItems((prev) => prev.map((r) => (r.id === rowId ? { ...r, ...partial } : r)))
      setVersao((v) => v + 1)
    },
    [],
  )
  const removeRowsOptimistic = useCallback((rowIds: string[]) => {
    const idSet = new Set(rowIds)
    setItems((prev) => prev.filter((r) => !idSet.has(r.id)))
    setVersao((v) => v + 1)
    // Limpa seleção se estavam selecionadas
    setSelection((prev) => {
      const next = { ...prev }
      for (const id of rowIds) delete next[id]
      return next
    })
  }, [])

  // Carrega categorias da empresa pro combobox
  useEffect(() => {
    if (!empresaId) {
      setCategoryOptions([])
      return
    }
    fetch(`/api/empresas/${empresaId}/categorias`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.categorias) {
          setCategoryOptions(
            // ⭐ R176 ④ — o catálogo inteiro (grupo da DRE + cor): o Escolhedor desenha os MESMOS grupos em toda porta
            data.categorias
              .filter((c: { isActive?: boolean }) => c.isActive !== false)
              .map((c: { id: string; name: string; type?: string | null; dreGroup?: string | null; color?: string | null }) => ({
                id: c.id, name: c.name, type: c.type ?? null, dreGroup: c.dreGroup ?? null, color: c.color ?? null,
              })),
          )
        }
      })
      .catch(() => {})
  }, [empresaId])

  /**
   * ⛔ O FETCH DO AGING SAIU JUNTO COM A TABELA (13/09) — e o payload também.
   *
   * ⚠️ **Dado que ninguém desenha é dado que alguém religa por descuido** (a lição da
   * conferência de saldo que saiu da Conciliação em 10/09). A rota `/aging` continua viva
   * e testada pro dia em que o aging voltar como opção; o que morreu foi a chamada — e
   * com ela um round-trip a cada carregamento da tela.
   */


  // Sprint 5.0.3.0c (c5) — Custom Saved Views CRUD
  const savedViewsApi = useSavedViews({
    empresaId,
    scope: 'payable',
    onError: (msg) =>
      toast({ variant: 'destructive', title: 'Falha', description: msg }),
  })

  const [newViewOpen, setNewViewOpen] = useState(false)
  const [renamingView, setRenamingView] = useState<CustomSavedView | null>(null)
  const [confirmDeleteView, setConfirmDeleteView] =
    useState<CustomSavedView | null>(null)
  const [activeCustomId, setActiveCustomId] = useState<string | null>(null)

  function handleSelectCustom(view: CustomSavedView) {
    try {
      const parsedFilters = JSON.parse(view.filters)
      setFilters({
        q: filters.q,
        dataDe: parsedFilters.dataDe ?? '',
        dataAte: parsedFilters.dataAte ?? '',
        status: parsedFilters.status ?? 'PENDING',
        vencidasOnly: parsedFilters.vencidasOnly === true,
      })
      setActiveCustomId(view.id)
      setPage(1)
    } catch {
      toast({
        variant: 'destructive',
        title: 'View corrompida',
        description: 'Filtros desta view estão inválidos.',
      })
    }
  }

  async function executeDeleteView() {
    if (!confirmDeleteView) return
    const ok = await savedViewsApi.remove(confirmDeleteView.id)
    if (ok) {
      if (activeCustomId === confirmDeleteView.id) setActiveCustomId(null)
      toast({ title: 'View excluída' })
    }
    setConfirmDeleteView(null)
  }


  // IDs selecionadas (derivado do RowSelection state do @tanstack/react-table)
  const selectedIds = useMemo(
    () => Object.keys(selection).filter((k) => selection[k]),
    [selection],
  )
  const selectedCount = selectedIds.length

  /**
   * ⭐⭐⭐ O TOTAL DA SELEÇÃO — **AGREGADO DO SERVIDOR POR CONSTRUÇÃO** (23/10, item 3 do dono).
   *
   * ⛔⛔ **A SOMA DA PÁGINA MORREU.** Ela era `items.filter(...).reduce(...)` — e como a
   * seleção atravessa páginas, a barra imprimia *"81 contas"* ao lado de um total das ~50
   * carregadas, com uma nota de texto tentando explicar o resto. **Medido em prod: escondia
   * 31 contas e R$ 44.533,81.** Agora cada valor vem de `valorPorId`, que é preenchido pela
   * própria página carregada E pelo `/ids` do servidor — ***a soma local É o agregado***.
   *
   * ⚠️ E a aritmética do verde/coral/a-apurar mora na LIB (`reguaDoCaixaNaSelecao`), não
   * aqui: os oito estados possíveis são testáveis sem tela.
   */
  const totalSelecionado = useMemo(
    () => selectedIds.reduce((acc, id) => acc + (valorPorId[id] ?? 0), 0),
    [selectedIds, valorPorId],
  )
  const regua = useMemo(
    () => reguaDoCaixaNaSelecao(selectedCount, totalSelecionado, saldoCaixa),
    [selectedCount, totalSelecionado, saldoCaixa],
  )


  // Sprint 5.0.3.0b — Saved view derivado da URL
  const urlViewParam = searchParams.get('view')
  const { activeViewId, applyView } = useSavedView({
    currentFilters: filters as Partial<PayableFilterStateExt>,
    urlViewParam,
  })

  // Carrega empresas
  useEffect(() => {
    fetch('/api/empresas')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.empresas) {
          setEmpresas(data.empresas)
          if (!empresaId && data.empresas.length === 1) {
            setEmpresaId(data.empresas[0].id)
          }
        }
      })
      .catch(() => {})
  }, [empresaId])

  // Carrega contas bancárias da empresa (pra modal efetivar)
  useEffect(() => {
    if (!empresaId) return
    fetch('/api/contas-bancarias')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.contas) {
          setBankAccounts(
            data.contas.filter((c: BankAccountOption & { companyId: string }) => c.companyId === empresaId),
          )
        }
      })
      .catch(() => {})
  }, [empresaId])

  /**
   * ⭐⭐⭐ O RECORTE TEM UM DONO SÓ — a LISTA e o "selecionar todas" mandam os MESMOS params.
   *
   * ⛔⛔ Montar a query duas vezes seria a 2ª régua do *"o que está no filtro?"*: a rota de ids
   * usa o MESMO `buildPayableListWhere` da lista, mas **só se receber os mesmos parâmetros**.
   * Divergir aqui marcaria um conjunto que a tabela não mostra — a pior divergência possível
   * numa tela de dinheiro, porque o dono confere o número e ele fecha com a coisa errada.
   *
   * ⚠️ `page`/`limit` ficam FORA de propósito: eles são da paginação da lista, e a seleção do
   * filtro não tem página.
   */
  const paramsDoFiltro = useCallback(() => {
    const qs = new URLSearchParams({ empresaId: empresaId ?? '' })
    if (qDebounced) qs.set('q', qDebounced)
    if (filters.dataDe) qs.set('dataDe', filters.dataDe)
    if (filters.dataAte) qs.set('dataAte', filters.dataAte)
    if (filters.status !== 'TODOS') qs.set('status', filters.status)
    // ⭐ o recorte dos cartões — é ele que faz o card e a lista mostrarem o MESMO
    if (filters.escopo) qs.set('escopo', filters.escopo)
    // ⚠️ LEGADO: link velho com `?faixa=` ainda recorta (a rota traduz pra `escopo`)
    if (filters.faixa) qs.set('faixa', filters.faixa)
    qs.set('mes', mes)
    if (filters.vencidasOnly) qs.set('vencidasOnly', 'true')
    if (filters.semCategoria) qs.set('semCategoria', 'true')
    // ⭐ R159③ — o filtro por meio vai pra lista, pra seleção do filtro e pros grupos (a MESMA régua)
    if (filters.meio) qs.set('meio', filters.meio)
    return qs
  }, [
    filters.semCategoria,
    filters.meio,
    empresaId,
    qDebounced,
    filters.dataDe,
    filters.dataAte,
    filters.status,
    filters.escopo,
    filters.faixa,
    filters.vencidasOnly,
    mes,
  ])

  /** ⭐ lei v5 — os params dos GRUPOS: o filtro inteiro, menos o escopo e o status (cada grupo põe os dele) */
  const paramsDosGrupos = useCallback(() => {
    const qs = paramsDoFiltro()
    qs.delete('escopo')
    qs.delete('status')
    return qs
  }, [paramsDoFiltro])

  const fetchItems = useCallback(async () => {
    if (!empresaId) {
      setLoading(false)
      return
    }
    setLoading(true)
    try {
      const qs = paramsDoFiltro()
      qs.set('page', String(page))
      // ⭐ lei v5 — esta chamada é a MEDIDA dos cartões/abas; as linhas vêm dos grupos (rolagem contínua)
      qs.set('limit', '1')

      const { ok, data, message } = await fetchJson<{
        items: typeof items
        kpis: typeof kpis
        paginacao: typeof paginacao
        medidasDoTempo: Partial<Record<EscopoEmAberto, MedidaDoTempo>>
        saldoCaixa: number | null
      }>(`/api/contas-a-pagar?${qs}`)
      if (!ok) {
        toast({ variant: 'destructive', title: 'Erro ao carregar contas a pagar', description: message ?? 'Tenta de novo.' })
        return // não deixa lista/KPIs stale passarem por atuais
      }
      setItems(data!.items)
      setKpis(data!.kpis)
      setPaginacao(data!.paginacao)
      setMedidasDoTempo(data!.medidasDoTempo ?? {})
      /**
       * ⭐⭐ O VALOR DE CADA LINHA FICA GUARDADO POR ID, e é isso que faz o total da barra ser
       * o agregado do servidor **por construção** em vez da soma da página.
       *
       * ⛔ A seleção atravessa páginas (o lote opera por id). Sem acumular, trocar de página
       * deixaria o id selecionado e o valor dele fora da conta — foi exatamente o defeito
       * medido em prod (a barra escondia 31 contas e R$ 44.533,81).
       */
      setValorPorId((prev) => {
        const next = { ...prev }
        for (const i of data!.items) next[i.id] = i.amount
        return next
      })
      // ⚠️ `?? null` e nunca `?? 0`: payload sem o campo é "não medi", não "caixa zerado"
      setSaldoCaixa(data!.saldoCaixa ?? null)
    } finally {
      setLoading(false)
      setJaCarregou(true)
    }
    // ⚠️ `toast` fora das deps de propósito (é a referência do provider e o fetch não deve
    // re-disparar por causa dela) — a mesma forma de antes desta fatia.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [empresaId, page, paramsDoFiltro])

  useEffect(() => {
    void fetchItems()
  }, [fetchItems])

  /** ⭐ depois de qualquer gesto: os cartões E os grupos se releem (a mesma régua dos dois lados) */
  const recarregar = useCallback(() => {
    void fetchItems()
    setVersao((v) => v + 1)
  }, [fetchItems])

  const aba: Aba = abaDoEscopo(filters.escopo)
  function abrirGrupo(g: Grupo) {
    if (!fechados.has(g)) return
    const n = new Set(fechados); n.delete(g); gravarFechados(n)
  }
  function alternarGrupo(g: Grupo) {
    const n = new Set(fechados)
    if (n.has(g)) n.delete(g); else n.add(g)
    gravarFechados(n)
  }
  function recolherOuAbrir() {
    const gs = gruposDaAba(aba)
    const todos = gs.every((g) => fechados.has(g))
    const n = new Set(fechados)
    for (const g of gs) { if (todos) n.delete(g); else n.add(g) }
    gravarFechados(n)
  }
  function irParaALista() {
    setTimeout(() => document.getElementById('lista-da-lei')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60)
  }
  /** ⭐ R96 — a aba É o escopo (a mesma régua do cartão); escolher um estado abre o grupo dele */
  function escolherAba(a: Aba) {
    setFilters({ ...filters, escopo: a === 'TODAS' ? undefined : a, faixa: undefined, vencidasOnly: false })
    setActiveCustomId(null)
    setPage(1)
    if (a !== 'TODAS') abrirGrupo(a)
  }
  const guardarValores = useCallback((pares: Array<{ id: string; amount: number }>) => {
    setValorPorId((prev) => {
      const next = { ...prev }
      for (const par of pares) next[par.id] = par.amount
      return next
    })
  }, [])
  const guardarLinhas = useCallback((rows: PayableRow[]) => {
    for (const r of rows) linhasVistas.current.set(r.id, r)
  }, [])
  const guardarTotal = useCallback((g: Grupo, t: { n: number; v: number } | null) => {
    setTotaisDosGrupos((prev) => {
      const next = { ...prev }
      if (t) next[g] = t; else delete next[g]
      return next
    })
  }, [])
  /** ⭐ R96 — o total do filtro = Σ dos grupos mostrados (por construção, o MESMO número das faixas) */
  const totalDoFiltro = useMemo(() => {
    const gs = gruposDaAba(aba)
    if (gs.some((g) => !totaisDosGrupos[g])) return null
    const n = gs.reduce((acc, g) => acc + totaisDosGrupos[g]!.n, 0)
    const v = gs.reduce((acc, g) => acc + totaisDosGrupos[g]!.v, 0)
    return { n, v: Math.round(v * 100) / 100 }
  }, [aba, totaisDosGrupos])

  /** ⭐ os gestos da LINHA da lei — as MESMAS portas do lote (`set_category` · `set_account`) */
  async function gestoDaLinha(corpo: Record<string, unknown>, titulo: string) {
    if (!empresaId) return
    const r = await fetchJson<{ success: number; puladas?: number }>(`/api/empresas/${empresaId}/contas-pagar/bulk`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo),
    })
    if (!r.ok) { toast({ variant: 'destructive', title: 'Não gravou', description: r.message ?? '' }); return }
    toast({ title: titulo })
    recarregar()
  }
  async function darNomeNaLinha(row: PayableRow, categoryId: string) {
    await gestoDaLinha({ action: 'set_category', transactionIds: [row.id], categoryId }, 'Categoria dada')
  }
  // ⭐ R159 — o meio inline na linha: o GESTO do dono, pela porta `darMeio` (rastro por conta; desfazer no VARRER)
  async function darMeioNaLinha(row: PayableRow, meio: Meio) {
    if (!empresaId) return
    const r = await fetchJson<{ gravadas: unknown[]; oferta: { outras: number } }>(`/api/empresas/${empresaId}/contas-pagar/varrer`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ acao: 'dar-meio', contaId: row.id, meio }) })
    if (!r.ok) { toast({ variant: 'destructive', title: 'Meio não gravado', description: r.message ?? 'tente de novo' }); return }
    toast({ title: `Meio: ${ROTULO_DO_MEIO[meio]}`, description: r.data?.oferta.outras ? `${r.data.oferta.outras} outras deste fornecedor sem meio — varrer →` : undefined })
    recarregar()
  }
  async function declararNaLinha(row: PayableRow, bankAccountId: string) {
    await gestoDaLinha(corpoDoDeclarar(row.id, bankAccountId), 'Conta de saída declarada — entrou no DRE')
  }

  /**
   * ⭐⭐ SELECIONAR TODAS = **O FILTRO INTEIRO**, não a página.
   *
   * ⛔ Os ids vêm do servidor pelos **MESMOS params da lista** (`paramsDoFiltro`), pela rota
   * que usa o MESMO `buildPayableListWhere` — senão o gesto marcaria um conjunto que a
   * tabela não mostra. E **SUBSTITUI** a seleção (não soma): *"todas do filtro"* é uma
   * afirmação sobre um conjunto, não um acréscimo ao que estava marcado antes.
   *
   * ⚠️ Os valores entram no `valorPorId` no MESMO gesto — é o que mantém o total verdadeiro
   * pros ids que a tela nunca carregou.
   */
  /**
   * ⭐ lei v5 — a VISTA = a UNIÃO dos grupos que a lista mostra, cada um pedido pela MESMA porta da lista
   * (`paramsDoGrupo`). Um dono só: o "marcar todas do filtro" e a poda da seleção (R189 ③) leem DAQUI —
   * senão um gesto marcaria (ou manteria) um conjunto que a tela não mostra. `null` = a leitura falhou.
   */
  const lerIdsDaVista = useCallback(async (): Promise<{ partes: SelecaoDoFiltro[] } | { erro: string }> => {
    const partes: SelecaoDoFiltro[] = []
    for (const g of gruposDaAba(aba)) {
      const r = await fetchJson<SelecaoDoFiltro>(`/api/contas-a-pagar/ids?${paramsDoGrupo(paramsDosGrupos(), g, filters.status, aba === 'PAGA' ? filters.escopo : undefined)}`)
      if (!r.ok || !r.data) return { erro: r.message ?? 'Tenta de novo.' }
      partes.push(r.data)
    }
    return { partes }
  }, [paramsDosGrupos, aba, filters.status, filters.escopo])

  const marcarTodasDoFiltro = useCallback(async () => {
    if (!empresaId) return
    setSelecionandoTodas(true)
    try {
      const lido = await lerIdsDaVista()
      if ('erro' in lido) {
        toast({ variant: 'destructive', title: 'Não consegui marcar todas do filtro', description: lido.erro })
        return
      }
      const partes = lido.partes
      const data: SelecaoDoFiltro = {
        pares: partes.flatMap((x) => x.pares),
        totalNoFiltro: partes.reduce((a, x) => a + x.totalNoFiltro, 0),
        truncado: partes.some((x) => x.truncado),
        foraDoTeto: partes.reduce((a, x) => a + x.foraDoTeto, 0),
        teto: partes[0]?.teto ?? 0,
      }
      setSelecaoDoFiltro(data)
      setValorPorId((prev) => {
        const next = { ...prev }
        for (const par of data.pares) next[par.id] = par.amount
        return next
      })
      const marcadas: Record<string, boolean> = {}
      for (const par of data.pares) marcadas[par.id] = true
      setSelection(marcadas)
    } finally {
      setSelecionandoTodas(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [empresaId, lerIdsDaVista])

  /**
   * ⭐⭐ R189 ③ — A SELEÇÃO NÃO SE ESCONDE. Mudou a vista (busca assentada, chip, data, meio, status, aba) com algo
   * marcado → a seleção vira seleção ∩ vista (`podarSelecao`). Enquanto a poda lê, a barra de lote SOME (nunca
   * age sobre o que saiu). ⛔ Leitura falhou → a seleção ZERA: na dúvida, nada invisível fica marcado.
   * ⚠️ Lê a seleção por ref (não entra nas deps): marcar uma linha não é mudar de vista.
   */
  const selecaoAgora = useRef(selection)
  selecaoAgora.current = selection
  const podaDaVez = useRef(0)
  useEffect(() => {
    const vez = ++podaDaVez.current // toda vista nova invalida a poda anterior (mesmo a que não vai podar)
    if (!empresaId || !temSelecao(selecaoAgora.current)) { setPodando(false); return }
    setPodando(true)
    void lerIdsDaVista().then((lido) => {
      if (vez !== podaDaVez.current) return // uma vista mais nova já está podando
      if ('erro' in lido) setSelection({})
      else setSelection((prev) => podarSelecao(prev, new Set(lido.partes.flatMap((x) => x.pares.map((par) => par.id)))))
      setPodando(false)
    })
  }, [empresaId, lerIdsDaVista])

  /**
   * ⭐ O estado do checkbox do cabeçalho — quem sabe é a PÁGINA, que tem a seleção.
   *
   * ⚠️ `TODAS` só quando o retrato existe E a seleção é EXATAMENTE ele: assim desmarcar uma
   * linha depois de marcar todas volta pra `PARCIAL` na hora, em vez de seguir prometendo
   * um conjunto que já não está marcado.
   */
  const estadoDaSelecaoDoFiltro: 'NENHUMA' | 'PARCIAL' | 'TODAS' | 'CARREGANDO' =
    selecionandoTodas
      ? 'CARREGANDO'
      : selectedCount === 0
        ? 'NENHUMA'
        : selecaoDoFiltro &&
            selecaoDoFiltro.pares.length > 0 &&
            selecaoDoFiltro.pares.length === selectedCount &&
            selecaoDoFiltro.pares.every((p) => selection[p.id])
          ? 'TODAS'
          : 'PARCIAL'

  /**
   * ⭐⭐ TROCAR O FILTRO INVALIDA O RETRATO DO "TODAS", **nunca a seleção**.
   *
   * ⛔ `selecaoDoFiltro` é a resposta de *"quais são as contas DESTE filtro"* — mudou o
   * filtro, aquela resposta deixou de valer e o checkbox do cabeçalho não pode seguir
   * dizendo `TODAS`. ⛔⛔ Mas a SELEÇÃO fica: ela atravessar página e filtro é o desenho
   * (o lote opera por id), e zerá-la aqui jogaria fora o trabalho do dono.
   *
   * ⚠️ E **trocar de PÁGINA não entra nas deps** de propósito: paginar não muda o filtro.
   */
  useEffect(() => {
    setSelecaoDoFiltro(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paramsDoFiltro])

  // Sync URL com state (sem provocar reload). Inclui ?view= quando ativa.
  useEffect(() => {
    if (!empresaId) return
    const sp = new URLSearchParams()
    sp.set('empresaId', empresaId)
    if (qDebounced) sp.set('q', qDebounced)
    if (filters.dataDe) sp.set('dataDe', filters.dataDe)
    if (filters.dataAte) sp.set('dataAte', filters.dataAte)
    if (filters.status !== 'PENDING') sp.set('status', filters.status)
    if (filters.faixa) sp.set('faixa', filters.faixa)
    if (filters.vencidasOnly) sp.set('vencidasOnly', 'true')
    if (activeViewId) sp.set('view', activeViewId)
    // ⭐ R203 ② — a aba, o meio e o mês também (F5 não perde nada); o mês só quando não é o corrente
    const escopoNaUrl = escopoParaUrl(filters.escopo)
    if (escopoNaUrl) sp.set('escopo', escopoNaUrl)
    if (filters.meio) sp.set('meio', filters.meio)
    if (mes !== mesCorrente()) sp.set('mes', mes)
    /**
     * ⭐⭐ R189 ③ — a URL guarda a busca (link e "voltar" funcionam), mas por `history.replaceState`: o Next
     * sincroniza o `useSearchParams` SEM navegar. ⛔ Era `router.replace` a CADA tecla (a dep era `filters`, não a
     * busca assentada): uma navegação suave + uma ida ao servidor (RSC) por letra.
     */
    gravarNaUrl(sp)
  }, [empresaId, qDebounced, filters.dataDe, filters.dataAte, filters.status, filters.faixa, filters.vencidasOnly, activeViewId, filters.escopo, filters.meio, mes])

  // Hydrata view inicial da URL (uma vez, no mount com empresaId)
  useEffect(() => {
    if (!empresaId) return
    const v = searchParams.get('view')
    if (v && isValidSavedViewId(v)) {
      const f = getSavedView(v).buildFilters(new Date())
      setFilters({
        q: filters.q,
        dataDe: f.dataDe,
        dataAte: f.dataAte,
        status: f.status,
        vencidasOnly: f.vencidasOnly,
      })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [empresaId])

  function clearFilters() {
    setFilters(EMPTY_FILTERS)
    setPage(1)
  }

  // Sprint 5.0.3.0a-fix — Row actions handlers
  async function handleMarkUnpaid(row: PayableRow) {
    try {
      const res = await fetch(`/api/contas-a-pagar/${row.id}`, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paymentDate: null }),
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        toast({
          variant: 'destructive',
          title: 'Falha ao desmarcar pagamento',
          description: data.erro ?? `HTTP ${res.status}`,
        })
        return
      }
      toast({
        title: 'Conta marcada como não paga',
        description: row.description,
      })
      // Update OTIMISTA — só essa row, sem refetch
      updateRowOptimistic(row.id, { paymentDate: null, status: 'PENDING' })
      // Aging usa contagens/totais agregados; recalcula em paralelo (não bloqueia UI)
    } catch {
      toast({ variant: 'destructive', title: 'Erro de rede' })
    }
  }

  async function handleDuplicate(row: PayableRow) {
    try {
      const res = await fetch(`/api/contas-a-pagar/${row.id}/duplicar`, {
        method: 'POST',
        credentials: 'include',
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        toast({
          variant: 'destructive',
          title: 'Falha ao duplicar',
          description: data.erro ?? `HTTP ${res.status}`,
        })
        return
      }
      toast({
        title: 'Conta duplicada',
        description: 'Edite a nova conta com os detalhes finais.',
      })
      recarregar()
    } catch {
      toast({ variant: 'destructive', title: 'Erro de rede' })
    }
  }

  async function executeDelete() {
    if (!confirmDelete) return
    const target = confirmDelete
    // Sprint 15 — instrumentar: cada passo dentro de try/catch dedicado
    // pra reportar exatamente em qual ponto estoura. Cada catch reporta
    // contexto + re-throw pra subir pro error boundary (que também loga).
    try {
      // ── PASSO 1: DELETE no server ──
      const res = await fetch(`/api/contas-a-pagar/${target.id}`, {
        method: 'DELETE',
        credentials: 'include',
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        toast({
          variant: 'destructive',
          title: 'Falha ao excluir',
          description: data.erro ?? `HTTP ${res.status}`,
        })
        return
      }

      // ── PASSO 2: toast de sucesso ──
      try {
        toast({
          title: 'Conta excluída',
          description: target.description,
        })
      } catch (e) {
        reportClientError({
          context: 'executeDelete:toast',
          error: e,
          extra: { targetId: target.id },
        })
        // não re-throw — toast falhar não deveria quebrar a tela
      }

      // ── PASSO 3: fechar dialog (setConfirmDelete null) ──
      try {
        setConfirmDelete(null)
      } catch (e) {
        reportClientError({
          context: 'executeDelete:setConfirmDelete(null)',
          error: e,
          extra: { targetId: target.id },
        })
      }

      // ── PASSO 4: aguardar microtask pra Radix desmontar ──
      await Promise.resolve()

      // ── PASSO 5: remover row do estado items ──
      try {
        removeRowsOptimistic([target.id])
      } catch (e) {
        reportClientError({
          context: 'executeDelete:removeRowsOptimistic',
          error: e,
          extra: { targetId: target.id },
        })
        throw e
      }

      // ── PASSO 6: refetchAging em paralelo (background) ──
      try {
      } catch (e) {
        reportClientError({
          context: 'executeDelete:refetchAging',
          error: e,
          extra: { targetId: target.id },
        })
        // não re-throw — refetch é background
      }
    } catch (e) {
      // Sprint 15 — catch geral: reporta ANTES do toast pra garantir captura
      reportClientError({
        context: 'executeDelete:outer-catch',
        error: e,
        extra: { targetId: target.id, targetDescription: target.description },
      })
      // Se for erro de rede do fetch, toast destructive
      toast({ variant: 'destructive', title: 'Erro inesperado', description: e instanceof Error ? e.message : 'Veja PM2 log' })
    }
  }

  /**
   * ⭐ R91 (30/11) — "agendar repetição" na linha: o DONO liga a repetição DESTE fornecedor, com o
   * valor e o dia desta conta (mesma porta do painel). Nunca sozinho.
   */
  async function agendarRepeticao(row: PayableRow) {
    if (!empresaId) return
    if (!row.supplier) { toast({ variant: 'destructive', title: 'Repetição pede fornecedor', description: 'Edite a conta e diga o fornecedor.' }); return }
    const dia = row.dueDate ? Math.min(28, Number(row.dueDate.slice(8, 10))) : 10
    const r = await fetchJson<{ geradas: number }>(`/api/empresas/${empresaId}/contas-pagar/recorrencia`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ supplierId: row.supplier.id, valor: row.amount, dia, categoryId: row.category?.id ?? null, aproximado: false }),
    })
    if (!r.ok) { toast({ variant: 'destructive', title: 'Não agendou', description: r.message ?? '' }); return }
    toast({ title: 'Repetição ligada', description: `${r.data?.geradas ?? 0} próximas geradas — editáveis` })
    recarregar()
  }

  /** ⭐ lei v3 — os gestos novos da barra: declarar conta de saída (das pagas sem conta) · mudar categoria */
  async function executarBarraV3() {
    if (!empresaId || !barraV3 || !escolhaV3 || selectedIds.length === 0) return
    const corpo = barraV3 === 'conta'
      ? { action: 'set_account', transactionIds: selectedIds, bankAccountId: escolhaV3 }
      : { action: 'set_category', transactionIds: selectedIds, categoryId: escolhaV3 }
    const r = await fetchJson<{ success: number; puladas?: number }>(`/api/empresas/${empresaId}/contas-pagar/bulk`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo),
    })
    if (!r.ok) { toast({ variant: 'destructive', title: 'Não gravou', description: r.message ?? '' }); return }
    toast({ title: barraV3 === 'conta' ? 'Conta de saída declarada' : 'Categoria trocada', description: `${r.data?.success ?? 0} conta(s)${r.data?.puladas ? ` · ${r.data.puladas} em aberto ficam pro pagar` : ''}` })
    setBarraV3(null); setEscolhaV3(''); setSelection({})
    recarregar()
  }

  /** ⭐ R203 ⑧ — exportar a SELEÇÃO: TODAS as marcadas, pelo CSV do servidor (antes ficavam de fora as nunca desenhadas) */
  const csv = useBaixarCsv(empresaId)
  function exportarSelecao() {
    if (!empresaId || selectedIds.length === 0) return
    void csv.baixar({ ids: selectedIds })
  }

  // Sprint 5.0.3.0b — Bulk actions
  async function executeBulkDelete() {
    if (selectedIds.length === 0 || !empresaId) return
    // Sprint 14 — snapshot dos ids antes de qualquer setState
    const targetIds = [...selectedIds]
    try {
      const res = await fetch(
        `/api/empresas/${empresaId}/contas-pagar/bulk`,
        {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'delete',
            transactionIds: targetIds,
          }),
        },
      )
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        toast({
          variant: 'destructive',
          title: 'Falha ao excluir em lote',
          description: data.erro ?? `HTTP ${res.status}`,
        })
        return
      }
      const data = await res.json()
      toast({
        title: `${data.success} contas excluídas`,
      })
      // Sprint 14 — fecha bulk dialog ANTES de remover rows (mesma lógica
      // do executeDelete individual).
      setBulkDeleteOpen(false)
      await Promise.resolve()
      removeRowsOptimistic(targetIds)
    } catch {
      toast({ variant: 'destructive', title: 'Erro de rede' })
    }
  }

  // Query string atual (pro ExportButton montar URL com mesmos filtros)
  const filtersQS = useMemo(() => {
    const sp = new URLSearchParams()
    if (filters.q) sp.set('q', filters.q)
    if (filters.dataDe) sp.set('dataDe', filters.dataDe)
    if (filters.dataAte) sp.set('dataAte', filters.dataAte)
    if (filters.status !== 'PENDING') sp.set('status', filters.status)
    if (filters.escopo) sp.set('escopo', filters.escopo)
    // ⭐ R156③ (10/12) — o export das PAGAS leva o MÊS que o cartão contou (sem ele, exportava "desde sempre")
    if (filters.escopo?.startsWith('PAGA')) sp.set('mes', mes)
    if (filters.vencidasOnly) sp.set('vencidasOnly', 'true')
    // ⭐ R159③ — o export respeita o filtro de meio
    if (filters.meio) sp.set('meio', filters.meio)
    return sp.toString()
  }, [filters, mes])

  /**
   * ⭐⭐⭐ O NÚMERO É O FILTRO (13/09) — decisão do dono: *"card diz 34, lista mostra 34"*.
   *
   * ⛔ Antes cada preset montava o SEU recorte na mão — e nenhum batia com o do card:
   * "pagas" filtrava `status=RECONCILED` enquanto o card contava `paymentDate != null`;
   * "vencidas" usava `dueDate < now` (timestamp) enquanto o aging comparava por DIA.
   * Agora os três mandam o MESMO `escopo` que o servidor usou pra contar.
   */
  /**
   * ⭐⭐ 21/10 (fatia 1.1) — **ESTREITADO DE 4 PRESETS PRA UM, e isso NÃO perde caminho.**
   *
   * ⛔⛔ Os kinds `overdue` · `today` · `pending` **morreram porque os CARTÕES DE FAIXA fazem
   * exatamente o mesmo recorte, por construção**: `whereDaFaixa` delega a `whereDoStatus` por
   * RECURSÃO, então clicar em VENCIDAS/VENCE HOJE/as três de data manda o MESMO corte que o
   * preset mandava. Manter os três aqui seria **campo morto esperando alguém religar** — e o
   * dia em que o escopo e a faixa divergissem, a tela teria duas réguas pro mesmo número (a
   * doença de 13/09, em que o card dizia 34 e a tabela pintava 9).
   *
   * ⭐ **PAGAS fica, e é o único que não é faixa:** ele é um RECORTE DE FLUXO (o mês), não uma
   * faixa de aberto — por isso continua passando pelo escopo.
   *
   * ⚠️ `status: 'TODOS'` de propósito: quem recorta é o ESCOPO, e deixar o filtro de status
   * junto cortaria de novo por outra régua (foi assim que a lista mostrava "muito menos" do
   * que o card dizia).
   */
  function filtrarPagasDoMes() {
    setFilters({ ...EMPTY_FILTERS, status: 'TODOS', escopo: 'PAGA' })
    setPage(1)
    abrirGrupo('PAGA')
    irParaALista()
  }

  const empresaZerada = useMemo(
    () =>
      !loading &&
      items.length === 0 &&
      !isFilterActive(filters) &&
      kpis.countPendente === 0 &&
      kpis.countVencido === 0 &&
      kpis.countPagas === 0,
    [loading, items.length, filters, kpis],
  )

  const selecionadas = Object.keys(selection).filter((k) => selection[k])
  const triade = { conciliadas: kpis.countPagasConciliadas, noCaixa: kpis.countPagasNoCaixa, aguardando: kpis.countPagasAguardando }
  const totalEmAberto = kpis.totalVenceHoje + kpis.totalPendente + kpis.totalVencido
  /** ⭐ o cartão/aba/caixa FILTRA e a lista abre ali (o período da mesa sobrevive na lista; os cartões são soberanos, R160③) */
  // ⭐ "ver →" do card VENCIDAS: abre o painel das VENCIDAS no radar (a casa delas) e rola até ele
  const abrirVencidas = () => {
    // ⭐ R197 ④ — "ver" e a coluna VENCIDAS abrem a aba vencidas já ordenada por valor, maior primeiro (R153 ⑤)
    setDiaAtivo(null); setCaixaAtiva(null)
    setFilters({ ...filters, escopo: 'VENCIDA', faixa: undefined, vencidasOnly: false, dataDe: '', dataAte: '' })
    setColuna({ c: 'valor', dir: 'desc' })
    setActiveCustomId(null); setPage(1); abrirGrupo('VENCIDA'); irParaALista()
  }
  const escolherEscopo = (e: EscopoEmAberto | undefined) => {
    /**
     * ⚠️ O cartão recorta o que está EM ABERTO, então ele manda `status: 'TODOS'` e **mata a faixa legada** —
     * deixar as duas ligadas recortaria duas vezes (a divergência de 13/09).
     * ⭐ R160③ — o período da mesa sobrevive no FILTRO (a lista), mas os cartões são SOBERANOS: medem o quadro inteiro.
     */
    setFilters({ ...filters, escopo: e, faixa: undefined, status: 'TODOS', vencidasOnly: false, q: '' })
    setPage(1)
    if (e) { abrirGrupo(e); irParaALista() }
  }
  const porGrupo: Record<Grupo, { n: number; v: number }> = {
    VENCIDA: { n: kpis.countVencido, v: kpis.totalVencido },
    VENCE_HOJE: { n: kpis.countVenceHoje, v: kpis.totalVenceHoje },
    A_PAGAR: { n: kpis.countPendente, v: kpis.totalPendente },
    PAGA: { n: kpis.countPagas, v: kpis.totalPagas },
  }
  const totalDosCartoes = gruposDaAba(aba).reduce((t, g) => ({ n: t.n + porGrupo[g].n, v: t.v + porGrupo[g].v }), { n: 0, v: 0 })

  const mesCurto = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'][Number(mes.slice(5, 7)) - 1] ?? ''
  const hojeIso = diaEmBrasilia(new Date())
  const diaDeHoje = `${['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB'][new Date(`${hojeIso}T12:00:00Z`).getUTCDay()]} ${hojeIso.slice(8, 10)}`
  const abrirVarrer = (f: 'nome' | 'meio') => {
    setFocoDoVarrer(f); setVarrerAberto(true)
    requestAnimationFrame(() => document.getElementById('painel-varrer')?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
  }

  return (
    // ⭐⭐⭐ CONTAS A PAGAR v2 — A MESA (lei docs/cap-referencia-v2.html, R196–R204): a pele da família (tokens --rcb-*,
    // sem band escuro) e a tela em 4 andares — topo · EM ABERTO + 4 cartões · o PAINEL de 3 zonas · A MESA ·
    // por fornecedor | o mês que se repete · a ponte. DDA desligado (R200 ⑧): nada dele se desenha.
    <div data-tela="contas-a-pagar" className={`vivo${selectedCount > 0 && !podando ? ' com-lote' : ''}`}>
      <TopoDasContas empresaId={empresaId} mes={mes} onMes={setMes} filtersQS={filtersQS} selecionadas={selecionadas} escreve={escreve}
        onFolha={() => { setFolhaAberta(true); setTimeout(() => document.getElementById('folha-em-lote')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50) }}
        onRecorrente={() => document.getElementById('painel-recorrencia')?.scrollIntoView({ behavior: 'smooth', block: 'start' })} />
      {!empresaId && <p className="pe">selecione uma empresa</p>}

      {/* ⭐ R189 ② — esqueleto SÓ na 1ª carga; depois a tela fica de pé e só a lista diz "lendo" */}
      {loading && !jaCarregou && empresaId && <PayableSkeleton />}

      {empresaId && jaCarregou && (
        <>
          {/* ① EM ABERTO + os 4 cartões — soberanos e clicáveis (R160 ③); a trava do Σ acusa no herói (R197 ②) */}
          <CartoesDasContas
            medidas={medidasDoTempo}
            totalEmAberto={totalEmAberto}
            escopoAtivo={filters.escopo}
            onEscolherEscopo={(e) => { setDiaAtivo(null); escolherEscopo(e) }}
            onVerVencidas={abrirVencidas}
            diaDeHoje={diaDeHoje}
            pagas={{ rotulo: `PAGAS · ${mesCurto.toUpperCase()}`, total: kpis.totalPagas, contagem: kpis.countPagas, triade, ativo: filters.escopo?.startsWith('PAGA') ?? false, onEscolher: filtrarPagasDoMes }}
          />

          {/* ② O PAINEL — por dia · por semana · como vamos pagar; o clique FILTRA a mesa (liga/desliga) — R197 ④ */}
          {(radar || aging) && (
            <PainelDasContas
              radar={radar}
              quandoVence={aging?.quandoVence ?? null}
              meios={aging?.comoVamosPagar ?? null}
              diaAtivo={diaAtivo}
              semanaAtiva={caixaAtiva}
              meioAtivo={filters.meio ?? null}
              onDia={(d) => {
                setCaixaAtiva(null)
                if (diaAtivo === d.dia) { setDiaAtivo(null); setFilters({ ...filters, dataDe: '', dataAte: '' }); return }
                setDiaAtivo(d.dia)
                setFilters({ ...filters, escopo: undefined, faixa: undefined, status: 'PENDING', vencidasOnly: false, dataDe: d.dia, dataAte: d.dia })
                setPage(1); irParaALista()
              }}
              onVencidas={abrirVencidas}
              onAlem={() => { if (!radar) return; setDiaAtivo(null); setCaixaAtiva(null); setFilters({ ...filters, escopo: 'A_PAGAR', faixa: undefined, status: 'TODOS', vencidasOnly: false, dataDe: radar.alem.de, dataAte: '' }); setPage(1); abrirGrupo('A_PAGAR'); irParaALista() }}
              onSemana={(c) => {
                setDiaAtivo(null)
                if (caixaAtiva === c.id) { setCaixaAtiva(null); setFilters({ ...filters, dataDe: '', dataAte: '' }); return }
                setCaixaAtiva(c.id)
                setFilters({ ...filters, escopo: undefined, faixa: undefined, status: 'PENDING', vencidasOnly: false, dataDe: c.de ?? '', dataAte: c.ate ?? '' })
                setPage(1); irParaALista()
              }}
              onMeio={(m) => { setFilters({ ...filters, meio: filters.meio === m ? undefined : m }); setPage(1); irParaALista() }}
              onDefinirMeio={() => abrirVarrer('meio')}
            />
          )}

          {/* ③ A MESA — sobe (R197 ⑥); o VARRER abre DENTRO dela, acima da lista (R204 ③) */}
          {empresaZerada ? (
            <PayableEmptyState kind="zerada" empresaId={empresaId} />
          ) : (
            <section className="card mesa" id="lista-da-lei" data-inv="B5" aria-busy={loading || podando} data-lendo={loading || podando ? '' : undefined}
              style={{ opacity: loading || podando ? 0.72 : 1, transition: 'opacity 150ms ease' }}>
              <FiltroDaMesa
                aba={aba}
                contagens={contagemDasAbas(medidasDoTempo, { contagem: kpis.countPagas, total: kpis.totalPagas })}
                onAba={(a) => { setDiaAtivo(null); escolherAba(a) }}
                mesCurto={mesCurto}
                q={filters.q}
                onQ={(q) => setFilters({ ...filters, q })}
                dataDe={filters.dataDe}
                dataAte={filters.dataAte}
                onPeriodo={(x) => { setCaixaAtiva(null); setDiaAtivo(null); setFilters({ ...filters, ...x }) }}
                status={filters.status}
                onStatus={(st) => setFilters({ ...filters, status: st })}
                recorte={filters.escopo}
                onRecorte={(e) => setFilters({ ...filters, escopo: e })}
                meio={filters.meio}
                onMeio={(m) => { setFilters({ ...filters, meio: m }); setPage(1) }}
                visoes={savedViewsApi.views}
                visaoAtiva={activeCustomId}
                onVisao={handleSelectCustom}
                onNovaVisao={() => setNewViewOpen(true)}
                onRenomearVisao={(v) => setRenamingView(v)}
                onDuplicarVisao={async (v) => { const dup = await savedViewsApi.duplicate(v.id); if (dup) toast({ title: 'Visão duplicada' }) }}
                onApagarVisao={(v) => setConfirmDeleteView(v)}
                ativo={isFilterActive(filters)}
                onLimpar={() => { setCaixaAtiva(null); setDiaAtivo(null); clearFilters() }}
                todosRecolhidos={gruposDaAba(aba).every((g) => fechados.has(g))}
                onRecolher={recolherOuAbrir}
                // ⭐ R152 — enquanto a lista não fecha a conta, o total é o dos CARTÕES dos grupos visíveis (nunca '…')
                total={totalDoFiltro ?? totalDosCartoes}
                soma={aba === 'TODAS' && !isFilterActive(filters) ? { abertas: totalEmAberto, pagas: kpis.totalPagas } : undefined}
                varrer={varrer ? { n: varrer.total.n, v: varrer.total.v, aberto: varrerAberto, onAbrir: () => abrirVarrer('nome') } : null}
                refBusca={refBusca}
              />
              {varrerAberto && (
                <VarrerNaMesa empresaId={empresaId} categorias={categoryOptions} foco={focoDoVarrer} onFoco={setFocoDoVarrer}
                  onMudou={() => recarregar()} onFechar={() => setVarrerAberto(false)} />
              )}
              <ListaDaLei
                empresaId={empresaId}
                grupos={gruposDaAba(aba)}
                paramsBase={paramsDosGrupos}
                status={filters.status}
                recorteDasPagas={aba === 'PAGA' ? filters.escopo : undefined}
                coluna={coluna}
                onColuna={setColuna}
                versao={versao}
                fechados={fechados}
                onAlternar={alternarGrupo}
                selection={selection}
                onSelection={setSelection}
                onValores={guardarValores}
                onLinhas={guardarLinhas}
                onTotal={guardarTotal}
                pagasMeta={{ mes, triade }}
                totaisIniciais={porGrupo}
                categorias={categoryOptions}
                contas={bankAccounts.map((b) => ({ id: b.id, name: b.name }))}
                abrirLinha={linhaAberta}
                onAbrirLinha={setLinhaAberta}
                escreve={escreve}
                focoId={focoId}
                onEdit={(row) => setEditar(row)}
                onMarkPaid={(row) => setMarkPaid(row)}
                onMarkUnpaid={handleMarkUnpaid}
                onEfetivar={(row) => setEfetivar({ id: row.id, description: row.description, amount: row.amount, bankAccount: row.bankAccount ? { id: row.bankAccount.id } : null })}
                onAgendarRepeticao={(row) => void agendarRepeticao(row)}
                onDuplicate={handleDuplicate}
                onDelete={(row) => setConfirmDelete(row)}
                onCategoria={darNomeNaLinha}
                onMeio={darMeioNaLinha}
                onDeclarar={declararNaLinha}
                selecaoDoFiltro={{ estado: estadoDaSelecaoDoFiltro, marcarTodas: () => void marcarTodasDoFiltro(), limpar: () => setSelection({}) }}
              />
              {/* ⭐ R203 ③ — o teclado da mesa (J K anda · ↵ paga · X marca · / busca); C só nasce com o DDA */}
              <div className="ffoot num" data-teclado>
                <span className="sp" /><span className="kbd">J</span><span className="kbd">K</span><span className="kh2">anda</span>
                {escreve && <><span className="kbd">↵</span><span className="kh2">paga</span></>}
                <span className="kbd">X</span><span className="kh2">marca</span><span className="kbd">/</span><span className="kh2">busca</span>
              </div>
            </section>
          )}

          {/* ④ por fornecedor | o mês que se repete (com a folha em lote) */}
          <section className="duo">
            {aging ? (
              <PorFornecedor linhas={aging.porFornecedor} mes={aging.mes}
                onBuscar={(l) => { setDiaAtivo(null); setFilters({ ...filters, escopo: undefined, faixa: undefined, status: 'TODOS', vencidasOnly: false, q: l.busca }); setPage(1); irParaALista() }} />
            ) : <span />}
            <OMesQueSeRepete empresaId={empresaId} mes={mes} escreve={escreve} onMudou={() => recarregar()} onAbrirFolha={() => setFolhaAberta(!folhaAberta)}
              folha={folhaAberta ? (
                <FolhaEmLote empresaId={empresaId} categorias={categoryOptions}
                  aberta onAberta={setFolhaAberta} onLancou={() => recarregar()} />
              ) : null} />
          </section>

          {/* ⑤ a ponte: faturas e parcelas moram no FLUXO DE CAIXA (R95, troca autorizada v1.4) */}
          <PonteDoFluxo empresaId={empresaId} />
        </>
      )}

      {historico && empresaId && (
        <HistoricoDaConta empresaId={empresaId} contaId={historico.id} titulo={historico.supplier?.nomeFantasia ?? historico.supplier?.razaoSocial ?? historico.employee?.nome ?? historico.description} onFechar={() => setHistorico(null)} />
      )}

      {/**
        * ⛔⛔⛔ **A RÉGUA DO RODAPÉ MORREU (21/10, item 2 do dono) — e o arquivo foi APAGADO.**
        *
        * **Veredito, no print de 21/10 20:22:** *"a mesma informação vive em TRÊS formas — os 4
        * cards, os 5 chips e a régua do rodapé"*. O `StickyFooter` era a TERCEIRA: ele imprimia
        * **os MESMOS quatro totais** (Vencidas · Vence hoje · A pagar · Pagas) que a família de
        * cartões mostra a dez centímetros acima, cada um clicando pro MESMO filtro.
        *
        * ⛔ **E ele disputava o lugar com a barra da seleção**, que agora é `fixed bottom-0` — os
        * dois ocupariam o mesmo rodapé, um cobrindo o outro.
        *
        * ⭐ **NADA SE PERDEU, e isso foi MEDIDO antes de apagar:** VENCIDAS, VENCE HOJE e PAGAS
        * são cartão (idênticos); *"A pagar"* é a Σ de SETE_DIAS + RESTO + DEPOIS + SEM_VENCIMENTO,
        * à vista como as próprias faixas; e o TOTAL GERAL dele somava **pagas-do-mês com dívida
        * aberta de sempre** — dois TEMPOS diferentes (a régua de 14/09), um número que ninguém
        * defende. O total em aberto continua à vista: é a Σ dos cartões de faixa.
        *
        * ⚠️ O componente foi **APAGADO, não deixado órfão** — *enquanto o arquivo existe, alguém
        * religa* (a cicatriz do `GruposSugeridos`, 23/09).
        */}

      {/* Modal Efetivar (com banco) */}
      <EfetivarDialog
        open={!!efetivar}
        conta={efetivar}
        bankAccounts={bankAccounts}
        onClose={() => setEfetivar(null)}
        onDone={(paymentDateISO, bankAccountId) => {
          if (efetivar) {
            const bankAcc = bankAccounts.find((b) => b.id === bankAccountId) ?? null
            // Update OTIMISTA — sem refetch
            updateRowOptimistic(efetivar.id, {
              paymentDate: paymentDateISO,
              status: 'RECONCILED',
              bankAccount: bankAcc
                ? { id: bankAcc.id, name: bankAcc.name, bankName: bankAcc.bankName ?? null }
                : null,
            })
          }
        }}
      />

      {/* Sprint 5.0.3.0a-fix — Modal Editar */}
      <EditarContaDialog
        open={!!editar}
        conta={editar}
        onClose={() => setEditar(null)}
        onSaved={() => recarregar()}
      />

      {/* Sprint 5.0.3.0a-fix — Modal Marcar como paga (sem banco) */}
      <MarcarPagaDialog
        open={!!markPaid}
        conta={markPaid}
        /* ⭐ R90 (30/11) — pagar pede a conta de saída (a porta única exige: é o que põe no DRE) */
        bankAccounts={bankAccounts}
        onClose={() => setMarkPaid(null)}
        onDone={(paymentDateISO, bankAccountId) => {
          if (markPaid) {
            // Update OTIMISTA — sem refetch
            updateRowOptimistic(markPaid.id, {
              paymentDate: paymentDateISO,
              status: 'RECONCILED',
              ...(bankAccountId ? { bankAccount: bankAccounts.find((b) => b.id === bankAccountId) ?? null } : {}),
            })
          }
        }}
      />

      {/* Sprint 5.0.3.0a-fix — Confirm Excluir */}
      <ConfirmDialog
        pele={{ conteudo: PELE_DO_DIALOGO, cancelar: BOTAO_DO_DIALOGO.cancelar, confirmar: BOTAO_DO_DIALOGO.perigo }}
        open={!!confirmDelete}
        onOpenChange={(o) => !o && setConfirmDelete(null)}
        title="Excluir conta a pagar"
        description={
          confirmDelete ? (
            <>
              Tem certeza que deseja excluir{' '}
              <strong>&quot;{confirmDelete.description}&quot;</strong>? Esta
              ação não pode ser desfeita.
            </>
          ) : (
            'Esta ação não pode ser desfeita.'
          )
        }
        confirmLabel="Excluir"
        variant="destructive"
        onConfirm={executeDelete}
      />

      {/* Sprint 5.0.3.0b — Bulk mark paid */}
      <MarkPaidBulkDialog
        open={bulkMarkPaidOpen}
        count={selectedCount}
        /* ⭐⭐ *"Marcar 81 contas como pagas — R$ 97.313,25?"* — a confirmação DIZ o número
           E o valor. ⚠️ É o agregado (`valorPorId`), nunca a soma da página. */
        valor={totalSelecionado}
        empresaId={empresaId}
        transactionIds={selectedIds}
        onClose={() => setBulkMarkPaidOpen(false)}
        onDone={(paymentDateISO, bankAccountId) => {
          // Update OTIMISTA em lote — sem refetch (preserva scroll)
          const idSet = new Set(selectedIds)
          const bankAcc = bankAccountId
            ? bankAccounts.find((b) => b.id === bankAccountId)
            : null
          setItems((prev) =>
            prev.map((r) =>
              idSet.has(r.id)
                ? {
                    ...r,
                    paymentDate: paymentDateISO,
                    status: 'RECONCILED',
                    bankAccount: bankAcc
                      ? { id: bankAcc.id, name: bankAcc.name, bankName: bankAcc.bankName ?? null }
                      : r.bankAccount,
                  }
                : r,
            ),
          )
          setSelection({})
          recarregar()
        }}
      />

      {/* Sprint 5.0.3.0b — Bulk delete confirm */}
      <ConfirmDialog
        pele={{ conteudo: PELE_DO_DIALOGO, cancelar: BOTAO_DO_DIALOGO.cancelar, confirmar: BOTAO_DO_DIALOGO.perigo }}
        open={bulkDeleteOpen}
        onOpenChange={setBulkDeleteOpen}
        /* ⭐ a confirmação em lote DIZ o número E o valor — *"Excluir 81 contas — R$ …?"*
           ⚠️ zero não vira `R$ 0,00`: sem valor medido, o título sai só com a contagem. */
        title={`Excluir ${selectedCount} ${selectedCount === 1 ? 'conta' : 'contas'} a pagar${
          totalSelecionado > 0 ? ` — ${formatBRL(totalSelecionado)}` : ''
        }?`}
        description={
          <>
            Esta ação não pode ser desfeita. Contas efetivadas com banco terão
            o saldo bancário revertido automaticamente.
          </>
        }
        confirmLabel={`Excluir ${selectedCount}`}
        variant="destructive"
        onConfirm={executeBulkDelete}
      />

      {/* Sprint 5.0.3.0c (c5) — Saved Views modals */}
      <NewViewModal
        open={newViewOpen}
        currentFilters={filters as unknown as Record<string, unknown>}
        onClose={() => setNewViewOpen(false)}
        onCreate={async ({ name, icon, filters: f }) => {
          const created = await savedViewsApi.create({
            name,
            icon,
            filters: f,
            density: tablePrefs.prefs.density,
            columnOrder: JSON.stringify(tablePrefs.prefs.columnOrder),
            columnHidden: JSON.stringify(tablePrefs.prefs.columnHidden),
          })
          if (created) {
            toast({ title: 'View criada', description: created.name })
            setActiveCustomId(created.id)
          }
        }}
      />

      <RenameViewDialog
        view={renamingView}
        onClose={() => setRenamingView(null)}
        onSave={async ({ name, icon }) => {
          if (!renamingView) return
          const ok = await savedViewsApi.update(renamingView.id, { name, icon })
          if (ok) toast({ title: 'View renomeada' })
        }}
      />

      <ConfirmDialog
        pele={{ conteudo: PELE_DO_DIALOGO, cancelar: BOTAO_DO_DIALOGO.cancelar, confirmar: BOTAO_DO_DIALOGO.perigo }}
        open={!!confirmDeleteView}
        onOpenChange={(o) => !o && setConfirmDeleteView(null)}
        title="Excluir view?"
        description={
          confirmDeleteView ? (
            <>
              Tem certeza que deseja excluir a view{' '}
              <strong>&quot;{confirmDeleteView.name}&quot;</strong>?
            </>
          ) : (
            ''
          )
        }
        confirmLabel="Excluir"
        variant="destructive"
        onConfirm={executeDeleteView}
      />

      {/**
       * ⭐⭐⭐ A BARRA DA SELEÇÃO FICA **EMBAIXO DA TELA** (21/10, fatia 1.1) — item 3 do dono:
       * *"a barra é embaixo"*, e `docs/contas-a-pagar-referencia.html` é explícita
       * (`.barra{position:fixed;left:0;right:0;bottom:0}`).
       *
       * ⛔⛔ **O DEFEITO ERA DE POSIÇÃO NO DOM, não de CSS.** Ela era `sticky bottom-0` e
       * vivia **ANTES** do conteúdo — e `sticky` só cola no fim do container que o contém,
       * então na prática ela aparecia **NO TOPO**. Por isso a cura é dupla: `fixed` (a lei da
       * referência) **e** o render no FIM do conteúdo.
       *
       * ⚠️ **O ESPAÇADOR NÃO É ENFEITE:** barra `fixed` sai do fluxo e **cobre a última
       * linha da tabela** — justamente a que o dono acabou de marcar. Os 110px são os da
       * referência (`body{padding-bottom:110px}`), e ele só existe **enquanto a barra
       * existe**.
       *
       * ⛔ **FUNÇÃO INTOCADA:** total gigante, régua do caixa e os 3 gestos (marcar pagas ·
       * excluir · limpar) são os MESMOS — mudou o LUGAR, nunca o que ela faz.
       */}
      {selectedCount > 0 && !podando && (
        <>
          <BulkActionsBar
            selectedCount={selectedCount}
            regua={regua}
            /**
             * ⛔⛔ A NOTA *"N em outra página"* MORREU: a seleção pega o FILTRO INTEIRO e o
             * valor de cada id vem do servidor junto do id, então **o total É o agregado por
             * construção** — não há mais nada "fora da página" pra nomear.
             * ⭐ O que ainda fica de fora é só o TETO DO LOTE, e ele vai NOMEADO.
             */
            aviso={selecaoDoFiltro ? avisoDoTeto(selecaoDoFiltro) : null}
            onMarkPaid={() => setBulkMarkPaidOpen(true)}
            onDelete={() => setBulkDeleteOpen(true)}
            onClear={() => setSelection({})}
            escreve={escreve}
            leiV3={{ onDeclararConta: () => { setBarraV3('conta'); setEscolhaV3('') }, onMudarCategoria: () => { setBarraV3('categoria'); setEscolhaV3('') }, onExportar: exportarSelecao }}
          />
          {barraV3 && (
            // ⭐ R204 ④ — só a PELE muda (tokens, botão e campo da família); layout e campos 1:1
            <div className="fixed bottom-[86px] left-1/2 z-50 flex w-[min(520px,92vw)] -translate-x-1/2 flex-wrap items-center gap-2 p-3" data-barra-v3={barraV3}
              style={{ background: 'var(--rcb-sf)', border: '1px solid var(--rcb-line)', borderRadius: 16, boxShadow: 'var(--rcb-pop)' }}>
              {barraV3 === 'conta' ? (
                <select value={escolhaV3} onChange={(e) => setEscolhaV3(e.target.value)} className="inp min-w-0 flex-1" aria-label="conta de saída">
                  <option value="">saiu de qual conta?</option>
                  {bankAccounts.map((b) => <option key={b.id} value={b.id}>{b.name}{b.bankName ? ` · ${b.bankName}` : ''}</option>)}
                </select>
              ) : (
                // ⭐ R176 ① — categoria em lote: o ESCOLHEDOR (⛔ <select> de categoria)
                <div className="min-w-0 flex-1"><CategoryCombobox value={escolhaV3 || null} categorias={categoryOptions.filter((c) => !c.type || c.type === 'EXPENSE')} allowClear={false}
                  gatilho="busca" placeholder="qual categoria?" ariaLabel="categoria" dataTestId="barra-v3-categoria" onChange={(id) => setEscolhaV3(id ?? '')} /></div>
              )}
              <button type="button" className="btn ac sm" disabled={!escolhaV3} onClick={() => void executarBarraV3()} data-testid="barra-v3-confirmar">aplicar em {selectedIds.length}</button>
              <button type="button" className="btn ghost sm" onClick={() => setBarraV3(null)} aria-label="fechar">fechar</button>
            </div>
          )}
        </>
      )}
    </div>
  )
}
