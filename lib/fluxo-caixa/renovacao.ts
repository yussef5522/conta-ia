/**
 * ⭐⭐ R67 — RENOVAÇÃO DE LIMITE NÃO É FLUXO (28/11/2026, lei `docs/fluxo-referencia.html`).
 *
 * Quando a Conta Única do Banrisul vira o ciclo, o banco "liquida" a operação velha e "abre" a nova
 * no mesmo dia: 26/11/2026 saiu 604.208,90 ("OPERACAO DE CRED COM GARANTIA") e entrou 608.600,00
 * ("OPERACAO DE CREDITO"). Parecia 1,2 milhão andando — era a MESMA dívida trocando de contrato, e a
 * tela de fluxo mostrou 1,096 mi de entrada num mês de 464 mil de venda.
 *
 * A regra (pino P3 da lei): par CRÉDITO × DÉBITO, MESMA conta, as duas descrições com
 * "OPERACAO DE CRED", mesmo dia ou D+1. O par inteiro fica FORA do entrou/saiu em toda leitura do
 * motor; só a DIFERENÇA (pino P4: 26/11 = +4.391,10) vai pra fila do a-classificar — o dono dá o
 * destino (regra D18: só juro/tarifa da Conta Única é despesa). Nunca se categoriza sozinha.
 *
 * ⛔ O PASSADO NÃO SE REPROCESSA: nenhuma linha é reescrita — o motor passa a LER certo.
 * ⚠️ Crédito "OPERACAO DE CRED COM GARANTIA" SEM débito par (13/11 5.304,09 · 24/11 3.917,15) NÃO é
 * renovação: é dinheiro que entrou, e continua no entrou (pino P10 fecha o milhão com ele dentro).
 */
import type { Prisma, PrismaClient } from '@prisma/client'

type Db = PrismaClient | Prisma.TransactionClient

/** o texto que as duas pontas carregam (OFX do Banrisul: "OPERACAO DE CREDITO" × "OPERACAO DE CRED COM GARANTIA") */
export const MARCA_DA_RENOVACAO = /OPERACAO DE CRED/i
/** o que a consulta pede ao banco (Postgres `contains` é sensível a caixa; o OFX vem em maiúsculas) — o regex acima decide */
const PEDACO_DA_CONSULTA = 'CRED'
const UM_DIA_MS = 86_400_000

export interface LinhaCandidata {
  id: string
  bankAccountId: string | null
  type: string
  amount: number
  date: Date
  description: string
}

export interface ParDeRenovacao {
  creditoId: string
  debitoId: string
  bankAccountId: string
  /** o dia do débito (a liquidação), ISO yyyy-mm-dd */
  dia: string
  entrou: number
  saiu: number
  /** entrou − saiu: a única parte do par que é dinheiro novo (ou juro embutido) — vai pra fila */
  diferenca: number
}

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100
const diaUtc = (d: Date) => d.toISOString().slice(0, 10)
const diasEntre = (a: Date, b: Date) => Math.abs(Date.parse(diaUtc(a)) - Date.parse(diaUtc(b))) / UM_DIA_MS

/** a pergunta do pino P3, sobre um par já escolhido */
export function ehParDeRenovacao(credito: LinhaCandidata, debito: LinhaCandidata): boolean {
  return credito.type === 'CREDIT' && debito.type === 'DEBIT'
    && !!credito.bankAccountId && credito.bankAccountId === debito.bankAccountId
    && MARCA_DA_RENOVACAO.test(credito.description) && MARCA_DA_RENOVACAO.test(debito.description)
    && diasEntre(credito.date, debito.date) <= 1
}

/**
 * Casa os pares 1:1. Entre vários débitos possíveis pra um crédito, fica o de valor mais próximo
 * (a renovação troca a dívida por outra quase igual). Linha usada não casa de novo.
 */
export function acharParesDeRenovacao(linhas: readonly LinhaCandidata[]): ParDeRenovacao[] {
  const creditos = linhas.filter((l) => l.type === 'CREDIT' && MARCA_DA_RENOVACAO.test(l.description))
    .sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount))
  const debitos = linhas.filter((l) => l.type === 'DEBIT' && MARCA_DA_RENOVACAO.test(l.description))
  const usados = new Set<string>()
  const pares: ParDeRenovacao[] = []
  for (const c of creditos) {
    const d = debitos
      .filter((x) => !usados.has(x.id) && ehParDeRenovacao(c, x))
      .sort((a, b) => Math.abs(Math.abs(a.amount) - Math.abs(c.amount)) - Math.abs(Math.abs(b.amount) - Math.abs(c.amount)))[0]
    if (!d) continue
    usados.add(d.id)
    const entrou = r2(Math.abs(c.amount))
    const saiu = r2(Math.abs(d.amount))
    pares.push({ creditoId: c.id, debitoId: d.id, bankAccountId: c.bankAccountId!, dia: diaUtc(d.date), entrou, saiu, diferenca: r2(entrou - saiu) })
  }
  return pares
}

/** os ids das DUAS pontas de cada par — o que o motor tira do entrou/saiu */
export const idsDosPares = (pares: readonly ParDeRenovacao[]): string[] => pares.flatMap((p) => [p.creditoId, p.debitoId])

/**
 * Os pares do período, lidos do banco. A janela abre 1 dia pra cada lado: o par que cruza a virada
 * do mês (liquida dia 30, abre dia 1) se reconhece inteiro e sai inteiro dos DOIS meses.
 */
export async function renovacoesDoPeriodo(
  db: Db,
  companyId: string,
  periodo: { de: Date; ate: Date },
): Promise<ParDeRenovacao[]> {
  if (!companyId) throw new Error('companyId é obrigatório (isolamento multi-tenant)')
  const linhas = await db.transaction.findMany({
    where: {
      bankAccount: { companyId },
      lifecycle: 'EFFECTED',
      type: { in: ['CREDIT', 'DEBIT'] },
      description: { contains: PEDACO_DA_CONSULTA },
      date: { gte: new Date(periodo.de.getTime() - UM_DIA_MS), lte: new Date(periodo.ate.getTime() + UM_DIA_MS) },
    },
    select: { id: true, bankAccountId: true, type: true, amount: true, date: true, description: true },
  })
  return acharParesDeRenovacao(linhas)
}
