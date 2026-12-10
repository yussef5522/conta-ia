/**
 * ⭐⭐⭐ R91 — O MÊS QUE SE REPETE SE LANÇA EM LOTE: A FOLHA (30/11/2026, lei P21).
 *
 * **O caso:** as 22 contas de salário de novembro (17.944,89) foram digitadas UMA A UMA (9 minutos
 * distintos no rastro), e nenhuma ficou ligada ao funcionário — só à categoria.
 * ⭐ Agora: PRÉVIA (repete a do mês anterior OU cola a lista "nome; valor") → o dono confere →
 * LANÇA as N de uma vez, cada uma ligada ao FUNCIONÁRIO (o que não existe nasce, e a prévia diz).
 * ⛔ Nunca duplica: mesmo funcionário + mesmo vencimento já lançado é recusado na prévia.
 * ⛔ A folha antiga não é reprocessada (passado não se reprocessa) — a repetição só LÊ nome e valor.
 */
import { ehMeio, type Meio } from './meio'
import type { PrismaClient } from '@prisma/client'
import type { AuthContext } from '@/lib/auth/rbac'
import { logAudit } from '@/lib/audit'

export class FolhaError extends Error {
  constructor(message: string, public code: string) { super(message); this.name = 'FolhaError' }
}

export interface ItemDaFolha { nome: string; valor: number; employeeId: string | null; novo: boolean; jaLancada: boolean }
export interface PreviaDaFolha { itens: ItemDaFolha[]; total: number; novos: number; repetidas: number; fonte: 'mes-anterior' | 'lista' }

const r2 = (n: number) => Math.round(n * 100) / 100
const limpa = (s: string) => s.replace(/\s+/g, ' ').trim()
const chave = (s: string) => limpa(s).toLowerCase()

/** "nome; valor" ou "nome<TAB>valor" ou "nome 1.234,56" — uma por linha. Valor BR ou ponto. */
export function lerLista(texto: string): Array<{ nome: string; valor: number }> {
  const out: Array<{ nome: string; valor: number }> = []
  for (const bruta of texto.split(/\r?\n/)) {
    const l = bruta.trim()
    if (!l) continue
    const m = l.match(/^(.*?)[;\t,]?\s*(?:R\$\s*)?(-?\d{1,3}(?:\.\d{3})*(?:,\d{1,2})?|-?\d+(?:[.,]\d{1,2})?)\s*$/)
    if (!m || !m[1].trim()) continue
    const num = m[2].includes(',') ? Number(m[2].replace(/\./g, '').replace(',', '.')) : Number(m[2])
    if (!Number.isFinite(num) || num <= 0) continue
    out.push({ nome: limpa(m[1].replace(/[;\t,]+$/, '')), valor: r2(num) })
  }
  return out
}

/** o nome que a conta de salário carrega (a da folha manual de novembro: a descrição É o nome) */
export function nomeDaContaDeSalario(descricao: string): string {
  return limpa(descricao.replace(/^sal[aá]rio\s*[-—:]?\s*/i, '').replace(/\s*[-—]\s*\d{2}\/\d{4}$/, '').replace(/\s*[-—]\s*\d{4}-\d{2}$/, ''))
}

export async function previaDaFolha(
  db: PrismaClient, companyId: string,
  e: { fonte: 'mes-anterior'; categoryId: string; mesAnterior: string; vencimento: Date } | { fonte: 'lista'; texto: string; categoryId: string; vencimento: Date },
): Promise<PreviaDaFolha> {
  let base: Array<{ nome: string; valor: number; employeeId?: string | null }>
  if (e.fonte === 'lista') {
    base = lerLista(e.texto)
  } else {
    const [a, m] = e.mesAnterior.split('-').map(Number)
    const ini = new Date(Date.UTC(a, m - 1, 1)), fim = new Date(Date.UTC(a, m, 1))
    const antigas = await db.transaction.findMany({
      where: { categoryId: e.categoryId, category: { companyId }, type: 'DEBIT', dueDate: { gte: ini, lt: fim }, lifecycle: { in: ['PAYABLE', 'EFFECTED'] } },
      select: { description: true, amount: true, employeeId: true, employee: { select: { nome: true } } },
      orderBy: { description: 'asc' },
    })
    base = antigas.map((t) => ({ nome: t.employee?.nome ?? nomeDaContaDeSalario(t.description), valor: r2(t.amount), employeeId: t.employeeId }))
  }
  if (!base.length) throw new FolhaError(e.fonte === 'lista' ? 'Não li nenhuma linha "nome; valor" na lista.' : 'O mês anterior não tem salário nessa categoria.', 'FOLHA_VAZIA')

  const funcionarios = await db.employee.findMany({ where: { companyId }, select: { id: true, nome: true } })
  const porNome = new Map(funcionarios.map((f) => [chave(f.nome), f.id]))
  const jaLancadas = await db.transaction.findMany({
    where: { employee: { companyId }, dueDate: e.vencimento, type: 'DEBIT', lifecycle: { in: ['PAYABLE', 'EFFECTED'] } },
    select: { employeeId: true },
  })
  const jaSet = new Set(jaLancadas.map((t) => t.employeeId))
  const itens: ItemDaFolha[] = base.map((b) => {
    const id = b.employeeId ?? porNome.get(chave(b.nome)) ?? null
    return { nome: b.nome, valor: b.valor, employeeId: id, novo: !id, jaLancada: !!id && jaSet.has(id) }
  })
  return {
    itens, fonte: e.fonte,
    total: r2(itens.filter((i) => !i.jaLancada).reduce((s, i) => s + i.valor, 0)),
    novos: itens.filter((i) => i.novo).length,
    repetidas: itens.filter((i) => i.jaLancada).length,
  }
}

/** ⭐ R159① — `meio`: UMA pergunta pro lote inteiro (null = sem meio; nunca default) */
export interface LancarFolhaInput { companyId: string; categoryId: string; vencimento: Date; mes: string; itens: Array<{ nome: string; valor: number }>; meio?: Meio | null }

/** ⭐ lança as N de uma vez, cada uma ligada ao funcionário — ÁTOMO: ou todas, ou nenhuma */
export async function lancarFolha(db: PrismaClient, ctx: AuthContext, input: LancarFolhaInput): Promise<{ criadas: number; funcionariosNovos: number; total: number; loteId: string }> {
  const cat = await db.category.findFirst({ where: { id: input.categoryId, companyId: input.companyId }, select: { id: true } })
  if (!cat) throw new FolhaError('Categoria não encontrada nesta empresa.', 'CATEGORIA')
  const itens = input.itens.map((i) => ({ nome: limpa(i.nome), valor: r2(i.valor) })).filter((i) => i.nome && i.valor > 0)
  if (!itens.length) throw new FolhaError('A folha está vazia.', 'FOLHA_VAZIA')
  const nomes = new Set<string>()
  for (const i of itens) {
    if (nomes.has(chave(i.nome))) throw new FolhaError(`«${i.nome}» aparece duas vezes na folha.`, 'NOME_REPETIDO')
    nomes.add(chave(i.nome))
  }
  const loteId = `folha-${input.mes}-${Date.now().toString(36)}`
  return db.$transaction(async (trx) => {
    const existentes = await trx.employee.findMany({ where: { companyId: input.companyId }, select: { id: true, nome: true } })
    const porNome = new Map(existentes.map((f) => [chave(f.nome), f.id]))
    let novos = 0
    const criadas: string[] = []
    for (const i of itens) {
      let employeeId = porNome.get(chave(i.nome))
      if (!employeeId) {
        employeeId = (await trx.employee.create({ data: { companyId: input.companyId, nome: i.nome }, select: { id: true } })).id
        porNome.set(chave(i.nome), employeeId); novos++
      }
      const dup = await trx.transaction.findFirst({ where: { employeeId, dueDate: input.vencimento, type: 'DEBIT', lifecycle: { in: ['PAYABLE', 'EFFECTED'] } }, select: { id: true } })
      if (dup) throw new FolhaError(`O salário de «${i.nome}» com esse vencimento já está lançado.`, 'JA_LANCADA')
      const t = await trx.transaction.create({
        data: {
          type: 'DEBIT', amount: i.valor, description: `${i.nome} — salário ${input.mes.slice(5, 7)}/${input.mes.slice(0, 4)}`,
          date: input.vencimento, dueDate: input.vencimento, competenceDate: input.vencimento,
          lifecycle: 'PAYABLE', status: 'PENDING', origin: 'MANUAL',
          categoryId: input.categoryId, employeeId,
          meioPlanejado: ehMeio(input.meio) ? input.meio : null,
          notes: `folha em lote ${input.mes}`,
        },
        select: { id: true },
      })
      criadas.push(t.id)
      await logAudit(ctx, { action: 'CREATE', entityType: 'Transaction', entityId: t.id, metadata: { gesto: 'FOLHA_EM_LOTE', loteId, mes: input.mes, valor: i.valor, meio: ehMeio(input.meio) ? input.meio : null } }, trx)
    }
    return { criadas: criadas.length, funcionariosNovos: novos, total: r2(itens.reduce((s, i) => s + i.valor, 0)), loteId }
  })
}

/**
 * ⭐ R155③ — a FOLHA EM LOTE vira porta com NÚMERO ("dez · 0 folhas · nov · 0"), não promessa.
 * Uma "folha" = um LOTE lançado (o `loteId` do rastro `FOLHA_EM_LOTE`), contado pelo mês de competência.
 */
export async function usosDaFolha(db: PrismaClient, companyId: string, meses: string[]): Promise<Array<{ mes: string; folhas: number; contas: number }>> {
  const rastros = await db.auditLog.findMany({
    where: { companyId, entityType: 'Transaction', action: 'CREATE', metadata: { contains: '"FOLHA_EM_LOTE"' } },
    select: { metadata: true },
  })
  const porMes = new Map<string, { lotes: Set<string>; contas: number }>()
  for (const r of rastros) {
    try {
      const m = JSON.parse(r.metadata ?? '{}') as { gesto?: string; loteId?: string; mes?: string }
      if (m.gesto !== 'FOLHA_EM_LOTE' || !m.mes) continue
      const x = porMes.get(m.mes) ?? { lotes: new Set<string>(), contas: 0 }
      if (m.loteId) x.lotes.add(m.loteId)
      x.contas++
      porMes.set(m.mes, x)
    } catch { /* rastro torto não conta */ }
  }
  return meses.map((mes) => ({ mes, folhas: porMes.get(mes)?.lotes.size ?? 0, contas: porMes.get(mes)?.contas ?? 0 }))
}
