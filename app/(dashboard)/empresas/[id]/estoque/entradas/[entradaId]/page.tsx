'use client'

// ⭐ R243 · A6 (v4 · parte 4, 25/12/2026) — o RECIBO DA ENTRADA MANUAL segue o MESMO trilho do recibo da nota, com o que
// ela tem: não há NF (a primeira estação diz "sem nota · manual"), o recebimento é o registro, e ESTOQUE · CONTA · BANCO
// saem da mesma história dos 3 pontos da aba recebidas. Largura inteira (o max-w-3xl morreu).
// ⛔ Nada some (R95): voltar · fornecedor · data da compra · quem registrou · itens (produto, qtd, custo, total) · a
// parcela ou "compra à vista" · observação · ver posição de estoque · nova entrada manual.

import { useEffect, useState } from 'react'
import { useParams } from 'next/navigation'
import Link from 'next/link'
import { Check, Layers, Package, PackagePlus } from 'lucide-react'
import { brl, ddmm, ddmmBR, hhmm, iniciaisDaPessoa, reais, semanaBR } from '@/components/recebimentos/tipos'
import { CabecaDoRecibo, GestosDoRecibo, TrilhoDaNota, estacoesDaHistoria, type Estacao } from '@/components/recebimentos/v4/recibo'
import type { EntradaManualRecibo } from '@/lib/stock/entrada-manual'

const qtd = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 3 })

function estacoesDaEntrada(r: EntradaManualRecibo, empresaId: string): Estacao[] {
  const nota: Estacao = {
    k: 'nota', rot: 'NOTA', ok: false, falta: null, num: brl(r.valorTotal),
    fatos: [{ t: 'sem nota · entrada manual' }, { t: `compra em ${semanaBR(r.data.slice(0, 10))} ${ddmm(r.data.slice(0, 10))}` }], eventos: [],
  }
  const recebimento: Estacao = {
    k: 'recebimento', rot: 'RECEBIMENTO', ok: true, falta: null, num: String(r.itens.length), un: r.itens.length === 1 ? 'item' : 'itens',
    fatos: [{ t: r.criadoEm ? `registrada ${semanaBR(r.criadoEm)} ${ddmmBR(r.criadoEm)} · ${hhmm(r.criadoEm)}` : 'registrada' },
      { t: `por ${iniciaisDaPessoa(r.criadoPorNome)}` }],
    eventos: r.criadoEm ? [{ em: r.criadoEm, texto: `entrada manual registrada${r.criadoPorNome ? ` · por ${iniciaisDaPessoa(r.criadoPorNome)}` : ''}` }] : [],
  }
  if (!r.historia) return [nota, recebimento]
  const unico = r.historia.estoque.unico
  const it = unico ? r.itens.find((i) => i.itemId === unico.itemId) : undefined
  return [nota, recebimento, ...estacoesDaHistoria(r.historia, {
    empresaId, itemUnico: it ? { nome: it.nome, unidade: it.unidadeControle ?? null } : null,
    eventos: {
      estoque: r.itens.map((i) => ({ em: r.criadoEm ?? null, texto: `entrada · ${i.nome} +${qtd(i.quantidade)} · R$ ${brl(i.custoTotal)}` })),
      conta: r.geraPayable ? [{ em: r.criadoEm ?? null, texto: `conta a pagar · R$ ${brl(r.payableValor ?? 0)}${r.payableVenc ? ` · vence ${ddmm(r.payableVenc.slice(0, 10))}` : ''}` }] : [],
      banco: [],
    },
    corrigidaEm: null,
  })]
}

export default function ReciboEntradaPage() {
  // ⚠️ `useParams` (como o recibo da nota): o mesmo componente roda no app e no Chromium das provas
  const params = useParams<{ id: string; entradaId: string }>()
  const id = params?.id ?? '', entradaId = params?.entradaId ?? ''
  const [r, setR] = useState<EntradaManualRecibo | null | undefined>(undefined)

  useEffect(() => {
    if (!id || !entradaId) { setR(null); return }
    fetch(`/api/empresas/${id}/estoque/entrada-manual/${entradaId}`).then((x) => x.json()).then((j) => setR(j.recibo ?? null)).catch(() => setR(null))
  }, [id, entradaId])

  if (r === undefined) return <div data-tela="recebimentos" data-recibo="v4"><div className="ffoot" style={{ marginTop: 16 }}>carregando…</div></div>
  if (!r) return <div data-tela="recebimentos" data-recibo="v4"><div className="pill p-ros" role="alert" style={{ marginTop: 16 }}>Entrada não encontrada.</div></div>

  const meta = ['ENTRADA MANUAL', `COMPRA ${semanaBR(r.data.slice(0, 10)).toUpperCase()} ${ddmm(r.data.slice(0, 10))}`, `${r.itens.length} ${r.itens.length === 1 ? 'ITEM' : 'ITENS'}`].join(' · ')
  return (
    <div data-tela="recebimentos" data-recibo="v4" className="vivo">
      <section className="card nota n4" id="recibo" data-inv="R" data-testid="recibo" data-recibo-manual>
        <CabecaDoRecibo empresaId={id} nome={r.fornecedorNome} rotValor="VALOR DA ENTRADA" valor={r.valorTotal} meta={meta}
          chips={<span className="hchip" data-selo="manual"><PackagePlus size={12} strokeWidth={2} />entrada manual</span>} />

        <TrilhoDaNota estacoes={estacoesDaEntrada(r, id)} fechou={!!r.historia?.fechouAteBanco} />

        <div className="rb">
          <div className="blk" data-testid="itens-do-recibo">
            <div className="bh"><Package size={15} strokeWidth={1.9} /><b>Itens que entraram</b>
              <span className="pv4 num"><Check size={12} strokeWidth={2.8} />{r.itens.length} {r.itens.length === 1 ? 'item' : 'itens'} · {reais(r.valorTotal)}</span>
            </div>
            <div className="rth"><span>Produto</span><span className="r">Nota</span><span className="r">Qtd</span><span className="r">Custo un.</span><span className="r">Preço</span><span className="r">Total</span></div>
            {r.itens.map((i, k) => (
              <div key={k} className="rtr num" data-item-recibo={i.itemId ?? i.nome}>
                <span>{i.itemId ? <Link className="lk" href={`/empresas/${id}/estoque/itens/${i.itemId}`}>{i.nome}</Link> : <b>{i.nome}</b>}</span>
                <span className="r" data-l="nota"><span className="muted">sem nota</span></span>
                <span className="r" data-l="qtd">{qtd(i.quantidade)} {i.unidadeControle ?? ''}</span>
                <span className="r" data-l="custo">{reais(i.custoUnitario)}</span>
                <span className="r" data-l="preço"><span className="cst muted">—</span></span>
                <span className="r val">{reais(i.custoTotal)}</span>
              </div>
            ))}
          </div>

          <div className="blk" data-testid="parcelas-do-recibo">
            <div className="bh"><b>Parcela</b></div>
            <div className="ptr num">
              <span style={{ gridColumn: '1 / -1' }}>{r.geraPayable ? `1 parcela de R$ ${brl(r.payableValor ?? 0)} vencendo ${r.payableVenc ? ddmm(r.payableVenc.slice(0, 10)) : '—'}` : 'compra à vista — sem parcela a pagar'}</span>
            </div>
            {r.observacao && <div className="ptr"><span style={{ gridColumn: '1 / -1' }} className="muted" data-observacao>{r.observacao}</span></div>}
          </div>

          <GestosDoRecibo>
            <Link className="tb2" href={`/empresas/${id}/estoque/posicao`}><Layers size={13} strokeWidth={1.9} />ver posição de estoque</Link>
            <Link className="tb2" href={`/empresas/${id}/estoque/entrada-manual`}><PackagePlus size={13} strokeWidth={1.9} />nova entrada manual</Link>
          </GestosDoRecibo>
        </div>
      </section>
    </div>
  )
}
