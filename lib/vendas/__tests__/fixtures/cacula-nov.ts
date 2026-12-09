/**
 * Caçula, novembro/2026 — o que `lerDiasDeVenda` leu em prod em 08/12 21:3x (read-only). Fixture da
 * emenda v1.1 (P-2 e a prova de pixel leem o MESMO dado).
 */
import type { EntradaDoExtrato } from '../../dia-a-dia'

/** o total de linhas de DIA ÚNICO do extrato, por dia */
export const UNICOS: Record<string, number> = {
  '01': 16392.72, '02': 15043.9, '03': 7193.91, '04': 7395.11, '05': 9556.32, '06': 10314.16, '07': 12874.06, '08': 16370.89,
  '09': 10555.9, '10': 9269.23, '11': 13918.89, '12': 13760.78, '13': 1702.02, '14': 3800.1, '15': 3661.33, '16': 11438.61,
  '17': 13535.45, '18': 14028.56, '19': 32069.2, '20': 8061.5, '21': 3956.99, '22': 3606.46, '23': 13019.65, '24': 17789.33,
  '25': 14017.35, '26': 18245.04, '27': 30802.74, '28': 5689.24, '29': 5829.3, '30': 16612.23,
}
/** os blocos do extrato: início → fim, meio, valor (= Σ dos vínculos da linha) */
export const BLOCOS: [string, string, string, number][] = [
  ['06', '08', 'CARTAO', 27736.64], ['13', '15', 'CARTAO', 26378.39], ['13', '15', 'PIX', 31957.44],
  ['19', '22', 'PIX', 40677.67], ['27', '29', 'PIX', 35126.62],
]
export const d = (x: string) => `2026-11-${x}`
export const EXTRATO_NOV: EntradaDoExtrato[] = [
  ...Object.entries(UNICOS).map(([dia, total]) => ({ dia: d(dia), fim: d(dia), total, meio: 'PIX' })),
  ...BLOCOS.map(([i, f, meio, total]) => ({ dia: d(i), fim: d(f), total, meio })),
]
