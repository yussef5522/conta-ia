'use client'

/**
 * ⭐ R146 (08/12) — a receita SEM CATEGORIA não soma em silêncio: vira esta linha, fora da soma,
 * apontando pra mesa (onde ela ganha nome). Lei `docs/vendas-referencia-v1.html`.
 */
import Link from 'next/link'
import { formatBRL } from '@/lib/format/money'

export interface DarNomeDados { quantidade: number; valor: number; href: string }

/** R169: a mesma linha serve a fila da Despesa, com o rótulo "a classificar ⚠" */
export function LinhaDarNome({ darNome, rotulo = 'dar nome ⚠' }: { darNome: DarNomeDados | null | undefined; rotulo?: string }) {
  if (!darNome || darNome.quantidade === 0) return null
  return (
    <Link
      href={darNome.href}
      data-testid="dar-nome"
      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm text-amber-900 hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200"
    >
      <span className="font-semibold">{rotulo}</span>
      <span className="tabular-nums">
        {darNome.quantidade} lançamento{darNome.quantidade !== 1 ? 's' : ''} · {formatBRL(darNome.valor)} fora da soma
      </span>
      <span className="font-medium">mesa →</span>
    </Link>
  )
}
