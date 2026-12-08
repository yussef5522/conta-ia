// ⭐⭐ R141 — CUPOM É PROMESSA CUMPRIDA, a parte PURA (Sprint Admin v3, 08/12/2026; lei docs/admin-referencia.html v3).
//
// O resgate grava NA ASSINATURA os campos que a régua JÁ lê (descontoTipo · descontoValor · descontoAte ·
// mesesGratisAte) + o carimbo `descontoOrigem = "CUPOM:<CÓDIGO>"` + o plano (`descontoPlano`, NULL = todos).
// A DURAÇÃO de 1º ciclo / N meses não tem data no cadastro (o trial não sabe quando o 1º ciclo PAGO começa):
// fica PENDENTE em `descontoAncorar` e vira `descontoAte` no 1º ciclo pago (`descontoAteAncorado`).
//
// ⛔ O relógio nunca decide sozinho: toda função recebe `agora`.

import { fimDoPeriodo, somarMeses, type Ciclo } from '@/lib/cobranca/regua'

export const DURACOES = ['PRIMEIRO_CICLO', 'MESES', 'PRA_SEMPRE'] as const
export type Duracao = (typeof DURACOES)[number]
export const MAX_MESES_DE_DURACAO = 36

export interface CupomComDuracao {
  code: string
  type: string
  value: number
  freeMonths: number | null
  duracao: string
  duracaoMeses: number | null
  planoCodigo: string | null
}

export const carimboDoCupom = (code: string) => `CUPOM:${code}`

/** a duração ainda não ancorada, como mora na assinatura — PRA_SEMPRE não precisa de âncora */
export function ancoraDaDuracao(duracao: string, meses: number | null): string | null {
  if (duracao === 'PRIMEIRO_CICLO') return 'PRIMEIRO_CICLO'
  if (duracao === 'MESES') {
    if (!meses || !Number.isInteger(meses) || meses < 1 || meses > MAX_MESES_DE_DURACAO) throw new Error(`duração MESES sem meses válidos (${meses})`)
    return `MESES:${meses}`
  }
  return null
}

/**
 * `descontoAte` a partir do início do 1º ciclo PAGO. A régua aplica o desconto ao ciclo que COMEÇA antes de
 * `descontoAte` — então: 1º ciclo → o fim dele (o 2º começa exatamente ali e já não desconta);
 * N meses → início + N meses (os ciclos mensais 1..N descontam, o N+1 não).
 */
export function descontoAteAncorado(ancorar: string, inicio: Date, ciclo: Ciclo): Date {
  if (ancorar === 'PRIMEIRO_CICLO') return fimDoPeriodo(inicio, ciclo)
  const m = /^MESES:(\d{1,2})$/.exec(ancorar)
  if (!m) throw new Error(`âncora de duração desconhecida: ${ancorar}`)
  return somarMeses(inicio, Number(m[1]))
}

export interface EfeitoNaAssinatura {
  descontoTipo?: 'PERCENT' | 'FIXO'
  descontoValor?: number
  descontoAte?: null
  mesesGratisAte?: Date
  descontoOrigem: string
  descontoPlano: string | null
  descontoAncorar: string | null
}

/**
 * O que o resgate grava na assinatura. % → PERCENT · R$ → FIXO (por mês, como a cortesia da ficha) ·
 * meses grátis → `mesesGratisAte` = o fim do trial já esticado pelo bônus (o bônus que já existia continua;
 * as faturas que começarem antes dessa data saem CORTESIA).
 */
export function efeitoDoCupom(c: CupomComDuracao, sub: { trialEndsAt: Date | null }): EfeitoNaAssinatura {
  const base = { descontoOrigem: carimboDoCupom(c.code), descontoPlano: c.planoCodigo ?? null }
  if (c.type === 'FREE_MONTHS') {
    if (!sub.trialEndsAt) throw new Error('cupom de meses grátis sem trial pra esticar')
    return { ...base, mesesGratisAte: sub.trialEndsAt, descontoAncorar: null }
  }
  const tipo = c.type === 'PERCENTAGE' ? 'PERCENT' : c.type === 'FIXED_AMOUNT' ? 'FIXO' : null
  if (!tipo) throw new Error(`tipo de cupom desconhecido: ${c.type}`)
  if (!(c.value > 0) || (tipo === 'PERCENT' && c.value > 100)) throw new Error(`valor de cupom inválido: ${c.value}`)
  return { ...base, descontoTipo: tipo, descontoValor: c.value, descontoAte: null, descontoAncorar: ancoraDaDuracao(c.duracao, c.duracaoMeses) }
}

/**
 * ⭐ R141② — EXPIRADO DE VERDADE: o status que se MOSTRA é calculado na leitura. Desativado é final;
 * vencido (validUntil < agora) → EXPIRED; esgotado → EXHAUSTED; senão o gravado (ACTIVE · PAUSED).
 * O banco só acompanha quando o cupom é TOCADO (ação do dono ou tentativa de resgate).
 */
export function statusLido(
  c: { status: string; validUntil: Date | null; maxUses: number | null; currentUses: number },
  agora: Date,
): string {
  if (c.status === 'DEACTIVATED') return 'DEACTIVATED'
  if (c.validUntil && c.validUntil.getTime() < agora.getTime()) return 'EXPIRED'
  if (c.maxUses !== null && c.currentUses >= c.maxUses) return 'EXHAUSTED'
  if (c.status === 'EXPIRED' || c.status === 'EXHAUSTED') return 'ACTIVE' // gravado velho: validade/limite foram alargados
  return c.status
}

/** a frase curta da duração, como a lista mostra */
export function rotuloDaDuracao(c: { type: string; duracao: string; duracaoMeses: number | null; freeMonths: number | null }): string {
  if (c.type === 'FREE_MONTHS') return c.freeMonths === 1 ? '1 mês' : `${c.freeMonths ?? '?'} meses`
  if (c.duracao === 'PRIMEIRO_CICLO') return '1º ciclo'
  if (c.duracao === 'MESES') return c.duracaoMeses === 1 ? '1 mês' : `${c.duracaoMeses} meses`
  return 'pra sempre'
}
