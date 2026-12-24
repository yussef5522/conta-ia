// ⭐⭐ R235 ③ — A CAMINHO É ESTADO PRÓPRIO (lei docs/recebimentos-referencia-v4.html · v4 parte 2, 24/12/2026).
//
// A REGRA EXATA (as três, juntas):
//   ① a nota chegou SÓ NO RESUMO          — `temXmlCompleto = false` (o resNFe; o procNFe ainda não veio);
//   ② a Ciência foi ACEITA pela SEFAZ     — há evento 210210 (Ciência) ou 210200 (Confirmação, que é mais forte) com
//                                            `status = 'ENVIADO'` nesta chave. É a MESMA régua do robô
//                                            (`garantir-ciencia.ts`: "manifestada" = evento ENVIADO), que é quem decide
//                                            não mandar outra: o 573 (duplicidade) fica gravado ENVIADO e conta;
//   ③ nenhum item ainda                   — 0 linhas em `stock_nfe_item`.
// O resumo SEM Ciência aceita (nenhum evento, ou só PENDENTE/ERRO) NÃO está a caminho: segue em ITEM NOVO, como hoje
// ("sem itens no XML") — é a nota que o robô ainda vai manifestar. A rejeitada 650/651 sai da fila pela régua do
// "não se recebe" (R238), antes de chegar aqui.
// Só LÊ.
import type { PrismaClient, Prisma } from '@prisma/client'
import { TP_EVENTO } from '../sefaz/evento'

type Db = PrismaClient | Prisma.TransactionClient

export const EVENTOS_QUE_LIBERAM = [TP_EVENTO.CIENCIA, TP_EVENTO.CONFIRMACAO] as const

/** a decisão pura (testável sem banco) */
export function estaACaminho(n: { temXmlCompleto: boolean; nItens: number; cienciaAceita: boolean }): boolean {
  return !n.temXmlCompleto && n.nItens === 0 && n.cienciaAceita
}

/** as chaves (entre as dadas) com Ciência/Confirmação aceita — 1 consulta */
export async function chavesComCienciaAceita(db: Db, companyId: string, chaves: readonly string[]): Promise<Set<string>> {
  if (!chaves.length) return new Set()
  const ev = await db.stockSefazEvent.findMany({
    where: { companyId, chave: { in: [...chaves] }, status: 'ENVIADO', tpEvento: { in: [...EVENTOS_QUE_LIBERAM] } },
    select: { chave: true },
  })
  return new Set(ev.map((e) => e.chave))
}
