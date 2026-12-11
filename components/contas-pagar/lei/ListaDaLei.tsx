'use client'

/**
 * ⭐⭐⭐ A LISTA DA LEI v5 (R97 + R98 + placares vivos, `docs/contas-referencia.html`).
 *
 * R97 — os grupos empilhados VENCIDAS → VENCE HOJE → A VENCER → PAGAS; clicar na faixa abre o grupo
 *       INTEIRO aqui mesmo, por ROLAGEM CONTÍNUA (lotes de 100 chegam sozinhos quando o fim aparece).
 *       ⛔ Não existe botão de página. Cada grupo pede à rota da lista com `escopo` + `ordem=lei`.
 * R98 — a TABELA VELHA MORREU: toda linha, em todo grupo, é `linhaDaLei` (o modelo único).
 * Placar — a faixa do grupo é placar (ícone, nome forte, período, contagem em pílula, total 22px).
 *
 * ⛔ Só casca: os gestos (pagar, editar, declarar, categoria…) sobem pra página, que usa as portas
 * de sempre. Nada aqui grava sozinho.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu'
import { fetchJson } from '@/lib/http/fetch-json'
import { fetchComTimeout } from '@/lib/http/fetch-com-timeout'
import {
  LOTE_DA_ROLAGEM, aindaTem, linhaDaLei, placarDoGrupo, paramsDoGrupo,
  type Grupo, type LinhaDaLei as Linha, type LinhaFonte, type ColunaDaLei, type TriadeDasPagas,
} from '@/lib/contas-pagar/lista-da-lei'
import { PELE_CONTAS, CHIP_DE_ORIGEM, LINHA, DECLARA, PECAS } from '@/lib/contas-pagar/pele-das-contas'
import type { EscopoDaLista } from '@/lib/contas-pagar/escopo'
import type { SelecaoDoFiltro } from '@/lib/contas-pagar/selecao-do-filtro'
import type { AtoDaHistoria } from '@/lib/contas-pagar/historia'
import type { PayableRow } from '@/components/contas-pagar/PayableTable'
import type { Meio } from '@/lib/contas-pagar/meio'
import { MeioNaLinha, ChipDoMeio } from './MeioDaConta'

const brl = (n: number) => n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export interface GestosDaLinha {
  onEdit: (r: PayableRow) => void
  onMarkPaid: (r: PayableRow) => void
  onMarkUnpaid: (r: PayableRow) => void
  onEfetivar: (r: PayableRow) => void
  onAgendarRepeticao: (r: PayableRow) => void
  onDuplicate: (r: PayableRow) => void
  onDelete: (r: PayableRow) => void
  onCategoria: (r: PayableRow, categoryId: string) => Promise<void> | void
  onDeclarar: (r: PayableRow, bankAccountId: string) => Promise<void> | void
  /** ⭐ R159 — o meio inline na coluna PAGAMENTO (grava pela porta `darMeio`) */
  onMeio?: (r: PayableRow, meio: Meio) => Promise<void> | void
}

export interface ListaDaLeiProps extends GestosDaLinha {
  empresaId: string
  grupos: Grupo[]
  /** os params do filtro SEM escopo/status (busca, período, mês, sem categoria…) */
  paramsBase: () => URLSearchParams
  status: string
  /** sob a aba PAGAS, o recorte (conciliadas / sem vínculo) */
  recorteDasPagas?: EscopoDaLista
  coluna: { c: ColunaDaLei; dir: 'asc' | 'desc' } | null
  onColuna: (c: { c: ColunaDaLei; dir: 'asc' | 'desc' } | null) => void
  versao: number
  fechados: Set<Grupo>
  onAlternar: (g: Grupo) => void
  selection: Record<string, boolean>
  onSelection: (s: Record<string, boolean>) => void
  onValores: (pares: Array<{ id: string; amount: number }>) => void
  /** as linhas que chegaram (pra exportar a seleção com o retrato de cada uma) */
  onLinhas: (rows: PayableRow[]) => void
  onTotal: (g: Grupo, t: { n: number; v: number } | null) => void
  /** ⭐ R156 — o PAGAS da mesa diz a tríade (banco ✓ · caixa ✓ · aguardando) */
  pagasMeta: { mes: string; triade: TriadeDasPagas }
  /** ⭐ R152 — o número do grupo ANTES da lista chegar é o do cartão (nunca '…') */
  totaisIniciais?: Partial<Record<Grupo, { n: number; v: number }>>
  categorias: Array<{ id: string; name: string; type?: string }>
  contas: Array<{ id: string; name: string }>
  /** ⭐ R95 — "selecionar todas do filtro" (era o checkbox do cabeçalho da tabela velha) */
  selecaoDoFiltro: { estado: 'NENHUMA' | 'PARCIAL' | 'TODAS' | 'CARREGANDO'; marcarTodas: () => void; limpar: () => void }
  /** o histórico pedido pelo menu abre o ACORDEÃO da linha */
  abrirLinha: string | null
  onAbrirLinha: (id: string | null) => void
}

const CABECALHO: Array<{ c: ColunaDaLei | null; rotulo: string; alinha?: 'center' | 'right' }> = [
  { c: 'estado', rotulo: 'STATUS' }, { c: 'vence', rotulo: 'VENCEU' }, { c: 'favorecido', rotulo: 'FAVORECIDO · DESCRIÇÃO' },
  { c: 'pagamento', rotulo: 'PAGAMENTO', alinha: 'center' }, { c: 'categoria', rotulo: 'CATEGORIA' }, { c: 'conta', rotulo: 'CONTA DE SAÍDA' },
  { c: 'valor', rotulo: 'VALOR', alinha: 'right' }, { c: null, rotulo: '' },
]

export function ListaDaLei(p: ListaDaLeiProps) {
  const sf = p.selecaoDoFiltro
  const todas = (
    <button type="button" role="checkbox" aria-checked={sf.estado === 'TODAS' ? true : sf.estado === 'PARCIAL' ? 'mixed' : false}
      disabled={sf.estado === 'CARREGANDO'} onClick={() => (sf.estado === 'NENHUMA' ? sf.marcarTodas() : sf.limpar())}
      className="flex items-center gap-[6px] whitespace-nowrap text-[10.5px] font-extrabold tracking-[.06em]" style={{ color: PELE_CONTAS.ink3 }}
      data-selecionar-todas-do-filtro aria-label="Selecionar todas do filtro">
      <span className="flex h-[15px] w-[15px] flex-none items-center justify-center rounded-full text-[10px]"
        style={sf.estado === 'NENHUMA' ? { border: `1.5px solid ${PECAS.hdot}` } : { background: PELE_CONTAS.ind, color: PECAS.tintaClara }}>
        {sf.estado === 'CARREGANDO' ? '◌' : sf.estado === 'TODAS' ? '✓' : sf.estado === 'PARCIAL' ? '−' : ''}
      </span>
      {sf.estado === 'NENHUMA' ? 'TODAS DO FILTRO' : 'LIMPAR SELEÇÃO'}
    </button>
  )
  return (
    <div data-lista-da-lei>
      <div className="mb-1 flex justify-end px-3">{todas}</div>
      {/* cabeçalho ordenável (R95: ordenar por TODA coluna) — só no telão */}
      <div className="hidden gap-[11px] border-b px-3 pb-2 pt-1 text-[10.5px] font-extrabold tracking-[.08em] md:grid"
        style={{ gridTemplateColumns: LINHA.colunas, color: PELE_CONTAS.ink3, borderColor: PELE_CONTAS.line }} data-cabecalho-da-lei>
        {CABECALHO.map((h, i) => {
          const on = h.c && p.coluna?.c === h.c
          return (
            <button key={i} type="button" disabled={!h.c} className="whitespace-nowrap text-left disabled:cursor-default"
              style={{ textAlign: h.alinha ?? 'left', color: on ? PELE_CONTAS.ink : undefined }}
              onClick={() => h.c && p.onColuna(on ? (p.coluna!.dir === 'asc' ? { c: h.c, dir: 'desc' } : null) : { c: h.c, dir: 'asc' })}
              data-ordenar={h.c ?? undefined}>
              {h.rotulo} {h.c && <i className="not-italic font-normal" style={{ color: on ? PELE_CONTAS.ind : LINHA.cabecalhoMudo }}>{on ? (p.coluna!.dir === 'asc' ? '↑' : '↓') : '⇅'}</i>}
            </button>
          )
        })}
      </div>
      {p.coluna && (
        <div className="px-3 pt-2 text-[11.5px]" style={{ color: PELE_CONTAS.ink2 }}>
          ordenado pela coluna dentro de cada grupo · <button type="button" className="font-extrabold" style={{ color: PELE_CONTAS.ind }} onClick={() => p.onColuna(null)} data-volta-ordem-da-lei>× volta à ordem da lei</button>
        </div>
      )}
      {p.grupos.map((g) => <GrupoDaLei key={g} grupo={g} {...p} />)}
    </div>
  )
}

function GrupoDaLei(p: ListaDaLeiProps & { grupo: Grupo }) {
  const { grupo: g } = p
  const [linhas, setLinhas] = useState<PayableRow[]>([])
  const [total, setTotal] = useState<{ n: number; v: number } | null>(null)
  const [carregando, setCarregando] = useState(false)
  const [erro, setErro] = useState(false)
  const pagina = useRef(0)
  const fim = useRef<HTMLDivElement | null>(null)
  const aberto = !p.fechados.has(g)
  const params = useCallback(
    () => paramsDoGrupo(p.paramsBase(), g, p.status, p.recorteDasPagas),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [p.paramsBase, g, p.status, p.recorteDasPagas],
  )
  const chave = `${params().toString()}|${p.coluna?.c ?? ''}|${p.coluna?.dir ?? ''}|${p.versao}`

  const carregar = useCallback(async (zerar: boolean) => {
    setCarregando(true); setErro(false)
    const n = zerar ? 1 : pagina.current + 1
    const qs = params()
    qs.set('soLinhas', '1'); qs.set('page', String(n)); qs.set('limit', String(LOTE_DA_ROLAGEM))
    if (p.coluna) { qs.set('coluna', p.coluna.c); qs.set('sortDir', p.coluna.dir) } else qs.set('ordem', 'lei')
    const r = await fetchJson<{ items: PayableRow[]; paginacao: { total: number; totalValor: number } }>(`/api/contas-a-pagar?${qs}`)
    setCarregando(false)
    if (!r.ok || !r.data) { setErro(true); return }
    pagina.current = n
    setLinhas((prev) => (zerar ? r.data!.items : [...prev, ...r.data!.items.filter((x) => !prev.some((y) => y.id === x.id))]))
    const t = { n: r.data.paginacao.total, v: r.data.paginacao.totalValor }
    setTotal(t); p.onTotal(g, t)
    p.onValores(r.data.items.map((x) => ({ id: x.id, amount: x.amount })))
    p.onLinhas(r.data.items)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave])

  useEffect(() => { pagina.current = 0; void carregar(true) }, [carregar])
  useEffect(() => () => p.onTotal(g, null), []) // eslint-disable-line react-hooks/exhaustive-deps

  const temMais = total !== null && aindaTem(linhas.length, total.n)
  // ⭐ R97 — rolagem contínua: quando o fim do grupo aparece, o próximo lote chega sozinho
  useEffect(() => {
    if (!aberto || !temMais || carregando || !fim.current || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) void carregar(false) }, { rootMargin: '600px' })
    io.observe(fim.current)
    return () => io.disconnect()
  }, [aberto, temMais, carregando, carregar])

  const placar = placarDoGrupo(g, new Date(), g === 'PAGA' ? p.pagasMeta : undefined)
  const letra = LETRA_DO_GRUPO[g]
  const tot = total ?? p.totaisIniciais?.[g] ?? { n: 0, v: 0 }
  const marcadasDoGrupo = linhas.filter((l) => p.selection[l.id]).length
  const [marcando, setMarcando] = useState(false)
  async function marcarGrupo() {
    if (marcadasDoGrupo > 0 && total && marcadasDoGrupo >= Math.min(total.n, linhas.length)) {
      const next = { ...p.selection }
      for (const l of linhas) delete next[l.id]
      p.onSelection(next); return
    }
    setMarcando(true)
    const r = await fetchJson<SelecaoDoFiltro>(`/api/contas-a-pagar/ids?${params()}`)
    setMarcando(false)
    if (!r.ok || !r.data) return
    p.onValores(r.data.pares)
    const next = { ...p.selection }
    for (const par of r.data.pares) next[par.id] = true
    p.onSelection(next)
  }

  return (
    <section className="mt-[10px]" data-grupo={g} id={`grupo-${g}`}>
      {/* ⭐ PELE v1.1② — o cabeçalho do grupo PINTADO da cor do grupo: nome · N · total · período (zero prosa) */}
      <div role="button" tabIndex={0} onClick={() => p.onAlternar(g)} onKeyDown={(e) => { if (e.key === 'Enter') p.onAlternar(g) }}
        className="relative mb-1 flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 rounded-[12px] px-3 py-[9px] text-[10.5px] font-extrabold tracking-[.05em] md:text-[11.5px]"
        style={{ background: `var(--cap-gh-${letra})`, color: `var(--cap-valor-${letra})` }} data-placar={g} data-recolher={g} aria-expanded={aberto}>
        <button type="button" onClick={(e) => { e.stopPropagation(); void marcarGrupo() }} aria-label={`Selecionar o grupo ${placar.nome}`} data-marcar-grupo={g}
          className="relative z-[1] h-[17px] w-[17px] flex-none rounded-full text-[10px] font-extrabold"
          style={marcadasDoGrupo ? { background: 'var(--cap-ind)', color: 'var(--cap-k-hero-kv)' } : { border: '1.5px solid currentColor', opacity: 0.55 }}>
          {marcando ? '◌' : marcadasDoGrupo ? '✓' : ''}
        </button>
        <span className="tabular-nums" data-contagem-do-grupo={g}>{placar.nome} · {tot.n} · <span data-total-do-grupo={g}>{brl(tot.v)}</span></span>
        {placar.sub && <span className="truncate font-bold tabular-nums opacity-80">· {placar.sub}</span>}
        <span className="ml-auto text-[13px] font-extrabold">{aberto ? '⌃' : '⌄'}</span>
      </div>

      {aberto && (
        <div>
          {blocosDaNota(linhas).map((b) => (b.irmas.length > 1
            ? <IrmasDaNota key={`nota-${b.chave}`} irmas={b.irmas} {...p} />
            : <LinhaDaLeiView key={b.irmas[0]!.id} row={b.irmas[0]!} {...p} />))}
          {erro && <div className="px-3 py-2 text-[12.5px]" style={{ color: PELE_CONTAS.ros }}>não consegui ler este grupo · <button type="button" className="font-extrabold underline" onClick={() => void carregar(linhas.length === 0)}>tentar de novo</button></div>}
          {total && total.n === 0 && !carregando && <div className="px-3 py-3 text-[12.5px] font-bold tabular-nums" style={{ color: 'var(--cap-ink3)' }} data-grupo-vazio={g}>0 contas · R$ 0,00</div>}
          {temMais && (
            <div ref={fim} className="px-3 py-[11px] text-[13px] font-bold tabular-nums" style={{ color: PELE_CONTAS.ind }} data-rolagem-continua={g}>
              <button type="button" onClick={() => void carregar(false)} disabled={carregando}>
                {carregando ? 'trazendo as próximas…' : `abrir as outras ${total!.n - linhas.length} aqui mesmo ⌄`}
              </button>
            </div>
          )}
          {!temMais && carregando && <div className="px-3 py-2 text-[12px]" style={{ color: PELE_CONTAS.ink3 }}>lendo…</div>}
        </div>
      )}
    </section>
  )
}

/**
 * ⭐ R161 ⑬ — as IRMÃS do rateio (uma nota, N contas de categoria) andam JUNTAS na mesa: o bloco nasce na posição
 * da 1ª irmã do lote e expande para as linhas comuns (cada uma segue selecionável, pagável, com o seu histórico).
 * Irmã sozinha no lote (a outra caiu em outro grupo/página) é linha comum — nunca um bloco de 1.
 */
export function blocosDaNota<T extends { id: string; grupoDaNota?: string | null }>(linhas: readonly T[]): Array<{ chave: string; irmas: T[] }> {
  const por = new Map<string, T[]>()
  for (const r of linhas) if (r.grupoDaNota) por.set(r.grupoDaNota, [...(por.get(r.grupoDaNota) ?? []), r])
  const vistos = new Set<string>()
  const out: Array<{ chave: string; irmas: T[] }> = []
  for (const r of linhas) {
    const g = r.grupoDaNota
    if (g && (por.get(g)?.length ?? 0) > 1) {
      if (vistos.has(g)) continue
      vistos.add(g); out.push({ chave: g, irmas: por.get(g)! })
    } else out.push({ chave: r.id, irmas: [r] })
  }
  return out
}

function IrmasDaNota(p: ListaDaLeiProps & { irmas: PayableRow[] }) {
  const [aberto, setAberto] = useState(false)
  const r0 = p.irmas[0]!
  const l0 = linhaDaLei(r0 as unknown as LinhaFonte)
  const total = p.irmas.reduce((s, r) => s + Math.round(r.amount * 100), 0) / 100
  const nota = r0.numeroNota ? ` · nº ${r0.numeroNota}` : ''
  return (
    <div data-irmas-da-nota={r0.grupoDaNota}>
      <button type="button" onClick={() => setAberto((x) => !x)} aria-expanded={aberto}
        className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 rounded-[12px] px-3 py-[9px] text-left text-[12.5px] font-bold"
        style={{ background: LINHA.acordeao, color: PELE_CONTAS.ink }}>
        <span className="text-[13px] font-extrabold" style={{ color: PELE_CONTAS.ind }}>{aberto ? '⌃' : '⌄'}</span>
        <span className="truncate">{l0.favorecido}{nota}</span>
        <span className="inline-flex whitespace-nowrap rounded-full px-[9px] py-[3px] text-[10.5px] font-extrabold" style={{ background: CHIP_DE_ORIGEM.NOTA.fundo, color: CHIP_DE_ORIGEM.NOTA.tinta }} data-irmas-n={p.irmas.length}>
          {r0.notaAnexo ? '📎 ' : ''}{p.irmas.length} linhas
        </span>
        <span className="ml-auto tabular-nums font-extrabold" data-irmas-total>{l0.vence ? `${l0.vence} · ` : ''}− {brl(total)}</span>
      </button>
      {aberto && p.irmas.map((r) => <LinhaDaLeiView key={r.id} row={r} {...p} />)}
    </div>
  )
}

/** ⭐ PELE v1.1② — o status em CHIP CHEIO da cor do estado (`.st.h/.a/.p` da lei; vencida rose) */
function Pilula({ estado, texto }: { estado: Grupo; texto: string }) {
  return <span className="inline-block whitespace-nowrap rounded-full px-[10px] py-1 text-[9.5px] font-extrabold tracking-[.04em]" style={{ background: `var(--cap-fio-${LETRA_DO_GRUPO[estado]})`, color: 'var(--cap-k-hero-kv)' }} data-pilula={estado}>{texto}</span>
}

/** a letra do estado nos tokens da mesa (`--cap-fio-*`, `--cap-zebra-*`, `--cap-valor-*`, `--cap-gh-*`) */
export const LETRA_DO_GRUPO: Record<Grupo, 'v' | 'h' | 'a' | 'p'> = { VENCIDA: 'v', VENCE_HOJE: 'h', A_PAGAR: 'a', PAGA: 'p' }

function ChipDaLinha({ c }: { c: Linha['chips'][number] }) {
  const t = CHIP_DE_ORIGEM[c.tipo]
  const el = <span className="inline-flex items-center gap-[5px] whitespace-nowrap rounded-full px-[9px] py-[3px] text-[10.5px] font-extrabold tracking-[.04em]" style={{ background: t.fundo, color: t.tinta }} data-chip-origem={c.tipo}>{c.texto}</span>
  return c.href ? <a href={c.href} target={c.tipo === 'NOTA' ? '_blank' : undefined} rel={c.tipo === 'NOTA' ? 'noopener' : undefined} onClick={(e) => e.stopPropagation()} title={c.tipo === 'NOTA' ? 'abrir a nota anexada' : 'ver a nota que gerou esta conta'}>{el}</a> : el
}

/** ⭐ R98 — a conta de saída: o aviso "⚠ sem banco" mora AQUI e só aqui (uma vez por linha) */
function ContaDeSaida({ l }: { l: Linha }) {
  if (l.contaDeSaida.tipo === 'conta') return <span className="whitespace-nowrap text-[12px] tabular-nums" style={{ color: PELE_CONTAS.ink2 }} data-conta-saida>{l.contaDeSaida.nome}{l.contaDeSaida.confere ? ' ✓' : ''}</span>
  // ⭐ R161 ④ — a PREVISTA: de onde vai sair (sem ✓: nada saiu ainda)
  if (l.contaDeSaida.tipo === 'prevista') return <span className="whitespace-nowrap text-[12px] tabular-nums" style={{ color: PELE_CONTAS.ink3 }} data-conta-saida="prevista">prevista · {l.contaDeSaida.nome}</span>
  return <span className="inline-flex whitespace-nowrap rounded-full px-[9px] py-[3px] text-[10.5px] font-extrabold" style={{ background: CHIP_DE_ORIGEM.AVISO.fundo, color: CHIP_DE_ORIGEM.AVISO.tinta }} data-conta-saida="sem-banco" data-testid="selo-sem-banco">⚠ sem banco</span>
}

export function LinhaDaLeiView(p: ListaDaLeiProps & { row: PayableRow }) {
  const r = p.row
  const l = useMemo(() => linhaDaLei(r as unknown as LinhaFonte), [r])
  const aberta = p.abrirLinha === r.id
  const [painel, setPainel] = useState<'categoria' | 'declarar' | null>(null)
  const [busca, setBusca] = useState('')
  const [salvando, setSalvando] = useState(false)
  const marcada = !!p.selection[r.id]
  const paga = l.estado === 'PAGA'
  const letra = LETRA_DO_GRUPO[l.estado]
  const corDoValor = `var(--cap-valor-${letra})`
  const alternar = () => { const n = { ...p.selection }; if (marcada) delete n[r.id]; else n[r.id] = true; p.onSelection(n) }
  const cats = p.categorias.filter((c) => (!c.type || c.type === 'EXPENSE') && c.name.toLowerCase().includes(busca.toLowerCase())).slice(0, 12)
  async function escolherCategoria(id: string) { setSalvando(true); try { await p.onCategoria(r, id); setPainel(null) } finally { setSalvando(false) } }
  async function declarar(id: string) { setSalvando(true); try { await p.onDeclarar(r, id); setPainel(null) } finally { setSalvando(false) } }

  const categoria = l.categoria
    ? <button type="button" onClick={(e) => { e.stopPropagation(); setPainel(painel === 'categoria' ? null : 'categoria') }} className="inline-block max-w-full truncate whitespace-nowrap rounded-full px-[11px] py-[5px] text-[12px] font-bold" style={{ background: PELE_CONTAS.verbg, color: PELE_CONTAS.ver }} data-categoria>{l.categoria}</button>
    : <button type="button" onClick={(e) => { e.stopPropagation(); setPainel(painel === 'categoria' ? null : 'categoria') }} className="inline-block whitespace-nowrap rounded-full px-[11px] py-[5px] text-[12px] font-extrabold" style={{ background: PELE_CONTAS.ambbg, color: PELE_CONTAS.amb }} data-dar-nome>dar nome ⌄</button>
  const declararBtn = l.declarar && (
    <button type="button" onClick={(e) => { e.stopPropagation(); setPainel(painel === 'declarar' ? null : 'declarar') }} className="whitespace-nowrap rounded-full px-[11px] py-[5px] text-[11.5px] font-extrabold text-white"
      style={{ background: DECLARA.fundo, boxShadow: DECLARA.sombra }} data-declarar-conta={r.id}>declarar conta de saída</button>
  )
  const acoes = (
    <span className="flex items-center justify-end gap-[7px]" onClick={(e) => e.stopPropagation()}>
      {declararBtn}
      <a href={`/conciliacao?conta=${r.id}`} title="Procurar no extrato" aria-label={`Procurar no extrato: ${l.favorecido}`} data-testid={`row-procurar-extrato-${r.id}`}
        className="flex h-[26px] w-[26px] flex-none items-center justify-center rounded-[8px] text-[13px]" style={{ background: LINHA.mesa, color: PELE_CONTAS.ink2 }}>⌕</a>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button type="button" aria-label="Ações da conta" data-testid={`row-actions-${r.id}`} className="flex h-[26px] w-[26px] flex-none items-center justify-center rounded-[8px] text-[13px]" style={{ background: LINHA.mesa, color: PELE_CONTAS.ink2 }}>⋯</button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-[265px] rounded-[16px] p-2">
          <DropdownMenuItem onSelect={() => p.onEdit(r)} data-testid="row-action-edit">✎ Editar</DropdownMenuItem>
          {!paga && <DropdownMenuItem onSelect={() => p.onMarkPaid(r)} data-testid="row-action-mark-paid">✓ Marcar como paga</DropdownMenuItem>}
          <DropdownMenuItem asChild data-testid="row-action-procurar-extrato"><a href={`/conciliacao?conta=${r.id}`}>⌕ Procurar no extrato…</a></DropdownMenuItem>
          {paga && <DropdownMenuItem onSelect={() => p.onMarkUnpaid(r)} data-testid="row-action-mark-unpaid">↺ Marcar como não paga</DropdownMenuItem>}
          {!paga && <DropdownMenuItem onSelect={() => p.onEfetivar(r)} data-testid="row-action-efetivar">🏦 Efetivar com banco…</DropdownMenuItem>}
          <DropdownMenuItem onSelect={() => p.onAbrirLinha(aberta ? null : r.id)} data-testid="row-action-historico">🕓 Histórico da conta</DropdownMenuItem>
          {!r.recurringScheduleId && <DropdownMenuItem onSelect={() => p.onAgendarRepeticao(r)} data-testid="row-action-agendar">⟳ Agendar repetição</DropdownMenuItem>}
          <DropdownMenuItem onSelect={() => p.onDuplicate(r)} data-testid="row-action-duplicate">⧉ Duplicar</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => p.onDelete(r)} className="text-red-600" data-testid="row-action-delete">🗑 Excluir</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <button type="button" role="checkbox" aria-checked={marcada} aria-label={`Selecionar ${l.favorecido}`} onClick={alternar} data-selecionar={r.id}
        className="relative h-[17px] w-[17px] flex-none rounded-full text-[11px] font-extrabold"
        style={marcada ? { background: PELE_CONTAS.ind, color: PECAS.tintaClara } : { border: `1.5px solid ${PECAS.hdot}` }}>{marcada ? '✓' : ''}</button>
    </span>
  )
  const vence = (
    <span className="text-[12.5px] tabular-nums">
      <b className="block text-[15px]">{l.vence ?? 'sem data'}</b>
      {l.atrasoDias !== null && <span className="mt-[2px] inline-block whitespace-nowrap rounded-full px-[7px] py-px text-[10.5px] font-extrabold" style={{ background: PELE_CONTAS.rosbg, color: PELE_CONTAS.ros }} data-atraso>{l.atrasoDias} {l.atrasoDias === 1 ? 'dia' : 'dias'}</span>}
    </span>
  )
  const quem = (
    <span className="min-w-0">
      <b className="block truncate text-[13px] font-extrabold" data-favorecido>{l.favorecido}</b>
      <span className="mt-px flex flex-wrap items-center gap-[6px] text-[11.5px]" style={{ color: PELE_CONTAS.ink3 }}>
        {l.chips.map((c, i) => <ChipDaLinha key={i} c={c} />)}
        {l.descricao && <span className="truncate" data-descricao>{l.descricao}</span>}
      </span>
    </span>
  )
  const valor = <span className="whitespace-nowrap text-right text-[13.5px] font-extrabold tabular-nums" style={{ color: corDoValor }} data-valor-da-linha>{l.valor}</span>
  // ⭐ R159 — o meio: sem meio → "meio ⌄" âmbar; com meio → chip (editável); paga no caixa → "dinheiro ✓" (fato)
  const meio = p.onMeio
    ? <MeioNaLinha meio={l.meio.meio} fato={l.meio.fato} onEscolher={(m) => void p.onMeio!(r, m)} testid={`row-meio-${r.id}`} />
    : <ChipDoMeio meio={l.meio.meio} fato={l.meio.fato}>{l.meio.meio ? undefined : 'meio ⌄'}</ChipDoMeio>

  return (
    <div data-linha-da-lei={r.id} data-estado={l.estado}>
      {/* telão: as 8 colunas da lei */}
      <div onClick={() => p.onAbrirLinha(aberta ? null : r.id)}
        className="cap-mt-linha relative hidden cursor-pointer items-center gap-[11px] border-b px-3 py-[11px] md:grid"
        style={{ gridTemplateColumns: LINHA.colunas, borderColor: 'var(--cap-mt-fio)', background: `var(--cap-zebra-${letra})`, borderLeft: `3px solid var(--cap-fio-${letra})` }} data-fio={letra}>
        <span><Pilula estado={l.estado} texto={l.pill} /></span>
        {vence}
        {quem}
        <span className="flex flex-col items-center gap-[3px] text-center text-[12.5px] tabular-nums" style={{ color: PELE_CONTAS.ink3 }} data-pagamento>
          <span>{l.pagamento ?? 'aberta'}</span>
          <span onClick={(e) => e.stopPropagation()} data-meio-da-linha>{meio}</span>
        </span>
        <span className="min-w-0" onClick={(e) => e.stopPropagation()}>{categoria}</span>
        <span className="min-w-0"><ContaDeSaida l={l} /></span>
        {valor}
        {acoes}
      </div>
      {/* celular: a linha compacta da lei (`.prow`) */}
      <div onClick={() => p.onAbrirLinha(aberta ? null : r.id)} className="flex items-center gap-[10px] border-b px-2 py-[11px] md:hidden" style={{ borderColor: 'var(--cap-mt-fio)', background: `var(--cap-zebra-${letra})`, borderLeft: `3px solid var(--cap-fio-${letra})` }}>
        <span className="min-w-0 flex-1">
          <b className="block truncate text-[13.5px]">{l.favorecido}</b>
          <span className="mt-px flex flex-wrap items-center gap-[6px] text-[11px] tabular-nums" style={{ color: PELE_CONTAS.ink3 }}>
            {l.vence ?? 'sem data'}{l.atrasoDias !== null && <> · {l.atrasoDias}d</>}
            {l.chips.map((c, i) => <ChipDaLinha key={i} c={c} />)}
            <span onClick={(e) => e.stopPropagation()}>{meio}</span>
            <ContaDeSaida l={l} />
          </span>
        </span>
        <span className="text-right">
          <b className="block whitespace-nowrap text-[14.5px] tabular-nums" style={{ color: corDoValor }}>{l.valor}</b>
          <span className="mt-[3px] inline-block"><Pilula estado={l.estado} texto={l.pill} /></span>
        </span>
        {acoes}
      </div>

      {/* dar nome / declarar — inline, logo abaixo da linha */}
      {painel === 'categoria' && (
        <div className="mx-1 mb-2 flex flex-wrap gap-2 rounded-[14px] border bg-white p-[10px]" style={{ borderColor: PELE_CONTAS.line, boxShadow: PELE_CONTAS.sh }} data-menu-dar-nome={r.id}>
          <input autoFocus value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="buscar categoria…" className="rounded-full px-[13px] py-[7px] text-[12.5px] outline-none" style={{ background: PELE_CONTAS.indbg }} />
          {cats.map((c) => <button key={c.id} type="button" disabled={salvando} onClick={() => void escolherCategoria(c.id)} className="rounded-full px-[13px] py-[7px] text-[12.5px] font-bold" style={{ background: LINHA.mesa }} data-opcao-categoria={c.id}>{c.name}</button>)}
          <span className="py-[7px] text-[12px] font-bold tabular-nums" style={{ color: 'var(--cap-ink3)' }} data-contagem-categorias>{cats.length} de {p.categorias.filter((c) => !c.type || c.type === 'EXPENSE').length} categorias</span>
        </div>
      )}
      {painel === 'declarar' && (
        <div className="mx-1 mb-2 flex flex-wrap items-center gap-2 rounded-[14px] border bg-white p-[10px]" style={{ borderColor: PELE_CONTAS.line, boxShadow: PELE_CONTAS.sh }} data-menu-declarar={r.id}>
          <span className="text-[12px] font-bold" style={{ color: PELE_CONTAS.ink2 }}>saiu de qual conta?</span>
          {p.contas.map((c) => <button key={c.id} type="button" disabled={salvando} onClick={() => void declarar(c.id)} className="rounded-full px-[13px] py-[7px] text-[12.5px] font-bold" style={{ background: PELE_CONTAS.ambbg, color: PELE_CONTAS.amb }} data-opcao-conta={c.id}>{c.name}</button>)}
        </div>
      )}

      {/* ⭐ R66/R94 — o acordeão: detalhe + histórico, na própria linha */}
      {aberta && <Acordeao empresaId={p.empresaId} row={r} l={l} />}
    </div>
  )
}

function Acordeao({ empresaId, row, l }: { empresaId: string; row: PayableRow; l: Linha }) {
  const [atos, setAtos] = useState<AtoDaHistoria[] | null>(null)
  const [erro, setErro] = useState(false)
  useEffect(() => {
    let vivo = true
    void fetchComTimeout<{ atos: AtoDaHistoria[] }>(`/api/empresas/${empresaId}/contas-pagar/${row.id}/historia`).then((r) => { if (vivo) { if (r.ok && r.data) setAtos(r.data.atos); else setErro(true) } })
    return () => { vivo = false }
  }, [empresaId, row.id])
  return (
    <div className="mx-1 mb-2 mt-[2px] rounded-[14px] px-4 py-[13px]" style={{ background: LINHA.acordeao }} data-acordeao={row.id}>
      <div className="mb-2 text-[12px]" style={{ color: PELE_CONTAS.ink2 }}>
        <b style={{ color: PELE_CONTAS.ink }}>{row.description}</b>
        {row.notes ? <> · {row.notes}</> : null}
        {' · '}valor <b className="tabular-nums" style={{ color: PELE_CONTAS.ink }}>{brl(l.valorNum)}</b>
        {row.numeroNota ? <> · nº <b className="tabular-nums" style={{ color: PELE_CONTAS.ink }}>{row.numeroNota}</b></> : null}
        {/* ⭐ R161 ⑪ — a nota mora na conta: abre do histórico */}
        {row.notaAnexo ? <> · <a href={row.notaAnexo.href} target="_blank" rel="noopener" className="font-extrabold underline" style={{ color: PELE_CONTAS.ind }} data-abrir-nota={row.id}>📎 abrir a nota</a></> : null}
      </div>
      <div className="text-[12px] leading-[1.8]" style={{ color: PELE_CONTAS.ink2 }} data-historia>
        {erro && <span style={{ color: PELE_CONTAS.ros }}>não consegui ler o rastro</span>}
        {!atos && !erro && <span style={{ color: PELE_CONTAS.ink3 }}>lendo o rastro…</span>}
        {atos?.map((a, i) => (
          <div key={i} className="flex items-baseline gap-2">
            <span className="inline-block h-[7px] w-[7px] flex-none rounded-full" style={{ background: i === 0 ? PELE_CONTAS.ver : PECAS.hdot }} />
            <span className="flex-1">{a.ato}</span>
            <span className="text-[11px] tabular-nums" style={{ color: PELE_CONTAS.ink3 }}>{a.quando ? new Date(a.quando).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : ''}{a.quem ? ` · ${a.quem}` : ''}</span>
          </div>
        ))}
      </div>
    </div>
  )
}
