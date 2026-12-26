'use client'
// ⭐⭐⭐ R243 — O RECIBO CONTA A HISTÓRIA (lei docs/recebimentos-referencia-v4.html · #recibo · v4 parte 4, 25/12/2026).
// O trilho NOTA → RECEBIMENTO → ESTOQUE → CONTA A PAGAR → BANCO: cada estação com o número grande, 2 fatos e a porta;
// a estação sem fato diz o que FALTA (R243 ②). As estações ESTOQUE · CONTA · BANCO saem da MESMA história dos 3 pontos
// da aba recebidas (`historiasDasNotas`). "fechou até o banco" só com TODAS as parcelas conciliadas (R243 ③).
// A linha do tempo de antes vira as estações: cada evento mora na dele (o clique na estação mostra os eventos dela).
// ⛔ Nada some (R95): itens (com a prova e o preço contra o costume), parcelas com o banco de cada uma, definir parcelas,
// corrigir esta nota, posição de estoque, copiar a chave, baixar o XML, o selo do "não se recebe" e quem conferiu.
// ⛔ "excluir o recebimento" NÃO entra ainda (A5: botão que não funciona não entra — precisa da migration da R244).
// UM DOM só: o celular re-arruma por CSS (trilho em pé, linhas em 2 andares) — nada existe numa largura e não na outra.
import { useState, type ReactNode } from 'react'
import Link from 'next/link'
import { ArrowRight, Check, ChevronLeft, KeyRound, Landmark, Layers, Receipt, CalendarDays, Truck } from 'lucide-react'
import type { Historia } from '@/lib/stock/recebimentos/historia-da-nota'
import type { PrecoDaLinha } from '@/lib/stock/recebimentos/preco-da-linha'
import { pctDaVariacao } from '@/lib/stock/recebimentos/preco-da-linha'
import { brl, ddmm, ddmmBR, hhmm, reais, semanaBR } from '../tipos'

export type Etapa = 'nota' | 'recebimento' | 'estoque' | 'conta' | 'banco'
export interface Estacao {
  k: Etapa; rot: string
  /** a estação tem o fato (o ✓); `falta` = o que falta, por extenso (R243 ②) */
  ok: boolean; falta: string | null
  num: string; un?: string
  fatos: Array<{ t: ReactNode; j?: boolean }>
  porta?: { href: string; rot: string }
  eventos: Array<{ em: string | null; texto: string }>
}

const dataCurta = (iso: string) => `${semanaBR(iso)} ${/^\d{4}-\d{2}-\d{2}$/.test(iso) ? ddmm(iso) : ddmmBR(iso)}`
const listaDeDias = (dias: string[]) => dias.length <= 2 ? dias.map(dataCurta).join(' e ') : `de ${dataCurta(dias[0])} a ${dataCurta(dias[dias.length - 1])}`
const qtd = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 3 })
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`

/** ⭐ R243 ①②③ — ESTOQUE · CONTA · BANCO pela história (a mesma dos 3 pontos da aba). PURO. */
export function estacoesDaHistoria(h: Historia, o: {
  empresaId: string; itemUnico: { nome: string; unidade: string | null } | null
  eventos: { estoque: Estacao['eventos']; conta: Estacao['eventos']; banco: Estacao['eventos'] }; corrigidaEm: string | null
}): Estacao[] {
  const e = h.estoque, c = h.conta, b = h.banco
  const estoque: Estacao = e.estado === 'SEM_ENTRADA'
    ? { k: 'estoque', rot: 'ESTOQUE', ok: false, falta: 'sem entrada no estoque', num: '—', fatos: [{ t: 'nenhum movimento deste recebimento' }], eventos: o.eventos.estoque }
    : e.unico && o.itemUnico
      ? {
        k: 'estoque', rot: 'ESTOQUE', ok: true, falta: null, num: `+${qtd(e.unico.quantidade)}`, un: o.itemUnico.unidade ?? undefined,
        fatos: [{ t: <><b>{o.itemUnico.nome}</b> · {reais(e.unico.custoUnitario)}{o.itemUnico.unidade ? `/${o.itemUnico.unidade}` : ''}</> }, { t: `entrou R$ ${brl(e.valor)}` },
          ...(o.corrigidaEm ? [{ t: `corrigida ${ddmmBR(o.corrigidaEm)}`, j: true }] : [])],
        porta: { href: `/empresas/${o.empresaId}/estoque/itens/${e.unico.itemId}`, rot: 'abrir o item' }, eventos: o.eventos.estoque,
      }
      : {
        k: 'estoque', rot: 'ESTOQUE', ok: true, falta: null, num: String(e.itens), un: e.itens === 1 ? 'item' : 'itens',
        fatos: [{ t: `entrou R$ ${brl(e.valor)}` }, { t: 'os itens estão abaixo' }, ...(o.corrigidaEm ? [{ t: `corrigida ${ddmmBR(o.corrigidaEm)}`, j: true }] : [])],
        eventos: o.eventos.estoque,
      }

  const iguais = c.valores.length > 1 && c.valores.every((v) => Math.abs(v - c.valores[0]) < 0.005)
  const parcelasTxt = c.valores.length === 1 ? '1 parcela' : `${c.valores.length} parcelas${iguais ? ` de ${brl(c.valores[0])}` : ''}`
  const abrirConta = c.abertas[0] ? { href: `/contas-a-pagar?empresaId=${o.empresaId}&conta=${c.abertas[0]}`, rot: 'abrir a conta' } : undefined
  const conta: Estacao = c.estado === 'CRIADA'
    ? { k: 'conta', rot: 'CONTA A PAGAR', ok: true, falta: null, num: brl(c.valor), fatos: [{ t: parcelasTxt }, { t: listaDeDias(c.vencimentos) }], porta: abrirConta, eventos: o.eventos.conta }
    : c.estado === 'APAGADA'
      ? { k: 'conta', rot: 'CONTA A PAGAR', ok: false, falta: 'conta apagada', num: brl(c.valor), fatos: [{ t: `${c.apagadas} de ${plural(c.parcelas, 'parcela apagada', 'parcelas apagadas')} no Contas a Pagar` }, { t: listaDeDias(c.vencimentos) }], porta: abrirConta, eventos: o.eventos.conta }
      : c.estado === 'CORTESIA'
        ? { k: 'conta', rot: 'CONTA A PAGAR', ok: true, falta: null, num: '—', fatos: [{ t: 'cortesia' }, { t: 'a cobrança não nasce' }], eventos: o.eventos.conta }
        : c.estado === 'A_VISTA'
          ? { k: 'conta', rot: 'CONTA A PAGAR', ok: true, falta: null, num: '—', fatos: [{ t: 'compra à vista' }, { t: 'sem parcela a pagar' }], eventos: o.eventos.conta }
          : { k: 'conta', rot: 'CONTA A PAGAR', ok: false, falta: 'sem conta', num: '—', fatos: [{ t: 'nenhuma parcela foi pro Contas a Pagar' }], eventos: o.eventos.conta }

  const ondeQuando = [b.contas.map((x) => x.toLowerCase()).join(', '), b.dias.length ? listaDeDias(b.dias) : ''].filter(Boolean).join(' · ')
  const juros = Math.abs(b.juros) >= 0.005 ? [{ t: b.juros > 0 ? `+ juros de atraso ${brl(b.juros)}` : `desconto ${brl(-b.juros)}`, j: b.juros > 0 }] : []
  const extrato = b.dias.length ? { href: `/transacoes?empresaId=${o.empresaId}&inicio=${b.dias[0]}&fim=${b.dias[b.dias.length - 1]}`, rot: 'abrir no extrato' } : undefined
  const banco: Estacao = b.estado === 'FECHOU'
    ? { k: 'banco', rot: 'BANCO', ok: true, falta: null, num: `−${brl(b.valor)}`, fatos: [{ t: ondeQuando }, ...juros], porta: extrato, eventos: o.eventos.banco }
    : b.estado === 'PARCIAL'
      ? { k: 'banco', rot: 'BANCO', ok: false, falta: 'a pagar', num: String(b.conciliadas), un: `de ${b.de} conciliadas`, fatos: [{ t: ondeQuando }, { t: `falta R$ ${brl(Math.max(0, c.valor - b.valorConciliado))}` }, ...juros], porta: extrato, eventos: o.eventos.banco }
      : b.estado === 'A_PAGAR'
        ? { k: 'banco', rot: 'BANCO', ok: false, falta: b.semLinha > 0 ? 'paga sem linha do extrato' : 'a pagar', num: '—', fatos: [{ t: b.semLinha > 0 ? `${plural(b.semLinha, 'conta marcada paga', 'contas marcadas pagas')} na mão` : 'nenhuma parcela conciliada' }, ...(c.vencimentos[0] ? [{ t: `vence ${listaDeDias(c.vencimentos.slice(0, 1))}` }] : [])], eventos: o.eventos.banco }
        : { k: 'banco', rot: 'BANCO', ok: false, falta: null, num: '—', fatos: [{ t: 'sem parcela a pagar' }], eventos: o.eventos.banco }
  return [estoque, conta, banco]
}

const ICONE: Record<Etapa, ReactNode> = {
  nota: <Receipt size={14} strokeWidth={1.9} />, recebimento: <Truck size={14} strokeWidth={1.9} />, estoque: <Layers size={14} strokeWidth={1.9} />,
  conta: <CalendarDays size={14} strokeWidth={1.9} />, banco: <Landmark size={14} strokeWidth={1.9} />,
}

/** ⭐ R243 ① — o trilho. O clique numa estação mostra os eventos dela (a linha do tempo de antes, sem perder nada). */
export function TrilhoDaNota({ estacoes, fechou }: { estacoes: Estacao[]; fechou: boolean }) {
  const [aberta, setAberta] = useState<Etapa | null>(null)
  const ev = estacoes.find((e) => e.k === aberta)
  return (
    <div className="hst" data-inv="R146" data-testid="historia-da-nota" data-fechou={fechou ? '' : undefined}>
      <div className="hh"><span className="kl">A HISTÓRIA DA NOTA</span>
        {fechou && <span className="ok4" data-testid="fechou-ate-o-banco"><Check size={12} strokeWidth={2.8} />fechou até o banco</span>}
      </div>
      <div className="trilha num">
        {estacoes.map((e, i) => (
          <button key={e.k} type="button" className={`et${i === 0 ? ' e0' : ''}${e.k === 'banco' && fechou ? ' fim' : ''}${e.falta ? ' falta' : ''}`} style={{ ['--e' as string]: i }}
            data-etapa={e.k} data-ok={e.ok ? '' : undefined} data-falta={e.falta ?? undefined} aria-expanded={aberta === e.k} onClick={() => setAberta((a) => (a === e.k ? null : e.k))}>
            <span className="eh"><span className="tile">{ICONE[e.k]}</span><span className="kl">{e.rot}</span>{e.ok && <i className="okc"><Check size={13} strokeWidth={2.8} /></i>}</span>
            <b className="en num disp">{e.num}{e.un && <small>{e.un}</small>}</b>
            {e.falta && <span className="es fp" data-o-que-falta={e.k}>{e.falta}</span>}
            {e.fatos.map((f, k) => <span key={k} className={`es${f.j ? ' j' : ''}`}>{f.t}</span>)}
            {/* a porta mora DENTRO da estação (que é <button>): link aninhado em botão é HTML inválido — o span leva o papel de link */}
            {e.porta && <span className="lk" role="link" tabIndex={0} data-porta={e.porta.href}
              onClick={(x) => { x.stopPropagation(); window.location.assign(e.porta!.href) }}
              onKeyDown={(x) => { if (x.key === 'Enter') { x.preventDefault(); x.stopPropagation(); window.location.assign(e.porta!.href) } }}>{e.porta.rot}<ArrowRight size={12} strokeWidth={2.3} /></span>}
          </button>
        ))}
      </div>
      {ev && (
        <div className="hev num" data-eventos={ev.k}>
          {ev.eventos.length === 0 && <span className="muted">nada registrado nesta estação</span>}
          {ev.eventos.map((x, i) => <span key={i}><b>{x.em ? `${ddmmBR(x.em)} ${hhmm(x.em)}` : '—'}</b>{x.texto}</span>)}
        </div>
      )}
    </div>
  )
}

/** "igual ao de costume" · "costuma R$ y · ↑ 12,4%" · "costuma R$ y · 3,2×" · "sem costume ainda" */
export function textoDoPreco(p: PrecoDaLinha | null): { t: string; tom: string } {
  if (!p) return { t: '—', tom: '' }
  if (p.tipo === 'SO_PRECO') return { t: 'sem costume ainda', tom: '' }
  if (p.tipo === 'FORA') return { t: `costuma R$ ${brl(p.costume)} · ${p.razao.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}×`, tom: 'w-amb' }
  if (p.variacao === 0) return { t: 'igual ao de costume', tom: '' }
  return { t: `costuma R$ ${brl(p.costume)} · ${p.variacao > 0 ? '↑' : '↓'} ${pctDaVariacao(p.variacao)}`, tom: p.variacao > 0 ? 'w-ros' : 'w-ver' }
}

/** o cabeçalho do recibo (a nota fica no topo; "voltar pras recebidas" leva pra aba) */
export function CabecaDoRecibo({ empresaId, nome, chips, meta, rotValor, valor }: { empresaId: string; nome: string; chips: ReactNode; meta: string; rotValor: string; valor: number | null }) {
  return (
    <div className="nhead vivo">
      <i className="veil" style={{ width: 420, height: 420, right: -80, top: -130, background: 'radial-gradient(circle,rgba(45,212,191,.55),transparent 62%)', filter: 'blur(30px)', animation: 'rc4-ntFloatA 11s ease-in-out infinite' }} />
      <i className="veil" style={{ width: 360, height: 360, left: '12%', bottom: -220, background: 'radial-gradient(circle,rgba(52,211,153,.38),transparent 62%)', filter: 'blur(32px)', animation: 'rc4-ntFloatB 14s ease-in-out infinite' }} />
      <div className="nh-top">
        <div><div className="nh-name">{nome}{chips}</div><div className="nh-meta num">{meta}</div></div>
        <span className="sp" />
        <div className="nh-val num"><div className="kl">{rotValor}</div><div className="v disp">{reais(valor)}</div></div>
      </div>
      <div className="steps num"><span className="st stp4 done"><Check size={11} strokeWidth={2.8} />RECIBO</span>
        <span className="nav"><Link className="volta" href={`/empresas/${empresaId}/estoque/recebimentos?aba=recebidas`} data-testid="voltar-pras-recebidas"><ChevronLeft size={12} strokeWidth={2.3} />voltar pras recebidas</Link></span>
      </div>
    </div>
  )
}

/** o rodapé do recibo: os gestos que existem hoje (corrigir · posição · copiar a chave · baixar o XML) */
export function GestosDoRecibo({ children }: { children: ReactNode }) {
  return <div className="racts" data-inv="R147" data-testid="gestos-do-recibo">{children}</div>
}

export function CopiarAChave({ chave }: { chave: string }) {
  const [ok, setOk] = useState(false)
  return (
    <button type="button" className="tb2" data-inv="R145" data-copiar-chave title={chave}
      onClick={() => { navigator.clipboard?.writeText(chave).then(() => { setOk(true); setTimeout(() => setOk(false), 2000) }, () => setOk(false)) }}>
      <KeyRound size={13} strokeWidth={1.9} />{ok ? 'chave copiada' : 'copiar a chave'}
    </button>
  )
}

