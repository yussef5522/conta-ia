'use client'
// ⭐ R188 ⑨ + R185 + R186 — o HEADER AURORA da nota aberta (lei docs/recebimentos-referencia-v3.html): nome + selos
// (fornecedor novo/cadastrar · nota real · CFOP · prazo SEFAZ), meta, VALOR DA NOTA grande, as ETAPAS
// (1 · ITENS x/y → 2 · PAGAMENTO → 3 · CONFIRMAR) e a navegação da esteira (voltar pra fila · ‹ N de M ›).
import Link from 'next/link'
import { ArrowLeft, Check, ChevronLeft, ChevronRight, CalendarClock, FileCheck2, UserPlus } from 'lucide-react'
import { brlR, cnpjFmt, ddmm, ddmmBR } from './tipos'
import type { SituacaoDoPrazo } from '@/lib/stock/recebimentos/prazo-sefaz'

export function CabecaDaNota({ nf = null, nome, cnpj, uf, emitida, nItens, valor, notaReal, fornecedorNovo, onCadastrar, cfops, prazo, mapeados, embalagens = 0, pagamentoOk, filaHref, anterior, proxima, posicao }: {
  /** o número da NF (da chave) — a meta da lei começa por ele */
  nf?: string | null
  nome: string; cnpj: string; uf: string; emitida: string | null; nItens: number; valor: number | null
  notaReal: boolean; fornecedorNovo: boolean; onCadastrar?: () => void; cfops: string[]; prazo: SituacaoDoPrazo | null
  mapeados: number; pagamentoOk: boolean; filaHref: string
  /** R192 ③ — linhas cuja embalagem ainda pede resposta: a etapa 1 diz "N embalagem" */
  embalagens?: number
  anterior: string | null; proxima: string | null; posicao: { n: number; de: number } | null
}) {
  const itensOk = nItens > 0 && mapeados >= nItens && embalagens === 0
  const remessa = cfops.find((c) => ['5949', '6949', '5910', '6910'].includes(c))
  return (
    <div className="nhead vivo" data-testid="cabeca-da-nota">
      <i className="veil" style={{ width: 420, height: 420, right: -80, top: -130, background: 'radial-gradient(circle,rgba(45,212,191,.55),transparent 62%)', filter: 'blur(30px)', animation: 'rcb-ntFloatA 11s ease-in-out infinite' }} />
      <div className="nh-top">
        <div>
          <div className="nh-name">
            {nome}
            {fornecedorNovo && <span className="hchip amb">fornecedor novo</span>}
            {fornecedorNovo && onCadastrar && <button type="button" className="hchip btnh" onClick={onCadastrar}><UserPlus size={12} />cadastrar fornecedor</button>}
            {/* ⭐ R193 — o selo é o único lugar; a frase da faixa que morreu mora no ⓘ dele */}
            {notaReal && <span className="hchip" data-testid="selo-nota-real"><FileCheck2 size={12} />nota real<span className="inf" title="Confirmar grava a entrada no estoque." aria-label="Confirmar grava a entrada no estoque." style={{ marginLeft: 4, width: 14, height: 14, fontSize: 9 }}>i</span></span>}
            {remessa && <span className="hchip">CFOP {remessa} · remessa</span>}
            {prazo?.estado === 'NO_PRAZO' && prazo.chip && <span className="hchip hot" data-testid="chip-prazo-nota"><CalendarClock size={12} />SEFAZ até {ddmm(prazo.prazoFinal)} · {prazo.diasRestantes}d</span>}
            {prazo?.estado === 'VENCIDA' && <span className="hchip hot">prazo SEFAZ vencido há {prazo.diasVencida}d</span>}
          </div>
          <div className="nh-meta num">{nf ? `NF ${nf} · ` : ''}{cnpjFmt(cnpj)}{uf ? ` · ${uf}` : ''} · EMITIDA {ddmmBR(emitida)} · {nItens} {nItens === 1 ? 'ITEM' : 'ITENS'}</div>
        </div>
        <span className="sp" />
        <div className="nh-val num"><div className="kl">VALOR DA NOTA</div><div className="v disp">{brlR(valor)}</div></div>
      </div>
      <div className="steps num">
        {/* REGRA 12 — o trilho das etapas: no celular uma linha só que rola de lado (o "voltar" ganha linha própria) */}
        <span className="st-trilho">
        <span className={`st stp4 ${itensOk ? 'done' : 'warn'}`} data-testid="etapa-itens">1 · ITENS {itensOk ? <Check size={12} /> : mapeados >= nItens && nItens > 0 ? `· ${embalagens} embalagem` : `${mapeados}/${nItens}`}</span>
        <i className="st-l stl4" />
        <span className={`st stp4 ${itensOk && !pagamentoOk ? 'now' : itensOk && pagamentoOk ? 'done' : ''}`}>2 · PAGAMENTO{itensOk && pagamentoOk ? <Check size={12} /> : null}</span>
        <i className="st-l stl4" />
        <span className={`st stp4 ${itensOk && pagamentoOk ? 'now' : ''}`}>3 · CONFIRMAR</span>
        </span>
        <span className="nav">
          <Link href={filaHref} className="volta"><ArrowLeft size={12} />voltar pra fila</Link>
          {anterior ? <Link href={anterior} className="nb" aria-label="nota anterior"><ChevronLeft size={14} /></Link> : <i className="nb" style={{ opacity: .35 }}><ChevronLeft size={14} /></i>}
          {posicao ? `${posicao.n} de ${posicao.de}` : ''}
          {proxima ? <Link href={proxima} className="nb" aria-label="próxima nota"><ChevronRight size={14} /></Link> : <i className="nb" style={{ opacity: .35 }}><ChevronRight size={14} /></i>}
        </span>
      </div>
    </div>
  )
}
