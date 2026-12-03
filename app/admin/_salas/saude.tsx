'use client'
// ⭐ função 8 do Gerenciador (health do Asaas) — antes só existia a API, sem tela (porta sem maçaneta).
// Leitura pura: GET /myAccount/status no Asaas. Nenhuma cobrança.
import { useState } from 'react'
import s from './salas.module.css'

type R = { connected: true; env: string; accountStatus: unknown } | { connected: false; env: string; error: { kind: string; message: string } }

export function SaudeDoAsaas() {
  const [r, setR] = useState<R | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [indo, setIndo] = useState(false)
  async function testar() {
    setIndo(true); setErro(null)
    try {
      const res = await fetch('/api/admin/asaas/health')
      const j = await res.json()
      if (!res.ok) setErro(j.erro ?? `HTTP ${res.status}`)
      else setR(j)
    } catch {
      setErro('sem resposta')
    } finally {
      setIndo(false)
    }
  }
  return (
    <div className={s.linhaSaude}>
      <button className={s.abt} onClick={testar} disabled={indo} data-testid="testar-asaas">{indo ? 'testando…' : 'testar conexão com o Asaas'}</button>
      {erro && <span className={s.erro}> {erro}</span>}
      {r && (r.connected
        ? <span className={s.ok}> ✓ conectado · ambiente {r.env}</span>
        : <span className={s.erro}> ✗ {r.env} · {r.error.kind}: {r.error.message}</span>)}
    </div>
  )
}
