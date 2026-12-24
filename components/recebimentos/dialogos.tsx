'use client'
// Recebimentos v3 — os diálogos da fila na pele da lei: RECUSAR (prévia + motivo + a hora real da manifestação,
// com desfazer) e BUSCAR PELA CHAVE. ⭐ R178 ③: a recusa NOVA agenda a manifestação certa com carência; a tela diz
// "sai às HH:MM · desfazer" — ou, quando o limite oficial (2 por tipo, 90 dias) não deixa, diz por quê.
import { useEffect, useState } from 'react'
import { Ban, Loader2, Search, Undo2, X } from 'lucide-react'
import { brlR, hhmm, ROTULO_EVENTO } from './tipos'

export const MOTIVOS = [
  { k: 'NAO_CHEGOU', rot: 'não chegou', sub: 'a mercadoria nunca veio', ev: '210240' },
  { k: 'RECUSADA_NA_ENTREGA', rot: 'recusada na entrega', sub: 'veio errada, voltou na porta', ev: '210240' },
  { k: 'NAO_E_MINHA', rot: 'não é minha', sub: 'emitida por engano contra meu CNPJ', ev: '210220' },
] as const

function Fundo({ children, onFechar, rotulo }: { children: React.ReactNode; onFechar: () => void; rotulo: string }) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onFechar() }
    document.addEventListener('keydown', esc)
    return () => document.removeEventListener('keydown', esc)
  }, [onFechar])
  return (
    <div role="dialog" aria-modal="true" aria-label={rotulo} style={{ position: 'fixed', inset: 0, zIndex: 60, background: 'rgba(10,12,22,.42)', display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '10vh 16px' }} onMouseDown={(e) => { if (e.target === e.currentTarget) onFechar() }}>
      <div className="card" style={{ width: 'min(520px,100%)', padding: 18 }}>{children}</div>
    </div>
  )
}

export function DialogoRecusar({ empresaId, nfeId, fornecedor, valor, onFechar, onRecusou }: {
  empresaId: string; nfeId: string; fornecedor: string; valor: number | null
  onFechar: () => void; onRecusou: () => void
}) {
  const [prev, setPrev] = useState<{ sugestoes: number; movimentos: number; bloqueio: string | null } | null>(null)
  const [motivo, setMotivo] = useState<string>('')
  const [obs, setObs] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [feito, setFeito] = useState<{ tpEvento: string; saiEm: string } | { bloqueio: 'LIMITE' | 'PRAZO' } | 'SEM' | null>(null)
  useEffect(() => {
    fetch(`/api/empresas/${empresaId}/estoque/recebimentos/${nfeId}/recusar`).then((r) => r.json()).then((j) => setPrev(j.preview ?? null)).catch(() => setPrev(null))
  }, [empresaId, nfeId])

  const recusar = async () => {
    setOcupado(true); setErro(null)
    try {
      const r = await fetch(`/api/empresas/${empresaId}/estoque/recebimentos/${nfeId}/recusar`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ acao: 'RECUSAR', motivo, observacao: obs || undefined }) })
      const j = await r.json().catch(() => null)
      if (!r.ok) { setErro(j?.erro ?? 'Não consegui recusar.'); return }
      setFeito(j.manifestacao ? j.manifestacao : j.manifestacaoBloqueada ? { bloqueio: j.manifestacaoBloqueada } : 'SEM')
      onRecusou()
    } catch { setErro('Falha de conexão.') } finally { setOcupado(false) }
  }
  const desfazer = async () => {
    setOcupado(true)
    try {
      const r = await fetch(`/api/empresas/${empresaId}/estoque/recebimentos/${nfeId}/recusar`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ acao: 'REABRIR', motivo: 'desfeito logo depois de recusar' }) })
      if (r.ok) { onRecusou(); onFechar() } else setErro((await r.json().catch(() => null))?.erro ?? 'Não consegui desfazer.')
    } finally { setOcupado(false) }
  }

  if (feito) {
    return (
      <Fundo onFechar={onFechar} rotulo="nota recusada">
        <div className="pay-t"><b>Nota recusada · saiu da fila</b><span className="sp" /><button type="button" aria-label="fechar" onClick={onFechar}><X size={15} /></button></div>
        <div className="dica" style={{ marginTop: 12 }} data-testid="hora-da-manifestacao">
          {typeof feito === 'object' && 'saiEm' in feito && <>A SEFAZ recebe <b>{ROTULO_EVENTO[feito.tpEvento]}</b> às <b>{hhmm(feito.saiEm)}</b>. Até lá dá pra desfazer.</>}
          {typeof feito === 'object' && 'bloqueio' in feito && (feito.bloqueio === 'PRAZO'
            ? <span title="O prazo de 90 dias da autorização já passou: a SEFAZ considera a operação confirmada. Leve ao contador.">prazo SEFAZ vencido · nenhum evento enviado</span>
            : <span title="Esta nota já tem o máximo oficial de 2 manifestações deste tipo.">limite de 2 manifestações · nenhum evento enviado</span>)}
          {feito === 'SEM' && <>A manifestação desta nota já está agendada.</>}
        </div>
        <div className="pf" style={{ justifyContent: 'flex-end' }}>
          {typeof feito === 'object' && 'saiEm' in feito && <button type="button" className="btn ghost" onClick={desfazer} disabled={ocupado} data-testid="desfazer-recusa"><Undo2 size={14} />desfazer</button>}
          <button type="button" className="btn dark" onClick={onFechar}>ok</button>
        </div>
        {erro && <div className="pill p-ros" role="alert" style={{ marginTop: 8 }}>{erro}</div>}
      </Fundo>
    )
  }

  return (
    <Fundo onFechar={onFechar} rotulo="recusar nota">
      <div className="pay-t"><b>Recusar nota</b><span>{fornecedor} · {brlR(valor)}</span><span className="sp" /><button type="button" aria-label="fechar" onClick={onFechar}><X size={15} /></button></div>
      {prev?.bloqueio && <div className="pill p-ros" role="alert" style={{ marginTop: 10, whiteSpace: 'normal' }}>{prev.bloqueio}</div>}
      <div className="opts" style={{ gridTemplateColumns: '1fr', marginTop: 12 }}>
        {MOTIVOS.map((m) => (
          <button key={m.k} type="button" className={`opt${motivo === m.k ? ' on' : ''}`} onClick={() => setMotivo(m.k)} data-motivo={m.k}>
            <i className="rad" /><b>{m.rot}</b><small>{m.sub} · SEFAZ: {ROTULO_EVENTO[m.ev]}</small>
          </button>
        ))}
      </div>
      <input value={obs} onChange={(e) => setObs(e.target.value)} placeholder="observação (fica só aqui, não vai pra SEFAZ)" className="inp" style={{ width: '100%', marginTop: 10, font: 'inherit', fontWeight: 500 }} />
      {prev && (prev.movimentos > 0 || prev.sugestoes > 0) && (
        <div className="dica" style={{ marginTop: 10 }}>Estorna junto {prev.movimentos} movimento(s) de estoque e {prev.sugestoes} sugestão(ões) de conta a pagar.</div>
      )}
      <div className="pf" style={{ justifyContent: 'flex-end' }}>
        <button type="button" className="btn ghost" onClick={onFechar}>cancelar</button>
        <button type="button" className="btn ros" disabled={!motivo || ocupado || !!prev?.bloqueio} onClick={recusar} data-testid="confirmar-recusa">
          {ocupado ? <Loader2 size={14} className="animate-spin" /> : <Ban size={14} />}recusar nota
        </button>
      </div>
      {erro && <div className="pill p-ros" role="alert" style={{ marginTop: 8, whiteSpace: 'normal' }}>{erro}</div>}
    </Fundo>
  )
}

export function DialogoBuscarChave({ empresaId, onAchou, onFechar }: { empresaId: string; onAchou: () => void; onFechar: () => void }) {
  const [chave, setChave] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null)
  const digitos = chave.replace(/\D/g, '')
  const buscar = async () => {
    setOcupado(true); setMsg(null)
    try {
      const r = await fetch(`/api/empresas/${empresaId}/estoque/recebimentos/buscar-chave`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ chave: digitos }) })
      const j = await r.json().catch(() => null)
      setMsg({ ok: !!j?.ok, texto: j?.motivo ?? 'Não consegui buscar.' })
      if (j?.ok) { setChave(''); onAchou() }
    } catch { setMsg({ ok: false, texto: 'Falha de conexão.' }) } finally { setOcupado(false) }
  }
  return (
    <Fundo onFechar={onFechar} rotulo="buscar pela chave">
      <div className="pay-t"><b>Buscar nota pela chave</b><span className="sp" /><button type="button" aria-label="fechar" onClick={onFechar}><X size={15} /></button></div>
      <div className="fr" style={{ marginTop: 12 }}>
        <input autoFocus value={chave} onChange={(e) => setChave(e.target.value)} inputMode="numeric" placeholder="os 44 dígitos da chave de acesso" className="inp num" style={{ flex: 1, font: 'inherit' }} />
        <span className="num muted">{digitos.length}/44</span>
        <button type="button" className="btn pri" disabled={ocupado || digitos.length !== 44} onClick={buscar}>{ocupado ? <Loader2 size={14} className="animate-spin" /> : <Search size={14} />}buscar</button>
      </div>
      {digitos.length === 0 && chave.trim() !== '' && <div className="dica" title="Pra achar por fornecedor, use a busca da lista.">só os 44 dígitos da chave</div>}
      {msg && <div className={`pill ${msg.ok ? 'p-ver' : 'p-ros'}`} style={{ marginTop: 10, whiteSpace: 'normal' }}>{msg.texto}</div>}
    </Fundo>
  )
}
