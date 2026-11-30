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
/** ⭐ v5 — a vida do hero: o brilho rosado do canto, o brilho branco de cada cartão, a sombra do ícone */
export const HERO_VIDA = {
  brilhoDoHero: 'radial-gradient(circle,rgba(190,18,60,.10),transparent 65%)',
  brilhoDoCartao: 'radial-gradient(circle,rgba(255,255,255,.75),transparent 70%)',
  sombraDoIcone: '0 4px 10px rgba(10,15,30,.25)',
  valorPx: 28,
} as const
export const RADAR = { barra: 'linear-gradient(180deg,#818CF8,#4F46E5 60%,#7C3AED)', barraSombra: '0 5px 12px rgba(79,70,229,.3)', hoje: 'linear-gradient(180deg,#F59E0B,#D97706)', hojeSombra: '0 6px 16px rgba(217,119,6,.35)', fundo: 'rgba(255,255,255,.65)' } as const

/** as faixas de grupo coloridas (g-ros / g-amb / g-ind) */
export const FAIXA_DO_GRUPO = {
  VENCIDA: { fundo: PELE_CONTAS.rosbg, titulo: PELE_CONTAS.ros },
  VENCE_HOJE: { fundo: PELE_CONTAS.ambbg, titulo: PELE_CONTAS.amb },
  A_PAGAR: { fundo: PELE_CONTAS.indbg, titulo: '#3730A3' },
} as const

/** os chips de origem (R94 — de onde veio) · ⭐ v5 (pente 15h13 "dá mais vida"): gradiente suave */
export const CHIP_DE_ORIGEM = {
  NF: { fundo: 'linear-gradient(135deg,#D6F2EC,#B8E9D8)', tinta: PELE_CONTAS.ver },
  MANUAL: { fundo: '#EEF0F6', tinta: PELE_CONTAS.ink2 },
  FOLHA: { fundo: 'linear-gradient(135deg,#EEF0FF,#DCE1FF)', tinta: '#3730A3' },
  EMPRESTIMO: { fundo: 'linear-gradient(135deg,#F4EDFF,#E7DBFE)', tinta: '#6D28D9' },
  FATURA: { fundo: 'linear-gradient(135deg,#E7F0FE,#D3E3FD)', tinta: '#1D4ED8' },
  REPETE: { fundo: 'linear-gradient(135deg,#FEF3C7,#FCE7A8)', tinta: PELE_CONTAS.amb },
  AVISO: { fundo: 'linear-gradient(135deg,#FEF3C7,#FCE7A8)', tinta: PELE_CONTAS.amb },
} as const

/** a barra de seleção (`.lfoot` v5: gradiente tinta + sombra; `.lbtn.go` verde com glow) */
export const BARRA_DA_SELECAO = {
  fundo: 'linear-gradient(120deg,#0B1220,#1B2341 70%,#0B1220)', sombra: '0 10px 30px rgba(10,15,30,.35)',
  saldo: '#AEB6CC', negativo: '#FCA5B4', positivo: '#6EE7B7',
  go: 'linear-gradient(135deg,#34D399,#0E9F6E)', goTinta: '#04281C', goSombra: '0 4px 14px rgba(16,185,129,.45)',
} as const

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

/**
 * ⭐⭐ v5 — A FAIXA DE GRUPO É PLACAR (pente 15h10) + VIDA (pente 15h13): gradiente da cor do estado,
 * borda viva (outline 2px), brilho radial branco, ícone 34px com sombra colorida, nome forte na cor,
 * contagem em pílula branca com sombra, TOTAL 22px na cor do estado. Valores do `.ghead.g-*` da lei.
 */
export const PLACAR = {
  VENCIDA: { fundo: 'linear-gradient(120deg,#FDE8EC,#FAD0DB 70%,#FDE8EC)', contorno: '2px solid rgba(190,18,60,.28)', icone: 'linear-gradient(135deg,#F43F5E,#BE123C)', iconeSombra: '0 5px 14px rgba(190,18,60,.4)', cor: PELE_CONTAS.ros },
  VENCE_HOJE: { fundo: 'linear-gradient(120deg,#FEF3C7,#FCE5A3 70%,#FEF3C7)', contorno: '2px solid rgba(180,83,9,.28)', icone: 'linear-gradient(135deg,#F59E0B,#B45309)', iconeSombra: '0 5px 14px rgba(180,83,9,.4)', cor: '#92400E' },
  A_PAGAR: { fundo: 'linear-gradient(120deg,#EEF0FF,#DDE2FF 70%,#EEF0FF)', contorno: '2px solid rgba(79,70,229,.25)', icone: 'linear-gradient(135deg,#6366F1,#4F46E5)', iconeSombra: '0 5px 14px rgba(79,70,229,.4)', cor: '#3730A3' },
  PAGA: { fundo: 'linear-gradient(120deg,#D6F2EC,#C0EBDD 70%,#D6F2EC)', contorno: '2px solid rgba(15,118,110,.25)', icone: 'linear-gradient(135deg,#34D399,#0F766E)', iconeSombra: '0 5px 14px rgba(15,118,110,.35)', cor: PELE_CONTAS.ver },
} as const
export const PLACAR_BRILHO = 'radial-gradient(circle,rgba(255,255,255,.65),transparent 70%)'
export const PLACAR_CONTAGEM_SOMBRA = '0 2px 8px rgba(10,15,30,.10)'

/** ⭐ v5 — pílulas de estado em GRADIENTE com texto branco e sombra (`.p-ros/.p-amb/.p-ind/.p-ver`) */
export const PILULA = {
  VENCIDA: { fundo: 'linear-gradient(135deg,#F43F5E,#BE123C)', sombra: '0 3px 9px rgba(190,18,60,.35)' },
  VENCE_HOJE: { fundo: 'linear-gradient(135deg,#F59E0B,#B45309)', sombra: '0 3px 9px rgba(180,83,9,.35)' },
  A_PAGAR: { fundo: 'linear-gradient(135deg,#6366F1,#4F46E5)', sombra: '0 3px 9px rgba(79,70,229,.35)' },
  PAGA: { fundo: 'linear-gradient(135deg,#34D399,#0F766E)', sombra: '0 3px 9px rgba(15,118,110,.3)' },
} as const

/** ⭐ v5 — a linha da lei (`.lrow`/`.lhead`): as 8 colunas, o filete da vencida, a mesa dos filtros */
export const LINHA = {
  colunas: '92px 80px 1fr 95px 165px 140px 110px 148px',
  filete: 'inset 3px 0 0 #E11D48',
  hover: '#F8F9FC',
  mesa: '#F3F4F8',
  cabecalhoMudo: '#C2C8D6',
  acordeao: '#F8F9FC',
} as const

/** ⭐ v5 — o botão âmbar "declarar conta de saída" com glow (`.declara`) */
export const DECLARA = { fundo: 'linear-gradient(135deg,#F59E0B,#B45309)', sombra: '0 4px 12px rgba(180,83,9,.4)' } as const
