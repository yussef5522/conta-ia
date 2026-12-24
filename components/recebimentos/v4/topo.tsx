'use client'
// ⭐⭐ R232 + R249 ① — O TOPO E A PÍLULA VIVA DA SEFAZ (lei docs/recebimentos-referencia-v4.html · v4 parte 2).
// RECEBIMENTOS · o mês · ⓘ · a pílula "SEFAZ · baixou HH:MM · próxima HH:MM · N rejeitadas" · CSV · buscar pela chave ·
// entrada manual. O cartão SEFAZ de antes SAIU: tudo o que ele dizia mora na pílula e no "ver" dela —
//   baixou (hora, ou a data quando não é de hoje) · consultas em 24h · recusadas (os 656 = os "bloqueios" do cartão) ·
//   aguardando envio · próxima consulta · lacunas (só quando existem) · as rejeitadas com o motivo em palavras (o código
//   no title). O ✓/⚠ do cartão virou a COR da pílula: o alarme do robô (S1 · S3 · S6) a acende em rose com o fato;
//   manifestação rejeitada é número, não alarme. Esc ou clique fora fecha.
import { useEffect, useRef } from 'react'
import Link from 'next/link'
import { ChevronDown, ChevronLeft, ChevronRight, Download, KeyRound, Plus } from 'lucide-react'
import { ddmmBR, hhmm, ROTULO_EVENTO, type SaudeDaSefaz } from '../tipos'

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']

/** o motivo da rejeição em palavras (o código fica no title) — a lista fechada da casa; fora dela, o texto da SEFAZ */
export function motivoEmPalavras(cStat: string | null, xMotivo: string): string {
  if (cStat === '650' || cStat === '651') return 'cancelada ou negada'
  if (cStat === '596') return 'fora do prazo'
  if (cStat === '999') return 'arquivo recusado'
  if (cStat === '573') return 'já registrada'
  const t = xMotivo.replace(/^Rejei[cç][aã]o:\s*/i, '').trim()
  return t ? t.toLowerCase() : 'sem motivo da SEFAZ'
}

export interface TopoProps {
  mes: string
  anoCorrente: string
  onMes: (passo: -1 | 1) => void
  dataCorte: string | null
  sefaz: SaudeDaSefaz
  alarme: Array<{ invariante: string; fato: string }>
  sefazAberta: boolean
  onSefaz: (v: boolean) => void
  onCsv: () => void
  csvDesligado: boolean
  onBuscarChave: () => void
  empresaId: string
}

export function TopoDaFila(p: TopoProps) {
  const s = p.sefaz
  const wrap = useRef<HTMLSpanElement>(null)
  const { onSefaz, sefazAberta } = p
  useEffect(() => {
    if (!sefazAberta) return
    const fora = (e: MouseEvent) => { if (wrap.current && !wrap.current.contains(e.target as Node)) onSefaz(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onSefaz(false) }
    document.addEventListener('mousedown', fora); document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', fora); document.removeEventListener('keydown', esc) }
  }, [sefazAberta, onSefaz])

  const baixou = s.ultimoDownloadBom ? (s.ultimoDownloadBom.ehHoje ? hhmm(s.ultimoDownloadBom.em) : `${ddmmBR(s.ultimoDownloadBom.em)} ${hhmm(s.ultimoDownloadBom.em)}`) : null
  const proxima = s.bloqueadaAte ? hhmm(s.bloqueadaAte) : null
  const rejeitadas = s.manifestacoes.rejeitadas + s.manifestacoes.noTeto
  const acesa = p.alarme.length > 0
  const [a, m] = p.mes.split('-')
  return (
    <header className="top" data-inv="A">
      <h1 className="ttl">RECEBIMENTOS</h1>
      <span className="mes num" data-inv="A2">
        <button type="button" aria-label="mês anterior" onClick={() => p.onMes(-1)} style={{ display: 'inline-flex' }}><i><ChevronLeft size={12} strokeWidth={2.2} /></i></button>
        {MESES[Number(m) - 1]}{a !== p.anoCorrente ? ` ${a}` : ''}
        <button type="button" aria-label="próximo mês" onClick={() => p.onMes(1)} style={{ display: 'inline-flex' }}><i><ChevronRight size={12} strokeWidth={2.2} /></i></button>
      </span>
      <span className="inf" data-inv="A4" title={`Notas emitidas contra o CNPJ, direto da SEFAZ${p.dataCorte ? ` (desde ${p.dataCorte.split('-').reverse().join('/')})` : ''}. O mês recorta as recebidas e o gráfico; a fila mostra tudo que está esperando.`}>i</span>
      <span className="sfw" ref={wrap}>
        <button type="button" className={`sfz num${acesa ? ' alarme' : ''}`} data-inv="B13" data-sefaz={baixou ?? ''} data-alarme={acesa ? p.alarme.map((x) => x.invariante).join(',') : undefined}
          aria-expanded={p.sefazAberta} aria-haspopup="dialog" onClick={() => p.onSefaz(!p.sefazAberta)} data-testid="pilula-sefaz">
          <i className="vivo-dot" />SEFAZ
          {acesa
            ? <b>· {p.alarme[0].fato}</b>
            : <b>· {baixou ? `baixou ${baixou}` : 'nenhum download'}{proxima && <span className="x4"> · próxima {proxima}</span>}</b>}
          {rejeitadas > 0 && <span className="rj">{rejeitadas} {rejeitadas === 1 ? 'rejeitada' : 'rejeitadas'}</span>}
          <ChevronDown size={12} strokeWidth={2.2} />
        </button>
        <span className="ppsf num so-sefaz" data-inv="B14" role="dialog" aria-label="SEFAZ nas últimas 24h" data-testid="sefaz-ver">
          {acesa && p.alarme.map((x) => <span key={x.invariante} className="psa" data-alarme-fato={x.invariante}>{x.fato}</span>)}
          <span className="psg">
            <span><b>{s.consultas24h}</b>consultas em 24h</span>
            <span className={s.consumoIndevido24h ? 'a' : ''}><b>{s.consumoIndevido24h}</b>recusadas</span>
            <span><b>{s.manifestacoes.agendadas}</b>aguardando envio</span>
          </span>
          {(baixou || proxima || s.lacunas24h > 0) && (
            <span className="psl">
              {baixou ? `baixou ${baixou}` : ''}{proxima ? `${baixou ? ' · ' : ''}próxima consulta ${proxima}` : ''}
              {s.lacunas24h > 0 ? ` · ${s.lacunas24h} ${s.lacunas24h === 1 ? 'lacuna' : 'lacunas'} em 24h` : ''}
            </span>
          )}
          <span className="psh"><span className="kl">REJEITADAS</span><b>{rejeitadas}</b></span>
          {s.rejeitadasComMotivo.map((r, i) => (
            <span key={i} className="psr" title={`cStat ${r.cStat ?? '—'}${r.motivo ? ` · ${r.motivo}` : ''}`}>
              <b>{ROTULO_EVENTO[r.tpEvento] ?? r.tpEvento}</b>
              <span className="pill p-ros">{motivoEmPalavras(r.cStat, r.motivo)}</span>
              <small>{ddmmBR(r.em)}</small>
            </span>
          ))}
        </span>
      </span>
      <span className="sp" />
      <button type="button" className="btn ghost" data-inv="A5" onClick={p.onCsv} disabled={p.csvDesligado}><Download size={14} strokeWidth={1.9} /><span>CSV</span></button>
      <button type="button" className="btn ghost" data-inv="A6" onClick={p.onBuscarChave}><KeyRound size={14} strokeWidth={1.9} /><span>buscar pela chave</span></button>
      <Link href={`/empresas/${p.empresaId}/estoque/entrada-manual`} className="btn pri" data-inv="A7"><Plus size={14} strokeWidth={2.3} />entrada manual</Link>
    </header>
  )
}
