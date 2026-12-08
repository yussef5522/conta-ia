'use client'
// ⭐ R140 — a régua da cobrança, editável no Catálogo (dias de retry + dia da suspensão). Vale pra fatura emitida DAQUI pra frente.
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import s from '../_salas/salas.module.css'
import { dia, Info } from '../_salas/ui'
import { postar } from '../_salas/post'

export function ReguaEditavel({ diasRetry, diaSuspensao, desde }: { diasRetry: number[]; diaSuspensao: number; desde: string | null }) {
  const router = useRouter()
  const [dias, setDias] = useState(diasRetry.join(', '))
  const [susp, setSusp] = useState(String(diaSuspensao))
  const [ocupado, setOcupado] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null)
  const lidos = dias.split(',').map((x) => Number(x.trim())).filter((n) => Number.isFinite(n) && n > 0)
  const mudou = lidos.join(',') !== diasRetry.join(',') || Number(susp) !== diaSuspensao

  async function salvar() {
    setOcupado(true); setMsg(null)
    const r = await postar('/api/admin/salas/regua', { diasRetry: lidos, diaSuspensao: Number(susp) })
    setOcupado(false)
    if (!r.ok) { setMsg({ ok: false, t: r.erro }); return }
    setMsg({ ok: true, t: '✓ régua nova, vigente agora — faturas já emitidas seguem na delas' })
    router.refresh()
  }

  return (
    <div className={s.catfoot} id="regua" data-testid="regua">
      <span className={`${s.chip} ${s.num}`}>retry D+ <input type="text" aria-label="dias de retry" value={dias} onChange={(e) => { setDias(e.target.value); setMsg(null) }} style={{ width: 90 }} /></span>
      <span className={`${s.chip} ${s.num}`}>suspensão D+ <input type="number" min={1} max={60} aria-label="dia da suspensão" value={susp} onChange={(e) => { setSusp(e.target.value); setMsg(null) }} /></span>
      <span className={`${s.chip} ${s.num}`}>{desde ? `vigente desde ${dia(desde)}` : 'padrão da lei'} <Info regua="Retry só no cartão, na MESMA fatura. A fatura copia a régua no dia em que nasce: mudar aqui nunca mexe em fatura já emitida." /></span>
      <button type="button" className={s.salvar} disabled={!mudou || ocupado || lidos.length === 0} onClick={salvar}>{ocupado ? 'gravando…' : '✓ salvar régua com vigência'}</button>
      {msg && <span className={msg.ok ? s.ok : s.erro}>{msg.t}</span>}
    </div>
  )
}
