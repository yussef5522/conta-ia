'use client'

/**
 * ⭐⭐ A BARRA DA MESA v2 (lei `docs/cap-referencia-v2.html`, C1–C9 + B4, 16/12/2026).
 *
 * `.tools`: as abas de estado (com a conta da régua da tela — "todas" sem número) + a busca.
 * `.tools2`: AS CONTAS · N · R$ (✓ do Σ) · a pílula-porta do VARRER (N sem categoria · R$ · varrer — some quando
 * zera ou com o varrer aberto, R197 ⑤) · período · meio · status/recorte · visões · recolher.
 * No celular os controles se recolhem atrás de "filtros" (REGRA 12: os mesmos objetos).
 *
 * ⛔ Os popovers são da FAMÍLIA (dentro da tela): o portal do Radix nascia fora do escopo da pele.
 */
import { useRef, useState, type ReactNode } from 'react'
import { escLimpaBusca, seguraFoco, limparEFocar } from '@/lib/ui/busca-que-nao-pula'
import { FILTROS_DE_MEIO, ROTULO_DO_MEIO, type FiltroDeMeio } from '@/lib/contas-pagar/meio'
import { periodoDoAtalho, type Aba, type Atalho } from '@/lib/contas-pagar/lista-da-lei'
import { ROTULO_PAGAS, ROTULO_RECORTE } from '@/lib/contas-pagar/rotulos'
import type { CustomSavedView } from '@/lib/contas-pagar/use-saved-views'
import type { EscopoDaLista } from '@/lib/contas-pagar/escopo'
import { MenuDaFamilia } from '@/components/familia/menu-da-familia'
import { IcBusca, IcCalendario, IcCheck, IcChevB, IcDuplicar, IcEditar, IcExcluir, IcFechar, IcFiltros, IcOlho, IcRecolher, IcSeta } from '@/components/contas-pagar/v2/icones'

export type StatusDoFiltro = 'TODOS' | 'PENDING' | 'RECONCILED' | 'IGNORED'
const ROTULO_DO_FILTRO_DE_MEIO: Record<FiltroDeMeio, string> = { ...ROTULO_DO_MEIO, sem: 'sem meio' }
const ROTULO_STATUS: Record<StatusDoFiltro, string> = { PENDING: 'pendentes', RECONCILED: ROTULO_PAGAS.toLowerCase(), IGNORED: 'ignoradas', TODOS: 'todos os status' }
const fmt = (n: number) => n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const br = (iso: string) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '')
/** os rótulos das abas na lei (minúsculos; "todas" não leva número) */
const ROTULO_DA_ABA: Record<Aba, string> = { TODAS: 'todas', VENCIDA: 'vencidas', VENCE_HOJE: 'hoje', A_PAGAR: 'a vencer', PAGA: 'pagas' }
const ORDEM_DAS_ABAS: Aba[] = ['TODAS', 'VENCIDA', 'VENCE_HOJE', 'A_PAGAR', 'PAGA']

export interface FiltroDaMesaProps {
  aba: Aba
  contagens: Record<Aba, number | null>
  onAba: (a: Aba) => void
  /** "dez" — a aba das pagas diz o mês (R203 ④: as pagas são fluxo) */
  mesCurto: string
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
  /** ⭐ a Σ que o título confere: abertas + pagas do mês = o total da mesa (só na aba Todas) */
  soma?: { abertas: number; pagas: number }
  /** ⭐ R197 ⑤ — a pílula-porta do VARRER (some quando zera e com o varrer aberto) */
  varrer?: { n: number; v: number; aberto: boolean; onAbrir: () => void } | null
  /** a busca do teclado (R203 ③ "/") */
  refBusca?: React.Ref<HTMLInputElement>
}

/** o popover da família, ancorado no gatilho */
function Pop({ gatilho, children, largura = 260, testid }: { gatilho: (abrir: () => void, aberto: boolean) => ReactNode; children: (fechar: () => void) => ReactNode; largura?: number; testid?: string }) {
  const [aberto, setAberto] = useState(false)
  const ref = useRef<HTMLDivElement | null>(null)
  return (
    <span className="relative inline-flex" data-testid={testid}>
      {gatilho(() => setAberto((x) => !x), aberto)}
      {aberto && (
        <span className="absolute left-0 top-[calc(100%+6px)] z-30" style={{ width: largura }}>
          <MenuDaFamilia ref={ref} onFechar={() => setAberto(false)} pararClique>{children(() => setAberto(false))}</MenuDaFamilia>
        </span>
      )}
    </span>
  )
}

export function FiltroDaMesa(p: FiltroDaMesaProps) {
  const [de, setDe] = useState(p.dataDe)
  const [ate, setAte] = useState(p.dataAte)
  const [filtrosAbertos, setFiltrosAbertos] = useState(false)
  const periodo = p.dataDe || p.dataAte ? (p.dataDe && p.dataAte ? `${br(p.dataDe)} → ${br(p.dataAte)}` : p.dataDe ? `de ${br(p.dataDe)}` : `até ${br(p.dataAte)}`) : 'todas as datas'
  const confere = p.soma ? Math.abs(p.soma.abertas + p.soma.pagas - p.total.v) < 0.02 : null
  return (
    <div data-filtro-da-mesa data-testid="filters-bar">
      <div className="tools" data-inv="C">
        {/* as abas de estado, com a conta da RÉGUA DA TELA */}
        <span className="tabs" role="tablist" data-abas data-inv="C1">
          {ORDEM_DAS_ABAS.map((a) => {
            const on = p.aba === a
            const n = a === 'TODAS' ? null : p.contagens[a]
            return (
              <button key={a} type="button" role="tab" aria-selected={on} className={`tab${on ? ' on' : ''}`} onClick={() => p.onAba(a)} data-aba={a}>
                {ROTULO_DA_ABA[a]}{a === 'PAGA' ? ` · ${p.mesCurto}` : ''}{n !== null && n !== undefined && <> <span className="n" data-conta-da-aba={a}>{n}</span></>}
              </button>
            )
          })}
        </span>
        <span className="sp" />
        {/* busca (nome, valor, vencimento, nº da nota — R93); Esc limpa; o ✕ limpa e devolve o foco (R189 ④) */}
        <label className="ctl find" data-inv="C2">
          <IcBusca />
          <input ref={p.refBusca} type="search" value={p.q} onChange={(e) => p.onQ(e.target.value)} placeholder="nome, valor, vencimento, nº da nota"
            onKeyDown={(e) => escLimpaBusca(e, p.q, () => p.onQ(''))}
            className="fi h-[17px] w-full min-w-0 border-0 bg-transparent leading-[17px] outline-none [&::-webkit-search-cancel-button]:hidden" aria-label="Busca textual" data-testid="filter-q" />
          {/* ⛔ R189 ① — o ✕ nasce com a altura do campo: aparecer não pode mexer 1 px na página */}
          {p.q && <button type="button" aria-label="limpar busca" data-testid="filter-q-limpar" className="inline-flex h-[17px] w-[17px] flex-none items-center justify-center" onMouseDown={seguraFoco} onClick={(e) => limparEFocar(e, () => p.onQ(''))}><IcFechar /></button>}
        </label>
      </div>

      <div className={`tools2 num${filtrosAbertos ? ' abre' : ''}`}>
        <span className="tot" data-testid="filters-total" data-inv="C8">AS CONTAS · <b>{p.total.n}</b> · <b>R$ {fmt(p.total.v)}</b>
          {confere === true && <i className="okk" data-soma-da-mesa="confere" title={`abertas ${fmt(p.soma!.abertas)} + pagas ${fmt(p.soma!.pagas)} · Σ confere`} data-inv="C9"><IcCheck s={12} w={2.8} /></i>}
          {confere === false && <span className="w-ros" data-soma-da-mesa="nao-fecha">· Σ não fecha ⛔</span>}
        </span>
        {p.varrer && p.varrer.n > 0 && !p.varrer.aberto && (
          <button type="button" className="ctl q num" onClick={p.varrer.onAbrir} data-banner-sem-categoria data-inv="B4">
            <b>{p.varrer.n}</b> sem categoria<span className="x"> · {fmt(p.varrer.v)}</span> · varrer<IcSeta />
          </button>
        )}
        <span className="sp" />
        <button type="button" className="ctl mob" onClick={() => setFiltrosAbertos((x) => !x)} aria-expanded={filtrosAbertos}><IcFiltros />filtros</button>

        <Pop largura={300} gatilho={(abrir) => <button type="button" className="ctl" onClick={abrir} data-periodo data-inv="C3"><IcCalendario s={14} />{periodo}<IcChevB /></button>}>
          {(fechar) => (
            <div className="p-[6px]">
              <div className="flex gap-[6px]">
                {(['hoje', '7d', 'mes'] as Atalho[]).map((a) => (
                  <button key={a} type="button" className="tab" onClick={() => { const x = periodoDoAtalho(a); setDe(x.dataDe); setAte(x.dataAte); p.onPeriodo(x); fechar() }} data-atalho={a}>
                    {a === 'hoje' ? 'hoje' : a === '7d' ? '7 dias' : 'este mês'}
                  </button>
                ))}
              </div>
              <div className="mt-[10px] grid grid-cols-2 gap-2">
                <label className="kl muted">de<input type="date" value={de} onChange={(e) => setDe(e.target.value)} className="inp mt-1 w-full" data-periodo-de /></label>
                <label className="kl muted">até<input type="date" value={ate} onChange={(e) => setAte(e.target.value)} className="inp mt-1 w-full" data-periodo-ate /></label>
              </div>
              <div className="mt-[10px] flex gap-2">
                <button type="button" className="btn ac sm" onClick={() => { p.onPeriodo({ dataDe: de, dataAte: ate }); fechar() }} data-periodo-aplicar>aplicar</button>
                <button type="button" className="btn ghost sm" onClick={() => { setDe(''); setAte(''); p.onPeriodo({ dataDe: '', dataAte: '' }); fechar() }}>todas as datas</button>
              </div>
            </div>
          )}
        </Pop>

        {/* ⭐ R159③ — meio (a régua é a da linha: paga no caixa = dinheiro) */}
        <Pop gatilho={(abrir) => <button type="button" className="ctl" onClick={abrir} data-testid="filter-meio" data-inv="C4">{p.meio ? <>meio · <b>{ROTULO_DO_FILTRO_DE_MEIO[p.meio]}</b></> : 'meio'}<IcChevB /></button>}>
          {(fechar) => (
            <>
              <button type="button" role="menuitem" className="mi" onClick={() => { p.onMeio(undefined); fechar() }}>todos</button>
              {FILTROS_DE_MEIO.map((m) => <button key={m} type="button" role="menuitem" className={`mi${p.meio === m ? ' hot' : ''}`} onClick={() => { p.onMeio(m); fechar() }} data-filtro-meio={m}>{ROTULO_DO_FILTRO_DE_MEIO[m]}</button>)}
            </>
          )}
        </Pop>

        {/* status — e, sob PAGAS, o recorte (R156) */}
        <Pop gatilho={(abrir) => (
          <button type="button" className="ctl" onClick={abrir} data-testid={p.aba === 'PAGA' ? 'filter-recorte-pagas' : 'filter-status'} data-inv="C5">
            {p.aba === 'PAGA' ? (ROTULO_RECORTE[(p.recorte ?? 'PAGA') as keyof typeof ROTULO_RECORTE] ?? ROTULO_RECORTE.PAGA).toLowerCase() : ROTULO_STATUS[p.status]}<IcChevB />
          </button>
        )}>
          {(fechar) => p.aba === 'PAGA'
            ? (['PAGA', 'PAGA_CONCILIADA', 'PAGA_NO_CAIXA', 'PAGA_AGUARDANDO'] as const).map((e) => <button key={e} type="button" role="menuitem" className="mi" onClick={() => { p.onRecorte(e); fechar() }}>{ROTULO_RECORTE[e].toLowerCase()}</button>)
            : (['PENDING', 'RECONCILED', 'IGNORED', 'TODOS'] as StatusDoFiltro[]).map((s) => <button key={s} type="button" role="menuitem" className="mi" onClick={() => { p.onStatus(s); fechar() }}>{ROTULO_STATUS[s]}</button>)}
        </Pop>

        {/* visões salvas + filtro custom */}
        <Pop largura={290} gatilho={(abrir) => (
          <button type="button" className="ctl" onClick={abrir} data-mais-filtros data-inv="C6"><IcOlho />{p.visaoAtiva ? <b>{p.visoes.find((v) => v.id === p.visaoAtiva)?.name ?? 'visão'}</b> : 'visões'}<IcChevB /></button>
        )}>
          {(fechar) => (
            <>
              {p.visoes.length === 0 && <div className="mi muted">0 visões salvas</div>}
              {p.visoes.map((v) => (
                <div key={v.id} className="flex items-center">
                  <button type="button" role="menuitem" className={`mi${v.id === p.visaoAtiva ? ' hot' : ''}`} onClick={() => { p.onVisao(v); fechar() }} data-visao={v.id}>{v.name}</button>
                  <button type="button" className="ib" onClick={() => { p.onRenomearVisao(v); fechar() }} aria-label={`Renomear ${v.name}`}><IcEditar s={13} /></button>
                  <button type="button" className="ib" onClick={() => { p.onDuplicarVisao(v); fechar() }} aria-label={`Duplicar ${v.name}`} data-duplicar-visao><IcDuplicar s={13} /></button>
                  <button type="button" className="ib" onClick={() => { p.onApagarVisao(v); fechar() }} aria-label={`Apagar ${v.name}`}><IcExcluir s={13} /></button>
                </div>
              ))}
              <hr />
              <button type="button" role="menuitem" className="mi" onClick={() => { p.onNovaVisao(); fechar() }} data-filtro-custom>salvar como visão</button>
              {p.ativo && <button type="button" role="menuitem" className="mi" onClick={() => { p.onLimpar(); fechar() }} data-testid="filters-clear">limpar filtros</button>}
            </>
          )}
        </Pop>

        <button type="button" className="ctl ico" onClick={p.onRecolher} data-recolher-grupos data-inv="C7">
          <IcRecolher />{p.todosRecolhidos ? 'abrir' : 'recolher'}
        </button>
      </div>
    </div>
  )
}
