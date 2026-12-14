'use client'
// ⭐⭐ RECEBIMENTOS v3 — A NOTA ABERTA (lei docs/recebimentos-referencia-v3.html · R180 R185 R186 R188).
// A conferência é a de sempre (`ConferenciaView` — toda a lógica de hoje), na pele v3. Esta página monta a ESTEIRA
// (R186): anterior/próxima NA ORDEM DECLARADA da fila (`ordenarFila`/`proximaDaEsteira`, as mesmas funções da fila),
// "N de M", e o prazo SEFAZ da nota (R183).
import { useEffect, useMemo, useState } from 'react'
import { useParams, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { Loader2, CheckCircle2 } from 'lucide-react'
import { ConferenciaView, type ConferenciaData, type ItemExistente, type NavDaNota } from '@/components/estoque/conferencia-view'
import { ordenarFila, filtrarPorAba, proximaDaEsteira } from '@/lib/stock/recebimentos/fila-da-tela'
import type { NotaDaFila } from '@/components/recebimentos/tipos'

export default function NotaAbertaPage() {
  const params = useParams<{ id: string; nfeId: string }>()
  const sp = useSearchParams()
  const id = params?.id ?? ''
  const nfeId = params?.nfeId ?? ''
  const [data, setData] = useState<{ conference: ConferenciaData; itensExistentes: ItemExistente[]; podeEnviarBoletos?: boolean } | null | undefined>(undefined)
  const [fila, setFila] = useState<NotaDaFila[]>([])

  useEffect(() => {
    if (!id || !nfeId) return
    fetch(`/api/empresas/${id}/estoque/recebimentos/${nfeId}`).then((r) => r.json())
      .then((j) => setData(j.conference ? { conference: j.conference, itensExistentes: j.itensExistentes, podeEnviarBoletos: j.podeEnviarBoletos } : null))
      .catch(() => setData(null))
    fetch(`/api/empresas/${id}/estoque/recebimentos`).then((r) => r.json()).then((j) => setFila(j.recebimentos?.fila ?? [])).catch(() => setFila([]))
  }, [id, nfeId])

  const nav: NavDaNota = useMemo(() => {
    const ordem = ordenarFila(filtrarPorAba(fila, 'fila'))
    const i = ordem.findIndex((n) => n.id === nfeId)
    const href = (x: NotaDaFila | undefined | null) => (x ? `/empresas/${id}/estoque/recebimentos/${x.id}` : null)
    const prox = proximaDaEsteira(fila, nfeId)
    return {
      filaHref: `/empresas/${id}/estoque/recebimentos`,
      anterior: i > 0 ? href(ordem[i - 1]) : null,
      proxima: href(prox),
      proximaNome: prox?.emitNome ?? null,
      posicao: i >= 0 ? { n: i + 1, de: ordem.length } : null,
      prazo: fila.find((n) => n.id === nfeId)?.prazo ?? null,
    }
  }, [fila, id, nfeId])

  const recebida = sp.get('recebida')
  return (
    <div data-tela="recebimentos" className="vivo">
      {recebida && (
        <div className="dica" style={{ background: 'var(--rcb-verbg)', color: 'var(--rcb-ver)', display: 'flex', gap: 8, alignItems: 'center', marginBottom: 12 }} role="status" data-testid="esteira-recebida">
          <CheckCircle2 size={14} />Nota recebida. Abri a próxima da fila.
          <Link href={`/empresas/${id}/estoque/recebimentos?aba=recebidas`} className="lk">ver recebidas</Link>
        </div>
      )}
      {data === undefined && <div className="ffoot"><Loader2 size={16} className="animate-spin" />carregando a nota…</div>}
      {data === null && <div className="pill p-ros" role="alert">Nota não encontrada.</div>}
      {data && (
        <ConferenciaView data={{ ...data.conference, podeEnviarBoletos: data.podeEnviarBoletos }} itensExistentes={data.itensExistentes} companyId={id} nfeId={nfeId} podeConfirmar nav={nav} />
      )}
    </div>
  )
}
