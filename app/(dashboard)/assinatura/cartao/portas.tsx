'use client'
// ⭐ as portas do cartão (R134 · R137). ⛔ Os campos do cartão moram SÓ no estado deste formulário e vão direto pro
// POST — nada de localStorage, nada de console. Depois do envio, o estado é limpo.
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import s from '@/components/cobranca/cliente.module.css'
import type { CobrancaDoCliente } from '@/lib/cobranca/cliente'

const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const VAZIO = { numero: '', nomeNoCartao: '', mesValidade: '', anoValidade: '', cvv: '', nome: '', email: '', cpfCnpj: '', cep: '', numeroEndereco: '', telefone: '' }

export function PortasDoCartao({ c }: { c: CobrancaDoCliente }) {
  const router = useRouter()
  const [form, setForm] = useState(VAZIO)
  const [ocupado, setOcupado] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; t: string; codigo?: string } | null>(null)
  const [pix, setPix] = useState<{ copiaECola: string; imagemBase64: string } | null>(null)
  const f = c.fatura?.temCobranca ? c.fatura : null
  const set = (k: keyof typeof VAZIO) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((x) => ({ ...x, [k]: e.target.value }))

  if (!c.podeAgir) return <div className={s.card}>Só o titular da assinatura ou o dono da empresa mexe no pagamento.</div>

  async function post(url: string, corpo?: unknown) {
    setOcupado(true); setMsg(null)
    try {
      const r = await fetch(url, { method: 'POST', headers: corpo ? { 'content-type': 'application/json' } : undefined, body: corpo ? JSON.stringify(corpo) : undefined })
      const j = await r.json().catch(() => ({}))
      return r.ok ? { ok: true as const, j } : { ok: false as const, erro: (j as { erro?: string }).erro ?? `HTTP ${r.status}`, codigo: (j as { code?: string }).code }
    } catch { return { ok: false as const, erro: 'sem resposta — tente de novo' } } finally { setOcupado(false) }
  }

  async function trocar() {
    const { nome, email, cpfCnpj, cep, numeroEndereco, telefone, ...cartao } = form
    const r = await post('/api/assinatura/cartao', { ...cartao, titular: { nome, email, cpfCnpj, cep, numeroEndereco, telefone } })
    setForm(VAZIO)
    // R170 ④b — a recusa COM NOME (ex.: CARTAO_VENCIDO "Cartão vencido em MM/AAAA") aparece como veio, nunca um 422 genérico
    if (!r.ok) { setMsg({ ok: false, t: r.erro, codigo: 'codigo' in r ? r.codigo : undefined }); return }
    setMsg({ ok: true, t: `✓ cartão ${r.j.bandeira ?? ''} ·••• ${r.j.ultimos4 ?? '????'} guardado — nada foi cobrado agora` })
    router.refresh()
  }

  return (
    <>
      {f && (
        <div className={s.card}>
          <div className={s.ah2}>FATURA DE {f.mes.toUpperCase()} · {brl(f.valor)} · {f.falhou ? `falhou (${f.motivo ?? 'recusada'})` : `vence ${f.vence}`}</div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button type="button" className={s.salvar} disabled={ocupado} data-porta="pix" onClick={async () => { const r = await post('/api/assinatura/pix'); if (r.ok) setPix({ copiaECola: String(r.j.copiaECola), imagemBase64: String(r.j.imagemBase64) }); else setMsg({ ok: false, t: r.erro }) }}>pagar com Pix agora</button>
            <button type="button" className={s.salvar} disabled={ocupado} data-porta="cartao" onClick={async () => { const r = await post('/api/assinatura/cartao-asaas'); if (r.ok) window.location.href = String(r.j.url); else setMsg({ ok: false, t: r.erro }) }}>pagar com outro cartão</button>
          </div>
          {pix && (
            <div className={s.pix} style={{ justifyItems: 'start' }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`data:image/png;base64,${pix.imagemBase64}`} alt="QR Code do Pix" />
              <textarea readOnly rows={3} value={pix.copiaECola} onFocus={(e) => e.currentTarget.select()} aria-label="Pix copia e cola" />
            </div>
          )}
        </div>
      )}
      <div className={s.card}>
        <div className={s.ah2}>TROCAR O CARTÃO — sem cobrar agora</div>
        <div className={s.form}>
          <label className={s.l4}>número do cartão<input inputMode="numeric" autoComplete="cc-number" value={form.numero} onChange={set('numero')} /></label>
          <label className={s.l2}>nome no cartão<input autoComplete="cc-name" value={form.nomeNoCartao} onChange={set('nomeNoCartao')} /></label>
          <label>mês<input inputMode="numeric" autoComplete="cc-exp-month" placeholder="MM" value={form.mesValidade} onChange={set('mesValidade')} /></label>
          <label>ano<input inputMode="numeric" autoComplete="cc-exp-year" placeholder="AAAA" value={form.anoValidade} onChange={set('anoValidade')} /></label>
          <label>CVV<input inputMode="numeric" autoComplete="cc-csc" value={form.cvv} onChange={set('cvv')} /></label>
          <label className={s.l2}>titular (nome)<input value={form.nome} onChange={set('nome')} /></label>
          <label>CPF/CNPJ<input inputMode="numeric" value={form.cpfCnpj} onChange={set('cpfCnpj')} /></label>
          <label className={s.l2}>e-mail<input type="email" value={form.email} onChange={set('email')} /></label>
          <label>CEP<input inputMode="numeric" value={form.cep} onChange={set('cep')} /></label>
          <label>nº<input value={form.numeroEndereco} onChange={set('numeroEndereco')} /></label>
          <label>telefone<input inputMode="tel" value={form.telefone} onChange={set('telefone')} /></label>
        </div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 10, flexWrap: 'wrap' }}>
          <button type="button" className={s.salvar} disabled={ocupado || form.numero.replace(/\D/g, '').length < 13} onClick={trocar}>{ocupado ? 'guardando…' : 'guardar cartão'}</button>
        </div>
      </div>
      {msg && <div className={msg.ok ? s.ok : s.erroClaro} data-codigo={msg.codigo}>{msg.t}</div>}
    </>
  )
}
