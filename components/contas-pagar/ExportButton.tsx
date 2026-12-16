'use client'

/**
 * ⭐ O CSV DE CONTAS A PAGAR — UMA porta (`useBaixarCsv`) para o botão do topo e para o "exportar" da seleção.
 *
 * - sem seleção: GET com os filtros da mesa (o que a busca achou, R93);
 * - com seleção: POST com TODOS os ids marcados (R203 ⑧, 16/12) — inclusive os que nunca foram desenhados na tela;
 *   no corpo porque centenas de ids estouram a URL. Antes o "exportar" da barra montava o CSV no cliente só com as
 *   linhas já vistas e deixava as outras de fora.
 */
import { useState } from 'react'
import { useToast } from '@/components/ui/use-toast'
import { IcBaixar } from '@/components/contas-pagar/v2/icones'

export function useBaixarCsv(empresaId: string) {
  const { toast } = useToast()
  const [carregando, setCarregando] = useState(false)
  async function baixar(o: { filtersQS?: string; ids?: string[] }) {
    if (!empresaId) return
    setCarregando(true)
    try {
      const base = `/api/empresas/${empresaId}/contas-pagar/export`
      const res = o.ids && o.ids.length
        ? await fetch(base, { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ transactionIds: o.ids }) })
        : await fetch(`${base}?${new URLSearchParams({ ...Object.fromEntries(new URLSearchParams(o.filtersQS ?? '')), empresaId })}`, { credentials: 'include' })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        toast({ variant: 'destructive', title: 'Falha no export', description: data.erro ?? `HTTP ${res.status}` })
        return
      }
      const blob = await res.blob()
      const cd = res.headers.get('content-disposition') ?? ''
      const filename = cd.match(/filename="([^"]+)"/)?.[1] ?? `contas-pagar-${Date.now()}.csv`
      const rowCount = res.headers.get('x-row-count') ?? '?'
      const blobUrl = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = blobUrl; a.download = filename
      document.body.appendChild(a); a.click(); document.body.removeChild(a)
      URL.revokeObjectURL(blobUrl)
      toast({ title: 'CSV exportado', description: `${rowCount} contas em ${filename}` })
    } catch {
      toast({ variant: 'destructive', title: 'Falha no export', description: 'Erro de rede' })
    } finally {
      setCarregando(false)
    }
  }
  return { baixar, carregando }
}

interface Props {
  empresaId: string
  filtersQS: string
  selectedIds?: string[]
  disabled?: boolean
}

/** o botão do topo (`.btn.ghost` da família): com seleção, exporta a seleção inteira */
export function ExportButton({ empresaId, filtersQS, selectedIds, disabled }: Props) {
  const { baixar, carregando } = useBaixarCsv(empresaId)
  const n = selectedIds?.length ?? 0
  return (
    <button type="button" className="btn ghost" onClick={() => void baixar({ filtersQS, ids: selectedIds })} disabled={disabled || carregando || !empresaId}
      data-testid="export-csv-button" data-inv="A4" aria-label={n ? `Exportar ${n} selecionadas` : 'Exportar CSV'}>
      <IcBaixar /><span>{n ? `CSV · ${n}` : 'CSV'}</span>
    </button>
  )
}
