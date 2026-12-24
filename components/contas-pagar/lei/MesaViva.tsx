'use client'

/**
 * O CONTADOR DA FAMÍLIA — R158 ② (os números CONTAM de 0 ao fato). Mora aqui desde a v1.3 e é lido pela Contas a
 * Pagar v2 (`components/contas-pagar/v2/*`) e pelo Recebimentos (`components/recebimentos/v4/cartoes.tsx`).
 *
 * ⭐ (16/12, v2) as peças da "mesa viva" v1.3–v1.7 que moravam neste arquivo (cartões, radar, quando vence, banner e
 * painel do varrer, por fornecedor, recorrência) MUDARAM DE CASA para `components/contas-pagar/v2/` com a pele da
 * lei `docs/cap-referencia-v2.html`. O PainelDoDia e o painel das vencidas MORRERAM (R197 ④): o clique no dia
 * filtra a mesa e "ver" abre a aba vencidas ordenada por valor. ⛔ Apagadas, não deixadas órfãs.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react'

// ─────────────────────────── números ───────────────────────────
export const fmt = (n: number) => n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
export const brl = (n: number) => `R$ ${fmt(n)}`
const mil = (n: number) => Math.round(n).toLocaleString('pt-BR')

/**
 * ⭐ R158② — OS NÚMEROS CONTAM: de 0 ao FATO em ~700ms easeOut (a mesma curva do `<script>` da lei: 1−(1−p)³,
 * 700 + i·25 ms), formato pt-BR ao centavo, tabular. ⛔ UMA vez, na montagem: dado que recarrega PULA pro
 * número novo (nada re-anima). reduced-motion → o número nasce no destino. No servidor (e no teste) o render é
 * o FATO (o efeito de layout não roda lá).
 */
export function Conta({ v, como = 'brl', i = 0 }: { v: number; como?: 'brl' | 'fmt' | 'mil' | 'int'; i?: number }) {
  const formatar = (x: number) => (como === 'brl' ? brl(x) : como === 'fmt' ? fmt(x) : como === 'mil' ? mil(x) : String(Math.round(x)))
  const [mostra, setMostra] = useState(v)
  const animou = useRef(false)
  const alvo = useRef(v)
  alvo.current = v
  const useLayout = typeof window === 'undefined' ? useEffect : useLayoutEffect
  useLayout(() => {
    if (animou.current) { setMostra(v); return }
    animou.current = true
    const calmo = typeof window === 'undefined' || !window.matchMedia || window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (calmo || v === 0) { setMostra(v); return }
    const dur = 700 + i * 25
    let t0: number | null = null
    let raf = 0
    const tick = (t: number) => {
      if (t0 === null) t0 = t
      const p = Math.min(1, (t - t0) / dur)
      const e = 1 - Math.pow(1 - p, 3)
      setMostra(p < 1 ? alvo.current * e : alvo.current)
      if (p < 1) raf = requestAnimationFrame(tick)
    }
    setMostra(0)
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [v])
  return <span className="tabular-nums" data-conta={v}>{formatar(mostra)}</span>
}
