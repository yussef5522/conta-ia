'use client'
// ⭐⭐⭐ R179 ① ② ⑦ reenquadrada — a embalagem fala NO MESMO CAMPO "1 UN = __" e na MESMA linguagem da dica
// "Da última vez…" (lei docs/recebimentos-referencia-v3.html):
//   o campo abre o CATÁLOGO: as conhecidas (com a data da conferência) + "+ outra embalagem · pergunto antes de valer";
//   a SENTINELA roda AO VIVO (a mesma função pura do servidor) e, fora da banda, a dica vira âmbar com a conta aberta;
//   a PROVA DA NOTA (qTrib/uTrib) aparece ao lado do fator lembrado quando os dois divergem;
//   embalagem nova / herdada "a confirmar" = a PERGUNTA na linha (o confirmar trava até a resposta).
// Vírgula decimal (aceita ponto ao digitar).
import { useEffect, useRef, useState } from 'react'
import { Check, ChevronDown, Plus, AlertTriangle } from 'lucide-react'
import { vereditoDaEmbalagem, mesmoFator, type Embalagem } from '@/lib/stock/recebimentos/embalagem'
import { sentinelaDeCusto, custoPorUnidadeDeEstoque } from '@/lib/stock/recebimentos/sentinela'
import { brl, brlR, ddmm } from './tipos'

const virgula = (n: number) => String(Number(n.toFixed(4))).replace('.', ',')
/** vírgula decimal ("1,01"; "1.234,5") — e aceita ponto ao digitar ("1.01") */
const lerNumero = (s: string) => Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s)

export function SeletorDeEmbalagem({ uCom, unidadeControle, fator, catalogo, onFator }: {
  uCom: string; unidadeControle: string; fator: number; catalogo: Embalagem[]; onFator: (f: number) => void
}) {
  const [aberto, setAberto] = useState(false)
  const [outra, setOutra] = useState<string | null>(null)
  const ref = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (!aberto) return
    const fora = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setAberto(false) }
    document.addEventListener('mousedown', fora)
    return () => document.removeEventListener('mousedown', fora)
  }, [aberto])
  const conhecidas = catalogo.filter((e) => e.unidadeNota === uCom.toUpperCase().replace(/[^A-Z]/g, '') || catalogo.length <= 3)
  return (
    <span className="eq" ref={ref} style={{ position: 'relative' }}>
      <button type="button" className="inp" aria-haspopup="listbox" aria-expanded={aberto} onClick={() => setAberto((v) => !v)} data-testid="seletor-embalagem">
        1 {uCom} = {virgula(fator)} {unidadeControle}<ChevronDown size={12} />
      </button>
      {aberto && (
        <span className="dd" role="listbox" style={{ left: 0 }}>
          {conhecidas.map((e) => (
            <button key={`${e.unidadeNota}|${e.fator}`} type="button" role="option" aria-selected={mesmoFator(e.fator, fator)} className={`o${mesmoFator(e.fator, fator) ? ' on' : ''}`}
              onClick={() => { onFator(e.fator); setAberto(false) }}>
              1 {e.unidadeNota} = {virgula(e.fator)} {unidadeControle}
              <small>{e.estado === 'CONFIRMADA' && e.ultimaConferencia ? <><Check size={11} />conferida {ddmm(e.ultimaConferencia)}</> : <span style={{ color: 'var(--rcb-amb)' }}>a confirmar</span>}</small>
            </button>
          ))}
          {outra === null ? (
            <button type="button" className="o add" onClick={() => setOutra('')}><Plus size={12} />outra embalagem<small>pergunto antes de valer</small></button>
          ) : (
            <span className="o add" style={{ gap: 6 }}>
              1 {uCom} =
              <input autoFocus inputMode="decimal" value={outra} onChange={(ev) => setOutra(ev.target.value)} placeholder="0,25" className="inp" style={{ width: 80, padding: '3px 8px', font: 'inherit' }}
                onKeyDown={(ev) => { if (ev.key === 'Enter') { const f = lerNumero(outra); if (f > 0) { onFator(f); setAberto(false); setOutra(null) } } }} />
              {unidadeControle}
              <button type="button" className="btn sm pri" onClick={() => { const f = lerNumero(outra); if (f > 0) { onFator(f); setAberto(false); setOutra(null) } }}>usar</button>
            </span>
          )}
        </span>
      )}
    </span>
  )
}

/** A dica da linha: a SENTINELA (âmbar quando foge) + a prova da nota + a PERGUNTA da embalagem nova/a confirmar. */
export function DicaDaEmbalagem({ uCom, unidadeControle, vUnCom, fator, catalogo, historicoDeCusto, provaDaNota, respondida, onResponder, dicaDeHoje }: {
  uCom: string; unidadeControle: string; vUnCom: number; fator: number; catalogo: Embalagem[]; historicoDeCusto: number[]
  provaDaNota: number | null; respondida: boolean; onResponder: () => void; dicaDeHoje: string | null
}) {
  const custo = custoPorUnidadeDeEstoque(vUnCom, fator)
  const s = sentinelaDeCusto(custo, historicoDeCusto)
  const v = vereditoDaEmbalagem(catalogo, uCom, fator)
  const pergunta = (v.estado === 'NOVA' || v.estado === 'A_CONFIRMAR') && !respondida
  const provaDiverge = provaDaNota != null && !mesmoFator(provaDaNota, fator)
  const fora = s.estado === 'FORA'
  if (!pergunta && !fora && !provaDiverge && !dicaDeHoje) return null
  return (
    <div className="dica" data-testid="dica-embalagem" data-sentinela={s.estado} style={fora || pergunta ? { background: 'var(--rcb-ambbg)', color: 'var(--rcb-amb)' } : undefined}>
      {fora && (
        <span style={{ display: 'block' }}>
          <AlertTriangle size={13} style={{ display: 'inline', verticalAlign: -2, marginRight: 5 }} />
          Confere a embalagem: {brl(vUnCom)} ÷ {virgula(fator)} = <b>{brlR(custo)}/{unidadeControle}</b>, e este item costuma sair a {brlR(s.mediana)}/{unidadeControle}
          {s.variacaoUltima != null && <> ({s.variacaoUltima > 0 ? '+' : ''}{Math.round(s.variacaoUltima * 100)}% contra a última compra)</>}.
        </span>
      )}
      {!fora && s.estado === 'CONFERE' && s.variacaoUltima != null && Math.abs(s.variacaoUltima) >= 0.05 && (
        <span style={{ display: 'block' }}>{brlR(custo)}/{unidadeControle} · {s.variacaoUltima > 0 ? '+' : ''}{Math.round(s.variacaoUltima * 100)}% contra a última compra.</span>
      )}
      {provaDiverge && <span style={{ display: 'block' }}>A própria nota diz 1 {uCom} = {virgula(provaDaNota!)} {unidadeControle} (unidade tributável).</span>}
      {pergunta && (
        <span style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginTop: fora || provaDiverge ? 6 : 0 }} data-testid="pergunta-embalagem">
          {v.estado === 'NOVA'
            ? <>Esta embalagem é nova pra este código (1 {uCom} = {virgula(fator)} {unidadeControle}). Veio assim mesmo?</>
            : <>Este fator veio do histórico e ainda não foi confirmado. Veio 1 {uCom} = {virgula(fator)} {unidadeControle}?</>}
          <button type="button" className="btn sm amb" onClick={onResponder} data-testid="responder-embalagem">sim, veio assim</button>
        </span>
      )}
      {!fora && !pergunta && !provaDiverge && dicaDeHoje && <span>{dicaDeHoje}</span>}
    </div>
  )
}

export { lerNumero, virgula }
