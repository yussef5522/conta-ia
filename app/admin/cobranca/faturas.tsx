'use client'
// ⭐ SALA 5 — a lista de faturas: clique abre os marcos; fatura em aberto tem "marcar paga ⌄" (motivo, sem confirm()).
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import s from '../_salas/salas.module.css'
import { brl, dia, diaHora, NOME_DO_PLANO } from '../_salas/ui'
import { postar } from '../_salas/post'
import type { FaturaNaSala } from '@/lib/cobranca/sala'

const COR: Record<string, string> = { PAGA: s.pVer, CORTESIA: s.pVer, EMITIDA: s.pInd, AGENDADA: s.pGry, FALHOU: s.pAmb, VENCIDA: s.pRos, CANCELADA: s.pGry }
const FORMA: Record<string, string> = { PIX: 'Pix', BOLETO: 'boleto', CREDIT_CARD: 'cartão' }
const ABERTA = new Set(['EMITIDA', 'FALHOU', 'VENCIDA'])

export function FaturasDaSala({ faturas }: { faturas: FaturaNaSala[] }) {
  const router = useRouter()
  const [aberta, setAberta] = useState<string | null>(null)
  const [pagando, setPagando] = useState<string | null>(null)
  const [motivo, setMotivo] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [msg, setMsg] = useState<{ id: string; ok: boolean; t: string } | null>(null)

  if (faturas.length === 0) return <div className={s.rnote}>nenhuma fatura</div>

  async function marcarPaga(id: string) {
    setOcupado(true)
    const r = await postar<{ reativou: boolean }>(`/api/admin/salas/faturas/${id}/pagar`, { motivo })
    setOcupado(false)
    if (!r.ok) { setMsg({ id, ok: false, t: r.erro }); return }
    setPagando(null); setMotivo('')
    setMsg({ id, ok: true, t: r.dados.reativou ? '✓ paga · empresa reativada' : '✓ paga' })
    router.refresh()
  }

  return (
    <div data-testid="faturas">
      {faturas.map((f) => (
        <div key={f.id}>
          <div className={`${s.fat} ${s.num}`} onClick={() => setAberta(aberta === f.id ? null : f.id)} data-fatura={f.id}>
            <span><Link className={s.lnk} href={`/admin/empresas/${f.companyId}`} onClick={(e) => e.stopPropagation()}>{f.empresa}</Link>
              <small>{NOME_DO_PLANO[f.planId] ?? f.planId} · {f.ciclo === 'YEARLY' ? 'anual' : 'mensal'} · {FORMA[f.forma] ?? f.forma}</small></span>
            <span>{dia(f.periodoInicio)} → {dia(f.periodoFim)}<small>vence {dia(f.vencimento)}{ABERTA.has(f.status) && f.diasDesdeVencimento > 0 ? ` · há ${f.diasDesdeVencimento}d` : ''}</small></span>
            <span><span className={`${s.pill} ${COR[f.status] ?? s.pGry}`}>{f.status}</span>
              {f.pagaOrigem && <small>{f.pagaOrigem}</small>}</span>
            <span>{f.tentativas > 0 ? `${f.tentativas} tentativa(s)` : '—'}<small>{f.proximaTentativaEm ? `próxima ${dia(f.proximaTentativaEm)}` : ''}</small></span>
            <span className={s.val}>{brl(f.valor)}{f.desconto > 0 && <small>{brl(f.precoBase)} − {brl(f.desconto)}</small>}</span>
            <span>{aberta === f.id ? '▴' : '▾'}</span>
          </div>
          {aberta === f.id && (
            <div className={s.fev}>
              {f.descontoDescricao && <div className={s.rnote} style={{ marginTop: 0 }}>{f.descontoDescricao}</div>}
              {f.eventos.map((e, i) => (
                <div key={i} className={`${s.rl} ${s.num}`}>
                  <span className={s.rd}>{diaHora(e.em)}</span>
                  <b>{e.tipo}{e.marco ? ` · ${e.marco}` : ''}</b> · {e.origem}
                  {e.detalhe && <span style={{ color: 'var(--ink3)' }}>{Object.entries(e.detalhe).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(' → ') : String(v)}`).join(' · ')}</span>}
                </div>
              ))}
              {f.pagaPor && <div className={s.rnote}>pago por <b>{f.pagaPor}</b> em {diaHora(f.pagaEm!)}</div>}
              {ABERTA.has(f.status) && pagando !== f.id && (
                <div className={s.acoes}><button type="button" className={s.abt} onClick={() => { setPagando(f.id); setMsg(null) }}>marcar paga ⌄</button></div>
              )}
              {pagando === f.id && (
                <div className={s.painel}>
                  <label>motivo (recebido fora do Asaas) <input value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={300} /></label>
                  <div className={s.linha}>
                    <button type="button" className={s.abt} disabled={ocupado || motivo.trim().length < 5} onClick={() => marcarPaga(f.id)}>{ocupado ? 'gravando…' : `confirmar ${brl(f.valor)} paga`}</button>
                    <button type="button" className={s.abt} disabled={ocupado} onClick={() => setPagando(null)}>voltar</button>
                  </div>
                </div>
              )}
              {msg?.id === f.id && <div className={msg.ok ? s.ok : s.erro}>{msg.t}</div>}
            </div>
          )}
        </div>
      ))}
    </div>
  )
}
