'use client'
// ⭐⭐⭐ R184 + R177 ⑥ — A PORTA DO PAGAMENTO (lei docs/recebimentos-referencia-v3.html).
//   As MESMAS 3 portas de hoje, em linha, com o efeito de cada uma (informar o vencimento · sem data · cortesia).
//   CATEGORIA pelo Escolhedor único (R176): regra do fornecedor → história → sugestão MARCADA (✨) — nunca vale sem
//     1 clique; fornecedor novo = campo neutro; "lembrar pra este fornecedor" grava a regra (R157 ③).
//   MEIO (R159): boleto · pix · dinheiro · cartão — pela regra, senão pergunta; sem resposta = "sem meio" (não trava).
//   PARCELAS 1:1: data nasce VAZIA e obrigatória, + parcela, 30/60/90, a prova "parcelas = nota" ao centavo do XML.
import { useEffect, useState, type ReactNode } from 'react'
import { CalendarDays, CircleSlash, Gift, Plus, Trash2, Check, CreditCard, Banknote, QrCode, ScrollText, Sparkles } from 'lucide-react'
import { Escolhedor } from '@/components/categoria/escolhedor'
import type { CategoryLite } from '@/lib/transacoes/category-search'
import { brl, brlR } from './tipos'
import { lerNumero } from './embalagem-da-linha'

export type PortaDoPagamento = 'VENCIMENTO' | 'SEM_DATA' | 'CORTESIA'
export type Meio = 'boleto' | 'pix' | 'dinheiro' | 'cartao'
export interface EscolhaDaCategoria { categoryId: string; fonte: 'REGRA' | 'HISTORIA' | 'ESCOLHA' }
export interface EscolhaDoMeio { meio: Meio; fonte: 'REGRA' | 'HISTORIA' | 'ESCOLHA' }
export interface ParcelaDaTela { dVenc: string; valor: string }

const MEIOS: Array<{ k: Meio; rot: string; Ic: typeof ScrollText }> = [
  { k: 'boleto', rot: 'boleto', Ic: ScrollText }, { k: 'pix', rot: 'pix', Ic: QrCode }, { k: 'dinheiro', rot: 'dinheiro', Ic: Banknote }, { k: 'cartao', rot: 'cartão', Ic: CreditCard },
]
const cents = (s: string) => Math.round(lerNumero(s || '0') * 100)
const isoMais = (iso: string | null, dias: number) => { const d = new Date(`${(iso ?? new Date().toISOString()).slice(0, 10)}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + dias); return d.toISOString().slice(0, 10) }

/** a prova "parcelas = nota" ao centavo (o vNF do XML — nunca preço de exibição) */
export function provaDasParcelas(parcelas: ParcelaDaTela[], vNF: number | null): { fecha: boolean; soma: number; dif: number } {
  const soma = parcelas.reduce((s, p) => s + cents(p.valor), 0)
  const alvo = Math.round((vNF ?? 0) * 100)
  return { fecha: parcelas.length > 0 && soma === alvo, soma: soma / 100, dif: (soma - alvo) / 100 }
}

export function PortaDoPagamentoV3({ semDuplicataNoXml, porta, onPorta, parcelas, onParcelas, categoria, onCategoria, meio, onMeio, lembrar, onLembrar, categorias, sugestao, vNF, emissao, cortesiaPermitida, inputCortesia }: {
  semDuplicataNoXml: boolean
  porta: PortaDoPagamento | null; onPorta: (p: PortaDoPagamento) => void
  parcelas: ParcelaDaTela[]; onParcelas: (p: ParcelaDaTela[]) => void
  categoria: EscolhaDaCategoria | null; onCategoria: (c: EscolhaDaCategoria | null) => void
  meio: EscolhaDoMeio | null; onMeio: (m: EscolhaDoMeio | null) => void
  lembrar: boolean; onLembrar: (v: boolean) => void
  categorias: CategoryLite[]
  sugestao: { categoria: { categoryId: string; nome: string; fonte: 'REGRA' | 'HISTORIA' } | null; meio: { meio: string; fonte: 'REGRA' | 'HISTORIA' } | null; jaEscolhida: { categoryId: string; meio: string | null } | null } | null
  vNF: number | null; emissao: string | null; cortesiaPermitida: boolean
  /** ⭐ a cortesia segue sendo o checkbox REAL de hoje (o estado `cortesia` da conferência) — estrutura 1:1 */
  inputCortesia?: ReactNode
}) {
  // o que JÁ foi escolhido nesta nota volta (re-abrir não perde); a sugestão NÃO vale sozinha — só marca
  useEffect(() => {
    if (sugestao?.jaEscolhida && !categoria) onCategoria({ categoryId: sugestao.jaEscolhida.categoryId, fonte: 'ESCOLHA' })
    if (sugestao?.jaEscolhida?.meio && !meio) onMeio({ meio: sugestao.jaEscolhida.meio as Meio, fonte: 'ESCOLHA' })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sugestao?.jaEscolhida?.categoryId])
  const [focoParcela, setFocoParcela] = useState<number | null>(null)
  const prova = provaDasParcelas(parcelas, vNF)
  const geraConta = porta !== 'CORTESIA'
  const sug = sugestao?.categoria
  const sugMeio = sugestao?.meio
  return (
    <div className="pay" data-testid="porta-do-pagamento">
      <div className="pay-t">
        <b>Pagamento</b>
        <span>{semDuplicataNoXml ? 'esta nota não traz boleto no XML' : 'os boletos vêm da nota'}</span>
        <span className="sp" />
        {semDuplicataNoXml && <span className="pay-q">Você tem o boleto em mãos?</span>}
      </div>
      {semDuplicataNoXml && (
        <div className="opts" role="radiogroup" aria-label="como esta nota vai ser paga">
          <button type="button" role="radio" aria-checked={porta === 'VENCIMENTO'} className={`opt${porta === 'VENCIMENTO' ? ' on' : ''}`} onClick={() => { onPorta('VENCIMENTO'); if (!parcelas.length) onParcelas([{ dVenc: '', valor: brl(vNF ?? 0) }]) }} data-porta="VENCIMENTO">
            <i className="rad" /><span className="tile sm" style={{ background: 'var(--rcb-indbg)', color: 'var(--rcb-ind)' }}><CalendarDays size={14} /></span><b>informar o vencimento</b><small>cai no contas a pagar</small>
          </button>
          <button type="button" role="radio" aria-checked={porta === 'SEM_DATA'} className={`opt${porta === 'SEM_DATA' ? ' on' : ''}`} onClick={() => onPorta('SEM_DATA')} data-porta="SEM_DATA">
            <i className="rad" /><span className="tile sm" style={{ background: 'var(--rcb-sltbg)', color: 'var(--rcb-slt)' }}><CircleSlash size={14} /></span><b>sem data</b><small>defino depois</small>
          </button>
          {inputCortesia ? (
            <label className={`opt${porta === 'CORTESIA' ? ' on' : ''}`} data-porta="CORTESIA" style={{ cursor: cortesiaPermitida ? 'pointer' : 'not-allowed' }}>
              {inputCortesia}<span className="tile sm" style={{ background: 'var(--rcb-ambbg)', color: 'var(--rcb-amb)' }}><Gift size={14} /></span><b>cortesia/bonificação</b><small>não gera conta a pagar</small>
            </label>
          ) : (
            <button type="button" role="radio" aria-checked={porta === 'CORTESIA'} disabled={!cortesiaPermitida} className={`opt${porta === 'CORTESIA' ? ' on' : ''}`} onClick={() => onPorta('CORTESIA')} data-porta="CORTESIA">
              <i className="rad" /><span className="tile sm" style={{ background: 'var(--rcb-ambbg)', color: 'var(--rcb-amb)' }}><Gift size={14} /></span><b>cortesia/bonificação</b><small>não gera conta a pagar</small>
            </button>
          )}
        </div>
      )}
      {geraConta && (
        <div className="pay-g">
          <div className="pg-l">
            <div className="fr">
              <span className="fl">Categoria</span>
              <span className={categoria ? '' : 'sel need'} style={categoria ? undefined : { padding: 0 }} data-testid="categoria-da-nota">
                <Escolhedor
                  value={categoria?.categoryId ?? null}
                  categorias={categorias}
                  sugestao={sug && !categoria ? { categoryId: sug.categoryId, fonte: sug.fonte === 'REGRA' ? 'REGRA_DO_FORNECEDOR' : 'FREQUENTE' } : null}
                  onChange={(id) => onCategoria(id ? { categoryId: id, fonte: sug && id === sug.categoryId ? sug.fonte : 'ESCOLHA' } : null)}
                  placeholder="escolher categoria"
                  ariaLabel="categoria da conta a pagar desta nota"
                />
              </span>
              {sug && !categoria && <i className="quebra" aria-hidden />}
              {sug && !categoria && <span className="sug" data-testid="sugestao-categoria"><Sparkles size={12} />{sug.nome} · {sug.fonte === 'REGRA' ? 'regra do fornecedor' : 'costuma ser'}</span>}
            </div>
            {categoria && (
              <div className="fr">
                <span className="fl" />
                <label className="chk"><input type="checkbox" checked={lembrar} onChange={(e) => onLembrar(e.target.checked)} className="cbx" style={{ appearance: 'auto' }} />lembrar pra este fornecedor</label>
              </div>
            )}
            <div className="fr">
              <span className="fl">Meio</span>
              {MEIOS.map(({ k, rot, Ic }) => (
                <button key={k} type="button" className={`meio${meio?.meio === k ? ' on' : ''}`} style={meio?.meio === k ? { background: `var(--rcb-pm-${k === 'dinheiro' ? 'din' : k})` } : undefined}
                  aria-pressed={meio?.meio === k} onClick={() => onMeio(meio?.meio === k ? null : { meio: k, fonte: sugMeio?.meio === k ? sugMeio.fonte : 'ESCOLHA' })} data-meio={k}>
                  <Ic size={12} />{rot}
                </button>
              ))}
              {!meio && sugMeio && <i className="quebra" aria-hidden />}
              {!meio && sugMeio && <span className="sug"><Sparkles size={12} />{MEIOS.find((m) => m.k === sugMeio.meio)?.rot ?? sugMeio.meio} · {sugMeio.fonte === 'REGRA' ? 'regra' : 'costuma ser'}</span>}
            </div>
          </div>
          <div className="pg-r">
            {semDuplicataNoXml && porta === 'VENCIMENTO' ? (
              <>
                <div className="ph"><span>Parcela</span><span>Vencimento</span><span className="r">Valor</span><span /></div>
                {parcelas.map((p, i) => (
                  <div className="prw" key={i} data-parcela={i}>
                    <span className="pn">{i + 1}</span>
                    <input type="date" value={p.dVenc} onChange={(e) => onParcelas(parcelas.map((x, j) => (j === i ? { ...x, dVenc: e.target.value } : x)))}
                      className={`inp${p.dVenc ? '' : ' need ph0'}${focoParcela === i ? ' foc' : ''}`} onFocus={() => setFocoParcela(i)} onBlur={() => setFocoParcela(null)} aria-label={`vencimento da parcela ${i + 1}`} style={{ font: 'inherit' }} />
                    <input inputMode="decimal" value={p.valor} onChange={(e) => onParcelas(parcelas.map((x, j) => (j === i ? { ...x, valor: e.target.value } : x)))} className="inp rgt num" aria-label={`valor da parcela ${i + 1}`} style={{ font: 'inherit', textAlign: 'right' }} />
                    <button type="button" className="rm" aria-label={`remover a parcela ${i + 1}`} onClick={() => onParcelas(parcelas.filter((_, j) => j !== i))}><Trash2 size={13} /></button>
                  </div>
                ))}
                <div className="pf">
                  <button type="button" className="lk" onClick={() => onParcelas([...parcelas, { dVenc: '', valor: '' }])}><Plus size={13} />parcela</button>
                  <button type="button" className="pill p-ind" onClick={() => {
                    const total = Math.round((vNF ?? 0) * 100), base = Math.floor(total / 3)
                    onParcelas([30, 60, 90].map((d, i) => ({ dVenc: isoMais(emissao, d), valor: brl((i < 2 ? base : total - 2 * base) / 100) })))
                  }}>30/60/90</button>
                  <span className="sp" />
                  {prova.fecha
                    ? <span className="prova" data-testid="prova-parcelas"><Check size={13} />parcelas {brlR(prova.soma)} = nota {brlR(vNF)}</span>
                    : <span className="prova" style={{ color: 'var(--rcb-amb)' }} data-testid="prova-parcelas">parcelas {brlR(prova.soma)} · nota {brlR(vNF)} · {prova.dif > 0 ? 'sobra' : 'falta'} {brlR(Math.abs(prova.dif))}</span>}
                </div>
              </>
            ) : (
              <div className="fr"><span className="fl">Vencimento</span>
                {porta === 'SEM_DATA' ? <span className="pill p-slt"><CircleSlash size={12} />defino depois</span>
                  : semDuplicataNoXml ? <span className="pill p-amb">escolha uma das 3 portas</span>
                  : <span className="pill p-ind">pelos boletos da nota</span>}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
