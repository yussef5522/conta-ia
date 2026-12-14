'use client'
// ⭐⭐⭐ R186 + R188 ④⑦ — A FILA (lei docs/recebimentos-referencia-v3.html): lista densa, fio de cor por estado,
// selos que a NOTA declara, o par colado, menu ⋯ real, ordem declarada + cabeçalho que ordena, contadores vivos.
// As abas ARQUIVADAS e RECEBIDAS usam a MESMA lista (Parte 7.1). Zero texto-de-lei no desenho.
import { forwardRef, useEffect, useRef, useState, type ReactNode } from 'react'
import Link from 'next/link'
import {
  ArrowRight, ArrowUpDown, CalendarClock, CheckCircle2, Clock3, Link2, MoreHorizontal, Search, X,
  Receipt, Undo2, Ban, SlidersHorizontal, Archive,
} from 'lucide-react'
import { escLimpaBusca, seguraFoco, limparEFocar } from '@/lib/ui/busca-que-nao-pula'
import { estadoDaLinha, type Aba, type Ordem } from '@/lib/stock/recebimentos/fila-da-tela'
import {
  avatar, brl, cnpjFmt, ddmm, ddmmaaaa, hhmm, iniciais, ROTULO_ARQUIVO, ROTULO_EVENTO,
  type NotaArquivada, type NotaDaFila, type NotaRecebida, type Selo,
} from './tipos'

export interface ContadoresDasAbas { fila: number; prontas: number; novo: number; nao: number; depois: number; arquivadas: number; recebidas: number }

const ABAS: Array<{ k: Aba; rot: string; amb?: boolean }> = [
  { k: 'fila', rot: 'fila' }, { k: 'prontas', rot: 'prontas' }, { k: 'novo', rot: 'item novo' },
  { k: 'nao', rot: 'não é compra', amb: true }, { k: 'depois', rot: 'pra depois' },
  { k: 'arquivadas', rot: 'arquivadas' }, { k: 'recebidas', rot: 'recebidas' },
]
const ROT_ORDEM: Record<Ordem, string> = { declarada: 'prontas primeiro', fornecedor: 'fornecedor', emissao: 'emissão', itens: 'itens', valor: 'valor', espera: 'espera' }

function seloPill(s: Selo, nota: NotaDaFila, porId: Map<string, NotaDaFila>): ReactNode {
  switch (s.tipo) {
    case 'TPNF_ENTRADA': return <span key="tp" className="pill p-amb">devolução · tpNF 0</span>
    case 'CFOP_DEVOLUCAO': return <span key="cf" className="pill p-amb">devolução · CFOP {s.cfop}</span>
    case 'REMESSA': return <span key="rm" className="pill p-slt">remessa {s.cfop}</span>
    case 'PAR': {
      const outra = porId.get(s.outraId)
      const quando = outra?.dataEmissao ? ` de ${ddmm(outra.dataEmissao)}` : ''
      const papel = s.ladoDevolucao === 'ESTA' ? `anula a venda${quando}` : `devolução${quando}`
      if (s.outraStatus === 'CONFIRMADA') return <span key="par" className="pill p-amb"><Link2 size={12} />par provado · a compra já foi recebida</span>
      return <span key="par" className="pill p-amb"><Link2 size={12} />{s.prova === 'PROVADO' ? 'par provado' : 'par provável'} · {papel}</span>
    }
  }
  void nota
}

function Prontidao({ n, porId }: { n: NotaDaFila; porId: Map<string, NotaDaFila> }) {
  const e = estadoDaLinha(n)
  const novos = Math.max(0, n.nItens - n.mapeados)
  return (
    <span className="pr">
      {e === 'PRONTA' && <span className="pill p-ver"><CheckCircle2 size={12} />pronta · {n.mapeados}/{n.nItens}</span>}
      {e === 'ITEM_NOVO' && n.nItens === 0 && <span className="pill p-amb">sem itens no XML</span>}
      {e === 'ITEM_NOVO' && n.nItens > 0 && <span className="pill p-amb">{novos} {novos === 1 ? 'novo' : 'novos'}{n.mapeados ? ` · ${n.mapeados} ${n.mapeados === 1 ? 'conhecido' : 'conhecidos'}` : ''}</span>}
      {e === 'PRA_DEPOIS' && <span className="pill p-slt">pra depois{n.motivoAdiada ? ` · ${n.motivoAdiada}` : ''}</span>}
      {n.cancelada && <span className="pill p-ros">cancelada na SEFAZ</span>}
      {n.natureza.selos.map((s) => seloPill(s, n, porId))}
    </span>
  )
}

function Espera({ n }: { n: NotaDaFila }) {
  const d = n.esperandoDias
  const cls = d == null ? '' : d > 30 ? 'w-ros' : d > 7 ? 'w-amb' : ''
  return (
    <span className="num r esp">
      <b className={cls}>{d == null ? '—' : `${d}d`}</b>
      {n.prazo.estado === 'NO_PRAZO' && n.prazo.chip && (
        <small className="prz" data-testid="chip-prazo"><CalendarClock size={11} />SEFAZ até {ddmm(n.prazo.prazoFinal)} · {n.prazo.diasRestantes}d</small>
      )}
      {n.prazo.estado === 'VENCIDA' && <small className="prz" data-testid="chip-prazo">prazo SEFAZ vencido há {n.prazo.diasVencida}d</small>}
    </span>
  )
}

const MenuDaLinha = forwardRef<HTMLDivElement, { n: NotaDaFila; onAjustar: () => void; onAdiar: (v: boolean) => void; onRecusar: () => void; onFechar: () => void }>(
  function MenuDaLinha({ n, onAjustar, onAdiar, onRecusar, onFechar }, ref) {
    useEffect(() => {
      const fora = (e: MouseEvent) => { if (ref && 'current' in ref && ref.current && !ref.current.contains(e.target as Node)) onFechar() }
      const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onFechar() }
      document.addEventListener('mousedown', fora); document.addEventListener('keydown', esc)
      return () => { document.removeEventListener('mousedown', fora); document.removeEventListener('keydown', esc) }
    }, [onFechar, ref])
    return (
      <div className="menu" role="menu" ref={ref}>
        <button type="button" role="menuitem" className="mi hot" onClick={onAjustar}><SlidersHorizontal size={14} />ajustar parcelas</button>
        <button type="button" role="menuitem" className="mi" onClick={() => onAdiar(!n.adiada)}><Clock3 size={14} />{n.adiada ? 'voltar pra fila' : 'pra depois'}</button>
        <hr />
        <button type="button" role="menuitem" className="mi dng" onClick={onRecusar}><Ban size={14} />recusar nota<small>some da fila · SEFAZ avisada</small></button>
      </div>
    )
  },
)

export function LinhaDaFila({ n, porId, empresaId, foco, aberta, onFoco, onAjustar, onAdiar, onRecusar, onArquivarPar }: {
  n: NotaDaFila; porId: Map<string, NotaDaFila>; empresaId: string; foco: boolean; aberta: boolean
  onFoco: () => void; onAjustar: () => void; onAdiar: (v: boolean) => void; onRecusar: () => void; onArquivarPar?: () => void
}) {
  const [menu, setMenu] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const e = estadoDaLinha(n)
  const cls = e === 'PRONTA' ? 'ok' : e === 'NAO_E_COMPRA' ? 'nao' : e === 'ITEM_NOVO' ? 'novo' : ''
  const href = `/empresas/${empresaId}/estoque/recebimentos/${n.id}`
  return (
    <div className={`row ${cls}${aberta ? ' aberta' : ''}${foco ? ' foco' : ''}`} data-linha={n.id} data-estado={e} onMouseEnter={onFoco}>
      <span className="who"><span className={`ava ${avatar(n.emitNome)}`}>{iniciais(n.emitNome)}</span><span className="wn"><b>{n.emitNome ?? '(sem nome)'}</b><small className="num">{cnpjFmt(n.emitCnpj)}</small></span></span>
      <span className="num muted">{ddmm(n.dataEmissao)}</span>
      <span className="num r">{n.nItens}</span>
      <span className="num r val">{brl(n.vNF)}</span>
      <Espera n={n} />
      <Prontidao n={n} porId={porId} />
      <span className="ac">
        {aberta && <span className="pill p-ind">aberta</span>}
        {!aberta && e !== 'NAO_E_COMPRA' && (
          <Link href={href} className={`btn sm ${e === 'PRONTA' ? 'go' : 'dark'}`} data-conferir={n.id}>conferir<ArrowRight size={13} /></Link>
        )}
        {!aberta && e !== 'NAO_E_COMPRA' && foco && <span className="kbd">↵</span>}
        {e === 'NAO_E_COMPRA' && !onArquivarPar && n.natureza.gesto !== 'PROPOR_ESTORNO' && (
          <Link href={href} className="btn amb sm">abrir<ArrowRight size={13} /></Link>
        )}
      </span>
      <span style={{ position: 'relative' }}>
        <button type="button" className="dots" aria-label="mais ações" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu((v) => !v)}><MoreHorizontal size={15} /></button>
        {menu && <MenuDaLinha ref={menuRef} n={n} onFechar={() => setMenu(false)} onAjustar={() => { setMenu(false); onAjustar() }} onAdiar={(v) => { setMenu(false); onAdiar(v) }} onRecusar={() => { setMenu(false); onRecusar() }} />}
      </span>
    </div>
  )
}

function estadoDaManifestacao(a: NotaArquivada, onDesfazer: () => void): ReactNode {
  const m = a.manifestacao
  if (!m) return <span className="muted">sem manifestação</span>
  const ev = ROTULO_EVENTO[m.tpEvento] ?? m.tpEvento
  switch (m.estado) {
    case 'AGENDADA': return <span className="pr"><span className="pill p-ind">{ev} · sai às {hhmm(m.saiEm)}</span><button type="button" className="lk" onClick={onDesfazer}><Undo2 size={12} />desfazer</button></span>
    case 'ENVIANDO': return <span className="pill p-ind">{ev} · enviando</span>
    case 'ENVIADA': return <span className="pill p-ver"><CheckCircle2 size={12} />{ev} · enviada {ddmm(m.em)} {hhmm(m.em)}</span>
    case 'REJEITADA': return <span className="pill p-ros" title={m.motivo}>{ev} · rejeitada: {m.motivo.replace(/^Rejei[cç][aã]o:\s*/i, '').slice(0, 60)}</span>
    case 'CANCELADA': return <span className="pill p-slt">{ev} · desfeita</span>
  }
}

export function LinhaArquivada({ a, onDesarquivar }: { a: NotaArquivada; onDesarquivar: () => void }) {
  return (
    <div className="row" data-arquivada={a.nfeId}>
      <span className="who"><span className={`ava ${avatar(a.emitNome)}`}>{iniciais(a.emitNome)}</span><span className="wn"><b>{a.emitNome ?? '(sem nome)'}</b><small className="num">arquivada {ddmmaaaa(a.arquivadaEm)}{a.origem === 'MIGRACAO_R178' ? ' · da recusa antiga' : ''}</small></span></span>
      <span className="num muted">{ddmm(a.dataEmissao)}</span>
      <span className="num r" />
      <span className="num r val">{brl(a.vNF)}</span>
      <span className="num r esp">
        {a.prazo.estado === 'VENCIDA' && <small className="prz">prazo SEFAZ vencido há {a.prazo.diasVencida}d</small>}
        {a.prazo.estado === 'NO_PRAZO' && a.prazo.chip && <small className="prz">SEFAZ até {ddmm(a.prazo.prazoFinal)} · {a.prazo.diasRestantes}d</small>}
      </span>
      <span className="pr"><span className="pill p-slt">{ROTULO_ARQUIVO[a.motivo] ?? a.motivo}{a.parProva ? ` · ${a.parProva === 'PROVADO' ? 'provado' : 'provável'}` : ''}</span>{estadoDaManifestacao(a, onDesarquivar)}</span>
      <span className="ac"><button type="button" className="btn ghost sm" onClick={onDesarquivar}><Undo2 size={13} />desarquivar</button></span>
      <span />
    </div>
  )
}

export function LinhaRecebida({ r, empresaId }: { r: NotaRecebida; empresaId: string }) {
  const href = r.conferenceId ? `/empresas/${empresaId}/estoque/recibos/${r.conferenceId}` : null
  return (
    <div className="row ok" data-recebida={r.nfeId}>
      <span className="who"><span className={`ava ${avatar(r.emitNome)}`}>{iniciais(r.emitNome)}</span><span className="wn"><b>{r.emitNome ?? '(sem nome)'}</b><small className="num">{r.nNF ? `NF ${r.nNF}` : ''}</small></span></span>
      <span className="num muted">{ddmm(r.confirmadoEm)}</span>
      <span className="num r" />
      <span className="num r val">{brl(r.vNF)}</span>
      <span className="num r esp"><b>{hhmm(r.confirmadoEm)}</b></span>
      <span className="pr">{r.divergente ? <span className="pill p-amb">com divergência</span> : <span className="pill p-ver"><CheckCircle2 size={12} />recebida</span>}</span>
      <span className="ac">{href && <Link href={href} className="btn ghost sm"><Receipt size={13} />recibo</Link>}</span>
      <span />
    </div>
  )
}

export function FerramentasDaFila({ aba, onAba, cont, ordem, onOrdem, busca, onBusca, buscaRef }: {
  aba: Aba; onAba: (a: Aba) => void; cont: ContadoresDasAbas
  ordem: Ordem; onOrdem: () => void
  busca: string; onBusca: (v: string) => void; buscaRef: React.RefObject<HTMLInputElement>
}) {
  return (
    <div className="tools">
      {ABAS.map((a) => {
        const n = cont[a.k as keyof ContadoresDasAbas]
        const on = aba === a.k
        return (
          <button key={a.k} type="button" className={`tab${on ? ' on' : a.amb && n ? ' t-amb' : ''}`} onClick={() => onAba(a.k)} aria-pressed={on} data-aba={a.k}>
            {a.rot} <b className="n">{n}</b>
          </button>
        )
      })}
      <span className="sp" />
      <button type="button" className="ctl" onClick={onOrdem} data-testid="ordem"><ArrowUpDown size={13} />{ROT_ORDEM[ordem]}</button>
      <label className="ctl find" style={{ position: 'relative' }}>
        <Search size={13} />
        <input
          ref={buscaRef}
          value={busca}
          onChange={(e) => onBusca(e.target.value)}
          onKeyDown={(e) => escLimpaBusca(e, busca, () => onBusca(''))}
          placeholder={aba === 'recebidas' ? 'fornecedor, chave ou NF' : 'fornecedor ou CNPJ'}
          aria-label="buscar na fila"
          style={{ background: 'transparent', border: 0, outline: 'none', font: 'inherit', color: 'var(--rcb-ink)', width: '100%' }}
        />
        {busca && <button type="button" aria-label="limpar a busca" onMouseDown={seguraFoco} onClick={(e) => limparEFocar(e, () => onBusca(''))} style={{ display: 'inline-flex' }}><X size={13} /></button>}
      </label>
    </div>
  )
}

export function CabecalhoDaFila({ ordem, onOrdenar }: { ordem: Ordem; onOrdenar: (o: Ordem) => void }) {
  const th = (o: Ordem, rot: string, r = false) => (
    <button type="button" className={r ? 'r' : ''} onClick={() => onOrdenar(o)} aria-pressed={ordem === o} style={{ all: 'unset', cursor: 'pointer', textAlign: r ? 'right' : 'left', textTransform: 'inherit', letterSpacing: 'inherit' }}>{rot}</button>
  )
  return (
    <div className="th">
      {th('fornecedor', 'Fornecedor')}{th('emissao', 'Emissão')}{th('itens', 'Itens', true)}{th('valor', 'Valor', true)}{th('espera', 'Espera', true)}<span>Prontidão</span><span /><span />
    </div>
  )
}

export function RodapeDaFila({ mostrando, total }: { mostrando: number; total: number }) {
  return (
    <div className="ffoot num"><span>{mostrando} de {total}</span><span className="sp" /><span className="kbd">J</span><span className="kbd">K</span><span>anda</span><span className="kbd">↵</span><span>abre</span></div>
  )
}

export function VazioDaAba({ aba }: { aba: Aba }) {
  const t: Record<Aba, string> = {
    fila: 'Nenhuma nota esperando conferência.', prontas: 'Nenhuma nota pronta agora.', novo: 'Nenhuma nota com item novo.',
    nao: 'Nenhuma devolução ou par esperando.', depois: 'Nada guardado pra depois.', arquivadas: 'Nenhuma nota arquivada.', recebidas: 'Nenhuma nota recebida neste mês.',
  }
  return <div className="ffoot" style={{ justifyContent: 'center', padding: '22px 12px' }}><Archive size={14} />{t[aba]}</div>
}
