'use client'
// ⭐⭐ Parte 7.1 + R179 ④ — o RECIBO ganha a LINHA DO TEMPO (quem conferiu, quando, movimentos, contas geradas,
// eventos SEFAZ, correções) e o "CORRIGIR ESTA NOTA" (lei docs/recebimentos-referencia-v3.html): escolhe a linha,
// diz o fator certo, vê o PREVIEW — o caso (antes/depois da última contagem), saldo e custo antes → depois — e só
// então aplica. Estorna e relança SÓ a nota, com rastro; os mapas não mudam (ensinar a embalagem é a próxima nota).
import { useState } from 'react'
import { History, Wrench, Loader2, Check, Package, Receipt, Send, ClipboardCheck } from 'lucide-react'
import { lerNumero, virgula } from './embalagem-da-linha'
import { brlR, ddmmBR, hhmm } from './tipos'

export interface AtoDoRecibo { em: string; tipo: 'CONFERENCIA' | 'MOVIMENTO' | 'CONTA' | 'SEFAZ' | 'CORRECAO'; texto: string; quem: string | null }
export interface Corrigivel { movimentoId: string; xProd: string; itemNome: string | null; unidadeControle: string | null; quantidade: number; custoUnitario: number; fatorEfetivo: number | null; unidadeNota: string | null }
interface Preview {
  movimentoId: string; caso: 'ANTERIOR' | 'POSTERIOR'; contagemEm: string | null; fatorAntigo: number; fatorNovo: number
  quantidadeAntes: number; quantidadeDepois: number; custoUnitarioAntes: number; custoUnitarioDepois: number
  saldo: { antes: number; depois: number }; custoMedio: { antes: number | null; depois: number | null }
}

const ICONE = { CONFERENCIA: ClipboardCheck, MOVIMENTO: Package, CONTA: Receipt, SEFAZ: Send, CORRECAO: Wrench } as const

export function LinhaDoTempo({ atos }: { atos: AtoDoRecibo[] }) {
  return (
    <section className="card" style={{ padding: '15px 18px', marginTop: 16 }} data-testid="linha-do-tempo">
      <div className="pay-t"><History size={15} /><b>Linha do tempo</b></div>
      <ol style={{ marginTop: 10, display: 'grid', gap: 6 }}>
        {atos.map((a, i) => {
          const Ic = ICONE[a.tipo]
          return (
            <li key={i} className="num" style={{ display: 'grid', gridTemplateColumns: '92px 22px 1fr', gap: 8, alignItems: 'baseline', fontSize: 12.5 }}>
              <span className="muted">{ddmmBR(a.em)} {hhmm(a.em)}</span>
              <span style={{ color: a.tipo === 'CORRECAO' ? 'var(--rcb-amb)' : 'var(--rcb-ink3)' }}><Ic size={13} /></span>
              <span>{a.texto}{a.quem ? <span className="muted"> · {a.quem}</span> : null}</span>
            </li>
          )
        })}
      </ol>
    </section>
  )
}

const q = (n: number) => virgula(Math.round(n * 1000) / 1000)
const Seta = () => <span aria-hidden="false">→</span>

/** R195 — antes → depois, um selo por fato. Exportado pro teste executar o desenho. */
export function PreviewEmSelos({ p, un }: { p: Preview; un: string }) {
  const u = un ? ` ${un}` : ''
  const saldoMuda = Math.abs(p.saldo.depois - p.saldo.antes) > 1e-6
  return (
    <div className="pv num" data-testid="preview-correcao" data-caso={p.caso}>
      <span className="pill p-ind" data-selo="entrada">entrada {q(p.quantidadeAntes)} <Seta /> {q(p.quantidadeDepois)}{u}</span>
      <span className="pill p-ind" data-selo="custo">custo {brlR(p.custoUnitarioAntes)} <Seta /> {brlR(p.custoUnitarioDepois)}{un ? `/${un}` : ''}</span>
      {saldoMuda
        ? <span className="pill p-amb" data-selo="saldo">saldo hoje {q(p.saldo.antes)} <Seta /> {q(p.saldo.depois)}{u}</span>
        : <span className="pill p-slt" data-selo="saldo">saldo hoje {q(p.saldo.antes)}{u}</span>}
      {p.caso === 'ANTERIOR' && p.contagemEm && <span className="pill p-slt" data-selo="contagem">contagem de {ddmmBR(p.contagemEm)}</span>}
    </div>
  )
}

/** ⭐ v4 · parte 4 (R243) — no recibo novo a porta mora no rodapé ("corrigir esta nota"): com `aberto`/`onFechar` o pai manda */
export function CorrigirEstaNota({ empresaId, nfeId, linhas, onCorrigiu, aberto: deFora, onFechar }: { empresaId: string; nfeId: string; linhas: Corrigivel[]; onCorrigiu: () => void; aberto?: boolean; onFechar?: () => void }) {
  const [abertoAqui, setAbertoAqui] = useState(false)
  const controlado = deFora !== undefined
  const aberto = controlado ? deFora : abertoAqui
  const setAberto = (v: boolean) => { if (controlado) { if (!v) onFechar?.() } else setAbertoAqui(v) }
  const [mov, setMov] = useState<string>(linhas[0]?.movimentoId ?? '')
  const [fator, setFator] = useState('')
  const [prev, setPrev] = useState<Preview | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const linha = linhas.find((l) => l.movimentoId === mov)
  const chamar = async (acao: 'PREVIEW' | 'APLICAR') => {
    setOcupado(true); setErro(null)
    try {
      const r = await fetch(`/api/empresas/${empresaId}/estoque/recebimentos/${nfeId}/corrigir`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ acao, linhas: [{ movimentoId: mov, fatorNovo: lerNumero(fator) }] }) })
      const j = await r.json().catch(() => null)
      if (!r.ok) { setErro(j?.erro ?? 'Não consegui.'); setPrev(null); return }
      if (acao === 'PREVIEW') setPrev(j.preview?.[0] ?? null)
      else { setAberto(false); setPrev(null); setFator(''); onCorrigiu() }
    } catch { setErro('Falha de conexão.') } finally { setOcupado(false) }
  }
  if (!linhas.length) return null
  if (controlado && !aberto) return null
  return (
    <section className="card" style={{ padding: '15px 18px', marginTop: 16 }} data-testid="corrigir-esta-nota">
      <div className="pay-t"><Wrench size={15} /><b>Corrigir esta nota</b><span className="sp" />
        {!aberto && !controlado && <button type="button" className="btn ghost sm" onClick={() => setAberto(true)}>corrigir</button>}
      </div>
      {aberto && (
        <div style={{ marginTop: 12, display: 'grid', gap: 10 }}>
          <div className="fr">
            <span className="fl">Linha</span>
            <select value={mov} onChange={(e) => { setMov(e.target.value); setPrev(null) }} className="sel" style={{ font: 'inherit' }}>
              {linhas.map((l) => <option key={l.movimentoId} value={l.movimentoId}>{l.itemNome ?? l.xProd} · entrou {virgula(l.quantidade)} · fator {l.fatorEfetivo != null ? virgula(l.fatorEfetivo) : '?'}</option>)}
            </select>
          </div>
          <div className="fr">
            <span className="fl">Fator certo</span>
            <span className="eq">1 {linha?.unidadeNota ?? 'UN'} =
              <input inputMode="decimal" value={fator} onChange={(e) => { setFator(e.target.value); setPrev(null) }} placeholder="0,2" className="inp" style={{ width: 90, font: 'inherit' }} data-testid="fator-certo" />
            </span>
            <button type="button" className="btn dark sm" disabled={!(lerNumero(fator) > 0) || ocupado} onClick={() => chamar('PREVIEW')}>ver o efeito</button>
          </div>
          {/* ⭐ R195 (v3.1) — o preview é NÚMERO: antes → depois em selos (entrada · custo · saldo de hoje); quando a
              contagem segura o saldo, o selo diz "contagem de DD/MM". Sem parágrafo. */}
          {prev && <PreviewEmSelos p={prev} un={linha?.unidadeControle ?? ''} />}
          <div className="pf" style={{ justifyContent: 'flex-end', marginTop: 0 }}>
            <button type="button" className="btn ghost sm" onClick={() => { setAberto(false); setPrev(null) }}>cancelar</button>
            <button type="button" className="btn go sm" disabled={!prev || ocupado} onClick={() => chamar('APLICAR')} data-testid="aplicar-correcao">
              {ocupado ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}estornar e relançar esta linha
            </button>
          </div>
          {erro && <div className="pill p-ros" role="alert" style={{ whiteSpace: 'normal' }}>{erro}</div>}
        </div>
      )}
    </section>
  )
}
