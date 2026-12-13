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

/**
 * ⛔ v1.3 (10/12, docs/cap-referencia-v1-3.html) — o hero, o radar de 7 dias, os placares em gradiente e as
 * pílulas em gradiente MORRERAM com a tela velha: a pele da mesa viva mora nos tokens `--cap-*` do globals
 * (o guard `cap-v1-3-bate-com-a-lei` confere por valor). Apagados, não deixados órfãos.
 */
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
  // ⭐ R161 — a nota da conta (📎 nº) e a parcela (2/3)
  NOTA: { fundo: 'linear-gradient(135deg,#EEF0FD,#E0E4FB)', tinta: '#3730A3' },
  PARCELA: { fundo: '#EEF0F6', tinta: PELE_CONTAS.ink2 },
} as const

/** a barra de seleção (`.lfoot` v5: gradiente tinta + sombra; `.lbtn.go` verde com glow) */
export const BARRA_DA_SELECAO = {
  fundo: 'linear-gradient(120deg,#0B1220,#1B2341 70%,#0B1220)', sombra: '0 10px 30px rgba(10,15,30,.35)',
  saldo: '#AEB6CC', negativo: '#FCA5B4', positivo: '#6EE7B7',
  go: 'linear-gradient(135deg,#34D399,#0E9F6E)', goTinta: '#04281C', goSombra: '0 4px 14px rgba(16,185,129,.45)',
  // ⭐ R189 ③ — os botões secundários da barra = `.lbtn` da lei (`docs/contas-referencia.html` l.333): vidro claro, tinta BRANCA
  lbtn: 'rgba(255,255,255,.14)', lbtnTinta: '#fff',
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
