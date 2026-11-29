'use client'

/**
 * ⭐⭐⭐ CONCILIAÇÃO — A MESA DE DOIS LIVROS + MODO TURBO (29/11/2026).
 * Lei: `docs/conciliacao-referencia.html` (v2 APROVADA, R76–R87). A tela velha vive em
 * `/conciliacao/antiga` por 7 dias (rollback de um clique, R87).
 * ⚠️ S24: sem `max-w` próprio — a largura é a do shell; a pele (R84) muda, a largura não.
 */
import { Suspense, useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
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
  const { currentEmpresaId } = useEmpresa()
  const [empresaId, setEmpresaId] = useState<string>(searchParams.get('empresaId') ?? currentEmpresaId ?? '')
  useEffect(() => {
    const daUrl = searchParams.get('empresaId') ?? ''
    if (daUrl) { if (daUrl !== empresaId) setEmpresaId(daUrl) }
    else if (currentEmpresaId && currentEmpresaId !== empresaId) setEmpresaId(currentEmpresaId)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, currentEmpresaId])
  if (!empresaId) return <div className="p-6 text-sm text-muted-foreground">Escolha a empresa no topo.</div>
  return <MesaDeDoisLivros key={empresaId} empresaId={empresaId} nomeDoDono="você" abrir={searchParams.get('abrir')} />
}
