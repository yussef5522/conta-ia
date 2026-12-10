/**
 * ⭐⭐ R154② — POR FORNECEDOR · MÊS (09/12/2026, lei `docs/cap-referencia-v1-3.html`): o "vendor balance" dos
 * líderes — top 8 do mês por total, com PAGO × A PAGAR lado a lado.
 *
 * "Do mês" = PAGAS no mês (a régua do card PAGAS: `whereDoStatus('PAGA', mes)` sobre a base relaxada) ∪
 * ABERTAS com vencimento no mês (a régua dos cards). ⛔ pago + a pagar = total, AO CENTAVO, em cada linha.
 *
 * Quem é o "fornecedor": o cadastro (supplier), senão o funcionário, senão a DESCRIÇÃO — e aí ele é
 * `semDono` (o "fgts" de 10.156,55: dinheiro grande sem dono ganha "dar nome ⚠" na tela).
 */
import type { PrismaClient, Prisma } from '@prisma/client'
import { buildPayableListWhere, listPayableSchema, baseDosKpisDePagas } from './list-filters'
import { whereDoStatus } from './escopo'
import { janelaDoMes } from '@/lib/periodo/mes-corrente'

export const TOP_FORNECEDORES = 8

export interface LinhaDoFornecedor {
  chave: string
  nome: string
  /** o texto que a busca da mesa recebe no clique */
  busca: string
  semDono: boolean
  n: number
  pago: number
  aPagar: number
  total: number
}

interface Fonte {
  amount: number
  paymentDate: Date | null
  description: string
  supplierId: string | null
  employeeId: string | null
  supplier: { razaoSocial: string; nomeFantasia: string | null } | null
  employee: { nome: string } | null
}

const r2 = (n: number) => Math.round(n * 100) / 100

/** pura: agrupa e ordena (o teste roda aqui) */
export function montarPorFornecedor(linhas: readonly Fonte[], top = TOP_FORNECEDORES): LinhaDoFornecedor[] {
  const m = new Map<string, LinhaDoFornecedor>()
  for (const l of linhas) {
    const desc = l.description.trim()
    /**
     * ⛔ A CHAVE é a RAZÃO SOCIAL (normalizada), não o id do cadastro: medido em prod (10/12) a DOCEOLI tem DOIS
     * cadastros com o mesmo nome — por id, a parcela de 4.545,97 caía no outro e o fornecedor aparecia partido
     * (10.773,12 em vez de 15.319,09, o número do dossiê). Pro dono, mesmo nome é o mesmo fornecedor.
     */
    const razao = l.supplier?.razaoSocial?.trim().replace(/\s+/g, ' ').toLowerCase()
    const chave = razao ? `s:${razao}` : l.employeeId ? `e:${l.employeeId}` : `d:${desc.toLowerCase()}`
    const nome = l.supplier?.razaoSocial?.trim() || l.employee?.nome?.trim() || desc
    const x = m.get(chave) ?? { chave, nome, busca: l.supplier?.razaoSocial?.trim() || l.employee?.nome?.trim() || desc, semDono: !l.supplierId && !l.employeeId, n: 0, pago: 0, aPagar: 0, total: 0 }
    x.n++
    if (l.paymentDate) x.pago += l.amount; else x.aPagar += l.amount
    m.set(chave, x)
  }
  const out = [...m.values()].map((x) => ({ ...x, pago: r2(x.pago), aPagar: r2(x.aPagar), total: r2(x.pago + x.aPagar) }))
  return out.sort((a, b) => b.total - a.total || a.nome.localeCompare(b.nome, 'pt-BR')).slice(0, top)
}

export async function lerPorFornecedor(db: PrismaClient, empresaId: string, mes: string, now: Date = new Date()): Promise<LinhaDoFornecedor[]> {
  const input = listPayableSchema.parse({ empresaId })
  const { de, ate } = janelaDoMes(mes)
  const pagas: Prisma.TransactionWhereInput = { AND: [baseDosKpisDePagas(input, now) as Prisma.TransactionWhereInput, whereDoStatus('PAGA', now, mes) as Prisma.TransactionWhereInput] }
  const abertas: Prisma.TransactionWhereInput = {
    AND: [buildPayableListWhere(input, now) as Prisma.TransactionWhereInput, { status: 'PENDING', paymentDate: null, dueDate: { gte: de, lt: ate } }],
  }
  const select = { amount: true, paymentDate: true, description: true, supplierId: true, employeeId: true, supplier: { select: { razaoSocial: true, nomeFantasia: true } }, employee: { select: { nome: true } } } as const
  const [p, a] = await Promise.all([db.transaction.findMany({ where: pagas, select }), db.transaction.findMany({ where: abertas, select })])
  return montarPorFornecedor([...p, ...a])
}
