/**
 * ⭐ A RÉGUA PURA DA TELA DE FLUXO v1 (28/11/2026, lei `docs/fluxo-referencia.html`). Sem banco,
 * sem React: o servidor monta os números, a tela e os pinos da lei leem ESTAS funções. Cada uma
 * carrega o pino que a prova (o teste `fluxo-bate-com-a-lei` roda os 18 contra elas).
 */

export const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100

/** P1 — dinheiro inteiro, pt-BR, sempre 2 casas */
export const fmt = (n: number) => n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
export const fmtR = (n: number) => `${n < 0 ? '−' : ''}R$ ${fmt(Math.abs(n))}`
/** P1 — 60.947,75 → "60,9k" */
export const fmtK = (n: number) => `${(n / 1000).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}k`
/** o compacto da linha muda: 1.212.808,90 → "1,21 mi"; 653.300 → "653,3k" */
export const fmtCompacto = (n: number) =>
  Math.abs(n) >= 1_000_000
    ? `${(n / 1_000_000).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} mi`
    : fmtK(n)

// ─────────────────────────── R74 — a linha muda "FORA DA CONTA" ───────────────────────────
export interface ForaDaConta {
  renovacao: { total: number; pares: number }
  transferencias: { n: number; total: number }
}

/**
 * P15 — UMA linha curta de números com ✓ (R74: "muita conversa dá sinal de fracasso de sistema").
 * A explicação inteira mora no ⓘ. Sem renovação no período, a parte dela some (não vira "0,00 ✓").
 */
export function textoForaDaConta(f: ForaDaConta): string {
  const partes: string[] = []
  if (f.renovacao.pares > 0) partes.push(`renovação de limite ${fmtCompacto(f.renovacao.total)} ✓`)
  partes.push(`transferências internas ${fmtCompacto(f.transferencias.total)} (${f.transferencias.n}) ✓`)
  return partes.join(' · ')
}

// ─────────────────────────── R68 — a curva do caixa ───────────────────────────
export interface PontoDaCurva { dia: string; saldo: number }

/** P6 — o ponto mais fundo do mês (o primeiro, se empatar) e o hoje (o último ponto) */
export function fundoEHoje(pontos: readonly PontoDaCurva[]): { fundo: PontoDaCurva | null; hoje: PontoDaCurva | null } {
  if (!pontos.length) return { fundo: null, hoje: null }
  let fundo = pontos[0]
  for (const p of pontos) if (p.saldo < fundo.saldo) fundo = p
  return { fundo, hoje: pontos[pontos.length - 1] }
}

// ─────────────────────────── R69 — as semanas só registro ───────────────────────────
export interface SemanaRegistrada {
  rotulo: string
  de: string
  ate: string
  contas: number
  nContas: number
  parcelas: number
  nParcelas: number
  faturas: number
  nFaturas: number
  /** alguma parcela da semana é pós-fixada sem juro conhecido → "~" (S22) */
  estimado: boolean
}
export interface VencidasAParte { total: number; contas: number; parcelas: number; faturas: number; n: number }

const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`
const somaDias = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00.000Z`) + n * 86_400_000).toISOString().slice(0, 10)

/** as janelas: 4 semanas de 7 dias a partir de hoje + o resto até hoje+30 (28/11 → 28/12) */
export function janelasDasSemanas(hoje: string): Array<{ de: string; ate: string; rotulo: string }> {
  const fim = somaDias(hoje, 30)
  const out: Array<{ de: string; ate: string; rotulo: string }> = []
  for (let i = 0; i < 5; i++) {
    const de = somaDias(hoje, i * 7)
    if (de > fim) break
    const ate = i < 4 ? somaDias(de, 6) : fim
    out.push({ de, ate, rotulo: `${ddmm(de)}–${ddmm(ate)}` })
  }
  return out
}

export const totalDaSemana = (s: SemanaRegistrada) => r2(s.contas + s.parcelas + s.faturas)
/** P11 — só o registrado da janela. ⛔ P12: as vencidas antigas NUNCA entram aqui */
export const somarSemanas = (ss: readonly SemanaRegistrada[]) => r2(ss.reduce((s, x) => s + totalDaSemana(x), 0))

// ─────────────────────────── R70/R71/R75 — a fila viva ───────────────────────────
export type TipoDoItem = 'ok' | 'destino' | 'pergunta' | 'renovacao'

export type AcaoDaFila =
  | { kind: 'CATEGORIA'; categoryId: string }
  | { kind: 'PARCELA'; loanId: string; numero: number }
  | { kind: 'TRANSFERENCIA_MINHA' }
  | { kind: 'RENOVACAO'; destino: 'DIVIDA_NOVA' | 'JUROS_TARIFA' }

export interface ChipDaFila {
  rotulo: string
  /** sem ação = chip que ABRE algo inline (busca, formulário) — termina em "…" */
  acao: AcaoDaFila | null
  /** o que o "…" abre, inline */
  abre?: 'BUSCA' | 'CADASTRAR_CONTA' | 'OUTRA'
  palpite?: boolean
}

export interface ItemDaFila {
  chave: string
  tipo: TipoDoItem
  /** dd/mm (ou "03–05/11" quando o grupo cobre dias diferentes) */
  data: string
  conta: string
  descricao: string
  /** valor absoluto do grupo */
  valor: number
  sentido: 'ENTRADA' | 'SAIDA'
  txIds: string[]
  /** o que aparece à direita: o palpite pronto ou a pergunta */
  palpite: string
  chips: ChipDaFila[]
  /** só pra renovação: as duas pontas */
  par?: { creditoId: string; debitoId: string }
}

export const BUSCAR = 'buscar categoria…'
/** P18 — o palpite é o PRIMEIRO chip; depois 3 alternativas; depois a busca (5 no total) */
export function chipsDoPalpite(palpite: ChipDaFila, alternativas: readonly ChipDaFila[]): ChipDaFila[] {
  const alt = alternativas.filter((a) => a.rotulo !== palpite.rotulo).slice(0, 3)
  return [{ ...palpite, palpite: true }, ...alt, { rotulo: BUSCAR, acao: null, abre: 'BUSCA' }]
}

/** P13 — a pergunta "que conta é essa?" (R70) */
export const ehDestinoDesconhecido = (i: Pick<ItemDaFila, 'tipo'>) => i.tipo === 'destino'

export const CHIPS_DO_DESTINO: ChipDaFila[] = [
  { rotulo: 'cadastrar a conta…', acao: null, abre: 'CADASTRAR_CONTA' },
  { rotulo: 'é transferência minha', acao: { kind: 'TRANSFERENCIA_MINHA' } },
  { rotulo: 'outra resposta…', acao: null, abre: 'OUTRA' },
]

/** D18 do dono: só juro/tarifa da Conta Única é despesa — e quem diz é ele (nenhum chip é palpite) */
export const CHIPS_DA_RENOVACAO: ChipDaFila[] = [
  { rotulo: 'dinheiro novo do limite (dívida)', acao: { kind: 'RENOVACAO', destino: 'DIVIDA_NOVA' } },
  { rotulo: 'juros/tarifa da Conta Única', acao: { kind: 'RENOVACAO', destino: 'JUROS_TARIFA' } },
  { rotulo: 'outra resposta…', acao: null, abre: 'OUTRA' },
]

/** P17 — resolver é imutável: devolve a fila nova, a velha não muda */
export function resolverNaFila(fila: readonly ItemDaFila[], chave: string): ItemDaFila[] {
  return fila.filter((i) => i.chave !== chave)
}
export const totalDaFila = (fila: readonly ItemDaFila[]) => ({ n: fila.reduce((s, i) => s + (i.txIds.length || 1), 0), valor: r2(fila.reduce((s, i) => s + i.valor, 0)) })

/** P2 — dinheiro real = tela bruta − a renovação (as duas pontas) */
export function fluxoReal(bruto: { entrou: number; saiu: number }, ren: { entrou: number; saiu: number }) {
  const e = r2(bruto.entrou - ren.entrou)
  const s = r2(bruto.saiu - ren.saiu)
  return { entrou: e, saiu: s, resultado: r2(e - s) }
}
