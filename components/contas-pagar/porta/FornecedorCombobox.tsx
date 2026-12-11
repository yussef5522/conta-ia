'use client'

/**
 * ⭐ R161 ① — O FORNECEDOR DE PRIMEIRA CLASSE (cura do achado A do dossiê: o dropdown estava MORTO desde 23/05 —
 * a tela lia `data?.fornecedores` e a API responde `items`, e mesmo assim viriam só 10).
 *   · a lista vem da leitura da porta (`?parte=fornecedores`): TODOS os ativos, sem paginar;
 *   · busca no próprio campo (nome fantasia, razão social, CNPJ);
 *   · "+ novo fornecedor": o nome digitado → POST de sempre → cria e SELECIONA. Nome repetido (409) → usa o existente;
 *   · "× sem fornecedor": a porta de voltar.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'

export interface OpcaoFornecedor { id: string; nome: string; razaoSocial: string; cnpj: string | null }

const chave = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

export function FornecedorCombobox({ empresaId, value, opcoes, total, onChange, onCriado, disabled, sugerido }: {
  empresaId: string
  value: string
  opcoes: OpcaoFornecedor[]
  total: number
  onChange: (id: string) => void
  onCriado: (f: OpcaoFornecedor, jaExistia: boolean) => void
  disabled?: boolean
  sugerido?: boolean
}) {
  const [aberto, setAberto] = useState(false)
  const [q, setQ] = useState('')
  const [criando, setCriando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const atual = opcoes.find((o) => o.id === value) ?? null

  useEffect(() => { if (aberto) { setQ(''); setErro(null); setTimeout(() => inputRef.current?.focus(), 30) } }, [aberto])

  const filtradas = useMemo(() => {
    const k = chave(q.trim())
    if (!k) return opcoes
    return opcoes.filter((o) => chave(o.nome).includes(k) || chave(o.razaoSocial).includes(k) || (o.cnpj ?? '').includes(k.replace(/\D/g, '') || '§'))
  }, [opcoes, q])

  async function criar() {
    const nome = q.trim()
    if (nome.length < 2 || !empresaId) return
    setCriando(true); setErro(null)
    try {
      const r = await fetch(`/api/empresas/${empresaId}/fornecedores`, {
        method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ razaoSocial: nome }),
      })
      const d = await r.json().catch(() => ({}))
      if (r.status === 201 && d.fornecedor) {
        onCriado({ id: d.fornecedor.id, nome: d.fornecedor.nomeFantasia ?? d.fornecedor.razaoSocial, razaoSocial: d.fornecedor.razaoSocial, cnpj: d.fornecedor.cnpj ?? null }, false)
        setAberto(false)
      } else if (r.status === 409 && d.supplierId) {
        const ex = opcoes.find((o) => o.id === d.supplierId)
        onCriado(ex ?? { id: d.supplierId, nome, razaoSocial: nome, cnpj: null }, true)
        setAberto(false)
      } else {
        setErro(d.campos?.razaoSocial ?? d.erro ?? `HTTP ${r.status}`)
      }
    } catch {
      setErro('Falha de rede.')
    } finally {
      setCriando(false)
    }
  }

  return (
    <Popover open={aberto} onOpenChange={setAberto}>
      <PopoverTrigger asChild>
        <button type="button" className="cc-combo" disabled={disabled} data-testid="porta-fornecedor" aria-label="fornecedor">
          <span className="cc-lupa">⌕</span>
          {atual ? <span className="truncate" data-fornecedor-escolhido={atual.id}>{atual.nome}</span> : <span className="cc-ph">buscar nos {total} ativos…</span>}
          {sugerido && atual && <span className="cc-tag">do costume</span>}
          {atual
            ? <span role="button" tabIndex={0} className="cc-novo" data-testid="porta-fornecedor-limpar" onClick={(e) => { e.stopPropagation(); onChange('') }} onKeyDown={(e) => { if (e.key === 'Enter') { e.stopPropagation(); onChange('') } }}>× sem fornecedor</span>
            : <span className="cc-novo">+ novo fornecedor</span>}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[min(420px,92vw)] p-2">
        <input
          ref={inputRef} value={q} onChange={(e) => setQ(e.target.value)} placeholder="nome ou CNPJ"
          className="mb-2 w-full rounded-lg border px-3 py-2 text-sm font-semibold outline-none focus:ring-2 focus:ring-indigo-400"
          data-testid="porta-fornecedor-busca"
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (filtradas[0]) { onChange(filtradas[0].id); setAberto(false) } else void criar() } }}
        />
        <div className="max-h-64 overflow-y-auto" role="listbox">
          {filtradas.slice(0, 200).map((o) => (
            <button key={o.id} type="button" role="option" aria-selected={o.id === value} data-opcao-fornecedor={o.id}
              onClick={() => { onChange(o.id); setAberto(false) }}
              className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-sm font-semibold hover:bg-indigo-50 dark:hover:bg-indigo-950/40">
              <span className="truncate">{o.nome}</span>
              {o.cnpj && <span className="ml-2 shrink-0 text-[10px] tabular-nums opacity-60">{o.cnpj}</span>}
            </button>
          ))}
          {filtradas.length === 0 && <div className="px-2 py-1.5 text-xs font-bold opacity-60" data-testid="porta-fornecedor-zero">0 de {total}</div>}
        </div>
        {q.trim().length >= 2 && (
          <button type="button" onClick={criar} disabled={criando} data-testid="porta-fornecedor-criar"
            className="mt-2 w-full rounded-lg bg-indigo-50 px-3 py-2 text-left text-sm font-extrabold text-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-200">
            {criando ? 'criando…' : `+ novo fornecedor «${q.trim()}»`}
          </button>
        )}
        {erro && <div className="mt-1 px-1 text-xs font-bold text-rose-600" data-testid="porta-fornecedor-erro">{erro}</div>}
      </PopoverContent>
    </Popover>
  )
}
