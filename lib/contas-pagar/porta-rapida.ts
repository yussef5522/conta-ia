/**
 * ⭐⭐⭐ R161 — A PORTA RÁPIDA (11/12/2026, lei `docs/criar-referencia-v1-2.html`).
 *
 * A avulsa cria UMA conta, ou N de uma vez, SEM motor novo:
 *   · ÚNICA      — a conta de sempre;
 *   · RATEIO ⑬   — N CONTAS IRMÃS (uma transaction comum por linha de categoria), agrupadas por `grupoDaNota`.
 *                  A DRE não muda nem uma linha: cada irmã já é uma transaction comum, na categoria dela.
 *                  ⛔ Σ das linhas ≡ valor da nota AO CENTAVO, senão recusa;
 *   · PARCELADA ⑤ — N contas com o `installmentGroupId` que o schema já tem (o valor da nota é dividido ao
 *                  centavo; o resto do centavo vai na 1ª parcela), vencimentos mês a mês;
 *   · REPETE ⑤   — cria a série (`RecurringSchedule`) e a 1ª conta é desta série; as próximas saem do
 *                  GENERATOR EXISTENTE (`generateRecurringTransactions`), que deduplica por (série, vencimento).
 *   · JÁ PAGUEI ③ — combina com única/rateio/repete: cada conta nasce e é paga pela porta única do pagar.
 *
 * ⛔ Toda conta nasce por `criarContaEm` (a regra por fornecedor, o meio, a trava, a auditoria) — o guard de
 * porta única (`regra-do-fornecedor-porta-unica`) continua valendo sem nenhum criador novo.
 */
import { randomUUID } from 'node:crypto'
import type { PrismaClient } from '@prisma/client'
import type { AuthContext } from '@/lib/auth/rbac'
import { logAudit } from '@/lib/audit'
import { criarContaEm, ContaCreateError } from '@/lib/contas-ap-ar/create'
import { recomputeVendasSeVenda } from '@/lib/vendas/recompute-hook'
import { generateRecurringTransactions } from '@/lib/recurrence/generator'
import { GERA_PROXIMAS } from './recorrencia'
import { categoriaPelaRegra } from './regra-do-fornecedor'
import { fraseDaCategoriaObrigatoria } from './categoria-na-origem'

export class PortaError extends Error {
  constructor(message: string, public code: string, public campo?: string, public status = 422) { super(message); this.name = 'PortaError' }
}

export interface LinhaDoRateio { categoryId: string; descricao?: string | null; valor: number }
export type ModoDaPorta =
  | { tipo: 'unica' }
  | { tipo: 'rateio'; linhas: LinhaDoRateio[] }
  | { tipo: 'parcelada'; n: number }
  | { tipo: 'repete' }

export interface PortaInput {
  companyId: string
  description: string
  amount: number
  dueDate: Date
  supplierId?: string | null
  categoryId?: string | null
  meioPlanejado?: string | null
  contaPrevistaId?: string | null
  notes?: string | null
  numeroNota?: string | null
  jaPaguei?: { paymentDate: Date; bankAccountId: string } | null
  modo?: ModoDaPorta
}

export interface PortaResultado {
  criadas: Array<{ id: string; description: string; amount: number; dueDate: string | null; lifecycle: string; status: string }>
  pagas: number
  grupoDaNota: string | null
  installmentGroupId: string | null
  scheduleId: string | null
  geradasPelaSerie: number
}

export { centavos, rateioFecha, dividirEmParcelas, somarMeses } from './porta-rapida-puro'
import { centavos, rateioFecha, dividirEmParcelas, somarMeses } from './porta-rapida-puro'

export async function criarPelaPorta(db: PrismaClient, ctx: AuthContext, input: PortaInput): Promise<PortaResultado> {
  const modo: ModoDaPorta = input.modo ?? { tipo: 'unica' }
  if (!(input.amount > 0)) throw new PortaError('Valor deve ser positivo', 'VALOR', 'amount')

  // ── as travas do modo (antes de qualquer escrita)
  if (modo.tipo === 'rateio') {
    if (modo.linhas.length < 2) throw new PortaError('O rateio precisa de 2 linhas ou mais.', 'RATEIO', 'linhas')
    if (modo.linhas.some((l) => !l.categoryId)) throw new PortaError('Cada linha do rateio precisa de categoria.', 'RATEIO', 'linhas')
    if (modo.linhas.some((l) => !(l.valor > 0))) throw new PortaError('Cada linha do rateio precisa de valor.', 'RATEIO', 'linhas')
    if (!rateioFecha(input.amount, modo.linhas)) {
      const soma = modo.linhas.reduce((s, l) => s + centavos(l.valor), 0) / 100
      throw new PortaError(`A soma das linhas (${soma.toFixed(2)}) não fecha com o valor da nota (${input.amount.toFixed(2)}).`, 'RATEIO_NAO_FECHA', 'linhas')
    }
  }
  if (modo.tipo === 'parcelada') {
    if (!Number.isInteger(modo.n) || modo.n < 2 || modo.n > 48) throw new PortaError('Parcelas: de 2 a 48.', 'PARCELAS', 'parcelas')
    if (input.jaPaguei) throw new PortaError('Parcelada não nasce paga — pague cada parcela na mesa.', 'PARCELADA_PAGA', 'jaPaguei')
    if (centavos(input.amount) < modo.n) throw new PortaError('Valor pequeno demais para tantas parcelas.', 'PARCELAS', 'parcelas')
  }
  if (modo.tipo === 'repete' && input.supplierId) {
    const ja = await db.recurringSchedule.findFirst({ where: { companyId: input.companyId, supplierId: input.supplierId, active: true }, select: { id: true } })
    if (ja) throw new PortaError('Este fornecedor já tem repetição ligada.', 'JA_LIGADA', 'repete')
  }

  const base = {
    companyId: input.companyId,
    lifecycle: 'PAYABLE' as const,
    supplierId: input.supplierId ?? null,
    meioPlanejado: input.meioPlanejado ?? null,
    contaPrevistaId: input.contaPrevistaId ?? null,
    notes: input.notes ?? null,
    numeroNota: input.numeroNota ?? null,
    ...(input.jaPaguei ? { paymentDate: input.jaPaguei.paymentDate, bankAccountId: input.jaPaguei.bankAccountId } : {}),
  }

  const grupoDaNota = modo.tipo === 'rateio' ? `nota_${randomUUID()}` : null
  const installmentGroupId = modo.tipo === 'parcelada' ? `parc_${randomUUID()}` : null

  const { criadas, scheduleId } = await db.$transaction(async (trx) => {
    let scheduleId: string | null = null
    const feitas: Awaited<ReturnType<typeof criarContaEm>>[] = []
    try {
      if (modo.tipo === 'rateio') {
        for (const l of modo.linhas) {
          const d = (l.descricao ?? '').trim()
          feitas.push(await criarContaEm(trx, {
            ...base, description: d ? `${input.description} — ${d}` : input.description, amount: l.valor,
            dueDate: input.dueDate, categoryId: l.categoryId, grupoDaNota,
          }, ctx))
        }
      } else if (modo.tipo === 'parcelada') {
        const valores = dividirEmParcelas(input.amount, modo.n)
        for (let i = 0; i < modo.n; i++) {
          feitas.push(await criarContaEm(trx, {
            ...base, description: `${input.description} (${i + 1}/${modo.n})`, amount: valores[i],
            dueDate: somarMeses(input.dueDate, i), categoryId: input.categoryId ?? null,
            installmentNumber: i + 1, installmentTotal: modo.n, installmentGroupId,
          }, ctx))
        }
      } else {
        if (modo.tipo === 'repete') {
          // ⭐ R177 — a SÉRIE guarda a categoria RESOLVIDA (declarada ou regra): as próximas herdam a da mãe
          const categoriaDaSerie = (await categoriaPelaRegra(trx, input.supplierId ?? null, input.categoryId ?? null)).categoryId
          if (!categoriaDaSerie) throw new PortaError(fraseDaCategoriaObrigatoria(input.description), 'CONTA', 'categoryId', 400)
          const s = await trx.recurringSchedule.create({
            data: {
              companyId: input.companyId, description: input.description, type: 'PAYABLE', amount: input.amount,
              frequency: 'MONTHLY', dayOfMonth: input.dueDate.getUTCDate(), startDate: input.dueDate, active: true,
              supplierId: input.supplierId ?? null, categoryId: categoriaDaSerie, createdById: ctx.user.id,
              notes: input.notes ?? null,
            },
            select: { id: true },
          })
          scheduleId = s.id
          await logAudit(ctx, { action: 'CREATE', entityType: 'RecurringSchedule', entityId: s.id, metadata: { gesto: 'LIGAR_RECORRENCIA_NA_PORTA', supplierId: input.supplierId ?? null, valor: input.amount, dia: input.dueDate.getUTCDate() } }, trx)
        }
        feitas.push(await criarContaEm(trx, {
          ...base, description: input.description, amount: input.amount, dueDate: input.dueDate,
          categoryId: input.categoryId ?? null, recurringScheduleId: scheduleId,
        }, ctx))
      }
    } catch (e) {
      if (e instanceof ContaCreateError) throw new PortaError(e.reason, 'CONTA', e.campo, e.status)
      throw e
    }
    return { criadas: feitas, scheduleId }
  }, { timeout: 30_000 })

  // ⭐ a série: as PRÓXIMAS saem do generator existente (a 1ª já é esta; o generator a pula por (série, vencimento))
  let geradasPelaSerie = 0
  if (scheduleId) {
    const fim = somarMeses(input.dueDate, GERA_PROXIMAS)
    const janela = Math.ceil((fim.getTime() - input.dueDate.getTime()) / 86_400_000)
    const r = await generateRecurringTransactions({ referenceDate: input.dueDate, windowDays: janela, companyId: input.companyId, scheduleId })
    geradasPelaSerie = r.generated
  }

  await recomputeVendasSeVenda(db, input.companyId, criadas.map((c) => c.categoryId), 'createContaPendente')

  return {
    criadas: criadas.map((c) => ({ id: c.id, description: c.description, amount: c.amount, dueDate: c.dueDate?.toISOString() ?? null, lifecycle: c.lifecycle, status: c.status })),
    pagas: criadas.filter((c) => c.lifecycle === 'EFFECTED').length,
    grupoDaNota, installmentGroupId, scheduleId, geradasPelaSerie,
  }
}
