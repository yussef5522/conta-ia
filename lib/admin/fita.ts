// ⭐ R165 — as CATEGORIAS da fita viva (Sprint Admin v5, 11/12/2026; lei docs/admin-referencia-v5.html).
// Módulo PURO (sem banco): a ficha (cliente) importa daqui sem arrastar o Prisma pro bundle.
export type CategoriaDaFita = 'assinatura' | 'cobranca' | 'socorro' | 'admin' | 'acesso' | 'conta'
export const CATEGORIAS_DA_FITA: readonly { id: CategoriaDaFita; rotulo: string }[] = [
  { id: 'assinatura', rotulo: 'assinatura' },
  { id: 'cobranca', rotulo: 'cobrança' },
  { id: 'socorro', rotulo: 'socorro' },
  { id: 'admin', rotulo: 'admin' },
  { id: 'acesso', rotulo: 'acesso' },
  { id: 'conta', rotulo: 'conta' },
]

/** contagem REAL por categoria da fita daquela conta (os chips-filtro) */
export function contarPorCategoria(fita: readonly { tipo: CategoriaDaFita }[]): Record<CategoriaDaFita, number> & { tudo: number } {
  const c = { tudo: fita.length, assinatura: 0, cobranca: 0, socorro: 0, admin: 0, acesso: 0, conta: 0 }
  for (const e of fita) c[e.tipo]++
  return c
}

