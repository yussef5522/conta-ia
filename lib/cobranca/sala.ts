// ⭐ SALA 5 — COBRANÇA, a leitura (Sprint Admin 3, 07/12/2026; lei R106 · R109). Números do banco, cada um com régua.
import type { PrismaClient } from '@prisma/client'
import { diaBR, venceuHaDias } from './regua'

const num = (d: { toString(): string }) => Math.round(Number(d.toString()) * 100) / 100

export interface EventoNaSala { tipo: string; marco: string; origem: string; em: Date; detalhe: Record<string, unknown> | null }
export interface FaturaNaSala {
  id: string; companyId: string; empresa: string; planId: string; ciclo: string
  periodoInicio: Date; periodoFim: Date; vencimento: Date; diasDesdeVencimento: number
  precoBase: number; desconto: number; descontoDescricao: string | null; valor: number
  forma: string; status: string; tentativas: number; proximaTentativaEm: Date | null
  pagaEm: Date | null; pagaOrigem: string | null; pagaPor: string | null; suspendeuEm: Date | null
  gatewayPaymentId: string | null; eventos: EventoNaSala[]
}
export interface SalaDaCobranca {
  porStatus: Record<string, number>
  emAberto: { quantas: number; valor: number }
  faturas: FaturaNaSala[]
  suspensasPelaRegua: number
}

const DETALHE_SEGURO = /token|senha|secret|chave/i

export async function lerSalaDaCobranca(db: PrismaClient, agora: Date, filtro: { companyId?: string | null; limite?: number } = {}): Promise<SalaDaCobranca> {
  const where = filtro.companyId ? { companyId: filtro.companyId } : {}
  const [grupos, faturas, suspensas] = await Promise.all([
    db.faturaPlataforma.groupBy({ by: ['status'], where, _count: { _all: true } }),
    db.faturaPlataforma.findMany({ where, orderBy: [{ vencimento: 'desc' }, { createdAt: 'desc' }], take: filtro.limite ?? 200, include: { eventos: { orderBy: { em: 'asc' } } } }),
    db.company.count({ where: { suspensaPor: 'sistema:cobranca' } }),
  ])
  const nomes = new Map((await db.company.findMany({ where: { id: { in: [...new Set(faturas.map((f) => f.companyId))] } }, select: { id: true, name: true } })).map((c) => [c.id, c.name]))
  const hoje = diaBR(agora)
  const lista: FaturaNaSala[] = faturas.map((f) => ({
    id: f.id, companyId: f.companyId, empresa: nomes.get(f.companyId) ?? '(empresa excluída)', planId: f.planId, ciclo: f.ciclo,
    periodoInicio: f.periodoInicio, periodoFim: f.periodoFim, vencimento: f.vencimento, diasDesdeVencimento: venceuHaDias(diaBR(f.vencimento), hoje),
    precoBase: num(f.precoBase), desconto: num(f.desconto), descontoDescricao: f.descontoDescricao, valor: num(f.valor),
    forma: f.formaDeCobranca, status: f.status, tentativas: f.tentativas, proximaTentativaEm: f.proximaTentativaEm,
    pagaEm: f.pagaEm, pagaOrigem: f.pagaOrigem, pagaPor: f.pagaPor, suspendeuEm: f.suspendeuEm, gatewayPaymentId: f.gatewayPaymentId,
    eventos: f.eventos.map((e) => {
      let d: Record<string, unknown> | null = null
      try { d = e.detalhe ? JSON.parse(e.detalhe) : null } catch { d = null }
      if (d) for (const k of Object.keys(d)) if (DETALHE_SEGURO.test(k)) delete d[k]
      return { tipo: e.tipo, marco: e.marco, origem: e.origem, em: e.em, detalhe: d }
    }),
  }))
  const porStatus: Record<string, number> = {}
  for (const g of grupos) porStatus[g.status] = g._count._all
  const abertas = lista.filter((f) => ['EMITIDA', 'FALHOU', 'VENCIDA'].includes(f.status))
  return {
    porStatus,
    emAberto: { quantas: abertas.length, valor: Math.round(abertas.reduce((s, f) => s + f.valor, 0) * 100) / 100 },
    faturas: lista,
    suspensasPelaRegua: suspensas,
  }
}
