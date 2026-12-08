// ⭐ Catálogo — a parte PURA (sem banco), que a tela do cliente também usa (Sprint Admin 3, 07/12/2026).
import type { PlanoId } from './config'

const r2 = (n: number) => Math.round(n * 100) / 100

export interface PlanoEditavel {
  codigo: PlanoId
  nome: string
  precoMensal: number
  limiteEmpresas: number | null // null = ilimitado
  temIA: boolean
  ativo: boolean
}

export interface VersaoDoPlano extends PlanoEditavel {
  versaoId: string
  precoAnual: number
  validFrom: string
}

export function anualDe(mensal: number, mesesGratis: number): number {
  return r2(mensal * (12 - mesesGratis))
}

/** meses grátis que um par mensal/anual declara (arredondado — a tela sempre grava pelo `anualDe`) */
export function mesesGratisDe(v: { precoMensal: number; precoAnual: number }): number {
  return v.precoMensal > 0 ? Math.round(12 - v.precoAnual / v.precoMensal) : 0
}

