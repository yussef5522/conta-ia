'use client'
// ⭐⭐ R237 — O LOTE (lei docs/recebimentos-referencia-v4.html · v4 parte 2): ☐ na linha, no grupo e no cabeçalho.
// ① barra escura embaixo: quantas · quanto. ② gestos: pra depois · recusar · exportar · limpar (no celular, folha de baixo).
// ③ ⛔ O LOTE NÃO RECEBE (23/12): nenhum gesto aqui recebe nota — toda nota é aberta e conferida, uma por uma.
// Cada gesto chama a ROTA QUE JÁ EXISTE, nota por nota (`adiar` · `recusar`); a que falhar fica marcada na linha e diz
// por quê. "Recusar" pede confirmação com quantas e quanto, e o motivo (o mesmo das 3 opções do recusar de uma nota).
// ⛔ "categoria" (LT2) NÃO está aqui: não existe rota que dê categoria a nota da fila sem receber (a classificação da nota
//    só nasce dentro do confirmar) — parado na decisão do dono (B4).
import { useEffect, useState } from 'react'
import { Ban, Clock3, Download, Loader2, Undo2, X } from 'lucide-react'
import { MOTIVOS } from '../dialogos'
import { brlR } from '../tipos'

const fmt = (n: number) => n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export interface ResultadoDoLote { ok: number; falhas: Map<string, string> }

/** ⭐ o gesto do lote: a rota de UMA nota, chamada nota por nota (em sequência — a SEFAZ e o banco veem o mesmo que no clique) */
export async function gestoEmLote(ids: readonly string[], chamar: (id: string) => Promise<Response>, falhou: string): Promise<ResultadoDoLote> {
  const falhas = new Map<string, string>()
  let ok = 0
  for (const id of ids) {
    try {
      const r = await chamar(id)
      if (r.ok) { ok++; continue }
      const j = await r.json().catch(() => null)
      falhas.set(id, (j?.erro as string | undefined) ?? falhou)
    } catch {
      falhas.set(id, 'falha de conexão')
    }
  }
  return { ok, falhas }
}

export function BarraDoLote({ n, v, todasAdiadas, ocupado, resumo, onAdiar, onRecusar, onExportar, onLimpar }: {
  n: number; v: number; todasAdiadas: boolean; ocupado: boolean; resumo: string | null
  onAdiar: () => void; onRecusar: () => void; onExportar: () => void; onLimpar: () => void
}) {
  return (
    <div className="lote so-selecao num" data-inv="LT" role="toolbar" aria-label="gestos do lote" data-testid="lote">
      <span className="lt"><b>{n} {n === 1 ? 'nota' : 'notas'}</b> · R$ {fmt(v)}</span>
      {resumo && <span className="lr" role="status">{resumo}</span>}
      <span className="sp" />
      <button type="button" className="btn lb sm" data-inv="LT3" disabled={ocupado} onClick={onAdiar}>{ocupado ? <Loader2 size={13} className="animate-spin" /> : todasAdiadas ? <Undo2 size={13} strokeWidth={2} /> : <Clock3 size={13} strokeWidth={2} />}{todasAdiadas ? 'voltar pra fila' : 'pra depois'}</button>
      <button type="button" className="btn lb sm dng" data-inv="LT4" disabled={ocupado} onClick={onRecusar}><Ban size={13} strokeWidth={2} />recusar</button>
      <button type="button" className="btn lb sm" data-inv="LT5" disabled={ocupado} onClick={onExportar}><Download size={13} strokeWidth={2} />exportar</button>
      <button type="button" className="btn lb sm" data-inv="LT6" disabled={ocupado} onClick={onLimpar}><X size={13} strokeWidth={2} />limpar</button>
    </div>
  )
}

/** "Recusar" em lote: a confirmação diz QUANTAS e QUANTO; o motivo é um só pras N (as 3 opções de sempre) */
export function DialogoRecusarLote({ n, v, onFechar, onConfirmar }: { n: number; v: number; onFechar: () => void; onConfirmar: (motivo: string, obs: string) => Promise<void> }) {
  const [motivo, setMotivo] = useState('')
  const [obs, setObs] = useState('')
  const [ocupado, setOcupado] = useState(false)
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && !ocupado) onFechar() }
    document.addEventListener('keydown', esc)
    return () => document.removeEventListener('keydown', esc)
  }, [onFechar, ocupado])
  return (
    <div role="dialog" aria-modal="true" aria-label="recusar em lote" data-testid="recusar-lote" onClick={() => !ocupado && onFechar()}
      style={{ position: 'fixed', inset: 0, zIndex: 60, background: 'rgba(10,12,22,.42)', display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '10vh 14px' }}>
      <div className="card" style={{ width: 'min(520px,100%)', padding: 18 }} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <b style={{ fontSize: 15 }}>Recusar {n} {n === 1 ? 'nota' : 'notas'} · {brlR(v)}</b>
          <span className="sp" />
          <button type="button" aria-label="fechar" onClick={onFechar} disabled={ocupado}><X size={16} /></button>
        </div>
        <p className="muted" style={{ marginTop: 6, fontSize: 12.5 }}>Cada nota sai da fila e a SEFAZ é avisada, uma por uma. A que não puder ser recusada fica marcada na lista com o motivo.</p>
        <div className="opts" style={{ marginTop: 12 }}>
          {MOTIVOS.map((m) => (
            <button key={m.k} type="button" className={`opt${motivo === m.k ? ' on' : ''}`} aria-pressed={motivo === m.k} onClick={() => setMotivo(m.k)} data-motivo={m.k}>
              <b>{m.rot}</b><small>{m.sub}</small>
            </button>
          ))}
        </div>
        <input value={obs} onChange={(e) => setObs(e.target.value)} maxLength={500} placeholder="observação (fica só aqui, não vai pra SEFAZ)" aria-label="observação"
          style={{ marginTop: 12, width: '100%', border: '1px solid var(--rcb-line)', borderRadius: 10, padding: '8px 10px', background: 'var(--rcb-sf)', color: 'var(--rcb-ink)', font: 'inherit' }} />
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 14 }}>
          <button type="button" className="btn ghost" onClick={onFechar} disabled={ocupado}>cancelar</button>
          <button type="button" className="btn ros" disabled={!motivo || ocupado} data-confirmar-recusa-lote
            onClick={async () => { setOcupado(true); try { await onConfirmar(motivo, obs) } finally { setOcupado(false) } }}>
            {ocupado ? <Loader2 size={14} className="animate-spin" /> : <Ban size={14} />}recusar {n} {n === 1 ? 'nota' : 'notas'} · {brlR(v)}
          </button>
        </div>
      </div>
    </div>
  )
}
