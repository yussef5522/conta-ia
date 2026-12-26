'use client'
// ⭐⭐ R246 — AS DUAS ABAS na pele da lei (docs/recebimentos-referencia-v4.html · #recebidas · #arquivadas · v4 parte 4).
// Mesma linha da fila (`.crow`), grupos recolhíveis com o total. RECEBIDAS: a HISTÓRIA em 3 pontos (estoque · conta ·
// banco — a MESMA função do recibo) no lugar do selo "recebida"; "entrada manual" diz o que é; "com divergência" e o
// "não se recebe" seguem. ARQUIVADAS: o prazo da SEFAZ por extenso (até 7 dias rose · vencido cinza), a manifestação
// inteira (o motivo da recusa no title, "desfazer" na agendada), desarquivar na linha e o ⋯ (ver a nota · copiar a chave
// · desarquivar). ⛔ O "excluir" do ⋯ ESPERA (R244 precisa de migration; botão que não funciona não entra).
// ⛔ Nada some (R95): "arquivada dd/mm", "da recusa antiga", "provado/provável" do par, a data do cancelamento, o selo
// do motivo (no grupo; o da cancelada também na linha), recibo (NF-e e manual).
import { useState, type ReactNode } from 'react'
import Link from 'next/link'
import { Check, ChevronDown, Eye, KeyRound, MoreHorizontal, Receipt, Undo2 } from 'lucide-react'
import { MenuDaFamilia } from '@/components/familia/menu-da-familia'
import { pontosDaHistoria } from '@/lib/stock/recebimentos/historia-da-nota'
import { tomDoPrazo, type GrupoDaAba } from '@/lib/stock/recebimentos/abas-da-mesa'
import { avatar, brl, ddmm, ddmmBR, hhmm, iniciais, ROTULO_ARQUIVO, ROTULO_EVENTO, textoDoNaoSeRecebe, type NotaArquivada, type NotaRecebida } from '../tipos'

const fmt = (n: number) => n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const qt = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`

export function CabecalhoDaAbaV4({ aba }: { aba: 'recebidas' | 'arquivadas' }) {
  const [a, b] = aba === 'recebidas' ? ['Hora', 'História'] : ['Prazo SEFAZ', 'Manifestação']
  return (
    <div className="cth" data-cabecalho={aba}>
      <span className="ch">Fornecedor</span><span className="ch">Emissão</span><span className="ch r">Itens</span><span className="ch r">Valor</span>
      <span className={`ch${aba === 'recebidas' ? ' r' : ''}`}>{a}</span><span className="ch">{b}</span><span />
    </div>
  )
}

export function CabecaDoGrupoDaAba<T>({ g, recolhido, onRecolher }: { g: GrupoDaAba<T>; recolhido: boolean; onRecolher: () => void }) {
  return (
    <div className={`gh ${g.tom} num`} data-grupo={g.chave} data-n={g.n} data-v={g.v.toFixed(2)} onClick={onRecolher} aria-expanded={!recolhido}>
      <i className="gd" /><span className="gl">{g.rotulo}</span><span className="gm">{g.n} · R$ {fmt(g.v)}</span>
      {g.extra && <span className="gk">{g.extra}</span>}
      <span className="gx" style={recolhido ? { transform: 'rotate(-90deg)' } : undefined}><ChevronDown size={14} strokeWidth={2.2} /></span>
    </div>
  )
}

/** ⭐ R246 ① — a história em 3 pontos (a mesma função do recibo: `pontosDaHistoria`) */
export function TresPontos({ r }: { r: NotaRecebida }) {
  if (!r.historia) return <span className="muted">—</span>
  return (
    <span className="p3" data-historia={r.nfeId}>
      {pontosDaHistoria(r.historia).map((p) => (
        <span key={p.k} className={p.ok ? 'ok' : p.falta ? 'fp' : 'nd'} data-ponto={p.k} data-ok={p.ok ? '' : undefined}><i />{p.texto}</span>
      ))}
    </span>
  )
}

function MenuDaRecebida({ r, href, onFechar }: { r: NotaRecebida; href: string | null; onFechar: () => void }) {
  return (
    <MenuDaFamilia onFechar={onFechar} pararClique testid="menu-da-recebida">
      {href && <Link role="menuitem" className="mi" href={href}><Receipt size={14} strokeWidth={1.9} />abrir o recibo</Link>}
      {r.chave && <button type="button" role="menuitem" className="mi" onClick={() => { navigator.clipboard?.writeText(r.chave).catch(() => {}); onFechar() }}><KeyRound size={14} strokeWidth={1.9} />copiar a chave</button>}
    </MenuDaFamilia>
  )
}

export function LinhaRecebidaV4({ r, empresaId }: { r: NotaRecebida; empresaId: string }) {
  const [menu, setMenu] = useState(false)
  const manual = r.tipo === 'MANUAL'
  const href = manual ? `/empresas/${empresaId}/estoque/entradas/${r.nfeId}` : r.conferenceId ? `/empresas/${empresaId}/estoque/recibos/${r.conferenceId}` : null
  const abrir = (ev: React.MouseEvent) => { if (!href || (ev.target as HTMLElement).closest('a,button,[role="menu"]')) return; window.location.assign(href) }
  const hora = r.confirmadoEm // manual: a hora do registro
  return (
    <div className={`crow pr${menu ? ' ab4' : ''}`} data-recebida={r.nfeId} data-tipo={r.tipo} data-v={(r.vNF ?? 0).toFixed(2)} onClick={abrir}>
      <span className="who"><span className={`ava ${avatar(r.emitNome)}`}>{iniciais(r.emitNome)}</span>
        <span className="wn"><b>{r.emitNome ?? '(sem nome)'}</b><small className="num">{manual ? <span className="mn4" data-selo="manual">entrada manual</span> : r.nNF ? `NF ${r.nNF}` : ''}
          {/* o selo de exceção mora embaixo do nome (a célula da história é dos 3 pontos — a lei corta o que passa) */}
          {r.naoSeRecebe ? <span className="w-ros" data-selo-nao-se-recebe={r.naoSeRecebe.motivo}> · {textoDoNaoSeRecebe(r.naoSeRecebe)}</span>
            : r.divergente ? <span className="w-amb" data-selo="divergente"> · com divergência</span> : null}</small></span></span>
      <span className="dk num muted">{ddmmBR(r.dataEmissao)}</span>
      <span className="dk num r">{r.nItens}</span>
      <span className="num r val cv">{brl(r.vNF)}</span>
      <span className="dk num r muted">{hora ? hhmm(hora) : '—'}</span>
      <span className="dk prn">
        <TresPontos r={r} />
      </span>
      <span className="cac">
        {href && <Link href={href} className="bt4" data-inv="G51" data-recibo={r.nfeId}><Receipt size={13} strokeWidth={1.9} />recibo</Link>}
        <button type="button" className="ib" aria-label="mais ações" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu((v) => !v)}><MoreHorizontal size={15} strokeWidth={2} /></button>
      </span>
      <span className="mb num">{manual && <><span className="mn4" data-selo="manual">entrada manual</span> · </>}{[ddmmBR(r.dataEmissao), qt(r.nItens, 'item', 'itens'), hora ? hhmm(hora) : null].filter(Boolean).join(' · ')}</span>
      {menu && <MenuDaRecebida r={r} href={href} onFechar={() => setMenu(false)} />}
    </div>
  )
}

/** ⭐ R246 ② — a manifestação INTEIRA (sem corte); o motivo da rejeição no title; "desfazer" segue na agendada */
function Manifestacao({ a, onDesfazer }: { a: NotaArquivada; onDesfazer: () => void }): ReactNode {
  if (a.motivo === 'CANCELADA_PELO_FORNECEDOR' || a.motivo === 'CANCELADA_OU_NEGADA') {
    return <span className="pill p-slt" data-selo-motivo={a.motivo}>{ROTULO_ARQUIVO[a.motivo]}{a.canceladaEm ? ` · ${ddmmBR(a.canceladaEm)}` : ''}</span>
  }
  const m = a.manifestacao
  if (!m) return <span className="pk cm" data-selo-manifestacao="NENHUMA">sem manifestação</span>
  const ev = ROTULO_EVENTO[m.tpEvento] ?? m.tpEvento
  const sm = { 'data-selo-manifestacao': m.estado }
  switch (m.estado) {
    case 'AGENDADA': return <span className="pk cm" {...sm} title={ev}>{ev} · sai às {hhmm(m.saiEm)}<button type="button" className="lk" onClick={onDesfazer}><Undo2 size={12} />desfazer</button></span>
    case 'ENVIANDO': return <span className="pk cm" {...sm} title={ev}>{ev} · enviando</span>
    case 'ENVIADA': return <span className="pk ok" {...sm} title={ev}><Check size={13} strokeWidth={2.2} />{ev} enviada {ddmmBR(m.em)} {hhmm(m.em)}</span>
    case 'REJEITADA': return <span className="pk rj4" {...sm} title={`${ev} · rejeitada: ${m.motivo.replace(/^Rejei[cç][aã]o:\s*/i, '')}`}>{ev} rejeitada pela SEFAZ</span>
    case 'CANCELADA': return <span className="pk cm" {...sm}>{ev} · desfeita</span>
    case 'NAO_ENVIADA': return <span className="pk cm" {...sm} title={m.motivo || undefined}>{ev} · não enviada</span>
  }
}

function MenuDaArquivada({ a, empresaId, onDesarquivar, onFechar }: { a: NotaArquivada; empresaId: string; onDesarquivar: () => void; onFechar: () => void }) {
  return (
    <MenuDaFamilia onFechar={onFechar} pararClique testid="menu-da-arquivada">
      <Link role="menuitem" className="mi" data-inv="G48a" href={`/empresas/${empresaId}/estoque/recebimentos/${a.nfeId}`}><Eye size={14} strokeWidth={1.9} />ver a nota</Link>
      <button type="button" role="menuitem" className="mi" data-inv="G48b" onClick={() => { navigator.clipboard?.writeText(a.chave).catch(() => {}); onFechar() }}><KeyRound size={14} strokeWidth={1.9} />copiar a chave</button>
      {a.podeDesarquivar && <button type="button" role="menuitem" className="mi" data-inv="G48c" onClick={() => { onFechar(); onDesarquivar() }}><Undo2 size={14} strokeWidth={1.9} />desarquivar</button>}
    </MenuDaFamilia>
  )
}

export function LinhaArquivadaV4({ a, empresaId, onDesarquivar }: { a: NotaArquivada; empresaId: string; onDesarquivar: () => void }) {
  const [menu, setMenu] = useState(false)
  const tom = tomDoPrazo(a.prazo)
  const prazo = a.prazo.estado === 'NO_PRAZO' ? `até ${ddmm(a.prazo.prazoFinal)} · ${a.prazo.diasRestantes}d`
    : a.prazo.estado === 'VENCIDA' ? `venceu há ${a.prazo.diasVencida}d` : null
  const sub = [`arquivada ${ddmmBR(a.arquivadaEm)}`, a.origem === 'MIGRACAO_R178' ? 'da recusa antiga' : null, a.parProva ? (a.parProva === 'PROVADO' ? 'par provado' : 'par provável') : null].filter(Boolean).join(' · ')
  return (
    <div className={`crow aq${menu ? ' ab4' : ''}`} data-arquivada={a.nfeId} data-arq={a.motivo} data-v={(a.vNF ?? 0).toFixed(2)}>
      <span className="who"><span className={`ava ${avatar(a.emitNome)}`}>{iniciais(a.emitNome)}</span><span className="wn"><b>{a.emitNome ?? '(sem nome)'}</b><small className="num">{sub}</small></span></span>
      <span className="dk num muted">{ddmmBR(a.dataEmissao)}</span>
      <span className="dk num r">{a.nItens}</span>
      <span className="num r val cv">{brl(a.vNF)}</span>
      <span className="dk num pz5" data-prazo={a.prazo.estado}>{prazo ? <span className={tom}>{prazo}</span> : <span className="trc">—</span>}</span>
      <span className="dk prn"><Manifestacao a={a} onDesfazer={onDesarquivar} /></span>
      <span className="cac">
        {/* ⭐ R238 ② — cancelada ou negada NÃO oferece desarquivar (a rota recusa também) */}
        {a.podeDesarquivar && <button type="button" className="bt4" data-inv="G48e" onClick={onDesarquivar} data-desarquivar={a.nfeId}><Undo2 size={13} strokeWidth={1.9} />desarquivar</button>}
        <button type="button" className="ib" aria-label="mais ações" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu((v) => !v)}><MoreHorizontal size={15} strokeWidth={2} /></button>
      </span>
      <span className="mb num">{[ddmmBR(a.dataEmissao), qt(a.nItens, 'item', 'itens'), prazo ? (a.prazo.estado === 'VENCIDA' ? `prazo ${prazo}` : `SEFAZ ${prazo.split(' · ')[0]}`) : null].filter(Boolean).join(' · ')}</span>
      {menu && <MenuDaArquivada a={a} empresaId={empresaId} onDesarquivar={onDesarquivar} onFechar={() => setMenu(false)} />}
    </div>
  )
}

