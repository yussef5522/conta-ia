// ⭐⭐ R106 — A RÉGUA DA COBRANÇA, a parte PURA (Sprint Admin 3, 07/12/2026; lei docs/admin-referencia-v5.html SALA 5).
//
//   AGENDADA → EMITIDA (idempotente por empresa+ciclo) → PAGA ✓
//   cartão: cobra no dia D; FALHOU → retry na MESMA fatura D+1 · D+3 · D+7 (D = vencimento)
//   Pix/boleto: SEM retry — lembrete D−3 · D0 · D+3
//   D+15 sem pagar → SUSPENSÃO SUAVE (só-leitura, dado intocado); pagou → reativa sozinho
//
// ⛔ O relógio nunca decide sozinho: toda função recebe `agora`; "dia" é o dia do BRASIL.

export const DIAS_DO_RETRY = [1, 3, 7] as const
export const LEMBRETES = [-3, 0, 3] as const
export const DIAS_ATE_SUSPENDER = 15
/** a fatura nasce N dias antes do vencimento (o lembrete D−3 precisa dela emitida) */
export const ANTECEDENCIA_DA_EMISSAO = 5
/** o Asaas recusa cobrança abaixo disto — fatura menor não vai ao gateway (fica AGENDADA, com motivo) */
export const MINIMO_DO_GATEWAY = 5

export type Forma = 'PIX' | 'BOLETO' | 'CREDIT_CARD'
export type Ciclo = 'MONTHLY' | 'YEARLY'
export type OrigemDoPago = 'WEBHOOK' | 'RETRY' | 'COBRANCA_CARTAO' | 'MANUAL' | 'CORTESIA' | 'CHECKOUT_PIX' | 'CHECKOUT_CARTAO'
export const ORIGENS_DO_PAGO: readonly OrigemDoPago[] = ['WEBHOOK', 'RETRY', 'COBRANCA_CARTAO', 'MANUAL', 'CORTESIA', 'CHECKOUT_PIX', 'CHECKOUT_CARTAO']
/** a marca da suspensão que a RÉGUA aplica — só ela a régua desfaz (suspensão manual do dono nunca) */
export const SUSPENSO_POR_COBRANCA = 'sistema:cobranca'

const r2 = (n: number) => Math.round(n * 100) / 100

/** 'YYYY-MM-DD' do dia no Brasil */
export function diaBR(d: Date): string {
  return d.toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })
}

/** diferença em dias de calendário (Brasil): b − a */
export function diasEntreDias(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000)
}

export function somarDiasAoDia(dia: string, n: number): string {
  return new Date(Date.parse(`${dia}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)
}

/** meio-dia do Brasil (15:00Z) de um dia — o instante canônico de um "dia" gravado em DateTime */
export function instanteDoDia(dia: string): Date {
  return new Date(`${dia}T15:00:00.000Z`)
}

export function somarMeses(d: Date, n: number): Date {
  const r = new Date(d.getTime())
  const dia = r.getUTCDate()
  r.setUTCDate(1)
  r.setUTCMonth(r.getUTCMonth() + n)
  const ultimo = new Date(Date.UTC(r.getUTCFullYear(), r.getUTCMonth() + 1, 0)).getUTCDate()
  r.setUTCDate(Math.min(dia, ultimo))
  return r
}

export function fimDoPeriodo(inicio: Date, ciclo: Ciclo): Date {
  return somarMeses(inicio, ciclo === 'YEARLY' ? 12 : 1)
}

export interface Beneficios {
  descontoTipo: string | null
  descontoValor: number | null
  descontoAte: Date | null
  mesesGratisAte: Date | null
  /** R141 — o carimbo do benefício ("CUPOM:<CÓDIGO>"); vai junto na descrição da fatura */
  origem?: string | null
}

export interface BeneficiosGuardados {
  descontoTipo: string | null
  descontoValor: { toString(): string } | number | null
  descontoAte: Date | null
  mesesGratisAte: Date | null
  descontoOrigem?: string | null
  descontoPlano?: string | null
  /** R141 — duração de cupom ainda sem data ("PRIMEIRO_CICLO" | "MESES:<n>"), ancorada no 1º ciclo pago */
  descontoAncorar?: string | null
}

/**
 * ⭐ R141 — `descontoAte` a partir do início do 1º ciclo PAGO. A régua desconta o ciclo que COMEÇA antes de
 * `descontoAte`: 1º ciclo → o fim dele; N meses → início + N meses (os ciclos 1..N descontam, o N+1 não).
 */
export function descontoAteAncorado(ancorar: string, inicio: Date, ciclo: Ciclo): Date {
  if (ancorar === 'PRIMEIRO_CICLO') return fimDoPeriodo(inicio, ciclo)
  const m = /^MESES:(\d{1,2})$/.exec(ancorar)
  if (!m) throw new Error(`âncora de duração desconhecida: ${ancorar}`)
  return somarMeses(inicio, Number(m[1]))
}

/**
 * ⭐ R141 — a PORTA ÚNICA do benefício que entra numa fatura (emissão da régua, checkout, previsão da Central).
 * Benefício de CUPOM com plano vinculado só vale se o plano da fatura casar; fora dele, nada (a cortesia da
 * ficha não tem plano e vale sempre).
 */
export function beneficiosDaAssinatura(s: BeneficiosGuardados, planId: string | null): Beneficios {
  const fora = !!s.descontoOrigem && !!s.descontoPlano && s.descontoPlano !== planId
  if (fora) return { descontoTipo: null, descontoValor: null, descontoAte: null, mesesGratisAte: null, origem: null }
  const v = s.descontoValor === null || s.descontoValor === undefined ? null : Math.round(Number(s.descontoValor.toString()) * 100) / 100
  return { descontoTipo: s.descontoTipo, descontoValor: v, descontoAte: s.descontoAte, mesesGratisAte: s.mesesGratisAte, origem: s.descontoOrigem ?? null }
}

export interface ValorDaFatura {
  precoBase: number
  desconto: number
  valor: number
  descricao: string | null
  /** valor zero: meses grátis ou desconto de 100% → fatura CORTESIA (não vai ao gateway) */
  cortesia: boolean
  abaixoDoMinimo: boolean
}

const comOrigem = (d: string | null, origem: string | null | undefined) => (d && origem ? `${d} · ${origem}` : d)

/**
 * ⭐ P-4 — o valor emitido, ao centavo. Base = o CONTRATADO da assinatura (nunca o catálogo de hoje).
 * Meses grátis cobrem o ciclo que COMEÇA antes de `mesesGratisAte`; o desconto vale pro ciclo que começa
 * antes de `descontoAte` (NULL = pra sempre). Desconto FIXO é por mês: no anual, × 12 (teto na base).
 */
export function valorDaFatura(precoBase: number, ciclo: Ciclo, b: Beneficios, periodoInicio: Date): ValorDaFatura {
  const base = r2(precoBase)
  if (b.mesesGratisAte && periodoInicio.getTime() < b.mesesGratisAte.getTime()) {
    return { precoBase: base, desconto: base, valor: 0, descricao: comOrigem(`meses grátis até ${diaBR(b.mesesGratisAte)}`, b.origem), cortesia: true, abaixoDoMinimo: false }
  }
  let desconto = 0
  let descricao: string | null = null
  const vale = b.descontoTipo && b.descontoValor && b.descontoValor > 0 && (!b.descontoAte || periodoInicio.getTime() < b.descontoAte.getTime())
  if (vale) {
    const ate = b.descontoAte ? ` até ${diaBR(b.descontoAte)}` : ' pra sempre'
    if (b.descontoTipo === 'PERCENT') {
      desconto = r2((base * b.descontoValor!) / 100)
      descricao = `desconto ${b.descontoValor}%${ate}`
    } else if (b.descontoTipo === 'FIXO') {
      desconto = r2(b.descontoValor! * (ciclo === 'YEARLY' ? 12 : 1))
      descricao = `desconto R$ ${b.descontoValor!.toFixed(2).replace('.', ',')}/mês${ate}`
    }
    desconto = Math.min(desconto, base)
    descricao = comOrigem(descricao, b.origem)
  }
  const valor = r2(base - desconto)
  return { precoBase: base, desconto, valor, descricao, cortesia: valor === 0, abaixoDoMinimo: valor > 0 && valor < MINIMO_DO_GATEWAY }
}

/**
 * ⭐ R141 — o valor do 1º pagamento (checkout Pix e cartão, e o que a tela /assinar MOSTRA): o preço do plano
 * com o benefício da assinatura pela MESMA porta da régua. Cupom com plano vinculado só vale se o plano
 * escolhido casar. Duração ainda pendente = vale (ela ancora neste ciclo).
 */
export function valorDoCheckout(sub: BeneficiosGuardados, planId: string, ciclo: Ciclo, base: number, agora: Date): ValorDaFatura {
  // a duração pendente ancora NESTE ciclo — o valor e a DESCRIÇÃO já dizem "até <data>" (nunca "pra sempre")
  const s = sub.descontoAncorar ? { ...sub, descontoAte: descontoAteAncorado(sub.descontoAncorar, agora, ciclo) } : sub
  return valorDaFatura(base, ciclo, beneficiosDaAssinatura(s, planId), agora)
}

/**
 * Retry do cartão: a tentativa 0 é no dia D (vencimento); falhou a k-ésima → a próxima é D + DIAS_DO_RETRY[k].
 * Depois da 3ª re-tentativa (tentativas = 4) não há próxima: a fatura espera o pagamento ou a suspensão D+15.
 */
export function proximaTentativa(vencimentoDia: string, tentativasFeitas: number, dias: readonly number[] = DIAS_DO_RETRY): string | null {
  const k = tentativasFeitas - 1 // tentativasFeitas ≥ 1 depois de uma falha
  if (k < 0 || k >= dias.length) return null
  return somarDiasAoDia(vencimentoDia, dias[k])
}

/** R139 — o dia-base da régua: o estorno reabre e a contagem (lembrete, suspensão) recomeça DELE */
export function diaBaseDaFatura(f: { vencimento: Date; reabertaEm: Date | null }): string {
  return diaBR(f.reabertaEm ?? f.vencimento)
}

/** o marco de lembrete devido hoje (Pix/boleto), ou null */
export function lembreteDeHoje(vencimentoDia: string, hoje: string): string | null {
  const d = diasEntreDias(vencimentoDia, hoje)
  const m = LEMBRETES.find((x) => x === d)
  return m === undefined ? null : `D${m < 0 ? '−' : '+'}${Math.abs(m)}`.replace('D+0', 'D0')
}

export function venceuHaDias(vencimentoDia: string, hoje: string): number {
  return diasEntreDias(vencimentoDia, hoje)
}
