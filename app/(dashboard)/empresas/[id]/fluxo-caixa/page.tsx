'use client'

// FLUXO DE CAIXA v1 (28/11/2026) — lei `docs/fluxo-referencia.html` (R67–R75). Mesma rota da tela de
// 25/08; a casca só busca, filtra (mês + conta) e resolve a fila. A tela inteira mora em
// `components/fluxo-caixa/tela-v1.tsx`; os números, em `lib/fluxo-caixa/tela.ts`.
// ⚠️ REGRA 9 — todos os hooks no TOPO, acima de qualquer return.

import { useCallback, useEffect, useMemo, useState, use } from 'react'
import { Loader2 } from 'lucide-react'
import { baixarCsv, hojeArquivo } from '@/lib/format/csv-cliente'
import { TelaDoFluxoV1, type DadosDaTela } from '@/components/fluxo-caixa/tela-v1'
import type { Resolver } from '@/components/fluxo-caixa/fila-viva'

async function postar(url: string, body: unknown) {
  const r = await fetch(url, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(j?.erro ?? 'não deu pra gravar')
  return j
}

export default function FluxoDeCaixaPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const hojeMes = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 7)
  const [mes, setMes] = useState(hojeMes)
  const [conta, setConta] = useState<string | null>(null)
  const [data, setData] = useState<DadosDaTela | null>(null)
  const [erro, setErro] = useState<string | null>(null)

  const carregar = useCallback((silencioso = false) => {
    if (!silencioso) { setData(null); setErro(null) }
    const q = new URLSearchParams({ mes, ...(conta ? { conta } : {}) })
    return fetch(`/api/empresas/${id}/fluxo-caixa?${q}`, { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('Falha ao carregar o fluxo de caixa'))))
      .then(setData)
      .catch((e) => { if (!silencioso) setErro(e.message) })
  }, [id, mes, conta])

  useEffect(() => { carregar() }, [carregar])

  const mesesOpcoes = useMemo(() => {
    const out: string[] = []
    const [a, m] = hojeMes.split('-').map(Number)
    for (let i = 0; i < 13; i++) {
      const d = new Date(Date.UTC(a, m - 1 - i, 1))
      out.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`)
    }
    return out
  }, [hojeMes])

  // ⭐ R75 — cada resposta vai pela porta dona dela; a linha sai da fila na hora e os totais
  // se refazem em silêncio (transferência e parcela mudam o entrou/saiu)
  const resolver: Resolver = useCallback(async (item, chip, extra) => {
    const fila = `/api/empresas/${id}/fluxo-caixa/fila`
    const acao = chip.acao
    let rotulo = chip.rotulo
    if (extra?.conta) {
      await postar('/api/contas-bancarias', { empresaId: id, name: extra.conta.nome.trim(), bankName: extra.conta.banco.trim(), accountType: 'CHECKING', balance: 0 })
      await postar(fila, { acao: 'TRANSFERENCIA_MINHA', txIds: item.txIds })
      rotulo = `conta ${extra.conta.nome.trim()} · transferência minha`
    } else if (extra?.texto && item.par) {
      await postar(fila, { acao: 'RENOVACAO', ...item.par, destino: 'OUTRA', texto: extra.texto })
      rotulo = extra.texto
    } else if (acao?.kind === 'CATEGORIA' || extra?.categoryId) {
      await postar(fila, { acao: 'CATEGORIA', txIds: item.txIds, categoryId: extra?.categoryId ?? (acao as { categoryId: string }).categoryId })
    } else if (acao?.kind === 'PARCELA') {
      // a porta única do empréstimo (a mesma da tela do contrato), N:1
      await postar(`/api/empresas/${id}/emprestimos/${acao.loanId}/parcelas/${acao.numero}`, { transactionIds: item.txIds })
    } else if (acao?.kind === 'TRANSFERENCIA_MINHA') {
      await postar(fila, { acao: 'TRANSFERENCIA_MINHA', txIds: item.txIds })
    } else if (acao?.kind === 'RENOVACAO' && item.par) {
      await postar(fila, { acao: 'RENOVACAO', ...item.par, destino: acao.destino })
    } else {
      throw new Error('resposta sem porta')
    }
    void carregar(true)
    return rotulo
  }, [id, carregar])

  // ⭐ R150② — o CASAMENTO AUTOMÁTICO: a leitura só MEDE (prova única e exata); a gravação é aqui, pela porta
  // da baixa, uma vez por leitura que achou prova. Vários ou nenhum exato → candidato pro clique do dono.
  const reler = useCallback(() => { void carregar(true) }, [carregar])
  const provaUnica = data?.baixas?.comProvaUnica ?? 0
  useEffect(() => {
    if (provaUnica <= 0) return
    let vivo = true
    postar(`/api/empresas/${id}/fluxo-caixa/baixas`, { acao: 'AUTOMATICO' })
      .then((r) => { if (vivo && r?.baixadas?.length) void carregar(true) })
      .catch(() => {})
    return () => { vivo = false }
  }, [provaUnica, id, carregar])

  const exportar = useCallback(() => {
    if (!data) return
    const linhas: unknown[][] = []
    for (const g of data.entradas) for (const l of g.lancamentos) linhas.push(['ENTRADA', g.rotulo, l.data, l.conta, l.descricao, l.valor])
    for (const g of data.saidas) for (const l of g.lancamentos) linhas.push(['SAÍDA', g.rotulo, l.data, l.conta, l.descricao, l.valor])
    baixarCsv(`fluxo-de-caixa-${data.mes}-${hojeArquivo()}.csv`, ['Tipo', 'Categoria', 'Data', 'Conta', 'Descrição', 'Valor'], linhas)
  }, [data])

  if (erro) return <p className="text-sm" style={{ color: 'var(--emp-ros)' }}>{erro}</p>
  if (!data) return <p className="flex items-center gap-2 py-16 text-[14px]" style={{ color: 'var(--emp-ink2)' }}><Loader2 className="h-4 w-4 animate-spin" /> lendo o dinheiro do mês…</p>

  return <TelaDoFluxoV1 d={data} empresaId={id} onMudou={reler} mesesOpcoes={mesesOpcoes} onMes={setMes} onConta={setConta} onExportar={exportar} resolver={resolver} />
}
