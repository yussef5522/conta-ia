'use client'
// ⭐ R137 — A TELA DO SUSPENSO (Sprint Admin v2, 08/12/2026; lei SALA 7). Bloqueado, mas com a volta na mão:
// DUAS portas — Pix agora (a MESMA cobrança da fatura aberta) e atualizar cartão (a página da fatura no Asaas).
// Pagou → o webhook reativa sozinho. Nada se apaga (R110).
import { useState } from 'react'
import s from './cliente.module.css'
import type { CobrancaDoCliente } from '@/lib/cobranca/cliente'

const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

async function postar(url: string): Promise<{ ok: true; j: Record<string, unknown> } | { ok: false; erro: string }> {
  try {
    const r = await fetch(url, { method: 'POST' })
    const j = await r.json().catch(() => ({}))
    return r.ok ? { ok: true, j } : { ok: false, erro: (j as { erro?: string }).erro ?? `HTTP ${r.status}` }
  } catch {
    return { ok: false, erro: 'sem resposta — tente de novo' }
  }
}

export function TelaDoSuspenso({ c }: { c: CobrancaDoCliente }) {
  const [pix, setPix] = useState<{ copiaECola: string; imagemBase64: string } | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const f = c.fatura?.temCobranca ? c.fatura : null

  async function pagarPix() {
    setOcupado(true); setErro(null)
    const r = await postar('/api/assinatura/pix')
    setOcupado(false)
    if (!r.ok) { setErro(r.erro); return }
    setPix({ copiaECola: String(r.j.copiaECola), imagemBase64: String(r.j.imagemBase64) })
  }
  async function cartao() {
    setOcupado(true); setErro(null)
    const r = await postar('/api/assinatura/cartao-asaas')
    setOcupado(false)
    if (!r.ok) { setErro(r.erro); return }
    window.location.href = String(r.j.url)
  }

  return (
    <div className={s.raiz}>
      <div className={s.susp} data-testid="tela-do-suspenso">
        <div className={s.si}>⏸</div>
        <h4>Tua conta está suspensa</h4>
        <p>Houve um problema com o último pagamento.<br />Teus dados estão guardados — tudo volta na hora que o pagamento entrar.</p>
        {c.podeAgir && f ? (
          <div className={s.bts}>
            <button type="button" className={s.b1} disabled={ocupado} onClick={pagarPix} data-porta="pix">pagar com Pix agora — {f.mes} · {brl(f.valor)}</button>
            <button type="button" className={s.b2} disabled={ocupado} onClick={cartao} data-porta="cartao">atualizar cartão</button>
          </div>
        ) : (
          <p>{c.podeAgir ? 'A fatura está sendo preparada — volte em instantes.' : 'Peça ao titular da assinatura pra pagar.'}</p>
        )}
        {pix && (
          <div className={s.pix}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`data:image/png;base64,${pix.imagemBase64}`} alt="QR Code do Pix" />
            <textarea readOnly rows={3} value={pix.copiaECola} onFocus={(e) => e.currentTarget.select()} aria-label="Pix copia e cola" />
          </div>
        )}
        {erro && <div className={s.erro}>{erro}</div>}
        <div className={s.pz}>reativação automática ao pagar · nada se apaga, nunca</div>
      </div>
    </div>
  )
}
