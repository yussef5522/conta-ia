'use client'
// ⭐⭐ R233 — OS CARTÕES (lei docs/recebimentos-referencia-v4.html · v4 parte 2): um número, uma régua (R194).
// ① o herói NA FILA · COMPRAS = prontas + item novo + a caminho, com a barra de 3 segmentos NA PROPORÇÃO; "pra depois"
//   não soma. ② PRONTAS · ITEM NOVO · RECEBIDAS · MÊS · ARQUIVADAS: rótulo + número + 1 linha; cada um abre a aba dele;
//   as 4 barras na MESMA régua (o maior = 100%). ③ RECEBIDAS = notas conferidas no mês + entradas manuais do mês.
// ④ a "mediana · 95%" saiu do herói (mora na zona ESPERA). NÃO É COMPRA e A CAMINHO moram na aba e no grupo.
// Os números vêm de `numerosDosCartoes` → `gruposDaFila` (a MESMA função da aba e do grupo).
import { Archive, Check, PackageCheck, Search } from 'lucide-react'
import { Conta } from '@/components/contas-pagar/lei/MesaViva'
import type { Aba } from '@/lib/stock/recebimentos/fila-da-tela'

export interface NumerosDosCartoesV4 {
  compras: { valor: number; notas: number }
  prontas: { valor: number; notas: number }
  novo: { valor: number; notas: number }
  caminho: { valor: number; notas: number }
  recebidas: { valor: number; entradas: number; guardadas: number; mesRotulo: string }
  arquivadas: { valor: number; notas: number }
}

const qt = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`
/** a largura na régua: v ÷ maior × 100, com 1 casa (a lei escreve 2.3% · 11.6% · 100.0%) */
export const largura = (v: number, maior: number) => (maior > 0 ? Math.round((v / maior) * 1000) / 10 : 0)
/** os 3 segmentos do herói NA PROPORÇÃO (somam 100% quando há compra) */
export function segmentosDoHeroi(n: Pick<NumerosDosCartoesV4, 'prontas' | 'novo' | 'caminho'>): [number, number, number] {
  const t = n.prontas.valor + n.novo.valor + n.caminho.valor
  if (t <= 0) return [0, 0, 0]
  return [n.prontas.valor, n.novo.valor, n.caminho.valor].map((v) => Math.round((v / t) * 10000) / 100) as [number, number, number]
}

export function CartoesDaFila({ n, onAba }: { n: NumerosDosCartoesV4; onAba: (a: Aba) => void }) {
  const maior = Math.max(n.prontas.valor, n.novo.valor, n.recebidas.valor, n.arquivadas.valor)
  const [s1, s2, s3] = segmentosDoHeroi(n)
  const kpi = (o: { inv: string; card: Aba; rot: string; cor: string; v: number; linha: string; icone: React.ReactNode; i: number }) => (
    <div className="kpi num" style={{ ['--glow' as string]: `var(--rcb-${o.cor}bg)` }} data-inv={o.inv} data-card={o.card} data-v={o.v.toFixed(2)} data-on onClick={() => onAba(o.card)}>
      <div className="kh"><span className="kl" style={{ color: `var(--rcb-${o.cor})` }}>{o.rot}</span><span className="sp" /><span className="tile" style={{ background: `var(--rcb-${o.cor}bg)`, color: `var(--rcb-${o.cor})` }}>{o.icone}</span></div>
      <div className="kn disp"><Conta v={o.v} i={o.i} /></div>
      <div className="km">{o.linha} · <button type="button" className="lk" onClick={(e) => { e.stopPropagation(); onAba(o.card) }}>ver</button></div>
      <div className="bar"><i style={{ width: `${largura(o.v, maior).toFixed(1)}%`, background: `var(--rcb-${o.cor}fill)` }} /></div>
    </div>
  )
  return (
    <section className="kpis cap" data-testid="kpis">
      <div className="hero vivo num" data-card="fila" data-inv="B9" data-v={n.compras.valor.toFixed(2)}>
        <i className="veil" style={{ width: 300, height: 300, right: -60, top: -115, background: 'radial-gradient(circle,rgba(45,212,191,.6),transparent 62%)', filter: 'blur(26px)', animation: 'rc4-ntFloatA 12s ease-in-out infinite', animationDelay: '-3s' }} />
        <i className="veil" style={{ width: 240, height: 240, left: '30%', bottom: -140, background: 'radial-gradient(circle,rgba(96,165,250,.3),transparent 62%)', filter: 'blur(30px)', animation: 'rc4-ntFloatB 15s ease-in-out infinite reverse' }} />
        <div className="kl">NA FILA · COMPRAS</div>
        <div className="kn disp"><Conta v={n.compras.valor} /></div>
        <div className="km">{qt(n.compras.notas, 'nota', 'notas')}</div>
        <div className="seg" data-seg={`${n.prontas.valor.toFixed(2)}|${n.novo.valor.toFixed(2)}|${n.caminho.valor.toFixed(2)}`}>
          <i className="s1" style={{ width: `${s1}%` }} /><i className="s2" style={{ width: `${s2}%` }} /><i className="s3" style={{ width: `${s3}%` }} />
        </div>
        <div className="lgd">
          <span><i className="s1" />prontas <b>{n.prontas.notas}</b></span>
          <span><i className="s2" />item novo <b>{n.novo.notas}</b></span>
          <span><i className="s3" />a caminho <b>{n.caminho.notas}</b></span>
        </div>
      </div>
      {kpi({ inv: 'B9a', card: 'prontas', rot: 'PRONTAS', cor: 'ver', v: n.prontas.valor, linha: qt(n.prontas.notas, 'nota', 'notas'), icone: <Check size={15} strokeWidth={1.9} />, i: 1 })}
      {kpi({ inv: 'B9b', card: 'novo', rot: 'ITEM NOVO', cor: 'amb', v: n.novo.valor, linha: qt(n.novo.notas, 'nota', 'notas'), icone: <Search size={15} strokeWidth={1.9} />, i: 2 })}
      {kpi({ inv: 'B11', card: 'recebidas', rot: `RECEBIDAS · ${n.recebidas.mesRotulo}`, cor: 'ver', v: n.recebidas.valor, linha: `${qt(n.recebidas.entradas, 'entrada', 'entradas')} · ${n.recebidas.guardadas} guardadas`, icone: <PackageCheck size={15} strokeWidth={1.9} />, i: 3 })}
      {kpi({ inv: 'B12', card: 'arquivadas', rot: 'ARQUIVADAS', cor: 'slt', v: n.arquivadas.valor, linha: qt(n.arquivadas.notas, 'nota', 'notas'), icone: <Archive size={15} strokeWidth={1.9} />, i: 4 })}
    </section>
  )
}
