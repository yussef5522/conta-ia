'use client'
// ⭐⭐⭐ R186 + R188 ④⑦ — A FILA (lei docs/recebimentos-referencia-v3.html): lista densa, fio de cor por estado,
// selos que a NOTA declara, o par colado, menu ⋯ real, ordem declarada + cabeçalho que ordena, contadores vivos.
// As abas ARQUIVADAS e RECEBIDAS usam a MESMA lista (Parte 7.1). Zero texto-de-lei no desenho.
// ⭐ v3.1 (R190–R194): 1 selo por linha (`selosDaLinha`, lista FECHADA); a linha abre com clique ou ↵ (todas);
// "não é par" e "arquivar" moram no ⋯; cabeçalho diz o que a coluna mostra em cada aba.
import { MenuDaFamilia } from '@/components/familia/menu-da-familia'
import { forwardRef, useRef, useState, type ReactNode } from 'react'
import Link from 'next/link'
import {
  ArrowRight, ArrowUpDown, CalendarClock, CheckCircle2, Clock3, Link2, MoreHorizontal, Search, X,
  Receipt, Undo2, Ban, SlidersHorizontal, Archive, Unlink, PackagePlus,
} from 'lucide-react'
import { escLimpaBusca, seguraFoco, limparEFocar } from '@/lib/ui/busca-que-nao-pula'
import { estadoDaLinha, type Aba, type Ordem } from '@/lib/stock/recebimentos/fila-da-tela'
import { selosDaLinha } from '@/lib/stock/recebimentos/selo-da-linha'
import {
  avatar, brl, cnpjFmt, ddmm, ddmmBR, ddmmaaaaBR, hhmm, iniciais, ROTULO_ARQUIVO, ROTULO_EVENTO, textoDoNaoSeRecebe,
  type NotaArquivada, type NotaDaFila, type NotaRecebida,
} from './tipos'

export interface ContadoresDasAbas { fila: number; prontas: number; novo: number; nao: number; depois: number; arquivadas: number; recebidas: number }

const ABAS: Array<{ k: Aba; rot: string; amb?: boolean }> = [
  { k: 'fila', rot: 'fila' }, { k: 'prontas', rot: 'prontas' }, { k: 'novo', rot: 'item novo' },
  { k: 'nao', rot: 'não é compra', amb: true }, { k: 'depois', rot: 'pra depois' },
  { k: 'arquivadas', rot: 'arquivadas' }, { k: 'recebidas', rot: 'recebidas' },
]
const ROT_ORDEM: Record<Ordem, string> = { declarada: 'prontas primeiro', fornecedor: 'fornecedor', emissao: 'emissão', itens: 'itens', valor: 'valor', espera: 'espera' }

/** ⭐ 23/12 (B1) — o selo da linha pela régua única: 3/110111 → "cancelada na SEFAZ" · 2 → "negada na SEFAZ" · 650/651 → "cancelada ou negada" */
export function seloDaSefaz(n: Pick<NotaDaFila, 'naSefaz'>): string | null {
  if (n.naSefaz === 'CANCELADA') return 'cancelada na SEFAZ'
  if (n.naSefaz === 'NEGADA') return 'negada na SEFAZ'
  if (n.naSefaz === 'CANCELADA_OU_NEGADA') return ROTULO_ARQUIVO.CANCELADA_OU_NEGADA!
  return null
}

function Prontidao({ n }: { n: NotaDaFila }) {
  const e = estadoDaLinha(n)
  const novos = Math.max(0, n.nItens - n.mapeados)
  return (
    <span className="pr">
      {e === 'PRONTA' && <span className="pill p-ver"><CheckCircle2 size={12} />pronta · {n.mapeados}/{n.nItens}</span>}
      {e === 'ITEM_NOVO' && n.nItens === 0 && <span className="pill p-amb">sem itens no XML</span>}
      {e === 'ITEM_NOVO' && n.nItens > 0 && <span className="pill p-amb">{novos} {novos === 1 ? 'novo' : 'novos'}{n.mapeados ? ` · ${n.mapeados} ${n.mapeados === 1 ? 'conhecido' : 'conhecidos'}` : ''}</span>}
      {e === 'PRA_DEPOIS' && <span className="pill p-slt">pra depois{n.motivoAdiada ? ` · ${n.motivoAdiada}` : ''}</span>}
      {seloDaSefaz(n) && <span className="pill p-ros" data-selo-sefaz={n.naSefaz}>{seloDaSefaz(n)}</span>}
      {selosDaLinha(n.natureza).map((s) => (
        <span key={s.texto} className={`pill p-${s.tom}`} data-selo={s.par ? 'par' : 'nat'}>{s.par && <Link2 size={12} />}{s.texto}</span>
      ))}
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

export interface GestosDaLinha {
  onAjustar: () => void; onAdiar: (v: boolean) => void; onRecusar: () => void
  /** R191 ③ — "não é par" (true) / desfazer (false), com a outra nota do par */
  onNaoEPar: (n: NotaDaFila, outraId: string, nao: boolean) => void
  /** R191 ④ — arquivar a devolução de uma compra já recebida */
  onArquivarDevolucao: (n: NotaDaFila) => void
}

const MenuDaLinha = forwardRef<HTMLDivElement, { n: NotaDaFila; g: GestosDaLinha; onFechar: () => void }>(
  function MenuDaLinha({ n, g, onFechar }, ref) {
    const fecha = (f: () => void) => () => { onFechar(); f() }
    const par = n.natureza.par
    const naoEPar = par && n.natureza.gesto === 'ARQUIVAR_PAR'
    return (
      <MenuDaFamilia ref={ref} onFechar={onFechar}>
        <button type="button" role="menuitem" className="mi hot" onClick={fecha(g.onAjustar)}><SlidersHorizontal size={14} />ajustar parcelas</button>
        <button type="button" role="menuitem" className="mi" onClick={fecha(() => g.onAdiar(!n.adiada))}><Clock3 size={14} />{n.adiada ? 'voltar pra fila' : 'pra depois'}</button>
        {naoEPar && <button type="button" role="menuitem" className="mi" data-nao-e-par={n.id} onClick={fecha(() => g.onNaoEPar(n, par!.outraId, true))}><Unlink size={14} />não é par</button>}
        {n.natureza.parNegado && <button type="button" role="menuitem" className="mi" data-e-par={n.id} onClick={fecha(() => g.onNaoEPar(n, n.natureza.parNegado!.outraId, false))}><Link2 size={14} />é par, afinal</button>}
        {n.natureza.gesto === 'PROPOR_ESTORNO' && <button type="button" role="menuitem" className="mi" data-arquivar-devolucao={n.id} onClick={fecha(() => g.onArquivarDevolucao(n))}><Archive size={14} />arquivar</button>}
        <hr />
        <button type="button" role="menuitem" className="mi dng" onClick={fecha(g.onRecusar)}><Ban size={14} />recusar nota<small>some da fila · SEFAZ avisada</small></button>
      </MenuDaFamilia>
    )
  },
)

export function LinhaDaFila({ n, empresaId, foco, aberta, onFoco, gestos }: {
  n: NotaDaFila; empresaId: string; foco: boolean; aberta: boolean; onFoco: () => void; gestos: GestosDaLinha
}) {
  const [menu, setMenu] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const e = estadoDaLinha(n)
  const cls = e === 'PRONTA' ? 'ok' : e === 'NAO_E_COMPRA' ? 'nao' : e === 'ITEM_NOVO' ? 'novo' : ''
  const href = `/empresas/${empresaId}/estoque/recebimentos/${n.id}`
  // ⭐ R191 ② — a linha abre com clique (como as outras); botão, link e menu dentro dela seguem sendo deles
  const abrir = (ev: React.MouseEvent) => {
    if ((ev.target as HTMLElement).closest('a,button,[role="menu"],input')) return
    window.location.assign(href)
  }
  const verCompra = n.natureza.gesto === 'PROPOR_ESTORNO' && n.natureza.compraConferenciaId
  return (
    <div className={`row ${cls}${aberta ? ' aberta' : ''}${foco ? ' foco' : ''}`} data-linha={n.id} data-estado={e} data-abre onMouseEnter={onFoco} onClick={abrir}>
      <span className="who"><span className={`ava ${avatar(n.emitNome)}`}>{iniciais(n.emitNome)}</span><span className="wn"><b>{n.emitNome ?? '(sem nome)'}</b><small className="num">{cnpjFmt(n.emitCnpj)}</small></span></span>
      <span className="num muted">{ddmmBR(n.dataEmissao)}</span>
      <span className="num r">{n.nItens}</span>
      <span className="num r val">{brl(n.vNF)}</span>
      <Espera n={n} />
      <Prontidao n={n} />
      <span className="ac">
        {aberta && <span className="pill p-ind">aberta</span>}
        {!aberta && e !== 'NAO_E_COMPRA' && (
          <Link href={href} className={`btn sm ${e === 'PRONTA' ? 'go' : 'dark'}`} data-conferir={n.id}>conferir<ArrowRight size={13} /></Link>
        )}
        {!aberta && verCompra && (
          <Link href={`/empresas/${empresaId}/estoque/recibos/${n.natureza.compraConferenciaId}`} className="btn ghost sm ver-compra" title="ver a compra" aria-label="ver a compra" data-ver-a-compra={n.id}><span className="vc-txt">ver a compra</span><ArrowRight size={13} /></Link>
        )}
        {!aberta && foco && <span className="kbd">↵</span>}
      </span>
      <span style={{ position: 'relative' }}>
        <button type="button" className="dots" aria-label="mais ações" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu((v) => !v)}><MoreHorizontal size={15} /></button>
        {menu && <MenuDaLinha ref={menuRef} n={n} g={gestos} onFechar={() => setMenu(false)} />}
      </span>
    </div>
  )
}

/** ⭐ 23/12 (C1) — selo de UMA linha: corta com "…" em qualquer largura; o texto inteiro mora no title */
function SeloCurto({ tom, texto, icone, ...rest }: { tom: string; texto: string; icone?: ReactNode } & Record<`data-${string}`, string>) {
  return <span className={`pill p-${tom} curto`} title={texto} {...rest}>{icone}<span className="tx">{texto}</span></span>
}

function estadoDaManifestacao(a: NotaArquivada, onDesfazer: () => void): ReactNode {
  const m = a.manifestacao
  if (!m) return <span className="muted">sem manifestação</span>
  const ev = ROTULO_EVENTO[m.tpEvento] ?? m.tpEvento
  const sm = { 'data-selo-manifestacao': m.estado }
  switch (m.estado) {
    case 'AGENDADA': return <span className="pr"><SeloCurto tom="ind" texto={`${ev} · sai às ${hhmm(m.saiEm)}`} {...sm} /><button type="button" className="lk" onClick={onDesfazer}><Undo2 size={12} />desfazer</button></span>
    case 'ENVIANDO': return <SeloCurto tom="ind" texto={`${ev} · enviando`} {...sm} />
    case 'ENVIADA': return <SeloCurto tom="ver" icone={<CheckCircle2 size={12} />} texto={`${ev} · enviada ${ddmmBR(m.em)} ${hhmm(m.em)}`} {...sm} />
    case 'REJEITADA': return <SeloCurto tom="ros" texto={`${ev} · rejeitada: ${m.motivo.replace(/^Rejei[cç][aã]o:\s*/i, '')}`} {...sm} />
    case 'CANCELADA': return <SeloCurto tom="slt" texto={`${ev} · desfeita`} {...sm} />
    case 'NAO_ENVIADA': return <SeloCurto tom="slt" texto={`${ev} · ${m.motivo || 'não enviada'}`} {...sm} />
  }
}

export function LinhaArquivada({ a, onDesarquivar }: { a: NotaArquivada; onDesarquivar: () => void }) {
  return (
    <div className="row" data-arquivada={a.nfeId}>
      <span className="who"><span className={`ava ${avatar(a.emitNome)}`}>{iniciais(a.emitNome)}</span><span className="wn"><b>{a.emitNome ?? '(sem nome)'}</b><small className="num">arquivada {ddmmaaaaBR(a.arquivadaEm)}{a.origem === 'MIGRACAO_R178' ? ' · da recusa antiga' : ''}</small></span></span>
      <span className="num muted">{ddmmBR(a.dataEmissao)}</span>
      <span className="num r">{a.nItens}</span>
      <span className="num r val">{brl(a.vNF)}</span>
      <span className="num r esp">
        {a.prazo.estado === 'VENCIDA' && <small className="prz">prazo SEFAZ vencido há {a.prazo.diasVencida}d</small>}
        {a.prazo.estado === 'NO_PRAZO' && a.prazo.chip && <small className="prz">SEFAZ até {ddmm(a.prazo.prazoFinal)} · {a.prazo.diasRestantes}d</small>}
      </span>
      <span className="pr"><SeloCurto tom="slt" data-selo-motivo={a.motivo} texto={`${ROTULO_ARQUIVO[a.motivo] ?? a.motivo}${a.canceladaEm ? ` · ${ddmmBR(a.canceladaEm)}` : ''}${a.parProva ? ` · ${a.parProva === 'PROVADO' ? 'provado' : 'provável'}` : ''}`} />{estadoDaManifestacao(a, onDesarquivar)}</span>
      {/* ⭐ R238 ② (v4) — cancelada ou negada NÃO oferece desarquivar (a rota recusa também) */}
      <span className="ac">{a.podeDesarquivar && <button type="button" className="btn ghost sm" onClick={onDesarquivar} data-desarquivar={a.nfeId}><Undo2 size={13} />desarquivar</button>}</span>
      <span />
    </div>
  )
}

/** ⭐ R238 ③ (v4) — o selo da nota JÁ recebida que não se recebe ("cancelada ou negada · DD/MM"): a recebida E o recibo usam este */
export function SeloDoNaoSeRecebe({ s }: { s: { motivo: string; em: string | null } }) {
  return <SeloCurto tom="ros" data-selo-nao-se-recebe={s.motivo} texto={textoDoNaoSeRecebe(s)} />
}

export function LinhaRecebida({ r, empresaId }: { r: NotaRecebida; empresaId: string }) {
  const manual = r.tipo === 'MANUAL'
  const href = manual ? `/empresas/${empresaId}/estoque/entradas/${r.nfeId}` : r.conferenceId ? `/empresas/${empresaId}/estoque/recibos/${r.conferenceId}` : null
  return (
    <div className="row ok" data-recebida={r.nfeId} data-tipo={r.tipo}>
      <span className="who"><span className={`ava ${avatar(r.emitNome)}`}>{iniciais(r.emitNome)}</span><span className="wn"><b>{r.emitNome ?? '(sem nome)'}</b><small className="num">{r.nNF ? `NF ${r.nNF}` : ''}</small></span></span>
      <span className="num muted">{ddmmBR(r.dataEmissao)}</span>
      <span className="num r">{r.nItens}</span>
      <span className="num r val">{brl(r.vNF)}</span>
      <span className="num r esp"><b>{ddmmBR(r.confirmadoEm)} {hhmm(r.confirmadoEm)}</b></span>
      <span className="pr">
        {manual ? <span className="pill p-ind" data-selo="manual"><PackagePlus size={12} />entrada manual</span>
          : r.naoSeRecebe ? <SeloDoNaoSeRecebe s={r.naoSeRecebe} />
          : r.divergente ? <span className="pill p-amb">com divergência</span> : <span className="pill p-ver"><CheckCircle2 size={12} />recebida</span>}
      </span>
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
      {/* A4 — a ordem só existe onde ela ordena (arquivadas e recebidas têm a ordem delas) */}
      {aba !== 'arquivadas' && aba !== 'recebidas' && <button type="button" className="ctl" onClick={onOrdem} data-testid="ordem"><ArrowUpDown size={13} />{ROT_ORDEM[ordem]}</button>}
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

/** ⭐ R194 ② — o cabeçalho diz o que a coluna mostra EM CADA ABA */
export function CabecalhoDaFila({ aba, ordem, onOrdenar }: { aba: Aba; ordem: Ordem; onOrdenar: (o: Ordem) => void }) {
  const th = (o: Ordem, rot: string, r = false) => (
    <button type="button" className={r ? 'r' : ''} onClick={() => onOrdenar(o)} aria-pressed={ordem === o} style={{ all: 'unset', cursor: 'pointer', textAlign: r ? 'right' : 'left', textTransform: 'inherit', letterSpacing: 'inherit' }}>{rot}</button>
  )
  if (aba === 'arquivadas' || aba === 'recebidas') {
    const fim = aba === 'arquivadas' ? ['Prazo SEFAZ', 'Motivo'] : ['Recebida', 'Estado']
    return (
      <div className="th" data-cabecalho={aba}>
        <span>Fornecedor</span><span>Emissão</span><span className="r">Itens</span><span className="r">Valor</span><span className="r">{fim[0]}</span><span>{fim[1]}</span><span /><span />
      </div>
    )
  }
  return (
    <div className="th" data-cabecalho="fila">
      {th('fornecedor', 'Fornecedor')}{th('emissao', 'Emissão')}{th('itens', 'Itens', true)}{th('valor', 'Valor', true)}{th('espera', 'Espera', true)}<span>Prontidão</span><span /><span />
    </div>
  )
}

export function RodapeDaFila({ mostrando, total }: { mostrando: number; total: number }) {
  return (
    <div className="ffoot num"><span>{mostrando} de {total}</span><span className="sp" /><span className="dicas-teclado"><span className="kbd">J</span><span className="kbd">K</span><span>anda</span><span className="kbd">↵</span><span>abre</span></span></div>
  )
}

export function VazioDaAba({ aba }: { aba: Aba }) {
  const t: Record<Aba, string> = {
    fila: 'Nenhuma nota esperando conferência.', prontas: 'Nenhuma nota pronta agora.', novo: 'Nenhuma nota com item novo.',
    nao: 'Nenhuma devolução ou par esperando.', depois: 'Nada guardado pra depois.', arquivadas: 'Nenhuma nota arquivada.', recebidas: 'Nenhuma nota recebida neste mês.',
  }
  return <div className="ffoot" style={{ justifyContent: 'center', padding: '22px 12px' }}><Archive size={14} />{t[aba]}</div>
}
