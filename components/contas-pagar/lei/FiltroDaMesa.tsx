'use client'

/**
 * ⭐⭐⭐ R96 — O FILTRO MORA NA MESA DA TABELA (lei v5, `docs/contas-referencia.html` `.filtros`).
 * UMA faixa só, colada na lista:
 *   [Todas | Vencidas N | Hoje N | A vencer N | Pagas no mês] [busca] [período de→até + hoje·7d·mês]
 *   [Pendentes ⌄] [mais ⌄ = visões salvas + filtro custom] [− recolher grupos] [N contas · R$]
 * ⛔ As abas soltas do topo MORRERAM (viraram este segmentado); o "+ Nova" delas também (a função
 * vive no "+ Nova conta"). O "A vencer 7d" vive como o atalho "7d" — a MESMA porta da visão antiga.
 */
import { FILTROS_DE_MEIO, ROTULO_DO_MEIO, type FiltroDeMeio } from '@/lib/contas-pagar/meio'
import { useState } from 'react'
import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover'
import {
  DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuLabel,
} from '@/components/ui/dropdown-menu'
import { ABAS, periodoDoAtalho, type Aba, type Atalho } from '@/lib/contas-pagar/lista-da-lei'
import { PELE_CONTAS, LINHA, PECAS } from '@/lib/contas-pagar/pele-das-contas'
import { ROTULO_PAGAS, ROTULO_RECORTE } from '@/lib/contas-pagar/rotulos'
import type { CustomSavedView } from '@/lib/contas-pagar/use-saved-views'
import type { EscopoDaLista } from '@/lib/contas-pagar/escopo'

const brl = (n: number) => `R$ ${n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const br = (iso: string) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '')

export type StatusDoFiltro = 'TODOS' | 'PENDING' | 'RECONCILED' | 'IGNORED'
const ROTULO_DO_FILTRO_DE_MEIO: Record<FiltroDeMeio, string> = { ...ROTULO_DO_MEIO, sem: 'sem meio' }
const ROTULO_STATUS: Record<StatusDoFiltro, string> = { PENDING: 'Pendentes', RECONCILED: ROTULO_PAGAS, IGNORED: 'Ignoradas', TODOS: 'Todos os status' }

export interface FiltroDaMesaProps {
  aba: Aba
  contagens: Record<Aba, number | null>
  onAba: (a: Aba) => void
  q: string
  onQ: (q: string) => void
  dataDe: string
  dataAte: string
  onPeriodo: (p: { dataDe: string; dataAte: string }) => void
  status: StatusDoFiltro
  onStatus: (s: StatusDoFiltro) => void
  /** sob a aba PAGAS o controle pergunta o RECORTE (todas · conciliadas · no caixa · aguardando — R156) */
  recorte?: EscopoDaLista
  onRecorte: (e: EscopoDaLista) => void
  /** ⭐ R159③ — o FILTRO por meio (só boleto, só pix…; "sem meio" também) */
  meio?: FiltroDeMeio
  onMeio: (m: FiltroDeMeio | undefined) => void
  visoes: CustomSavedView[]
  visaoAtiva: string | null
  onVisao: (v: CustomSavedView) => void
  onNovaVisao: () => void
  onRenomearVisao: (v: CustomSavedView) => void
  onDuplicarVisao: (v: CustomSavedView) => void
  onApagarVisao: (v: CustomSavedView) => void
  ativo: boolean
  onLimpar: () => void
  todosRecolhidos: boolean
  onRecolher: () => void
  total: { n: number; v: number }
  /** ⭐ v1.3 — a Σ que o título confere: abertas + pagas do mês = o total da mesa (só na aba Todas) */
  soma?: { abertas: number; pagas: number }
}

export function FiltroDaMesa(p: FiltroDaMesaProps) {
  const [de, setDe] = useState(p.dataDe)
  const [ate, setAte] = useState(p.dataAte)
  const atalho = (a: Atalho) => { const x = periodoDoAtalho(a); setDe(x.dataDe); setAte(x.dataAte); p.onPeriodo(x) }
  const sel = 'rounded-[12px] px-[14px] py-[9px] text-[12.5px] font-bold whitespace-nowrap'
  return (
    <div className="mb-[13px] flex flex-wrap items-center gap-[10px]" data-filtro-da-mesa data-testid="filters-bar">
      {/* as abas de estado, com a conta da RÉGUA DA TELA */}
      <div className="flex max-w-full gap-[2px] overflow-x-auto rounded-[12px] p-1 tabular-nums" style={{ background: LINHA.mesa }} role="tablist" data-abas>
        {ABAS.map((a) => {
          const on = p.aba === a.id
          const n = p.contagens[a.id]
          return (
            <button key={a.id} type="button" role="tab" aria-selected={on} onClick={() => p.onAba(a.id)} data-aba={a.id}
              className="whitespace-nowrap rounded-[9px] px-3 py-[7px] text-[12.5px] font-bold"
              style={on ? { background: PELE_CONTAS.card, color: PELE_CONTAS.ros, boxShadow: PELE_CONTAS.sh } : { color: PELE_CONTAS.ink2 }}>
              {a.rotulo}{n !== null && <> <b className="font-extrabold" data-conta-da-aba={a.id}>{n}</b></>}
            </button>
          )
        })}
      </div>

      {/* busca (nome, valor, vencimento, nº da nota — R93) */}
      <label className="flex min-w-[220px] flex-1 items-center gap-2 rounded-[12px] px-[13px] py-[9px] md:max-w-[340px]" style={{ background: LINHA.mesa }}>
        <span className="text-[13px]" style={{ color: PELE_CONTAS.ink3 }}>⌕</span>
        {/* ⭐ R189 ④ — Esc limpa; o ✕ limpa e devolve o foco ao campo (nunca rola, nunca recarrega) */}
        <input type="search" value={p.q} onChange={(e) => p.onQ(e.target.value)} placeholder="nome, valor, vencimento, nº da nota"
          onKeyDown={(e) => { if (e.key === 'Escape' && p.q) { e.preventDefault(); p.onQ('') } }}
          className="w-full border-0 bg-transparent text-[13px] outline-none [&::-webkit-search-cancel-button]:hidden" style={{ color: PELE_CONTAS.ink }} aria-label="Busca textual" data-testid="filter-q" />
        {p.q && (
          <button type="button" aria-label="limpar busca" data-testid="filter-q-limpar" className="text-[13px] leading-none"
            style={{ color: PELE_CONTAS.ink3 }}
            onMouseDown={(e) => e.preventDefault()}
            onClick={(e) => { p.onQ(''); (e.currentTarget.parentElement?.querySelector('input') as HTMLInputElement | null)?.focus({ preventScroll: true }) }}>✕</button>
        )}
      </label>

      {/* período: DATA ESPECÍFICA de → até + atalhos */}
      <Popover>
        <PopoverTrigger asChild>
          <button type="button" className={`${sel} tabular-nums`} style={{ background: LINHA.mesa, color: PELE_CONTAS.ink2 }} data-periodo>
            <b style={{ color: PELE_CONTAS.ink }}>{p.dataDe || p.dataAte ? (p.dataDe && p.dataAte ? `${br(p.dataDe)} → ${br(p.dataAte)}` : p.dataDe ? `de ${br(p.dataDe)} →` : `até ${br(p.dataAte)}`) : 'todas as datas'}</b> · hoje · 7d ⌄
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-[300px] rounded-[16px] p-3">
          <div className="mb-2 flex gap-2">
            {(['hoje', '7d', 'mes'] as Atalho[]).map((a) => (
              <button key={a} type="button" onClick={() => atalho(a)} className="rounded-full px-3 py-[6px] text-[12px] font-extrabold" style={{ background: PELE_CONTAS.indbg, color: PECAS.indTinta }} data-atalho={a}>
                {a === 'hoje' ? 'hoje' : a === '7d' ? '7 dias' : 'este mês'}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2 text-[11px] font-bold" style={{ color: PELE_CONTAS.ink3 }}>
            <label>de<input type="date" value={de} onChange={(e) => setDe(e.target.value)} className="mt-1 w-full rounded-[8px] border px-2 py-1 text-[13px]" data-periodo-de /></label>
            <label>até<input type="date" value={ate} onChange={(e) => setAte(e.target.value)} className="mt-1 w-full rounded-[8px] border px-2 py-1 text-[13px]" data-periodo-ate /></label>
          </div>
          <div className="mt-3 flex gap-2">
            <button type="button" onClick={() => p.onPeriodo({ dataDe: de, dataAte: ate })} className="rounded-full px-4 py-[7px] text-[12px] font-extrabold text-white" style={{ background: PELE_CONTAS.ind }} data-periodo-aplicar>aplicar</button>
            <button type="button" onClick={() => { setDe(''); setAte(''); p.onPeriodo({ dataDe: '', dataAte: '' }) }} className="rounded-full px-3 py-[7px] text-[12px] font-bold" style={{ color: PELE_CONTAS.ink2 }}>todas as datas</button>
          </div>
          <div className="mt-2 text-[11px]" style={{ color: PELE_CONTAS.ink3 }}>o período recorta pelo vencimento</div>
        </PopoverContent>
      </Popover>

      {/* ⭐ R159③ — meio: todos ⌄ (a régua é a da linha: paga no caixa = dinheiro) */}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button type="button" className={sel} style={{ background: LINHA.mesa, color: PELE_CONTAS.ink2 }} data-testid="filter-meio">
            meio: <b style={{ color: PELE_CONTAS.ink }}>{p.meio ? ROTULO_DO_FILTRO_DE_MEIO[p.meio] : 'todos'}</b> ⌄
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          <DropdownMenuItem onSelect={() => p.onMeio(undefined)}>todos</DropdownMenuItem>
          {FILTROS_DE_MEIO.map((m) => <DropdownMenuItem key={m} onSelect={() => p.onMeio(m)} data-filtro-meio={m}>{ROTULO_DO_FILTRO_DE_MEIO[m]}</DropdownMenuItem>)}
        </DropdownMenuContent>
      </DropdownMenu>

      {/* status — e, sob PAGAS, o recorte */}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button type="button" className={sel} style={{ background: LINHA.mesa, color: PELE_CONTAS.ink2 }} data-testid={p.aba === 'PAGA' ? 'filter-recorte-pagas' : 'filter-status'}>
            <b style={{ color: PELE_CONTAS.ink }}>{p.aba === 'PAGA' ? ROTULO_RECORTE[(p.recorte ?? 'PAGA') as keyof typeof ROTULO_RECORTE] ?? ROTULO_RECORTE.PAGA : ROTULO_STATUS[p.status]}</b> ⌄
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          {p.aba === 'PAGA'
            ? (['PAGA', 'PAGA_CONCILIADA', 'PAGA_NO_CAIXA', 'PAGA_AGUARDANDO'] as const).map((e) => <DropdownMenuItem key={e} onSelect={() => p.onRecorte(e)}>{ROTULO_RECORTE[e]}</DropdownMenuItem>)
            : (['PENDING', 'RECONCILED', 'IGNORED', 'TODOS'] as StatusDoFiltro[]).map((s) => <DropdownMenuItem key={s} onSelect={() => p.onStatus(s)}>{ROTULO_STATUS[s]}</DropdownMenuItem>)}
        </DropdownMenuContent>
      </DropdownMenu>

      {/* mais ⌄ = visões salvas + filtro custom */}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button type="button" className={sel} style={{ background: LINHA.mesa, color: PELE_CONTAS.ink2 }} data-mais-filtros>
            {p.visaoAtiva ? <b style={{ color: PELE_CONTAS.ink }}>{p.visoes.find((v) => v.id === p.visaoAtiva)?.name ?? 'visão'}</b> : 'mais'} ⌄
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-64">
          <DropdownMenuLabel>visões salvas</DropdownMenuLabel>
          {p.visoes.length === 0 && <div className="px-2 pb-1 text-[12px] tabular-nums" style={{ color: PELE_CONTAS.ink3 }}>0 visões salvas</div>}
          {p.visoes.map((v) => (
            <div key={v.id} className="flex items-center">
              <DropdownMenuItem className="flex-1" onSelect={() => p.onVisao(v)} data-visao={v.id}>{v.id === p.visaoAtiva ? '✓ ' : ''}{v.name}</DropdownMenuItem>
              <button type="button" className="px-2 text-[11px]" style={{ color: PELE_CONTAS.ink3 }} onClick={() => p.onRenomearVisao(v)} aria-label={`Renomear ${v.name}`}>✎</button>
              <button type="button" className="px-2 text-[11px]" style={{ color: PELE_CONTAS.ink3 }} onClick={() => p.onDuplicarVisao(v)} aria-label={`Duplicar ${v.name}`} data-duplicar-visao>⧉</button>
              <button type="button" className="px-2 text-[11px]" style={{ color: PELE_CONTAS.ros }} onClick={() => p.onApagarVisao(v)} aria-label={`Apagar ${v.name}`}>🗑</button>
            </div>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={p.onNovaVisao} data-filtro-custom>+ filtro custom (salvar como visão)</DropdownMenuItem>
          {p.ativo && <DropdownMenuItem onSelect={p.onLimpar} data-testid="filters-clear">limpar filtros</DropdownMenuItem>}
        </DropdownMenuContent>
      </DropdownMenu>

      <button type="button" onClick={p.onRecolher} className="whitespace-nowrap rounded-full px-3 py-[6px] text-[11.5px] font-extrabold"
        style={{ background: PELE_CONTAS.indbg, color: PELE_CONTAS.ind }} data-recolher-grupos title={p.todosRecolhidos ? 'abrir os grupos' : 'recolher os grupos'}>
        {p.todosRecolhidos ? '+ abrir grupos' : '− recolher grupos'}
      </button>

      {/* ⭐ v1.3 — o total da mesa vira o TÍTULO dela (gabarito: "AS CONTAS · 232 · R$ 317.129,89") */}
      <div className="mt-3 flex w-full flex-wrap items-center gap-[10px]">
        <span className="text-[12px] font-extrabold tracking-[.08em] tabular-nums" style={{ color: 'var(--cap-ink)' }} data-testid="filters-total">
          AS CONTAS · {p.total.n} · {brl(p.total.v)}
        </span>
        <span className="flex-1" />
        {p.soma && (() => {
          const confere = Math.abs(p.soma.abertas + p.soma.pagas - p.total.v) < 0.02
          return <span className="rounded-full px-[10px] py-1 text-[10.5px] font-bold tabular-nums" style={confere ? { background: 'var(--cap-verbg)', color: 'var(--cap-k-verde-kv)' } : { background: 'var(--cap-rosbg)', color: 'var(--cap-ros)' }} data-soma-da-mesa>
            abertas {brl(p.soma.abertas).replace('R$ ', '')} + pagas {brl(p.soma.pagas).replace('R$ ', '')} · Σ {confere ? 'confere ✓' : 'não fecha ⛔'}
          </span>
        })()}
      </div>
    </div>
  )
}
