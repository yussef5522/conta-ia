'use client'
// ⭐ R188 — os KPIs da lei (docs/recebimentos-referencia-v3.html): 1 hero aurora + 4 claros, cada barra
// PROPORCIONAL ao valor (largura = valor ÷ o MAIOR valor dos cinco). Só número medido; count-up R158 pela porta
// única (`Conta`, MesaViva). O 5º é a saúde da SEFAZ (R181 ③).
// ⭐ R194 (v3.1) — o número do cartão é o número da aba que ele abre (`numerosDosCartoes`); fato nunca quebra no meio
// (`.nw`); o cartão SEFAZ leva 2 fatos + a porta — o resto mora atrás do "ver".
import { useEffect, useRef, useState } from 'react'
import { Conta } from '@/components/contas-pagar/lei/MesaViva'
import { Ban, CheckCircle2, Archive, RadioTower, AlertTriangle } from 'lucide-react'
import { ddmm, ddmmBR, hhmm, ROTULO_EVENTO } from './tipos'
import type { SaudeDaSefaz } from './tipos'

export interface NumerosDosKpis {
  compras: { valor: number; notas: number }
  naoCompra: { valor: number; notas: number; devolucoes: number }
  recebidas: { valor: number; entradas: number; guardadas: number; mesRotulo: string }
  arquivadas: { valor: number; notas: number; naoEMinha: number; recusadas: number; pares: number }
  ritmo: { medianaDias: number | null; p95Dias: number | null }
  sefaz: SaudeDaSefaz
}

const pct = (v: number, max: number) => `${max > 0 ? Math.max(1, Math.round((v / max) * 100)) : 0}%`
const dias = (n: number | null) => (n == null ? '—' : `${n} ${n === 1 ? 'dia' : 'dias'}`)
const qt = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`

/** R194 ③ — o que mora atrás do "ver" do cartão SEFAZ: consultas e as rejeitadas COM o motivo */
function VerSefaz({ s, onFechar }: { s: SaudeDaSefaz; onFechar: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const fora = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) onFechar() }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onFechar() }
    document.addEventListener('mousedown', fora); document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', fora); document.removeEventListener('keydown', esc) }
  }, [onFechar])
  return (
    <div className="sefaz-ver num" ref={ref} role="dialog" aria-label="SEFAZ nas últimas 24h" data-testid="sefaz-ver">
      <span>{qt(s.consultas24h, 'consulta', 'consultas')} em 24h{s.lacunas24h ? ` · ${qt(s.lacunas24h, 'lacuna', 'lacunas')}` : ''}</span>
      {s.bloqueadaAte && <span>próxima consulta ≥ {hhmm(s.bloqueadaAte)}</span>}
      {s.rejeitadasComMotivo.map((r, i) => (
        <span key={i} className="pill p-ros" style={{ whiteSpace: 'normal' }} title={r.motivo}>
          {ROTULO_EVENTO[r.tpEvento] ?? r.tpEvento} · {r.cStat ?? 'sem código'} · {ddmmBR(r.em)}
        </span>
      ))}
    </div>
  )
}

export function KpisDaFila({ n, onAba }: { n: NumerosDosKpis; onAba: (a: 'nao' | 'arquivadas' | 'recebidas') => void }) {
  const max = Math.max(n.compras.valor, n.naoCompra.valor, n.recebidas.valor, n.arquivadas.valor, 1)
  const s = n.sefaz
  const saudeOk = s.consultas24h > 0 ? Math.round(((s.consultas24h - s.consumoIndevido24h) / s.consultas24h) * 100) : 0
  const alerta = s.lacunas24h > 0 || s.manifestacoes.rejeitadas > 0 || s.manifestacoes.noTeto > 0
  const [verSefaz, setVerSefaz] = useState(false)
  return (
    <section className="kpis" data-testid="kpis">
      <div className="hero vivo num">
        <i className="veil" style={{ width: 300, height: 300, right: -60, top: -115, background: 'radial-gradient(circle,rgba(45,212,191,.6),transparent 62%)', filter: 'blur(26px)', animation: 'rcb-ntFloatA 12s ease-in-out infinite', animationDelay: '-3s' }} />
        <i className="veil" style={{ width: 240, height: 240, left: '30%', bottom: -140, background: 'radial-gradient(circle,rgba(129,140,248,.45),transparent 62%)', filter: 'blur(26px)', animation: 'rcb-ntFloatB 14s ease-in-out infinite' }} />
        <div className="kl">NA FILA · COMPRAS</div>
        <div className="kn disp"><Conta v={n.compras.valor} /></div>
        <div className="km">{n.compras.notas} {n.compras.notas === 1 ? 'nota' : 'notas'} · mediana {dias(n.ritmo.medianaDias)} · 95% em {dias(n.ritmo.p95Dias)}</div>
        <div className="bar"><i style={{ width: pct(n.compras.valor, max) }} /></div>
      </div>

      <div className="kpi num" style={{ ['--glow' as string]: 'var(--rcb-ambbg)' }}>
        <div className="kh"><span className="kl" style={{ color: 'var(--rcb-amb)' }}>NÃO É COMPRA</span><span className="sp" /><span className="tile" style={{ background: 'var(--rcb-ambbg)', color: 'var(--rcb-amb)' }}><Ban size={15} strokeWidth={2} /></span></div>
        <div className="kn disp"><Conta v={n.naoCompra.valor} i={1} /></div>
        <div className="km"><span className="nw">{qt(n.naoCompra.notas, 'nota', 'notas')} ·</span> <span className="nw">{qt(n.naoCompra.devolucoes, 'devolução', 'devoluções')} · <button type="button" className="lk" onClick={() => onAba('nao')}>ver</button></span></div>
        <div className="bar"><i style={{ width: pct(n.naoCompra.valor, max), background: 'var(--rcb-ambfill)' }} /></div>
      </div>

      <div className="kpi num" style={{ ['--glow' as string]: 'var(--rcb-verbg)' }}>
        <div className="kh"><span className="kl" style={{ color: 'var(--rcb-ver)' }}>RECEBIDAS · {n.recebidas.mesRotulo}</span><span className="sp" /><span className="tile" style={{ background: 'var(--rcb-verbg)', color: 'var(--rcb-ver)' }}><CheckCircle2 size={15} strokeWidth={2} /></span></div>
        <div className="kn disp"><Conta v={n.recebidas.valor} i={2} /></div>
        <div className="km"><span className="nw">{qt(n.recebidas.entradas, 'entrada', 'entradas')} ·</span> <span className="nw">{n.recebidas.guardadas} guardadas · <button type="button" className="lk" onClick={() => onAba('recebidas')}>ver</button></span></div>
        <div className="bar"><i style={{ width: pct(n.recebidas.valor, max), background: 'var(--rcb-verfill)' }} /></div>
      </div>

      <div className="kpi num" style={{ ['--glow' as string]: 'var(--rcb-sltbg)' }}>
        <div className="kh"><span className="kl" style={{ color: 'var(--rcb-slt)' }}>ARQUIVADAS</span><span className="sp" /><span className="tile" style={{ background: 'var(--rcb-sltbg)', color: 'var(--rcb-slt)' }}><Archive size={15} strokeWidth={2} /></span></div>
        <div className="kn disp"><Conta v={n.arquivadas.valor} i={3} /></div>
        <div className="km"><span className="nw">{qt(n.arquivadas.notas, 'nota', 'notas')} ·</span> <span className="nw">{n.arquivadas.naoEMinha} não é minha ·</span> {n.arquivadas.pares > 0 && <><span className="nw">{qt(n.arquivadas.pares, 'par', 'pares')} ·</span> </>}<span className="nw">{qt(n.arquivadas.recusadas, 'recusada', 'recusadas')} · <button type="button" className="lk" onClick={() => onAba('arquivadas')}>ver</button></span></div>
        <div className="bar"><i style={{ width: pct(n.arquivadas.valor, max), background: 'var(--rcb-sltfill)' }} /></div>
      </div>

      <div className="kpi num" style={{ ['--glow' as string]: 'var(--rcb-tealbg)' }} data-testid="saude-sefaz">
        <div className="kh"><span className="kl" style={{ color: 'var(--rcb-teal)' }}><i className="vivo-dot" />SEFAZ · ÚLTIMO DOWNLOAD</span><span className="sp" /><span className="tile" style={{ background: 'var(--rcb-tealbg)', color: 'var(--rcb-teal)' }}><RadioTower size={15} strokeWidth={2} /></span></div>
        <div className="kn disp" data-testid="sefaz-ultimo-bom">{s.ultimoDownloadBom ? (s.ultimoDownloadBom.ehHoje ? hhmm(s.ultimoDownloadBom.em) : `${ddmmBR(s.ultimoDownloadBom.em)} ${hhmm(s.ultimoDownloadBom.em)}`) : '—'} {alerta ? <span style={{ color: 'var(--rcb-ambfill)' }}><AlertTriangle size={18} strokeWidth={2.2} /></span> : <span style={{ color: 'var(--rcb-verfill)' }}><CheckCircle2 size={18} strokeWidth={2.2} /></span>}</div>
        <div className="km" style={{ position: 'relative' }}>
          <span className="nw">{qt(s.consumoIndevido24h, 'bloqueio', 'bloqueios')} em 24h ·</span> <span className="nw">{s.manifestacoes.agendadas} aguardando envio · <button type="button" className="lk" onClick={() => setVerSefaz((v) => !v)} aria-expanded={verSefaz} data-testid="sefaz-ver-abrir">ver</button></span>
          {verSefaz && <VerSefaz s={s} onFechar={() => setVerSefaz(false)} />}
        </div>
        <div className="bar"><i style={{ width: `${saudeOk}%`, background: 'linear-gradient(90deg,var(--rcb-verfill),var(--rcb-ambfill))' }} /></div>
      </div>
    </section>
  )
}
