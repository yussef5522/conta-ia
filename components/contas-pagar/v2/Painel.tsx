'use client'

/**
 * ⭐⭐ R197 ④ — O PAINEL em 3 zonas (lei `docs/cap-referencia-v2.html`, 16/12/2026): radar 14 dias (R153 inteira) ·
 * semanas seg→dom (R160 ①) · como vamos pagar (R159 ③). Clique no dia, na semana ou no meio FILTRA A MESA
 * (liga/desliga). O PainelDoDia morreu (era uma 2ª lista das mesmas contas): os gestos moram na linha.
 *
 * ⛔ Os números são os dos motores de sempre (`Radar`, `QuandoVence`, `ComoVamosPagar`) — aqui só se desenha.
 * A régua do radar é UMA: teto = o maior entre os dias e as vencidas (128 px num poço de 144); vencidas NA régua;
 * dia de R$ 0 sem barra; o "além" é agregado, fora da régua, no teto (R153 ④⑤).
 */
import { useState } from 'react'
import type { Radar, DiaDoRadar } from '@/lib/contas-pagar/radar'
import type { QuandoVence, CaixaQuandoVence } from '@/lib/contas-pagar/quando-vence'
import type { ComoVamosPagar, FiltroDeMeio, Meio } from '@/lib/contas-pagar/meio'
import { Conta } from '@/components/contas-pagar/lei/MesaViva'
import { Inf } from './Topo'
import { IcCheck, IcChevB, MEIO_DA_LEI } from './icones'

const fmt = (n: number) => n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const mil = (n: number) => Math.round(n).toLocaleString('pt-BR')
const DOW = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
const MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
const dowDe = (iso: string) => new Date(`${iso}T12:00:00Z`).getUTCDay()

/** a régua do radar (R153 ④⑤): o poço tem 144 px; o teto dos dias é 128 px; o além é o teto do poço */
export const POCO = 144
export const ALTURA_DO_TETO = 128
export const PISO = 3
export function alturaDaBarra(v: number, teto: number): number {
  return v <= 0 || teto <= 0 ? 0 : Math.max(PISO, Math.round((ALTURA_DO_TETO * v) / teto))
}

export function PainelDasContas({ radar, quandoVence, meios, diaAtivo, semanaAtiva, meioAtivo, onDia, onVencidas, onAlem, onSemana, onMeio, onDefinirMeio }: {
  radar: Radar | null
  quandoVence: QuandoVence | null
  meios: ComoVamosPagar | null
  diaAtivo: string | null
  semanaAtiva: string | null
  meioAtivo: FiltroDeMeio | null
  onDia: (d: DiaDoRadar) => void
  onVencidas: () => void
  onAlem: () => void
  onSemana: (c: CaixaQuandoVence) => void
  onMeio: (m: FiltroDeMeio) => void
  onDefinirMeio: () => void
}) {
  const [abre, setAbre] = useState<{ semana: boolean; meio: boolean }>({ semana: false, meio: false })
  return (
    <section className="card painel" data-inv="B2-B3" data-painel>
      {radar && <ZonaDoDia radar={radar} diaAtivo={diaAtivo} onDia={onDia} onVencidas={onVencidas} onAlem={onAlem} />}
      {quandoVence && (
        <ZonaDaSemana q={quandoVence} ativa={semanaAtiva} onSemana={onSemana} aberta={abre.semana} onAbrir={() => setAbre((a) => ({ ...a, semana: !a.semana }))} />
      )}
      {meios && (
        <ZonaDoMeio d={meios} ativo={meioAtivo} onMeio={onMeio} onDefinir={onDefinirMeio} aberta={abre.meio} onAbrir={() => setAbre((a) => ({ ...a, meio: !a.meio }))} />
      )}
    </section>
  )
}

/** R197 ⑦ (v2.1, o gráfico limpo): a contagem sai de baixo da data e mora SÓ na dica — "qui 17/12 · 8 contas · R$ 16.031,70" */
export const dicaDaColuna = (rotulo: string, n: number, v: number) => `${rotulo} · ${n} ${n === 1 ? 'conta' : 'contas'} · R$ ${fmt(v)}`
const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`

function ZonaDoDia({ radar, diaAtivo, onDia, onVencidas, onAlem }: { radar: Radar; diaAtivo: string | null; onDia: (d: DiaDoRadar) => void; onVencidas: () => void; onAlem: () => void }) {
  // ⛔ a régua é UMA: o teto é o maior entre os dias e as vencidas (o além não entra — é agregado)
  const teto = Math.max(0, radar.vencido.v, ...radar.dias.map((d) => d.v))
  const h = (v: number) => `${((alturaDaBarra(v, teto) / POCO) * 100).toFixed(2)}%`
  const ontemIso = radar.dias[0] ? new Date(Date.parse(`${radar.dias[0].dia}T12:00:00Z`) - 864e5).toISOString().slice(0, 10) : ''
  const ontem = ontemIso.slice(8, 10)
  return (
    <div className="zona" data-zona="dia" id="radar-das-contas" data-radar>
      <div className="zh"><span className="kl">QUANDO VENCE · POR DIA</span>
        <Inf titulo="por dia">Quanto vence em cada um dos próximos 14 dias. As vencidas ficam na mesma régua; a coluna do fim soma tudo depois do 14º dia e não entra na régua. Clique num dia pra filtrar a mesa.</Inf>
      </div>
      <div className="dias">
        {radar.vencido.n > 0 && (
          <button type="button" className="dia venc" style={{ ['--i' as string]: 0 }} onClick={onVencidas} data-dia="vencidas" data-coluna-vencidas data-v={radar.vencido.v.toFixed(2)} data-n={radar.vencido.n} data-h={alturaDaBarra(radar.vencido.v, teto)}
            title={dicaDaColuna(`vencidas até ${ddmm(ontemIso)}`, radar.vencido.n, radar.vencido.v)} aria-label={dicaDaColuna(`vencidas até ${ddmm(ontemIso)}`, radar.vencido.n, radar.vencido.v)}>
            <span className="v num">{mil(radar.vencido.v)}</span><span className="col"><i className="b" style={{ height: h(radar.vencido.v) }} /></span>
            <span className="d">venc.<b className="num">≤ {ontem}</b></span>
          </button>
        )}
        {radar.dias.map((d, i) => {
          const w = dowDe(d.dia)
          const cls = ['dia', d.hoje ? 'hoje' : '', w === 0 || w === 6 ? 'fds' : '', w === 1 && i > 0 ? 'sep-sem' : ''].filter(Boolean).join(' ')
          return (
            <button type="button" key={d.dia} className={cls} style={{ ['--i' as string]: i + 1 }} onClick={() => onDia(d)} data-dia={d.dia} data-dia-radar={d.dia}
              data-hoje={d.hoje || undefined} data-v={d.v.toFixed(2)} data-n={d.n} data-h={alturaDaBarra(d.v, teto)} data-on={diaAtivo === d.dia || undefined} aria-pressed={diaAtivo === d.dia}
              title={dicaDaColuna(`${DOW[w]} ${ddmm(d.dia)}`, d.n, d.v)} aria-label={dicaDaColuna(`${DOW[w]} ${ddmm(d.dia)}`, d.n, d.v)}>
              <span className="v num">{mil(d.v)}</span><span className="col"><i className="b" style={{ height: h(d.v) }} /></span>
              <span className="d">{DOW[w]}<b className="num">{d.dia.slice(8, 10)}</b></span>
            </button>
          )
        })}
        <button type="button" className="dia alem" style={{ ['--i' as string]: radar.dias.length + 1 }} onClick={onAlem} data-dia="alem" data-coluna-alem data-v={radar.alem.v.toFixed(2)} data-n={radar.alem.n}
          title={dicaDaColuna(`de ${ddmm(radar.alem.de)} em diante`, radar.alem.n, radar.alem.v)} aria-label={dicaDaColuna(`de ${ddmm(radar.alem.de)} em diante`, radar.alem.n, radar.alem.v)}>
          <span className="v num">{mil(radar.alem.v)}</span><span className="col"><i className="b" style={{ height: '100.00%' }} /></span>
          <span className="d">{radar.alem.de.slice(8, 10)}/{radar.alem.de.slice(5, 7)}<b className="num">→</b></span>
        </button>
      </div>
    </div>
  )
}

function ZonaDaSemana({ q, ativa, onSemana, aberta, onAbrir }: { q: QuandoVence; ativa: string | null; onSemana: (c: CaixaQuandoVence) => void; aberta: boolean; onAbrir: () => void }) {
  const max = Math.max(0, ...q.caixas.map((c) => c.v))
  const agora = q.caixas.find((c) => c.temHoje)
  return (
    <div className={`zona${aberta ? ' abre' : ''}`} data-zona="semana" data-quando-vence>
      <div className="zh"><span className="kl">POR SEMANA · SEG → DOM</span>
        {agora && <button type="button" className="mob num" onClick={onAbrir} aria-expanded={aberta}><b>{agora.n}</b> · {fmt(agora.v)}<IcChevB s={14} /></button>}
      </div>
      <div className="tb">
        {q.caixas.map((c, i) => {
          const clicavel = c.id !== 'SEM_DATA'
          const cls = ['tr', 'num', c.n === 0 ? 'z' : '', c.temHoje ? 'on' : ''].filter(Boolean).join(' ')
          return (
            <button type="button" key={c.id} className={cls} disabled={!clicavel} onClick={() => onSemana(c)} data-semana={c.rotulo.toLowerCase()} data-caixa={c.id}
              data-on={ativa === c.id || undefined} aria-pressed={ativa === c.id}>
              <span className="n">{c.rotulo.toLowerCase()}{c.temHoje && <span className="hj"> · hoje</span>}</span><span className="c">{c.n}</span><span className="m"><Conta v={c.v} como="fmt" i={10 + i} /></span>
              <i className="mbar"><i style={{ width: `${max > 0 ? ((c.v / max) * 100).toFixed(2) : '0.00'}%` }} /></i>
            </button>
          )
        })}
      </div>
    </div>
  )
}

function ZonaDoMeio({ d, ativo, onMeio, onDefinir, aberta, onAbrir }: { d: ComoVamosPagar; ativo: FiltroDeMeio | null; onMeio: (m: FiltroDeMeio) => void; onDefinir: () => void; aberta: boolean; onAbrir: () => void }) {
  const ordem: Array<FiltroDeMeio> = ['sem', 'boleto', 'pix', 'dinheiro', 'cartao']
  const caixa = (id: FiltroDeMeio) => d.caixas.find((c) => c.id === id) ?? { id, n: 0, v: 0 }
  const max = Math.max(0, ...d.caixas.map((c) => c.v))
  const sem = caixa('sem')
  const mes = MES[Number(d.pagasNoCaixa.mes.slice(5, 7)) - 1] ?? ''
  const fecha = Math.abs(d.caixas.reduce((s, c) => s + c.v, 0) - d.total.v) < 0.02
  return (
    <div className={`zona${aberta ? ' abre' : ''}`} data-zona="meio" id="como-vamos-pagar" data-como-vamos-pagar>
      <div className="zh"><span className="kl">COMO VAMOS PAGAR</span>
        <button type="button" className="mob num" onClick={onAbrir} aria-expanded={aberta}>sem meio <b>{sem.n}</b><IcChevB s={14} /></button>
      </div>
      <div className="tb">
        {ordem.map((id, i) => {
          const c = caixa(id)
          const m = MEIO_DA_LEI[id as Meio | 'sem']
          const cls = ['tr', 'num', c.n === 0 ? 'z' : ''].filter(Boolean).join(' ')
          return (
            <div key={id} role="button" tabIndex={0} className={cls} onClick={() => onMeio(id)} onKeyDown={(e) => { if (e.key === 'Enter') onMeio(id) }}
              data-meio={id === 'cartao' ? 'cartao' : id} data-caixa-do-meio={id} data-on={ativo === id || undefined} aria-pressed={ativo === id}>
              <span className="n"><span className={`pm ${m.cls}`}><m.Ic />{m.rotulo}</span>
                {id === 'sem' && c.n > 0 && <> <button type="button" className="lk" onClick={(e) => { e.stopPropagation(); onDefinir() }} data-testid="meio-definir" data-inv="B3b">definir</button></>}</span>
              <span className="c">{c.n}</span><span className="m"><Conta v={c.v} como="fmt" i={20 + i} /></span>
              <i className={`mbar ${m.cls}`}><i style={{ width: `${max > 0 ? ((c.v / max) * 100).toFixed(2) : '0.00'}%` }} /></i>
            </div>
          )
        })}
      </div>
      {/* ⭐ R159 ④ — o FATO: paga no caixa = dinheiro (não se define, vem do pagamento) */}
      <div className="zf num" data-inv="B3c" data-pagas-no-caixa><IcCheck s={12} w={2.6} />no caixa em {mes} · {d.pagasNoCaixa.n} · {fmt(d.pagasNoCaixa.v)}</div>
      {!fecha && <div className="zf num w-ros" data-meio-nao-fecha>⛔ a Σ dos meios não fecha com {fmt(d.total.v)}</div>}
    </div>
  )
}
