'use client'

/**
 * ⭐⭐⭐ CONCILIAÇÃO — A MESA DE DOIS LIVROS + MODO TURBO (29/11/2026).
 * Lei: `docs/conciliacao-referencia.html` (v2 APROVADA, R76–R87). A tela velha vive em
 * `/conciliacao/antiga` por 7 dias (rollback de um clique, R87) — prazo vencido: morreu na faxina
 * fase 1 (07/12/2026) com 301 de volta pra cá; a equivalência R87 roda contra a fixture congelada.
 * ⚠️ S24: sem `max-w` próprio — a largura é a do shell; a pele (R84) muda, a largura não.
 */
import { Suspense, useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useEmpresa } from '@/lib/contexts/empresa-context'
import { MesaDeDoisLivros } from '@/components/conciliacao/mesa/mesa-de-dois-livros'

export default function ConciliacaoPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm text-muted-foreground">Carregando…</div>}>
      <Mesa />
    </Suspense>
  )
}

function Mesa() {
  const searchParams = useSearchParams()
  const router = useRouter()
  const { currentEmpresaId } = useEmpresa()
  const [empresaId, setEmpresaId] = useState<string>(searchParams.get('empresaId') ?? currentEmpresaId ?? '')
  useEffect(() => {
    const daUrl = searchParams.get('empresaId') ?? ''
    if (daUrl) { if (daUrl !== empresaId) setEmpresaId(daUrl) }
    else if (currentEmpresaId && currentEmpresaId !== empresaId) setEmpresaId(currentEmpresaId)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, currentEmpresaId])
  if (!empresaId) return <div className="p-6 text-sm text-muted-foreground">Escolha a empresa no topo.</div>
  // ⭐ R114 — a vista das conciliadas tem ENDEREÇO (link direto abre ela; o voltar do navegador volta pra mesa)
  const vista = searchParams.get('vista') === 'conciliadas'
  const trocarVista = (aberta: boolean) => {
    const q = new URLSearchParams(searchParams.toString())
    if (aberta) q.set('vista', 'conciliadas'); else q.delete('vista')
    router.push(`/conciliacao${q.toString() ? `?${q}` : ''}`, { scroll: false })
  }
  // ⭐ 18/12 (B5) — `conta` (o "procurar no extrato" da Contas a Pagar) e `abrir` chegam à mesa, que os repassa à API
  return <MesaDeDoisLivros key={empresaId} empresaId={empresaId} nomeDoDono="você" abrir={searchParams.get('abrir')} conta={searchParams.get('conta')} vista={vista} onVista={trocarVista} />
}
