'use client'
// ⭐⭐ R187 ①② + LEI DA PERGUNTA NO TOPO (19/11) — o par venda × devolução pergunta NO TOPO da fila.
//   PROVÁVEL (mesmo fornecedor + mesmo valor, sem refNFe): a tela junta as duas e PERGUNTA — "é par?" é clique humano.
//   PROVADO com as duas na fila: "arquivar o par" (1 clique, reversível).
//   A compra original JÁ RECEBIDA: só a PROPOSTA de estorno (estoque + conta a pagar) — quem decide é o dono, quando
//   quiser (decisão de 13/12: a devolução da Oderich fica na fila). ⛔ Nunca arquiva calado.
import { useState } from 'react'
import Link from 'next/link'
import { Link2, Archive, X } from 'lucide-react'
import { PerguntaNoTopo } from '@/components/perguntas/pergunta-no-topo'
import { ANCORAS } from '@/components/perguntas/ancoras'
import { brlR, ddmm, type NotaDaFila } from './tipos'

export interface ParDaFila { dev: NotaDaFila; venda: NotaDaFila | null; vendaId: string; prova: 'PROVADO' | 'PROVAVEL'; recebida: boolean }

/** Um par por devolução (o lado ESTA = devolução), sem repetir. */
export function paresDaFila(fila: NotaDaFila[]): ParDaFila[] {
  const porId = new Map(fila.map((n) => [n.id, n]))
  const out: ParDaFila[] = []
  for (const n of fila) {
    const p = n.natureza.par
    if (!p || p.ladoDevolucao !== 'ESTA') continue
    out.push({ dev: n, venda: porId.get(p.outraId) ?? null, vendaId: p.outraId, prova: p.prova, recebida: p.outraStatus === 'CONFIRMADA' })
  }
  return out
}

export function PerguntasDaFila({ pares, empresaId, onArquivarPar }: {
  pares: ParDaFila[]; empresaId: string
  onArquivarPar: (p: ParDaFila, confirmo: boolean) => Promise<string | null>
}) {
  const [dispensados, setDispensados] = useState<string[]>([])
  const [erro, setErro] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState<string | null>(null)
  const vivos = pares.filter((p) => !dispensados.includes(p.dev.id))
  const perguntas = vivos.filter((p) => p.prova === 'PROVAVEL' || p.recebida || p.prova === 'PROVADO')
  return (
    <PerguntaNoTopo id={ANCORAS.PAR_DA_NOTA} titulo="Devolução na fila — o que fazer com o par?" quantas={perguntas.length} singular="par" plural="pares">
      <div style={{ display: 'grid', gap: 8 }}>
        {perguntas.map((p) => (
          <div key={p.dev.id} data-par={p.dev.id} className="num" style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', fontSize: 12.5 }}>
            <Link2 size={14} />
            <span>
              <b>{p.dev.emitNome}</b> · devolução de {ddmm(p.dev.dataEmissao)} ({brlR(p.dev.vNF)})
              {p.recebida
                ? <> anula uma compra <b>já recebida</b> — a chave confere (refNFe). Proposta: estornar o estoque e a conta a pagar daquela compra.</>
                : p.prova === 'PROVADO'
                  ? <> anula a venda de {ddmm(p.venda?.dataEmissao)} — a chave confere (refNFe).</>
                  : <> e a venda de {ddmm(p.venda?.dataEmissao)} têm o mesmo fornecedor e o mesmo valor, mas a nota não referencia a outra. É o mesmo par?</>}
            </span>
            <span style={{ flex: 1 }} />
            {p.recebida ? (
              <Link href={`/empresas/${empresaId}/estoque/recebimentos/${p.dev.id}`} className="btn amb sm">ver a proposta</Link>
            ) : (
              <button type="button" className="btn amb sm" disabled={ocupado === p.dev.id} data-arquivar-par={p.dev.id}
                onClick={async () => { setOcupado(p.dev.id); setErro(await onArquivarPar(p, p.prova === 'PROVAVEL')); setOcupado(null) }}>
                <Archive size={13} />{p.prova === 'PROVAVEL' ? 'sim, é par — arquivar as duas' : 'arquivar o par'}
              </button>
            )}
            {p.prova === 'PROVAVEL' && !p.recebida && (
              <button type="button" className="btn ghost sm" onClick={() => setDispensados((d) => [...d, p.dev.id])}><X size={13} />não é par</button>
            )}
          </div>
        ))}
        {erro && <div className="pill p-ros" role="alert">{erro}</div>}
      </div>
    </PerguntaNoTopo>
  )
}
