/**
 * ⭐ R69 — AS PRÓXIMAS SEMANAS SÃO REGISTRO (28/11/2026, lei `docs/fluxo-referencia.html`).
 *
 * Compromissos de hoje a hoje+30 = contas a pagar + parcelas de empréstimo + faturas FECHADAS —
 * tudo o que JÁ está registrado, nunca previsão inventada (lição R5/R6). Cada fonte vem da MESMA
 * porta da tela dona dela (um número só no app):
 *   · contas a pagar → o escopo da tela Contas a pagar (`buildPayableListWhere` + `whereDoStatus`);
 *   · parcelas e faturas → `lerCompromissos` (o mesmo que Custos Fixos e a Mesa leem).
 * ⛔ Vencidas antigas aparecem À PARTE, nunca somadas numa semana (pino P12). Parcela pós-fixada
 * sem juro conhecido leva "~" (S22).
 */
import type { PrismaClient } from '@prisma/client'
import { prisma as prismaPadrao } from '@/lib/db'
import { buildPayableListWhere, listPayableSchema } from '@/lib/contas-pagar/list-filters'
import { whereDoStatus } from '@/lib/contas-pagar/escopo'
import { lerCompromissos } from '@/lib/custos-fixos/compromissos'
import { janelasDasSemanas, r2, type SemanaRegistrada, type VencidasAParte } from './regua-da-tela'

const ABERTA_NA_JANELA = new Set(['A_VENCER', 'VENCE_HOJE', 'PARCIAL'])
const FATURA_FECHADA = new Set(['FECHADA', 'PARCIAL'])

export async function lerSemanas(
  companyId: string,
  hoje: string,
  agora: Date = new Date(),
  db: PrismaClient = prismaPadrao,
): Promise<{ semanas: SemanaRegistrada[]; vencidas: VencidasAParte; aApurar: number }> {
  const janelas = janelasDasSemanas(hoje)
  const fim = janelas[janelas.length - 1].ate
  const semanas: SemanaRegistrada[] = janelas.map((j) => ({ ...j, contas: 0, nContas: 0, parcelas: 0, nParcelas: 0, faturas: 0, nFaturas: 0, estimado: false }))
  const vencidas: VencidasAParte = { total: 0, contas: 0, parcelas: 0, faturas: 0, n: 0 }
  const semanaDe = (dia: string) => semanas.find((s) => dia >= s.de && dia <= s.ate)

  // ── contas a pagar: o MESMO escopo da tela Contas a pagar ──
  const input = listPayableSchema.parse({ empresaId: companyId })
  const base = buildPayableListWhere({ ...input, status: undefined, vencidasOnly: false, q: undefined, faixa: undefined } as typeof input, agora)
  const [abertas, atrasadas] = await Promise.all([
    db.transaction.findMany({
      where: { AND: [base, { OR: [whereDoStatus('A_PAGAR', agora), whereDoStatus('VENCE_HOJE', agora)] }, { dueDate: { gte: new Date(`${hoje}T00:00:00.000Z`), lte: new Date(`${fim}T23:59:59.999Z`) } }] } as never,
      select: { amount: true, dueDate: true },
    }),
    db.transaction.aggregate({ where: { AND: [base, whereDoStatus('VENCIDA', agora)] } as never, _sum: { amount: true }, _count: { _all: true } }),
  ])
  for (const t of abertas) {
    const s = t.dueDate && semanaDe(t.dueDate.toISOString().slice(0, 10))
    if (!s) continue
    s.contas = r2(s.contas + Math.abs(t.amount)); s.nContas++
  }
  vencidas.contas = r2(Math.abs(atrasadas._sum.amount ?? 0))
  vencidas.n += atrasadas._count._all

  // ── parcelas e faturas: a porta dos compromissos (cada mês que a janela toca) ──
  const meses = [...new Set([hoje.slice(0, 7), fim.slice(0, 7)])]
  let aApurar = 0
  for (const mes of meses) {
    const c = await lerCompromissos(companyId, mes, agora, db)
    for (const p of c.parcelas) {
      if (p.estado === 'ATRASADA' && p.valor != null) { vencidas.parcelas = r2(vencidas.parcelas + p.valor); vencidas.n++; continue }
      if (!ABERTA_NA_JANELA.has(p.estado)) continue
      const s = semanaDe(p.vencimento)
      if (!s) continue
      if (p.valor == null) { aApurar++; continue }
      s.parcelas = r2(s.parcelas + p.valor); s.nParcelas++
      if (p.valorEhPrevisto) s.estimado = true
    }
    for (const f of c.faturas) {
      if (f.net == null || !f.vencimento) continue
      const devido = r2(f.net - (f.pago?.valor ?? 0))
      if (devido <= 0) continue
      if (f.estado === 'VENCIDA') { vencidas.faturas = r2(vencidas.faturas + devido); vencidas.n++; continue }
      if (!FATURA_FECHADA.has(f.estado)) continue
      const s = semanaDe(f.vencimento)
      if (!s) continue
      s.faturas = r2(s.faturas + devido); s.nFaturas++
    }
  }
  vencidas.total = r2(vencidas.contas + vencidas.parcelas + vencidas.faturas)
  return { semanas, vencidas, aApurar }
}
