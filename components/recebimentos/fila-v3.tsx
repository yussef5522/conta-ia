'use client'
// ⭐ v4 · parte 2 (24/12): a FILA mora em `components/recebimentos/v4/*` (lei v4, R230–R237). Aqui ficam as peças de
// hoje que a mesa nova reusa (B6): as linhas e o cabeçalho das abas ARQUIVADAS e RECEBIDAS, e o selo da SEFAZ.
// ⭐⭐⭐ R186 + R188 ④⑦ — A FILA (lei docs/recebimentos-referencia-v3.html): lista densa, fio de cor por estado,
// selos que a NOTA declara, o par colado, menu ⋯ real, ordem declarada + cabeçalho que ordena, contadores vivos.
// As abas ARQUIVADAS e RECEBIDAS usam a MESMA lista (Parte 7.1). Zero texto-de-lei no desenho.
// ⭐ v3.1 (R190–R194): 1 selo por linha (`selosDaLinha`, lista FECHADA); a linha abre com clique ou ↵ (todas);
// "não é par" e "arquivar" moram no ⋯; cabeçalho diz o que a coluna mostra em cada aba.
import { type ReactNode } from 'react'
import Link from 'next/link'
import { CheckCircle2, Receipt, Undo2, PackagePlus } from 'lucide-react'
import { type Aba, type Ordem } from '@/lib/stock/recebimentos/fila-da-tela'
import {
  avatar, brl, ddmm, ddmmBR, ddmmaaaaBR, hhmm, iniciais, ROTULO_ARQUIVO, ROTULO_EVENTO, textoDoNaoSeRecebe,
  type NotaArquivada, type NotaDaFila, type NotaRecebida,
} from './tipos'

/** ⭐ 23/12 (B1) — o selo da linha pela régua única: 3/110111 → "cancelada na SEFAZ" · 2 → "negada na SEFAZ" · 650/651 → "cancelada ou negada" */
export function seloDaSefaz(n: Pick<NotaDaFila, 'naSefaz'>): string | null {
  if (n.naSefaz === 'CANCELADA') return 'cancelada na SEFAZ'
  if (n.naSefaz === 'NEGADA') return 'negada na SEFAZ'
  if (n.naSefaz === 'CANCELADA_OU_NEGADA') return ROTULO_ARQUIVO.CANCELADA_OU_NEGADA!
  return null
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
