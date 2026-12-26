'use client'

// ⭐⭐⭐ R243 (v4 · parte 4, 25/12/2026) — O RECIBO DO RECEBIMENTO conta a história da nota (lei
// docs/recebimentos-referencia-v4.html · #recibo). URL estável, acessível depois. Largura inteira (o max-w-3xl morreu).
// ⛔ Nada some (R95) — a casa nova de cada peça de antes:
//   voltar · título · selo conferida/com divergência · não se recebe  → a cabeça (nhead)
//   3 cartões (entrou · nota · diferença)                              → NOTA (vNF) · ESTOQUE (entrou) · a prova dos itens
//   itens conferidos (link pro item, divergência, foto)                → bloco "Itens conferidos" (+ o preço contra o costume)
//   parcelas com estado, frase e "ver a linha em Movimentações"        → bloco "Parcelas da nota" (o banco de cada uma)
//   definir parcelas e vencimentos                                     → no bloco das parcelas (só A_DEFINIR)
//   "Conferido por X · chave"                                          → RECEBIMENTO (por iniciais, LGPD) · copiar a chave
//   linha do tempo                                                     → as estações (o clique mostra os eventos de cada uma)
//   corrigir esta nota                                                 → o rodapé (gestos)
//   ver posição de estoque (do recibo de logo depois de conferir)      → o rodapé

import { useEffect, useState, useCallback } from 'react'
import { useParams } from 'next/navigation'
import Link from 'next/link'
import { AlertTriangle, CalendarPlus, Camera, Check, Download, FileCheck2, Landmark, Layers, Package, PencilLine, ArrowRight } from 'lucide-react'
import { CorrigirEstaNota } from '@/components/recebimentos/recibo-v3'
import { DefinirParcelasDaNota } from '@/components/estoque/definir-parcelas-da-nota'
import { brl, cnpjFmt, ddmm, ddmmBR, hhmm, iniciaisDaPessoa, semanaBR, textoDoNaoSeRecebe } from '@/components/recebimentos/tipos'
import { CabecaDoRecibo, CopiarAChave, GestosDoRecibo, TrilhoDaNota, estacoesDaHistoria, textoDoPreco, type Estacao } from '@/components/recebimentos/v4/recibo'
import type { ReciboData } from '@/lib/stock/recibo'
import type { ParcelaComEstado } from '@/lib/stock/ponte/estado-das-parcelas'

const qtd = (n: number | null) => (n == null ? '—' : n.toLocaleString('pt-BR', { maximumFractionDigits: 3 }))
const dia = (d: string | null) => (d ? `${semanaBR(d)} ${ddmm(d)}` : '—')

/** ⭐ o estado da parcela por EXTENSO — sigla e cor sozinhas obrigam a decorar legenda */
const SELO: Record<ParcelaComEstado['estado'], [string, string]> = {
  PAGA: ['p-ver', 'conciliada'],
  // ⛔ "paga sem vínculo" NÃO é "paga": ninguém apontou o dinheiro que saiu (o juiz F1 vigia como dupla contagem)
  PAGA_SEM_VINCULO: ['p-amb', 'paga · sem linha do extrato'],
  ABERTA: ['p-slt', 'em aberto'],
  SEM_CONTA: ['p-slt', 'não enviada ao financeiro'],
  // ⚠️ âmbar: "a definir" é TRABALHO PENDENTE, não informação neutra
  A_DEFINIR: ['p-amb', 'sem vencimento'],
  APAGADA: ['p-ros', 'conta apagada'],
}

/** NOTA e RECEBIMENTO (o que é da nota e da conferência) + as 3 da história */
function estacoesDoRecibo(r: ReciboData, empresaId: string): Estacao[] {
  const atos = r.linhaDoTempo ?? []
  const de = (t: string) => atos.filter((a) => a.tipo === t).map((a) => ({ em: a.em, texto: a.quem ? `${a.texto} · por ${iniciaisDaPessoa(a.quem)}` : a.texto }))
  const sefaz = atos.filter((a) => a.tipo === 'SEFAZ')
  const ultimaSefaz = sefaz[sefaz.length - 1]
  const divergencias = r.itens.filter((i) => i.divergencia).length
  const mapeados = r.itens.filter((i) => i.itemId).length
  const nota: Estacao = {
    k: 'nota', rot: 'NOTA', ok: true, falta: null, num: brl(r.vNF),
    fatos: [
      { t: <><span className="nf">{r.nNF ? `NF ${r.nNF}` : 'nota'}</span> · {r.itens.length} {r.itens.length === 1 ? 'item' : 'itens'}</> },
      { t: r.boletosNoXml ? `${r.boletosNoXml} ${r.boletosNoXml === 1 ? 'boleto' : 'boletos'} no XML` : 'sem boleto no XML' },
      ...(ultimaSefaz ? [{ t: ultimaSefaz.texto.replace(/^SEFAZ · /, 'SEFAZ · ').toLowerCase() }] : []),
    ],
    eventos: de('SEFAZ'),
  }
  const recebimento: Estacao = {
    k: 'recebimento', rot: 'RECEBIMENTO', ok: true, falta: null, num: String(mapeados), un: `de ${r.itens.length} ${r.itens.length === 1 ? 'item' : 'itens'}`,
    fatos: [
      { t: r.confirmadoEm ? `conferido ${semanaBR(r.confirmadoEm)} ${ddmmBR(r.confirmadoEm)} · ${hhmm(r.confirmadoEm)}` : 'conferido' },
      { t: `por ${iniciaisDaPessoa(r.conferidoPor)} · ${divergencias ? `${divergencias} ${divergencias === 1 ? 'divergência' : 'divergências'}` : 'sem divergência'}` },
    ],
    eventos: de('CONFERENCIA'),
  }
  if (!r.historia) return [nota, recebimento]
  const unico = r.historia.estoque.unico
  const it = unico ? r.itens.find((i) => i.itemId === unico.itemId) : undefined
  const correcoes = atos.filter((a) => a.tipo === 'CORRECAO')
  const banco = r.parcelas.filter((p) => p.linha).map((p) => ({ em: null, texto: `${ddmm(p.linha!.data)} · parcela ${p.numero} · ${p.linha!.conta ?? 'banco'} · R$ ${brl(p.linha!.valor)}${Math.abs(p.linha!.diferenca) >= 0.01 ? ` (${p.linha!.diferenca > 0 ? 'juros' : 'desconto'} ${brl(Math.abs(p.linha!.diferenca))})` : ''}` }))
  return [nota, recebimento, ...estacoesDaHistoria(r.historia, {
    empresaId, itemUnico: it ? { nome: it.itemNome ?? it.xProd, unidade: it.unidadeControle } : null,
    eventos: { estoque: [...de('MOVIMENTO'), ...de('CORRECAO')], conta: de('CONTA'), banco },
    corrigidaEm: correcoes.length ? correcoes[correcoes.length - 1].em : null,
  })]
}

export default function ReciboPage() {
  const params = useParams<{ id: string; conferenceId: string }>()
  const id = params?.id ?? ''
  const conferenceId = params?.conferenceId ?? ''
  const [r, setR] = useState<ReciboData | null | undefined>(undefined)
  const [definindo, setDefinindo] = useState(false)
  const [corrigindo, setCorrigindo] = useState(false)

  const carregar = useCallback(() => {
    if (!id || !conferenceId) { setR(null); return } // ⛔ sem recibo pra buscar: diz, nunca fica "carregando…"
    fetch(`/api/empresas/${id}/estoque/recibos/${conferenceId}`).then((x) => x.json()).then((j) => setR(j.recibo ?? null)).catch(() => setR(null))
  }, [id, conferenceId])
  useEffect(() => { carregar() }, [carregar])

  if (r === undefined) return <div data-tela="recebimentos" data-recibo="v4"><div className="ffoot" style={{ marginTop: 16 }}>carregando…</div></div>
  if (!r) return <div data-tela="recebimentos" data-recibo="v4"><div className="pill p-ros" role="alert" style={{ marginTop: 16 }}>Recibo não encontrado.</div></div>

  const estacoes = estacoesDoRecibo(r, id)
  const diff = r.vNF != null ? Math.round((r.vNF - r.valorEntrada) * 100) / 100 : null
  const pagas = r.parcelas.filter((p) => p.estado === 'PAGA').length
  const meta = [r.nNF ? `NF ${r.nNF}` : null, cnpjFmt(r.fornecedor.cnpj) || null, r.uf,
    r.confirmadoEm ? `RECEBIDA ${semanaBR(r.confirmadoEm).toUpperCase()} ${ddmmBR(r.confirmadoEm)} · ${hhmm(r.confirmadoEm)}` : 'RECEBIDA',
    `${r.itens.length} ${r.itens.length === 1 ? 'ITEM' : 'ITENS'}`].filter(Boolean).join(' · ')

  return (
    // ⚠️ o escopo da pele mora num INVÓLUCRO (as regras da lei são de descendente: `.nota.n4 .x`) — cicatriz de 24/12
    <div data-tela="recebimentos" data-recibo="v4" className="vivo">
      <section className="card nota n4" id="recibo" data-inv="R" data-testid="recibo">
        <CabecaDoRecibo empresaId={id} nome={r.fornecedor.nome ?? 'Fornecedor'} rotValor="VALOR DA NOTA" valor={r.vNF} meta={meta}
          chips={<>
            <span className="hchip" data-selo-recibo={r.divergente ? 'divergente' : 'recebida'}><Check size={11} strokeWidth={2.8} />{r.divergente ? 'recebida com divergência' : 'recebida'}</span>
            <span className="hchip"><FileCheck2 size={12} strokeWidth={2} />nota real</span>
            {/* ⭐ R238 ③ — nota JÁ recebida que não se recebe: só o selo; o dono decide (conta, estoque e lançamento não mudam) */}
            {r.naoSeRecebe && <span className="hchip" data-selo-nao-se-recebe={r.naoSeRecebe.motivo} title={textoDoNaoSeRecebe(r.naoSeRecebe)}><AlertTriangle size={12} strokeWidth={2} />{textoDoNaoSeRecebe(r.naoSeRecebe)}</span>}
          </>} />

        <TrilhoDaNota estacoes={estacoes} fechou={!!r.historia?.fechouAteBanco} />

        <div className="rb">
          <div className="blk" data-inv="R142" data-testid="itens-do-recibo">
            <div className="bh"><Package size={15} strokeWidth={1.9} /><b>Itens conferidos</b>
              {r.vNF != null && diff != null && (
                <span className="pv4 num" data-testid="prova-dos-itens"><Check size={12} strokeWidth={2.8} />
                  {Math.abs(diff) < 0.005 ? `itens ${brl(r.valorEntrada)} = nota ${brl(r.vNF)} · fecha ao centavo`
                    : diff > 0 ? `itens ${brl(r.valorEntrada)} + ST/frete/IPI ${brl(diff)} = nota ${brl(r.vNF)}`
                      : `itens ${brl(r.valorEntrada)} − desconto ${brl(-diff)} = nota ${brl(r.vNF)}`}
                </span>
              )}
            </div>
            <div className="rth"><span>Item</span><span className="r">Nota</span><span className="r">Recebido</span><span className="r">Custo un.</span><span className="r">Preço</span><span className="r">Entrou</span></div>
            {r.itens.map((it, k) => {
              const p = textoDoPreco(it.preco)
              return (
                <div key={k} className={`rtr num${it.divergencia ? ' dvg' : ''}`} data-item-recibo={it.itemId ?? it.xProd}>
                  <span>
                    {it.itemId ? <Link className="lk" href={`/empresas/${id}/estoque/itens/${it.itemId}`}>{it.itemNome ?? it.xProd}</Link> : <b>{it.xProd}</b>}
                    {it.divergencia && <small className="w-amb dvl" data-divergencia-recibo>{it.motivo?.toLowerCase() ?? 'divergência'}{it.temFoto && <Camera size={11} />}</small>}
                  </span>
                  <span className="r" data-l="nota">{qtd(it.qtdNota)} {it.unidadeNota ?? ''}</span>
                  <span className="r" data-l="recebido">{qtd(it.qtdRecebida)} {it.unidadeNota ?? ''}</span>
                  <span className="r" data-l="custo">{it.custoUnitario == null ? '—' : `R$ ${brl(it.custoUnitario)}`}</span>
                  <span className="r" data-l="preço"><span className={`cst ${p.tom}`} data-preco-recibo>{p.t}</span></span>
                  <span className="r val">{it.custoTotal == null ? '—' : `R$ ${brl(it.custoTotal)}`}</span>
                </div>
              )
            })}
          </div>

          {/* ⭐⭐ AS PARCELAS COM ESTADO (13/09) — nasce e morre aqui a pergunta "cadê a 002?"; R243 ④: o banco de cada uma */}
          {r.parcelas.length > 0 && (
            <div className="blk" data-inv="R143" data-testid="parcelas-do-recibo">
              <div className="bh"><Receipt15 /><b>Parcelas da nota</b>
                <span className="pv4 num" title="Conta paga e conciliada com o extrato sai do Contas a Pagar e vive em Movimentações — por isso o link.">
                  {pagas === r.parcelas.length && <Check size={12} strokeWidth={2.8} />}{pagas} de {r.parcelas.length} {r.parcelas.length === 1 ? 'paga' : 'pagas'}
                </span>
              </div>
              <div className="pth"><span>Parcela</span><span>Vence</span><span className="r">Valor</span><span>Paga</span><span>Estado</span><span /></div>
              {r.parcelas.map((p, k) => (
                <div key={k} className="ptr num" data-parcela={p.numero} data-estado-parcela={p.estado}>
                  <span><b>{p.numero}</b>{p.origem === 'RENEGOCIADO' && <small className="muted dvl">renegociada</small>}</span>
                  <span>{p.vencimento ? dia(p.vencimento) : 'sem data'}</span>
                  <span className="r val" data-l="valor">{brl(p.valor)}</span>
                  <span>{p.linha
                    ? <><Landmark size={13} strokeWidth={1.9} /> {(p.linha.conta ?? 'banco').toLowerCase()} · {dia(p.linha.data)}{Math.abs(p.linha.diferenca) >= 0.01 && <span className="jr"> {p.linha.diferenca > 0 ? '+ juros' : '− desconto'} {brl(Math.abs(p.linha.diferenca))}</span>}</>
                    : p.pagaEm ? `marcada ${ddmm(p.pagaEm)}` : <span className="muted">—</span>}</span>
                  <span><span className={`pill ${SELO[p.estado][0]}`} title={p.frase}>{p.estado === 'PAGA' && <Check size={12} strokeWidth={2.6} />}{SELO[p.estado][1]}</span></span>
                  <span className="r">
                    {/* ⭐ O LINK QUE FECHA A PERGUNTA: a linha do extrato que pagou */}
                    {p.linha && <Link className="lk" href={`/transacoes?empresaId=${id}&inicio=${p.linha.data}&fim=${p.linha.data}&valorMin=${p.linha.valor}&valorMax=${p.linha.valor}`}>ver no banco<ArrowRight size={12} strokeWidth={2.3} /></Link>}
                    {!p.linha && p.estado === 'ABERTA' && p.transactionId && <Link className="lk" href={`/contas-a-pagar?empresaId=${id}&conta=${p.transactionId}`}>abrir a conta<ArrowRight size={12} strokeWidth={2.3} /></Link>}
                  </span>
                </div>
              ))}
              {/* ⭐⭐ O GESTO QUE ZERA A FILA (13/09): a nota A DEFINIR ganha onde combinar */}
              {r.parcelas.some((p) => p.estado === 'A_DEFINIR') && (
                <div className="ptr"><span style={{ gridColumn: '1 / -1' }}>
                  <button type="button" className="tb2" onClick={() => setDefinindo(true)} data-definir-parcelas><CalendarPlus size={13} strokeWidth={1.9} />definir parcelas e vencimentos</button>
                </span></div>
              )}
            </div>
          )}

          <GestosDoRecibo>
            {(r.corrigiveis ?? []).length > 0 && <button type="button" className="tb2" data-inv="R147a" aria-expanded={corrigindo} onClick={() => setCorrigindo((v) => !v)}><PencilLine size={13} strokeWidth={1.9} />corrigir esta nota</button>}
            <Link className="tb2" data-inv="R139" href={`/empresas/${id}/estoque/posicao`}><Layers size={13} strokeWidth={1.9} />ver posição de estoque</Link>
            <CopiarAChave chave={r.chave} />
            {r.temXml && <a className="tb2" data-inv="R148" href={`/api/empresas/${id}/estoque/notas/${r.nfeId}/xml`} download data-baixar-xml>
              <Download size={13} strokeWidth={1.9} />{r.xmlCompleto ? 'baixar o XML' : 'baixar o XML (só o resumo)'}</a>}
          </GestosDoRecibo>
        </div>
      </section>

      {/* "corrigir esta nota" abre embaixo do recibo, com a pele de hoje (estorno + relança, R179 ④) */}
      <CorrigirEstaNota empresaId={id} nfeId={r.nfeId} linhas={r.corrigiveis ?? []} onCorrigiu={() => { setCorrigindo(false); carregar() }} aberto={corrigindo} onFechar={() => setCorrigindo(false)} />

      {definindo && (
        <DefinirParcelasDaNota empresaId={id} nfeId={r.nfeId} totalNota={r.vNF ?? r.valorEntrada} onFechar={() => setDefinindo(false)} onSalvo={carregar} />
      )}
    </div>
  )
}

function Receipt15() {
  return <svg className="ic" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 3h12v18l-3-2-3 2-3-2-3 2z" /><path d="M9 8h6M9 12h6" /></svg>
}
