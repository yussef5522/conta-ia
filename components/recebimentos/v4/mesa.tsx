'use client'
// ⭐⭐ R235 + R236 — A MESA E A LINHA CALMA (lei docs/recebimentos-referencia-v4.html · v4 parte 2).
// Abas (8, contador em todas — zero também é número) · busca · a barra (total ✓ · datas · fornecedor · valor · prazo SEFAZ
// · ordem · agrupar · visões · recolher) · cabeçalho que ordena · GRUPOS recolhíveis com o próprio subtotal · a linha:
// ☐ · fornecedor (avatar + nome + CNPJ) · emissão · itens · valor · espera · BOLETO · prontidão (tinta, não selo; no
// máximo 1 selo) · gesto · ⋯. ↵ SEMPRE abre a nota — nunca recebe. O par anda junto, com 1 só "arquivar o par".
// ⛔ Nada some (R95): o menu ⋯ de hoje inteiro (ajustar parcelas · pra depois · não é par · é par, afinal · arquivar ·
// recusar), o "ver a compra", o chip do prazo SEFAZ (R183, só quando acende) e o selo da SEFAZ (R238).
import { forwardRef, useRef, useState, type ReactNode } from 'react'
import Link from 'next/link'
import {
  Archive, ArrowDownUp, ArrowRight, Ban, CalendarClock, CalendarDays, Check, ChevronDown, ChevronsUpDown, Clock3, Eye,
  Keyboard, Layers, Link2, ListFilter, MoreHorizontal, RefreshCw, Search, SlidersHorizontal, Undo2, Unlink, X,
} from 'lucide-react'
import { MenuDaFamilia } from '@/components/familia/menu-da-familia'
import { escLimpaBusca, seguraFoco, limparEFocar } from '@/lib/ui/busca-que-nao-pula'
import { estadoDaLinha, type Aba, type Ordem } from '@/lib/stock/recebimentos/fila-da-tela'
import { selosDaLinha } from '@/lib/stock/recebimentos/selo-da-linha'
import { boletoDaLinha, tomDaEspera } from '@/lib/stock/recebimentos/painel-da-fila'
import {
  ROTULO_AGRUPAR, ROTULO_DATAS, ROTULO_PRAZO, ROTULO_VALOR, VISOES, contarFiltros, visaoAtiva,
  type Agrupar, type FiltroDeDatas, type FiltroDePrazo, type FiltroDeValor, type FiltrosDaMesa, type GrupoDaMesa, type Visao,
} from '@/lib/stock/recebimentos/filtros-da-mesa'
import { seloDaSefaz } from '../fila-v3'
import { avatar, brl, cnpjFmt, ddmm, ddmmBR, iniciais, type NotaDaFila } from '../tipos'

export type ContadoresV4 = Record<Aba, number>
const ABAS: Array<{ k: Aba; rot: string; amb?: boolean }> = [
  { k: 'fila', rot: 'fila' }, { k: 'prontas', rot: 'prontas' }, { k: 'novo', rot: 'item novo' }, { k: 'caminho', rot: 'a caminho' },
  { k: 'nao', rot: 'não é compra', amb: true }, { k: 'depois', rot: 'pra depois' }, { k: 'arquivadas', rot: 'arquivadas' }, { k: 'recebidas', rot: 'recebidas' },
]
export const ROT_ORDEM: Record<Ordem, string> = { declarada: 'prontas primeiro', fornecedor: 'fornecedor', emissao: 'emissão', itens: 'itens', valor: 'valor', espera: 'espera', boleto: 'boleto' }
const fmt = (n: number) => n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const qt = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`

/* ── a barra ──────────────────────────────────────────────────────────────────────────────────────────────── */
function Escolha<T extends string>({ inv, icone, rotulo, ativo, opcoes, valor, onValor, testid }: {
  inv: string; icone?: ReactNode; rotulo: ReactNode; ativo: boolean; opcoes: Array<{ v: T; rot: string }>; valor: T | null; onValor: (v: T) => void; testid?: string
}) {
  const [aberto, setAberto] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  return (
    <span className="ctlw">
      <button type="button" className={`ctl${ativo ? ' on' : ''}`} data-inv={inv} aria-expanded={aberto} aria-haspopup="menu" onClick={() => setAberto((x) => !x)} data-testid={testid}>
        {icone}{rotulo}<ChevronDown size={12} strokeWidth={2.2} />
      </button>
      {aberto && (
        <MenuDaFamilia ref={ref} onFechar={() => setAberto(false)}>
          {opcoes.map((o) => (
            <button key={o.v} type="button" role="menuitem" className={`mi${o.v === valor ? ' hot' : ''}`} onClick={() => { onValor(o.v); setAberto(false) }}>{o.rot}</button>
          ))}
        </MenuDaFamilia>
      )}
    </span>
  )
}

export interface BarraProps {
  aba: Aba; onAba: (a: Aba) => void; cont: ContadoresV4
  busca: string; onBusca: (v: string) => void; buscaRef: React.RefObject<HTMLInputElement>
  total: { n: number; v: number; fecha: boolean }
  /** ⭐ R246 — o rótulo do total diz a aba ("RECEBIDAS · DEZ" · "ARQUIVADAS"); a fila segue "AS NOTAS" */
  rotuloTotal?: string
  f: FiltrosDaMesa; onF: (p: Partial<FiltrosDaMesa>) => void; onVisao: (v: Visao) => void; onLimpar: () => void
  fornecedores: Array<{ chave: string; nome: string }>
  ordem: Ordem; onOrdem: () => void
  todosRecolhidos: boolean; onRecolher: () => void
  filtrosAbertos: boolean; onFiltros: () => void
}

export function BarraDaMesa(p: BarraProps) {
  const naFila = p.aba !== 'arquivadas' && p.aba !== 'recebidas'
  const nf = contarFiltros(p.f)
  const va = visaoAtiva(p.f)
  return (
    <>
      <div className="tools">
        <span className="tabs" data-inv="C15">
          {ABAS.map((a) => {
            const on = p.aba === a.k
            return (
              <button key={a.k} type="button" className={`tab${on ? ' on' : a.amb && p.cont[a.k] ? ' t-amb' : ''}`} data-aba={a.k} aria-pressed={on} onClick={() => p.onAba(a.k)}>
                {a.rot} <span className="n">{p.cont[a.k]}</span>
              </button>
            )
          })}
        </span>
        <span className="sp" />
        <label className="ctl find" data-inv="C17">
          <Search size={13} strokeWidth={2} />
          <input ref={p.buscaRef} className="fi" type="search" value={p.busca} placeholder="fornecedor, CNPJ, chave ou NF" aria-label="buscar"
            onChange={(e) => p.onBusca(e.target.value)} onKeyDown={(e) => escLimpaBusca(e, p.busca, () => p.onBusca(''))} />
          {p.busca && <button type="button" aria-label="limpar a busca" onMouseDown={seguraFoco} onClick={(e) => limparEFocar(e, () => p.onBusca(''))} style={{ display: 'inline-flex' }}><X size={13} /></button>}
        </label>
      </div>
      <div className="tools2 num">
        <span className="tot" data-inv="T1" data-fecha={p.total.fecha ? '' : undefined}>{p.rotuloTotal ?? 'AS NOTAS'} · <b>{p.total.n}</b> · <b>R$ {fmt(p.total.v)}</b>{p.total.fecha && <i className="okk" title="a soma das linhas fecha com o total"><Check size={12} strokeWidth={2.4} /></i>}</span>
        <span className="sp" />
        <button type="button" className={`ctl mob${nf ? ' on' : ''}`} aria-expanded={p.filtrosAbertos} onClick={p.onFiltros}><ListFilter size={13} strokeWidth={2} />filtros{nf ? ` · ${nf}` : ''}</button>
        {naFila && <>
          <Escolha<FiltroDeDatas> inv="F1" icone={<CalendarDays size={13} strokeWidth={2} />} rotulo={ROTULO_DATAS[p.f.datas]} ativo={p.f.datas !== 'todas'}
            opcoes={(Object.keys(ROTULO_DATAS) as FiltroDeDatas[]).map((v) => ({ v, rot: ROTULO_DATAS[v] }))} valor={p.f.datas} onValor={(v) => p.onF({ datas: v })} />
          <Escolha<string> inv="F2" rotulo={p.f.forn ? (p.fornecedores.find((x) => x.chave === p.f.forn)?.nome ?? 'fornecedor') : 'fornecedor'} ativo={!!p.f.forn}
            opcoes={[{ v: '', rot: 'todos os fornecedores' }, ...p.fornecedores.map((x) => ({ v: x.chave, rot: x.nome }))]} valor={p.f.forn ?? ''} onValor={(v) => p.onF({ forn: v || null })} />
          <Escolha<FiltroDeValor> inv="F3" rotulo={ROTULO_VALOR[p.f.valor]} ativo={p.f.valor !== 'todos'}
            opcoes={(Object.keys(ROTULO_VALOR) as FiltroDeValor[]).map((v) => ({ v, rot: v === 'todos' ? 'todos os valores' : ROTULO_VALOR[v] }))} valor={p.f.valor} onValor={(v) => p.onF({ valor: v })} />
          <Escolha<FiltroDePrazo> inv="F4" rotulo={ROTULO_PRAZO[p.f.prazo]} ativo={p.f.prazo !== 'todos'}
            opcoes={(Object.keys(ROTULO_PRAZO) as FiltroDePrazo[]).map((v) => ({ v, rot: v === 'todos' ? 'qualquer prazo' : ROTULO_PRAZO[v] }))} valor={p.f.prazo} onValor={(v) => p.onF({ prazo: v })} />
          <button type="button" className="ctl" data-inv="C16" onClick={p.onOrdem} data-testid="ordem"><ArrowDownUp size={13} strokeWidth={2} />{ROT_ORDEM[p.ordem]}<ChevronsUpDown size={12} strokeWidth={2.2} /></button>
          <Escolha<Agrupar> inv="F5" icone={<Layers size={13} strokeWidth={2} />} rotulo={ROTULO_AGRUPAR[p.f.agrupar]} ativo={p.f.agrupar !== 'estado'}
            opcoes={(Object.keys(ROTULO_AGRUPAR) as Agrupar[]).map((v) => ({ v, rot: ROTULO_AGRUPAR[v] }))} valor={p.f.agrupar} onValor={(v) => p.onF({ agrupar: v })} />
          <Escolha<Visao | 'limpar'> inv="F6" icone={<Eye size={13} strokeWidth={2} />} rotulo={va ? VISOES.find((v) => v.id === va)!.rotulo : 'visões'} ativo={!!va}
            opcoes={[...VISOES.map((v) => ({ v: v.id as Visao | 'limpar', rot: v.rotulo })), ...(nf ? [{ v: 'limpar' as const, rot: 'limpar os filtros' }] : [])]} valor={va}
            onValor={(v) => (v === 'limpar' ? p.onLimpar() : p.onVisao(v))} />
          <button type="button" className="ctl ico" data-inv="F7" title="recolher" aria-pressed={p.todosRecolhidos} onClick={p.onRecolher}><ChevronsUpDown size={13} strokeWidth={2} /><span className="x4">{p.todosRecolhidos ? 'abrir' : 'recolher'}</span></button>
        </>}
      </div>
    </>
  )
}

/* ── o cabeçalho ───────────────────────────────────────────────────────────────────────────────────────────── */
export function CabecalhoV4({ ordem, dir, onOrdenar, marcado, onMarcarTudo }: { ordem: Ordem; dir: 'asc' | 'desc'; onOrdenar: (o: Ordem) => void; marcado: boolean; onMarcarTudo: () => void }) {
  const ch = (o: Ordem, rot: string, r = false) => (
    <button type="button" className={`ch${r ? ' r' : ''}`} data-ordenar={o} aria-pressed={ordem === o} aria-sort={ordem === o ? (dir === 'asc' ? 'ascending' : 'descending') : undefined} onClick={() => onOrdenar(o)}>
      {r && <ChevronsUpDown size={11} strokeWidth={2.2} />}{rot}{!r && <ChevronsUpDown size={11} strokeWidth={2.2} />}
    </button>
  )
  return (
    <div className="cth" data-inv="D19" data-cabecalho="fila">
      <button type="button" className="ck" data-inv="X6b" aria-pressed={marcado} aria-label="marcar todas" onClick={onMarcarTudo} />
      {ch('fornecedor', 'Fornecedor')}{ch('emissao', 'Emissão')}{ch('itens', 'Itens', true)}{ch('valor', 'Valor', true)}{ch('espera', 'Espera', true)}
      {ch('boleto', 'Boleto')}<span className="ch">Prontidão</span><span />
    </div>
  )
}

/* ── a linha ───────────────────────────────────────────────────────────────────────────────────────────────── */
export interface GestosV4 {
  onAjustar: () => void; onAdiar: (v: boolean) => void; onRecusar: () => void
  onNaoEPar: (n: NotaDaFila, outraId: string, nao: boolean) => void
  onArquivarDevolucao: (n: NotaDaFila) => void
}

const MenuV4 = forwardRef<HTMLDivElement, { n: NotaDaFila; g: GestosV4; empresaId: string; onFechar: () => void }>(function MenuV4({ n, g, empresaId, onFechar }, ref) {
  const fecha = (f: () => void) => () => { onFechar(); f() }
  const par = n.natureza.par
  const naoEPar = par && n.natureza.gesto === 'ARQUIVAR_PAR'
  return (
    <MenuDaFamilia ref={ref} onFechar={onFechar} pararClique testid="menu-da-linha">
      <button type="button" role="menuitem" className="mi" data-inv="E36" onClick={fecha(g.onAjustar)}><SlidersHorizontal size={14} strokeWidth={1.9} />ajustar parcelas</button>
      <button type="button" role="menuitem" className="mi" data-inv="E37" onClick={fecha(() => g.onAdiar(!n.adiada))}><Clock3 size={14} strokeWidth={1.9} />{n.adiada ? 'voltar pra fila' : 'pra depois'}</button>
      {estadoDaLinha(n) === 'A_CAMINHO' && <Link role="menuitem" className="mi" href={`/empresas/${empresaId}/estoque/recebimentos/${n.id}`} data-digitar-papel={n.id}><Keyboard size={14} strokeWidth={1.9} />digitar itens do papel</Link>}
      {naoEPar && <button type="button" role="menuitem" className="mi" data-inv="E38" data-nao-e-par={n.id} onClick={fecha(() => g.onNaoEPar(n, par!.outraId, true))}><Unlink size={14} strokeWidth={1.9} />não é par</button>}
      {n.natureza.parNegado && <button type="button" role="menuitem" className="mi" data-inv="E39" data-e-par={n.id} onClick={fecha(() => g.onNaoEPar(n, n.natureza.parNegado!.outraId, false))}><Link2 size={14} strokeWidth={1.9} />é par, afinal</button>}
      {n.natureza.gesto === 'PROPOR_ESTORNO' && <button type="button" role="menuitem" className="mi" data-inv="E40" data-arquivar-devolucao={n.id} onClick={fecha(() => g.onArquivarDevolucao(n))}><Archive size={14} strokeWidth={1.9} />arquivar</button>}
      <hr />
      <button type="button" role="menuitem" className="mi dng" data-inv="E41" onClick={fecha(g.onRecusar)}><Ban size={14} strokeWidth={1.9} />recusar nota<small>some da fila · SEFAZ avisada</small></button>
    </MenuDaFamilia>
  )
})

/** o selo único da linha (R236 ③): a SEFAZ (R238) ganha da natureza; o resto do texto mora no `.x4/.x5` (some no aperto) */
function Selo({ n }: { n: NotaDaFila }) {
  const sefaz = seloDaSefaz(n)
  if (sefaz) return <span className="pill p-ros" data-selo-sefaz={n.naSefaz} title={sefaz}>{sefaz}</span>
  const s = selosDaLinha(n.natureza)[0]
  if (!s) return null
  const [a, ...resto] = s.texto.split(' · ')
  if (resto.length) return <span className={`pill p-${s.tom}`} data-selo={s.par ? 'par' : 'nat'} title={s.texto}>{s.par && <Link2 size={12} strokeWidth={2} />}{a}<span className="x5">&nbsp;· {resto.join(' · ')}</span></span>
  const [w, ...r2] = s.texto.split(' ')
  return <span className={`pill p-${s.tom}`} data-selo={s.par ? 'par' : 'nat'} title={s.texto}>{w}{r2.length > 0 && <span className="x4">&nbsp;{r2.join(' ')}</span>}</span>
}

function Prontidao({ n, falha }: { n: NotaDaFila; falha: string | null }) {
  const e = estadoDaLinha(n)
  const novos = Math.max(0, n.nItens - n.mapeados)
  return (
    <span className="dk prn">
      {e === 'PRONTA' && <span className="pk ok"><Check size={13} strokeWidth={2.2} />pronta · {n.mapeados}/{n.nItens}</span>}
      {e === 'ITEM_NOVO' && n.nItens === 0 && <span className="pk nv">sem itens no XML</span>}
      {e === 'ITEM_NOVO' && n.nItens > 0 && <span className="pk nv">{novos} {novos === 1 ? 'novo' : 'novos'}<span className="x6">{n.mapeados > 0 ? ` · ${qt(n.mapeados, 'conhecido', 'conhecidos')}` : ''}</span></span>}
      {e === 'A_CAMINHO' && <span className="pk cm"><RefreshCw size={13} strokeWidth={2} />itens a caminho</span>}
      {e === 'PRA_DEPOIS' && <span className="pk cm"><Clock3 size={13} strokeWidth={2} />pra depois{n.motivoAdiada && <small>&nbsp;· {n.motivoAdiada}</small>}</span>}
      {falha ? <span className="pill p-ros falhou" data-falhou={n.id} title={falha}>{falha}</span> : <Selo n={n} />}
    </span>
  )
}

export function LinhaV4({ n, empresaId, hoje, foco, marcada, falha, onFoco, onMarcar, gestos, menuAberto, onMenu }: {
  n: NotaDaFila; empresaId: string; hoje: string; foco: boolean; marcada: boolean; falha: string | null
  onFoco: () => void; onMarcar: () => void; gestos: GestosV4; menuAberto: boolean; onMenu: (v: boolean) => void
}) {
  const menuRef = useRef<HTMLDivElement>(null)
  const e = estadoDaLinha(n)
  const cls = e === 'PRONTA' ? 'pr' : e === 'A_CAMINHO' ? 'cam' : e === 'NAO_E_COMPRA' ? 'ncp' : 'inv'
  const href = `/empresas/${empresaId}/estoque/recebimentos/${n.id}`
  const bol = boletoDaLinha(n.parcelas, hoje)
  const esp = n.esperandoDias
  const abrir = (ev: React.MouseEvent) => {
    if ((ev.target as HTMLElement).closest('a,button,[role="menu"],input')) return
    window.location.assign(href)
  }
  const verCompra = n.natureza.gesto === 'PROPOR_ESTORNO' && n.natureza.compraConferenciaId
  const mb = [ddmmBR(n.dataEmissao), e !== 'A_CAMINHO' ? qt(n.nItens, 'item', 'itens') : null, esp == null ? null : `${esp}d`, bol ? `boleto ${ddmm(bol.dVenc)}` : null].filter(Boolean).join(' · ')
  return (
    <div className={`crow ${cls}${foco ? ' foco' : ''}${marcada ? ' pick' : ''}`} data-linha={n.id} data-tipo={cls} data-estado={e} data-v={(n.vNF ?? 0).toFixed(2)} data-esp={esp ?? ''}
      onMouseEnter={onFoco} onClick={abrir} style={menuAberto ? { zIndex: 8 } : undefined}>
      <button type="button" className="ck" data-inv="X6" aria-pressed={marcada} aria-label={marcada ? 'desmarcar' : 'marcar'} onClick={onMarcar} />
      <span className="who"><span className={`ava ${avatar(n.emitNome)}`}>{iniciais(n.emitNome)}</span><span className="wn"><b>{n.emitNome ?? '(sem nome)'}</b><small className="num">{cnpjFmt(n.emitCnpj)}{selosDaLinha(n.natureza)[0] && <span className="x7"> · {selosDaLinha(n.natureza)[0].texto}</span>}</small></span></span>
      <span className="dk num muted">{ddmmBR(n.dataEmissao)}</span>
      <span className="dk num r">{n.nItens}</span>
      <span className="num r val cv">{brl(n.vNF)}</span>
      <span className={`dk num r esp4 ${tomDaEspera(esp)}`}>
        {esp == null ? '—' : `${esp}d`}
        {n.prazo.estado === 'NO_PRAZO' && n.prazo.chip && <small className="prz" data-testid="chip-prazo"><CalendarClock size={11} />SEFAZ até {ddmm(n.prazo.prazoFinal)} · {n.prazo.diasRestantes}d</small>}
        {n.prazo.estado === 'VENCIDA' && <small className="prz" data-testid="chip-prazo">prazo SEFAZ vencido há {n.prazo.diasVencida}d</small>}
      </span>
      {bol
        ? <span className={`dk vc num${bol.tom ? ` ${bol.tom}` : ''}`} data-boleto={bol.balde}><b>{bol.rotulo}</b><small>{bol.dica}</small></span>
        : <span className="dk trc num">—</span>}
      <Prontidao n={n} falha={falha} />
      <span className="cac">
        {(e === 'PRONTA' || e === 'ITEM_NOVO' || e === 'PRA_DEPOIS') && <Link href={href} className={`bt4${e === 'PRONTA' ? ' go' : ''}`} data-inv="E32" data-conferir={n.id}>conferir<ArrowRight size={13} strokeWidth={2.2} /></Link>}
        {verCompra && <Link href={`/empresas/${empresaId}/estoque/recibos/${n.natureza.compraConferenciaId}`} className="bt4" data-ver-a-compra={n.id} title="ver a compra">ver a compra<ArrowRight size={13} strokeWidth={2.2} /></Link>}
        {foco && <span className="kbd">↵</span>}
        <button type="button" className="ib" data-inv="E35" aria-label="mais ações" aria-haspopup="menu" aria-expanded={menuAberto} onClick={() => onMenu(!menuAberto)}><MoreHorizontal size={15} strokeWidth={2} /></button>
      </span>
      <span className="mb num">{mb}</span>
      {menuAberto && <MenuV4 ref={menuRef} n={n} g={gestos} empresaId={empresaId} onFechar={() => onMenu(false)} />}
    </div>
  )
}

/* ── o grupo ───────────────────────────────────────────────────────────────────────────────────────────────── */
export function CabecaDoGrupo({ g, recolhido, onRecolher, marcado, onMarcar, extra }: {
  g: GrupoDaMesa<NotaDaFila>; recolhido: boolean; onRecolher: () => void; marcado: boolean; onMarcar: () => void; extra?: string | null
}) {
  return (
    <div className={`gh ${g.tom} num${marcado ? ' pick' : ''}`} data-grupo={g.chave} data-n={g.n} data-v={g.v.toFixed(2)} onClick={onRecolher} aria-expanded={!recolhido}>
      <button type="button" className="ck" data-inv="X6a" aria-pressed={marcado} aria-label={`marcar ${g.rotulo.toLowerCase()}`} onClick={(e) => { e.stopPropagation(); onMarcar() }} />
      <i className="gd" /><span className="gl">{g.rotulo}</span><span className="gm">{g.n} · R$ {fmt(g.v)}</span>
      {extra && <span className="gk">{extra}</span>}
      <span className="gx" style={recolhido ? { transform: 'rotate(-90deg)' } : undefined}><ChevronDown size={14} strokeWidth={2.2} /></span>
    </div>
  )
}

export function RodapeV4({ mostrando, total }: { mostrando: number; total: number }) {
  return (
    <div className="ffoot num"><span>{mostrando} de {total}</span><span className="sp" /><span className="kbd" data-inv="I57">J</span><span className="kbd">K</span><span className="kh2">anda</span><span className="kbd">↵</span><span className="kh2">abre</span><span className="kbd">X</span><span className="kh2">marca</span><span className="kbd">/</span><span className="kh2">busca</span></div>
  )
}

export function VazioV4({ aba, comFiltro, onLimpar }: { aba: Aba; comFiltro: boolean; onLimpar: () => void }) {
  const t: Record<Aba, string> = {
    fila: 'Nenhuma nota esperando conferência.', prontas: 'Nenhuma nota pronta agora.', novo: 'Nenhuma nota com item novo.', caminho: 'Nenhuma nota a caminho.',
    nao: 'Nenhuma devolução ou par esperando.', depois: 'Nada guardado pra depois.', arquivadas: 'Nenhuma nota arquivada.', recebidas: 'Nenhuma nota recebida neste mês.',
  }
  return (
    <div className="ffoot" style={{ justifyContent: 'center', padding: '22px 12px' }}>
      <Archive size={14} />{comFiltro ? 'Nenhuma nota com estes filtros.' : t[aba]}
      {comFiltro && <button type="button" className="lk" onClick={onLimpar}><Undo2 size={12} />limpar os filtros</button>}
    </div>
  )
}
