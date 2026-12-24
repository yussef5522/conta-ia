'use client'
// ⭐⭐⭐ R179 ① + R192 (v3.1, 14/12) — A EMBALAGEM MORA NO CAMPO "1 UN = __" (lei docs/recebimentos-referencia-v3.html).
//
// ⛔ A CAIXA ÂMBAR MORREU (B3: duas frases e uma pergunta no meio da nota). Agora:
//   - a CONTA é número na linha do item: `R$ 39,76/KG` em âmbar + "costuma R$ 5,70 · 7×" (`ContaDaSentinela`);
//   - a RESPOSTA mora no campo que já existe: contorno âmbar + "veio assim" + "outra embalagem" (`SeletorDeEmbalagem`);
//   - o fator "a confirmar" / embalagem nova usa o MESMO gesto, sem a conta.
// A régua é a MESMA função pura do servidor (`sentinelaDeCusto` + `vereditoDaEmbalagem`): o que a tela pede, o servidor trava.
// Vírgula decimal (aceita ponto ao digitar).
import { useEffect, useRef, useState } from 'react'
import { Check, ChevronDown, Plus } from 'lucide-react'
import { mesmoFator, type Embalagem } from '@/lib/stock/recebimentos/embalagem'
import { diferencaDaSentinela, type Sentinela } from '@/lib/stock/recebimentos/sentinela'
import { perguntaDaLinha } from '@/lib/stock/recebimentos/pergunta-da-linha'
import { brlR, ddmm } from './tipos'
// ⭐ 23/12 — `lerNumero` (vírgula decimal "1,01"; "1.234,5" — e aceita ponto ao digitar "1.01") mora no dono do corpo do
// confirmar: uma régua só, a tela e o corpo leem dela
import { lerNumero } from '@/lib/stock/recebimentos/corpo-do-confirmar'

const virgula = (n: number) => String(Number(n.toFixed(4))).replace('.', ',')

export interface EmbalagemDaLinha { pendente: boolean; sentinela: Sentinela; custo: number }

/** PURO: a linha pede resposta? A decisão é a do servidor (`perguntaDaLinha`, porta única 22/12) — aqui só se adapta a forma. */
export function embalagemDaLinha(a: { uCom: string; vUnCom: number; fator: number; catalogo: Embalagem[]; historicoDeCusto: number[]; custoConfirmado?: number | null; cProd: string | null; respondida: boolean }): EmbalagemDaLinha {
  const p = perguntaDaLinha({ uCom: a.uCom, vUnCom: a.vUnCom, fator: a.fator, cProd: a.cProd, respondida: a.respondida, regua: { catalogo: a.catalogo, historicoDeCusto: a.historicoDeCusto, custoConfirmado: a.custoConfirmado ?? null } })
  return { pendente: p.pendente, sentinela: p.sentinela, custo: p.custo }
}

/** R192 ① — a conta ao lado do preço: o custo por unidade de estoque; fora da banda, âmbar + "costuma … · N×" */
export function ContaDaSentinela({ e, unidadeControle }: { e: EmbalagemDaLinha; unidadeControle: string }) {
  const s = e.sentinela
  if (s.estado !== 'FORA') return <span className="chipm">{brlR(e.custo)}/{unidadeControle}</span>
  return (
    <>
      <span className="chipm c-amb" data-sentinela="FORA">{brlR(e.custo)}/{unidadeControle}</span>{' '}
      <span className="vs">costuma {brlR(s.mediana)} · {diferencaDaSentinela(s.razao)}</span>
    </>
  )
}

export function SeletorDeEmbalagem({ uCom, unidadeControle, fator, catalogo, onFator, pendente = false, onVeioAssim, onOutroProduto, dica }: {
  uCom: string; unidadeControle: string; fator: number; catalogo: Embalagem[]; onFator: (f: number) => void
  /** R192 ② — a linha pede resposta: contorno âmbar + "veio assim" + "outra embalagem" */
  pendente?: boolean; onVeioAssim?: () => void
  /** ⭐ R239 ④ (v4 · parte 3) — a 3ª resposta quando o produto escolhido tem OUTRO nome (nenhuma palavra em comum) */
  onOutroProduto?: () => void
  /** a dica de hoje ("Da última vez…") — mora no ⓘ, nunca em caixa */
  dica?: string | null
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
  const usar = () => { const f = lerNumero(outra ?? ''); if (f > 0) { onFator(f); setAberto(false); setOutra(null) } }
  return (
    <span className="eq" ref={ref} style={{ position: 'relative' }} data-embalagem={pendente ? 'pendente' : 'ok'}>
      1 {uCom} =
      <button type="button" className={`inp${pendente ? ' need sent' : ''}`} aria-haspopup="listbox" aria-expanded={aberto} onClick={() => setAberto((v) => !v)} data-testid="seletor-embalagem">
        {virgula(fator)}
      </button>
      {unidadeControle}<ChevronDown size={12} />
      {dica && <span className="inf" title={dica} aria-label={dica}>i</span>}
      {pendente && onVeioAssim && (
        <>
          <button type="button" className="btn amb sm" onClick={onVeioAssim} data-testid="veio-assim">veio assim</button>
          <button type="button" className="lk" onClick={() => { setAberto(true); setOutra('') }} data-testid="outra-embalagem">outra embalagem</button>
          {onOutroProduto && <button type="button" className="lk" onClick={onOutroProduto} data-testid="outro-produto">outro produto</button>}
        </>
      )}
      {aberto && (
        <span className="dd" role="listbox" style={{ left: 0, top: '100%' }}>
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
                onKeyDown={(ev) => { if (ev.key === 'Enter') usar() }} data-testid="outra-embalagem-valor" />
              {unidadeControle}
              <button type="button" className="btn sm pri" onClick={usar}>usar</button>
            </span>
          )}
        </span>
      )}
    </span>
  )
}

export { lerNumero, virgula }
