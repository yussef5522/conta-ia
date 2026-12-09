'use client'

/**
 * ⭐ R68/R73 — os três gráficos da tela de fluxo v1 (lei `docs/fluxo-referencia.html`), na geometria
 * da lei: SVG com viewBox fixo, escala ÚNICA (S20 — sem eixo duplo, sem pizza), par posicional fixo
 * entrou-esquerda / saiu-direita + rótulo direto + legenda (a codificação secundária que libera as
 * cores CVD do header). Clicar num dia ou num mês resolve AQUI (R75): abre inline / troca o mês.
 */
import { smoothPath } from '@/components/emprestimos/visual'
import { fmtK, fmtR } from '@/lib/fluxo-caixa/regua-da-tela'

const AX = { fontSize: 10.5, fill: 'var(--emp-ink3)' }
const GRADE = { stroke: 'var(--emp-grade)', strokeWidth: 1 }

/** o teto redondo da escala: 83.020 → 90.000 (lei: 0 · 45k · 90k) */
export function tetoDaEscala(max: number): number {
  if (max <= 0) return 1
  const passo = max > 200_000 ? 50_000 : max > 50_000 ? 10_000 : max > 10_000 ? 5_000 : 1_000
  return Math.ceil(max / passo) * passo
}

export interface BarraDoDia { dia: string; entrou: number; saiu: number }

export function DiaADia({ dias, aberto, onAbrir }: { dias: readonly BarraDoDia[]; aberto: string | null; onAbrir: (dia: string | null) => void }) {
  const W = 1536, H = 240, padL = 46, padR = 8, padT = 16, padB = 22
  const iw = W - padL - padR, ih = H - padT - padB
  const n = Math.max(1, dias.length)
  const max = tetoDaEscala(Math.max(0, ...dias.flatMap((d) => [d.entrou, d.saiu])))
  const st = iw / n, bw = st * 0.3
  const Y = (v: number) => padT + ih * (1 - v / max)
  const picos = new Set([...dias].sort((a, b) => Math.max(b.entrou, b.saiu) - Math.max(a.entrou, a.saiu)).slice(0, 4).map((d) => d.dia))
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="block w-full" style={{ height: 225 }} role="img" aria-label="entrou e saiu por dia">
      {[0, max / 2, max].map((v) => (
        <g key={v}>
          <line x1={padL} x2={W - padR} y1={Y(v)} y2={Y(v)} {...GRADE} />
          <text x={padL - 8} y={Y(v) + 4} textAnchor="end" style={AX}>{v === 0 ? '0' : fmtK(v).replace(',0k', 'k')}</text>
        </g>
      ))}
      {dias.map((d, i) => {
        const x = padL + st * i + st * 0.14
        const dd = d.dia.slice(8, 10)
        const sel = aberto === d.dia
        return (
          <g key={d.dia} onClick={() => onAbrir(sel ? null : d.dia)} style={{ cursor: 'pointer' }} data-dia={d.dia}>
            <rect x={padL + st * i} y={padT} width={st} height={ih} fill={sel ? 'var(--emp-suave)' : 'transparent'} />
            <rect x={x} y={Y(d.entrou)} width={bw} height={padT + ih - Y(d.entrou)} rx={3} fill="var(--flx-in)"><title>{`dia ${dd} · entrou ${fmtR(d.entrou)}`}</title></rect>
            <rect x={x + bw + 2} y={Y(d.saiu)} width={bw} height={padT + ih - Y(d.saiu)} rx={3} fill="var(--flx-out)"><title>{`dia ${dd} · saiu ${fmtR(d.saiu)}`}</title></rect>
            {picos.has(d.dia) && Math.max(d.entrou, d.saiu) > 0 && (
              <text x={x + bw + 1} y={Y(Math.max(d.entrou, d.saiu)) - 6} textAnchor="middle" style={{ fontSize: 11, fontWeight: 700, fill: 'var(--emp-ink2)' }}>{fmtK(Math.max(d.entrou, d.saiu))}</text>
            )}
            {(i % 2 === 0 || n <= 16) && <text x={x + bw + 1} y={H - 6} textAnchor="middle" style={AX}>{dd}</text>}
          </g>
        )
      })}
    </svg>
  )
}

export interface PontoCurva { dia: string; saldo: number }

/** ⭐ R148② — a pontilhada "se nada entrar": saldo de hoje − compromissos, dia a dia, com os marcos datados */
export interface FuturoDaCurva { pontos: readonly PontoCurva[]; marcos: readonly PontoCurva[] }

const inteiroK = (v: number) => `${v < 0 ? '−' : ''}${Math.round(Math.abs(v)).toLocaleString('pt-BR')}`

export function CurvaDoCaixa({ pontos, fundo, futuro, mini = false }: { pontos: readonly PontoCurva[]; fundo: PontoCurva | null; futuro?: FuturoDaCurva; mini?: boolean }) {
  if (pontos.length < 2) return <p className="py-6 text-[13px]" style={{ color: 'var(--emp-ink3)' }}>a curva nasce com dois dias de saldo</p>
  const W = mini ? 332 : 1536, H = mini ? 120 : 190
  const padL = mini ? 2 : 46, padR = mini ? 2 : 10, padT = 12, padB = mini ? 6 : 20
  const iw = W - padL - padR, ih = H - padT - padB
  const iHoje = pontos.length - 1
  const hoje = pontos[iHoje]
  // o eixo do tempo: os dias do passado e, com o futuro, os dias depois de hoje
  const adiante = futuro ? futuro.pontos.filter((p) => p.dia > hoje.dia) : []
  const nDias = pontos.length + adiante.length
  const vals = [...pontos.map((p) => p.saldo), ...(futuro ? futuro.pontos.map((p) => p.saldo) : [])]
  const lo = Math.min(0, ...vals), hi = Math.max(0, ...vals)
  const passo = tetoDaEscala(Math.max(Math.abs(lo), Math.abs(hi))) / 2
  const min = lo < 0 ? -Math.ceil(-lo / passo) * passo : 0
  const max = hi > 0 ? Math.ceil(hi / passo) * passo : 0
  const span = max - min || 1
  const X = (i: number) => padL + (iw * i) / Math.max(1, nDias - 1)
  const Y = (v: number) => padT + ih * ((max - v) / span)
  const pts = pontos.map((p, i) => [X(i), Y(p.saldo)] as [number, number])
  const d = smoothPath(pts, true)
  const iFundo = fundo ? pontos.findIndex((p) => p.dia === fundo.dia) : -1
  const xDoDia = (dia: string) => (dia <= hoje.dia ? X(iHoje) : X(iHoje + adiante.findIndex((p) => p.dia === dia) + 1))
  // a pontilhada: do saldo de hoje (fato) pelos compromissos do próprio hoje e dos dias seguintes — degrau, nunca curva suave
  const tracoFuturo = futuro
    ? [`M ${X(iHoje).toFixed(1)} ${Y(hoje.saldo).toFixed(1)}`, ...futuro.pontos.map((p) => `L ${xDoDia(p.dia).toFixed(1)} ${Y(p.saldo).toFixed(1)}`)].join(' ')
    : null
  const corPassado = futuro ? 'var(--emp-ink)' : 'var(--emp-ros)'
  const pill = (x: number, y: number, txt: string, cor: string) => {
    const w = txt.length * 6.9 + 30
    const xx = Math.min(Math.max(x, padL), W - padR - w)
    return (
      <g>
        <rect x={xx} y={y - 13} width={w} height={24} rx={12} fill="var(--emp-card)" opacity={0.95} />
        <circle cx={xx + 13} cy={y - 1} r={4.2} fill={cor} />
        <text x={xx + 23} y={y + 3} style={{ fontSize: 12, fontWeight: 700, fill: 'var(--emp-ink)' }}>{txt}</text>
      </g>
    )
  }
  const ticks = mini ? [] : [min, (min + max) / 2, max]
  const rotulosX = futuro
    ? [...new Set([0, iHoje, ...futuro.marcos.map((m) => pontos.length - 1 + adiante.findIndex((p) => p.dia === m.dia) + 1)])].filter((i) => i >= 0 && i < nDias)
    : [0, 7, 14, 21, iHoje].filter((i, k, a) => i <= iHoje && a.indexOf(i) === k)
  const diaDoIndice = (i: number) => (i <= iHoje ? pontos[i].dia : adiante[i - iHoje - 1]?.dia ?? '')
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="block w-full" style={{ height: mini ? 115 : 180 }} role="img" aria-label={futuro ? 'saldo somado das contas, dia a dia, e o saldo se nada entrar' : 'saldo somado das contas, dia a dia'}>
      {ticks.map((v) => (
        <g key={v}>
          <line x1={padL} x2={W - padR} y1={Y(v)} y2={Y(v)} {...GRADE} />
          <text x={padL - 8} y={Y(v) + 4} textAnchor="end" style={AX}>{v === 0 ? '0' : `${v < 0 ? '−' : ''}${fmtK(Math.abs(v)).replace(',0k', 'k')}`}</text>
        </g>
      ))}
      {!mini && min < 0 && max >= 0 && <line x1={padL} x2={W - padR} y1={Y(0)} y2={Y(0)} stroke="var(--emp-ink3)" strokeWidth={1.5} strokeDasharray="5 6" />}
      <path d={`${d} L ${X(iHoje).toFixed(1)} ${Y(min)} L ${X(0)} ${Y(min)} Z`} fill={corPassado} opacity={0.08} />
      <path d={d} fill="none" stroke={corPassado} strokeWidth={2.5} data-passado />
      {tracoFuturo && <path d={tracoFuturo} fill="none" stroke="var(--flx-venc)" strokeWidth={2.5} strokeDasharray="6 5" data-se-nada-entrar />}
      {iFundo >= 0 && <circle cx={X(iFundo)} cy={Y(fundo!.saldo)} r={mini ? 4 : 5.5} fill="var(--emp-ros)" stroke="var(--emp-card)" strokeWidth={2} />}
      <circle cx={X(iHoje)} cy={Y(hoje.saldo)} r={mini ? 4 : 5.5} fill="var(--emp-ink)" stroke="var(--emp-card)" strokeWidth={2} />
      {futuro && futuro.marcos.map((m) => <circle key={m.dia} cx={xDoDia(m.dia)} cy={Y(m.saldo)} r={mini ? 4 : 5} fill="var(--flx-venc)" data-marco={m.dia} />)}
      {!mini && iFundo >= 0 && iFundo !== iHoje && pill(X(iFundo) + 12, Y(fundo!.saldo) - 20 < 14 ? Y(fundo!.saldo) + 28 : Y(fundo!.saldo) - 20, `fundo · dia ${fundo!.dia.slice(8, 10)} · ${fundo!.saldo < 0 ? '−' : ''}${fmtK(Math.abs(fundo!.saldo))}`, 'var(--emp-ros)')}
      {!mini && pill(X(iHoje) - (futuro ? 90 : 205), Y(hoje.saldo) - 18 < 14 ? Y(hoje.saldo) + 28 : Y(hoje.saldo) - 18, `hoje · ${inteiroK(hoje.saldo)}`, 'var(--emp-ink)')}
      {!mini && futuro && futuro.marcos.map((m) => (
        <g key={`p${m.dia}`}>{pill(xDoDia(m.dia) - 190, Y(m.saldo) - 18 < 14 ? Y(m.saldo) + 28 : Y(m.saldo) - 18, `${m.dia.slice(8, 10)}/${m.dia.slice(5, 7)} · ${inteiroK(m.saldo)} ~`, 'var(--flx-venc)')}</g>
      ))}
      {!mini && rotulosX.map((i) => (
        <text key={i} x={X(i)} y={H - 4} textAnchor={i === 0 ? 'start' : i === nDias - 1 ? 'end' : 'middle'} style={AX}>{diaDoIndice(i).slice(8, 10)}</text>
      ))}
    </svg>
  )
}

export interface MesDaSerie { mes: string; entrou: number; saiu: number; completo: boolean; motivo: string | null }
const MES3 = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']

export function SeisMeses({ serie, mesAtual, onMes }: { serie: readonly MesDaSerie[]; mesAtual: string; onMes: (m: string) => void }) {
  const W = 1536, H = 150, padL = 46, padR = 10, padT = 14, padB = 22
  const iw = W - padL - padR, ih = H - padT - padB
  const max = tetoDaEscala(Math.max(0, ...serie.flatMap((s) => [s.entrou, s.saiu])))
  const n = Math.max(1, serie.length), st = iw / n, bw = st * 0.16
  const Y = (v: number) => padT + ih * (1 - v / max)
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="block w-full" style={{ height: 140 }} role="img" aria-label="entrou e saiu por mês">
      {[0, max / 2, max].map((v) => (
        <g key={v}>
          <line x1={padL} x2={W - padR} y1={Y(v)} y2={Y(v)} {...GRADE} />
          <text x={padL - 8} y={Y(v) + 4} textAnchor="end" style={AX}>{v === 0 ? '0' : fmtK(v).replace(',0k', 'k')}</text>
        </g>
      ))}
      {serie.map((s, i) => {
        const x = padL + st * i + st * 0.3
        const atual = s.mes === mesAtual
        const op = atual ? 1 : 0.55
        return (
          <g key={s.mes} onClick={() => onMes(s.mes)} style={{ cursor: 'pointer' }}>
            <rect x={padL + st * i} y={padT} width={st} height={ih} fill="transparent" />
            <rect x={x} y={Y(s.entrou)} width={bw} height={padT + ih - Y(s.entrou)} rx={4} fill="var(--flx-in)" opacity={op}><title>{`${s.mes} · entrou ${fmtR(s.entrou)}`}</title></rect>
            <rect x={x + bw + 3} y={Y(s.saiu)} width={bw} height={padT + ih - Y(s.saiu)} rx={4} fill="var(--flx-out)" opacity={op}><title>{`${s.mes} · saiu ${fmtR(s.saiu)}`}</title></rect>
            <text x={x + bw + 1.5} y={H - 6} textAnchor="middle" style={{ ...AX, fontWeight: atual ? 700 : 400 }}>{MES3[Number(s.mes.slice(5, 7)) - 1]}{atual ? ' ✓' : ''}{!s.completo ? ' ·' : ''}</text>
          </g>
        )
      })}
    </svg>
  )
}
