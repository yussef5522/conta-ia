/**
 * ⭐⭐⭐ R146 — O RELATÓRIO NÃO MENTE (lei `docs/vendas-referencia-v1.html`).
 *
 * "Receitas" nos relatórios (Categorias · Comparativo · Análise de variação) somava CRÉDITO CRU:
 * qualquer CREDIT RECONCILED/PENDING, sem olhar categoria nem a régua da DRE. Medido em prod
 * (08/12): Caçula nov 1.184.081,06 com 608.600,00 da renovação do capital de giro (sem categoria)
 * e 10.083,14 de aporte; Profit nov 208.455,58 com 77.595,09 de transferência.
 *
 * Agora, com tipo RECEITA, os três passam por AQUI:
 *   - o `where` é o do REALIZADO DA DRE (`whereDaDre`: EFFECTED, sem transferência, sem par de
 *     empréstimo, sem OFX consumido, sem IGNORED) + só CREDIT;
 *   - entra em "Receitas" só categoria de grupo de RECEITA da DRE;
 *   - grupo fora da DRE (aporte, transferência, investimento…) fica FORA;
 *   - SEM categoria não soma em silêncio: vira a linha "dar nome ⚠", que aponta pra mesa.
 */
import type { Prisma } from '@prisma/client'
import { whereDaDre } from '@/lib/dre/where-da-dre'

export const GRUPOS_DE_RECEITA_DA_DRE: ReadonlySet<string> = new Set(['RECEITA_BRUTA', 'OUTRAS_RECEITAS', 'RECEITAS_FINANCEIRAS'])

/** a mesa, onde a linha sem nome ganha categoria */
export const HREF_DAR_NOME = '/conciliacao'

export function whereDasReceitas(
  companyId: string,
  range: { start: Date; end: Date },
  regime: 'competencia' | 'caixa',
): Prisma.TransactionWhereInput {
  return {
    AND: [
      whereDaDre({ companyId, regime: regime === 'caixa' ? 'cash' : 'competence', view: 'realizado', searchRange: range }),
      { type: 'CREDIT' },
    ],
  }
}

export interface DarNome { quantidade: number; valor: number; href: string }

/** PURA — separa as receitas da DRE e a fila "dar nome ⚠" (o resto — fora da DRE — sai) */
export function soReceitasDaDre<T extends { amount: number; categoryId: string | null; dreGroup: string | null }>(txs: T[]): { txs: T[]; darNome: DarNome } {
  const dentro: T[] = []
  let quantidade = 0
  let valor = 0
  for (const t of txs) {
    if (!t.categoryId || !t.dreGroup) { quantidade++; valor += Math.abs(t.amount); continue }
    if (GRUPOS_DE_RECEITA_DA_DRE.has(t.dreGroup)) dentro.push(t)
  }
  return { txs: dentro, darNome: { quantidade, valor: Math.round(valor * 100) / 100, href: HREF_DAR_NOME } }
}
