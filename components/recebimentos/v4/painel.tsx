'use client'
// ⭐⭐ R234 — O PAINEL (lei docs/recebimentos-referencia-v4.html · v4 parte 2): 3 zonas; o clique filtra a mesa (liga/desliga).
// ① CHEGOU × RECEBIDA por dia: 2 barras por dia em R$, a MESMA régua nas duas séries (`alturasDoGrafico`); a legenda traz o
//   total do mês; o dia aberto diz os 2 valores; dia sem download da SEFAZ leva textura e o rótulo; dia futuro não existe.
// ② ESPERA NA FILA na régua da coluna (`faixasDeEspera`) · ③ OS BOLETOS DA FILA de segunda a domingo (`boletosDaFila`).
// No celular a espera e os boletos recolhem com o número no título (R245 ①) — o toque no título abre.
import { useState } from 'react'
import { ArrowRight, ChevronDown, Clock } from 'lucide-react'
import { alturasDoGrafico, diaDaSemana, eixoDoGrafico, type DiaDoMes, type IdDaFaixa, type IdDoBalde } from '@/lib/stock/recebimentos/painel-da-fila'

const fmt = (n: number) => n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const dd = (d: string) => d.slice(8, 10)
const ddmm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`
const pct = (v: number, max: number) => (max > 0 ? (v / max) * 100 : 0)

export interface PainelProps {
  dias: DiaDoMes[]
  hoje: string
  faixas: Array<{ id: IdDaFaixa; rotulo: string; tom: string; n: number; v: number }>
  boletos: { baldes: Array<{ id: IdDoBalde; rotulo: string; tom: string; n: number; v: number }>; total: { n: number; v: number } }
  ritmo: { medianaDias: number | null; p95Dias: number | null }
  dia: string | null
  espera: IdDaFaixa | null
  boleto: IdDoBalde | null
  onDia: (d: string | null) => void
  onEspera: (f: IdDaFaixa | null) => void
  onBoleto: (b: IdDoBalde | null) => void
}

/** os buracos (dias seguidos sem download, 2 ou mais) — a textura marca cada dia; o rótulo, o trecho */
export function buracosDoMes(dias: readonly DiaDoMes[]): Array<{ b0: number; bn: number; de: string; ate: string }> {
  const out: Array<{ b0: number; bn: number; de: string; ate: string }> = []
  for (let i = 0; i < dias.length; i++) {
    if (!dias[i].semDownload) continue
    let j = i
    while (j + 1 < dias.length && dias[j + 1].semDownload) j++
    if (j > i) out.push({ b0: i, bn: j - i + 1, de: dias[i].dia, ate: dias[j].dia })
    i = j
  }
  return out
}

const dias = (n: number | null) => (n == null ? '—' : `${n} ${n === 1 ? 'dia' : 'dias'}`)

export function PainelDaFila(p: PainelProps) {
  const [aberta, setAberta] = useState<'espera' | 'boleto' | null>(null)
  const { teto, barras } = alturasDoGrafico(p.dias)
  const eixo = eixoDoGrafico(teto)
  const aberto = p.dia ?? (p.dias.some((d) => d.dia === p.hoje) ? p.hoje : p.dias.at(-1)?.dia ?? null)
  const diaAberto = p.dias.find((d) => d.dia === aberto)
  const totC = p.dias.reduce((t, d) => t + d.chegou, 0), totR = p.dias.reduce((t, d) => t + d.recebida, 0)
  const maxE = Math.max(0, ...p.faixas.map((f) => f.v)), maxB = Math.max(0, ...p.boletos.baldes.map((b) => b.v))
  const mais7 = p.faixas.filter((f) => f.id === 'ate30' || f.id === 'mais30').reduce((t, f) => t + f.n, 0)
  const g1 = eixo[0]?.pct ?? 0, g2 = eixo[1]?.pct ?? 0
  return (
    <section className="card painel rc4" data-inv="P" data-testid="painel">
      <div className="zona" data-zona="dia">
        <div className="zh">
          <span className="kl">CHEGOU × RECEBIDA</span>
          <span className="lg4 num"><i style={{ background: 'var(--rcb-indfill)' }} />chegou<b>{fmt(totC)}</b></span>
          <span className="lg4 num"><i style={{ background: 'var(--rcb-verfill)' }} />recebida<b>{fmt(totR)}</b></span>
          {diaAberto && <span className="zd num" data-dia-aberto={diaAberto.dia}>{diaDaSemana(diaAberto.dia)} {dd(diaAberto.dia)} <b>{fmt(diaAberto.chegou)}</b><b className="e">{fmt(diaAberto.recebida)}</b></span>}
        </div>
        <div className="dias dz" style={{ ['--g1' as string]: `${g1.toFixed(2)}%`, ['--g2' as string]: `${g2.toFixed(2)}%`, ['--nd' as string]: String(Math.max(1, p.dias.length)) }}>
          <span className="eix" aria-hidden="true"><span className="col num">{[...eixo].reverse().map((e) => <i key={e.valor} style={{ bottom: `${e.pct.toFixed(2)}%` }}>{e.rotulo}</i>)}</span><span className="d">&nbsp;<b>&nbsp;</b></span></span>
          {p.dias.map((d, i) => {
            const wd = diaDaSemana(d.dia)
            const cls = ['dia', wd === 'sáb' || wd === 'dom' ? 'fds' : '', wd === 'seg' && i > 0 ? 'sep-sem' : '', d.semDownload ? 'sd' : '', d.dia === aberto ? 'on' : ''].filter(Boolean).join(' ')
            return (
              <button key={d.dia} type="button" className={cls} data-dia={d.dia} data-c={d.chegou.toFixed(2)} data-r={d.recebida.toFixed(2)} data-cn={d.chegaram} data-rn={d.recebidas} aria-pressed={p.dia === d.dia}
                title={`${wd} ${ddmm(d.dia)} · chegaram ${d.chegaram} · R$ ${fmt(d.chegou)} · recebidas ${d.recebidas} · R$ ${fmt(d.recebida)}${d.semDownload ? ' · sem download da SEFAZ' : ''}`}
                style={{ ['--i' as string]: i + 1 }} onClick={() => p.onDia(p.dia === d.dia ? null : d.dia)}>
                <span className="col"><i className="b c" style={{ height: `${barras[i].c.toFixed(2)}%` }} /><i className="b r" style={{ height: `${barras[i].r.toFixed(2)}%` }} /></span>
                <span className="d">{wd}<b className="num">{dd(d.dia)}</b></span>
              </button>
            )
          })}
          {buracosDoMes(p.dias).map((b) => <span key={b.de} className="buraco" aria-hidden="true" data-buraco={`${dd(b.de)}-${dd(b.ate)}`} style={{ ['--b0' as string]: b.b0, ['--bn' as string]: b.bn }}><span>sem download</span></span>)}
        </div>
      </div>

      <div className={`zona${aberta === 'espera' ? ' aberta' : ''}`} data-zona="espera">
        <div className="zh"><span className="kl">ESPERA NA FILA</span>
          <button type="button" className="mob num" onClick={() => setAberta(aberta === 'espera' ? null : 'espera')} aria-expanded={aberta === 'espera'}><b>{mais7}</b> com mais de 7 dias<ChevronDown size={14} strokeWidth={2.2} /></button>
        </div>
        <div className="tb">
          {p.faixas.map((f) => (
            <button key={f.id} type="button" className={`tr num${f.tom ? ` ${f.tom}` : ''}${p.espera === f.id ? ' on' : ''}`} data-espera={f.rotulo} aria-pressed={p.espera === f.id} onClick={() => p.onEspera(p.espera === f.id ? null : f.id)}>
              <span className="n">{f.rotulo}</span><span className="c">{f.n}</span><span className="m">{fmt(f.v)}</span><i className="mbar"><i style={{ width: `${pct(f.v, maxE).toFixed(2)}%` }} /></i>
            </button>
          ))}
        </div>
        <div className="zf num" data-inv="B9c"><Clock size={13} strokeWidth={1.9} /><span>das recebidas: <b>mediana {dias(p.ritmo.medianaDias)}</b> · <b>95% em {dias(p.ritmo.p95Dias)}</b></span></div>
      </div>

      <div className={`zona${aberta === 'boleto' ? ' aberta' : ''}`} data-zona="boleto">
        <div className="zh"><span className="kl">OS BOLETOS DA FILA</span><span className="inf" title="entram no contas a pagar quando a nota é recebida">i</span>
          <span className="zd num x"><b style={{ color: 'var(--rcb-ink)' }}>{p.boletos.total.n}</b> · {fmt(p.boletos.total.v)}</span>
          <button type="button" className="mob num" onClick={() => setAberta(aberta === 'boleto' ? null : 'boleto')} aria-expanded={aberta === 'boleto'}><b>{p.boletos.total.n}</b> · {fmt(p.boletos.total.v)}<ChevronDown size={14} strokeWidth={2.2} /></button>
        </div>
        <div className="tb">
          {p.boletos.baldes.map((b) => (
            <button key={b.id} type="button" className={`tr num${b.tom ? ` ${b.tom}` : ''}${p.boleto === b.id ? ' on' : ''}`} data-boleto={b.id} aria-pressed={p.boleto === b.id} onClick={() => p.onBoleto(p.boleto === b.id ? null : b.id)}>
              <span className="n">{b.rotulo}{b.id === 'esta' && <span className="hj"> · esta semana</span>}{b.id === 'depois' && <ArrowRight size={11} strokeWidth={2.2} />}</span>
              <span className="c">{b.n}</span><span className="m">{fmt(b.v)}</span><i className="mbar"><i style={{ width: `${pct(b.v, maxB).toFixed(2)}%` }} /></i>
            </button>
          ))}
        </div>
      </div>
    </section>
  )
}
