/**
 * ⭐ A PELE DE CONTAS A PAGAR — os valores do `:root` e das classes da lei
 * (`docs/contas-referencia.html`, "LÍNGUA CLARA DA CASA", família Cartões v3). O guard
 * `contas-bate-com-a-lei` ABRE a lei e confere cada valor daqui contra ela.
 */
export const PELE_CONTAS = {
  bg: '#F4F5F7', card: '#fff', ink: '#0B1220', ink2: '#5A6475', ink3: '#8B93A3', line: '#E9EBF1',
  ind: '#4F46E5', indbg: '#EEF0FF', rox: '#7C3AED', roxbg: '#F4EDFF',
  amb: '#B45309', ambbg: '#FEF3C7', ver: '#0F766E', verbg: '#D6F2EC',
  ros: '#BE123C', rosbg: '#FDE8EC',
  sh: '0 1px 2px rgba(10,15,30,.05),0 10px 28px rgba(10,15,30,.07)',
} as const

/** os 4 cartões do hero em PESO IGUAL (pente 00h43): três tingidos com contorno + pagas */
export const CARTOES_DO_HERO = {
  VENCIDA: { fundo: 'linear-gradient(135deg,#FDE8EC,#FAD2DC)', contorno: '2.5px solid rgba(190,18,60,.35)', valor: PELE_CONTAS.ros, ver: PELE_CONTAS.ros, icone: 'linear-gradient(135deg,#F43F5E,#BE123C)', marca: '!' },
  VENCE_HOJE: { fundo: 'linear-gradient(135deg,#FEF3C7,#FCE9AC)', contorno: '2.5px solid rgba(180,83,9,.35)', valor: '#92400E', ver: PELE_CONTAS.amb, icone: 'linear-gradient(135deg,#F59E0B,#B45309)', marca: '◷' },
  A_PAGAR: { fundo: 'linear-gradient(135deg,#EEF0FF,#DFE4FF)', contorno: '2.5px solid rgba(79,70,229,.3)', valor: '#3730A3', ver: PELE_CONTAS.ind, icone: 'linear-gradient(135deg,#6366F1,#4F46E5)', marca: '▤' },
  PAGA: { fundo: 'linear-gradient(135deg,#D6F2EC,#C3EBDF)', contorno: 'none', valor: PELE_CONTAS.ver, ver: PELE_CONTAS.ver, icone: 'linear-gradient(135deg,#34D399,#0F766E)', marca: '✓' },
} as const

export const HERO_FUNDO = 'linear-gradient(135deg,#FDF1F4 0%,#FDF6EC 48%,#F7F8FC 100%)'
export const RADAR = { barra: 'linear-gradient(180deg,#6366F1,#4F46E5)', hoje: 'linear-gradient(180deg,#F59E0B,#D97706)', hojeSombra: '0 6px 16px rgba(217,119,6,.35)', fundo: 'rgba(255,255,255,.65)' } as const

/** as faixas de grupo coloridas (g-ros / g-amb / g-ind) */
export const FAIXA_DO_GRUPO = {
  VENCIDA: { fundo: PELE_CONTAS.rosbg, titulo: PELE_CONTAS.ros },
  VENCE_HOJE: { fundo: PELE_CONTAS.ambbg, titulo: PELE_CONTAS.amb },
  A_PAGAR: { fundo: PELE_CONTAS.indbg, titulo: '#3730A3' },
} as const

/** os chips de origem (R94 — de onde veio) */
export const CHIP_DE_ORIGEM = {
  NF: { fundo: PELE_CONTAS.verbg, tinta: PELE_CONTAS.ver },
  MANUAL: { fundo: '#EEF0F6', tinta: PELE_CONTAS.ink2 },
  FOLHA: { fundo: PELE_CONTAS.indbg, tinta: '#3730A3' },
  EMPRESTIMO: { fundo: PELE_CONTAS.roxbg, tinta: '#6D28D9' },
  FATURA: { fundo: '#E7F0FE', tinta: '#1D4ED8' },
  REPETE: { fundo: PELE_CONTAS.ambbg, tinta: PELE_CONTAS.amb },
  AVISO: { fundo: PELE_CONTAS.ambbg, tinta: PELE_CONTAS.amb },
} as const

/** a barra de seleção (fundo tinta, saldo, botões) */
export const BARRA_DA_SELECAO = { fundo: PELE_CONTAS.ink, saldo: '#AEB6CC', negativo: '#FCA5B4', positivo: '#6EE7B7', go: '#10B981', goTinta: '#04281C' } as const

/** as peças novas (de outras telas · recorrência · folha · histórico) — valores da lei */
export const PECAS = {
  outrasLinha: 'linear-gradient(90deg,#FBFAFF,#fff)',
  ligar: 'linear-gradient(135deg,#4F46E5,#7C3AED)',
  folhaFundo: 'linear-gradient(135deg,#EEF0FF,#F7F5FF)',
  hdot: '#C9CEDB',
  tintaClara: '#fff',
  indTinta: '#3730A3',
  banner: 'linear-gradient(135deg,#F59E0B,#B45309)',
  /** `.abtn.prim` — o "+ Nova conta" */
  novaConta: 'linear-gradient(135deg,#4F46E5,#6D28D9)',
} as const

/** de onde vem a origem de uma conta (R94) — pura */
export function origemDaConta(r: { origin?: string | null; notes?: string | null; recurringScheduleId?: string | null }): 'NF' | 'FOLHA' | 'REPETE' | 'MANUAL' {
  if (r.origin === 'ESTOQUE_NF') return 'NF'
  if ((r.notes ?? '').startsWith('folha em lote')) return 'FOLHA'
  if (r.recurringScheduleId) return 'REPETE'
  return 'MANUAL'
}
