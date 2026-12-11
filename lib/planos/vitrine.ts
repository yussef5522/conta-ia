// ⭐ PARTE PURA DO CATÁLOGO (Sprint Admin 1, 02/12/2026; lei docs/admin-referencia-v5.html R105).
//
// Sem Prisma — importável por componente cliente. O NÚMERO (preço, limite, IA) chega do banco
// (lib/planos/catalogo.ts); o TEXTO de venda (público, tagline, features) mora em config.ts.
// ⛔ Nenhum preço aqui: quem precisa de preço recebe um `PlanoVigente` lido do catálogo.

import { COPY_DOS_PLANOS, type PlanoId } from './config'

export type CicloDeCobranca = 'MONTHLY' | 'YEARLY'

/** Uma versão vigente do catálogo, já em número (o Decimal do banco convertido na leitura). */
export interface PlanoVigente {
  versaoId: string
  codigo: PlanoId
  nome: string
  precoMensal: number
  /** TOTAL do ano (padrão da lei: mensal × 10). */
  precoAnual: number
  /** null = ilimitado. */
  limiteEmpresas: number | null
  temIA: boolean
  validFrom: string // ISO — serializável pra prop de cliente
}

export interface PlanoDaVitrine extends PlanoVigente {
  publico: string
  tagline: string
  destaque: boolean
  empresasLabel: string
  featuresIncrementais: string[]
}

/** O valor COBRADO por ciclo: mensal = precoMensal; anual = o total do ano (precoAnual). */
export function valorDoCiclo(plano: Pick<PlanoVigente, 'precoMensal' | 'precoAnual'>, ciclo: CicloDeCobranca): number {
  return ciclo === 'YEARLY' ? plano.precoAnual : plano.precoMensal
}

/** Equivalente mensal do anual (só exibição). */
export function mensalEquivalenteDoAnual(plano: Pick<PlanoVigente, 'precoAnual'>): number {
  return Math.round((plano.precoAnual / 12) * 100) / 100
}

/** Quantos meses o anual dá de graça, medido do próprio catálogo (nunca suposto). */
export function mesesGratisNoAnual(plano: Pick<PlanoVigente, 'precoMensal' | 'precoAnual'>): number {
  if (plano.precoMensal <= 0) return 0
  return Math.max(0, Math.round(12 - plano.precoAnual / plano.precoMensal))
}

export function rotuloDeEmpresas(limite: number | null): string {
  if (limite === null) return 'Empresas ilimitadas'
  if (limite === 1) return '1 empresa'
  return `Até ${limite} empresas`
}

/** Junta o número (catálogo) com o texto de venda (config). Plano sem copy fica de fora. */
export function montarVitrine(catalogo: PlanoVigente[]): PlanoDaVitrine[] {
  const out: PlanoDaVitrine[] = []
  for (const p of catalogo) {
    const copy = COPY_DOS_PLANOS[p.codigo]
    if (!copy) continue
    const empresasLabel = rotuloDeEmpresas(p.limiteEmpresas)
    out.push({
      ...p,
      publico: copy.publico,
      tagline: copy.tagline,
      destaque: copy.destaque,
      empresasLabel,
      // a 1ª feature (quantas empresas) vem do NÚMERO, não do texto
      featuresIncrementais: [empresasLabel, ...copy.featuresIncrementais],
    })
  }
  return out
}

export function featuresCumulativas(vitrine: PlanoDaVitrine[], planoId: PlanoId): string[] {
  const idx = vitrine.findIndex((p) => p.codigo === planoId)
  if (idx < 0) return []
  const out: string[] = []
  for (let i = 0; i <= idx; i++) out.push(...vitrine[i].featuresIncrementais)
  return out
}

export function formatPreco(valor: number): string {
  return valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2 })
}
