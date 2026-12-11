/**
 * ⭐ R161 — as LEITURAS da porta rápida (só leem; nada grava):
 *   ① `fornecedoresAtivos` — o combobox COM BUSCA nos ativos (todos, sem paginar: a Caçula tem 88);
 *   ② `doCostume`          — os favorecidos MAIS FREQUENTES da história real (1 clique preenche como SUGESTÃO);
 *   ⑭ `parecidasNaMesa`    — mesmo fornecedor + mesmo valor EM ABERTO (avisa; NUNCA bloqueia).
 *
 * LGPD (PF só iniciais): pessoa física é decidida por CAMPO DECLARADO, nunca por palpite sobre o texto —
 * o nome casa com um funcionário cadastrado, OU a categoria que o dono deu às contas dele é de pessoal /
 * distribuição de lucros (`dreGroup`); fornecedor com CNPJ de 14 dígitos é sempre PJ.
 */
import type { Prisma, PrismaClient } from '@prisma/client'

type Db = PrismaClient | Prisma.TransactionClient

const DA_EMPRESA = (companyId: string): Prisma.TransactionWhereInput => ({
  OR: [{ supplier: { companyId } }, { employee: { companyId } }, { category: { companyId } }, { bankAccount: { companyId } }],
})

export const chaveDoNome = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()

/** "jessica abreu" → "J. A." */
export function iniciais(nome: string): string {
  return nome.trim().split(/\s+/).filter(Boolean).slice(0, 3).map((p) => `${p[0]!.toUpperCase()}.`).join(' ')
}

const GRUPOS_DE_PESSOA = new Set(['DESPESAS_PESSOAL', 'DISTRIBUICAO_LUCROS'])

// ─────────────────────────── ① fornecedores ───────────────────────────
export interface OpcaoDeFornecedor { id: string; nome: string; razaoSocial: string; cnpj: string | null }
export async function fornecedoresAtivos(db: Db, companyId: string): Promise<{ itens: OpcaoDeFornecedor[]; total: number }> {
  const rs = await db.supplier.findMany({
    where: { companyId, isActive: true },
    select: { id: true, razaoSocial: true, nomeFantasia: true, cnpj: true },
    orderBy: [{ razaoSocial: 'asc' }],
  })
  return { itens: rs.map((s) => ({ id: s.id, nome: s.nomeFantasia ?? s.razaoSocial, razaoSocial: s.razaoSocial, cnpj: s.cnpj })), total: rs.length }
}

// ─────────────────────────── ② do costume ───────────────────────────
export interface AtalhoDoCostume {
  chave: string
  tipo: 'favorecido' | 'categoria'
  rotulo: string
  pf: boolean
  vezes: number
  /** o que o clique preenche — como SUGESTÃO marcada; nada grava */
  preenche: { supplierId: string | null; description: string | null; categoryId: string | null; meio: string | null }
}

export const JANELA_DO_COSTUME_DIAS = 183
export const ATALHOS_DE_FAVORECIDO = 6

export async function doCostume(db: Db, companyId: string, agora: Date = new Date()): Promise<AtalhoDoCostume[]> {
  const desde = new Date(agora.getTime() - JANELA_DO_COSTUME_DIAS * 86_400_000)
  const [linhas, funcionarios] = await Promise.all([
    db.transaction.findMany({
      where: { AND: [DA_EMPRESA(companyId)], type: 'DEBIT', dueDate: { not: null }, origin: 'MANUAL', createdAt: { gte: desde } },
      select: {
        description: true, supplierId: true, categoryId: true, meioPlanejado: true, createdAt: true,
        supplier: { select: { razaoSocial: true, nomeFantasia: true, cnpj: true } },
        category: { select: { dreGroup: true } },
      },
      orderBy: { createdAt: 'desc' },
    }),
    db.employee.findMany({ where: { companyId }, select: { nome: true } }),
  ])
  const nomesDeFuncionario = new Set<string>()
  for (const f of funcionarios) { const k = chaveDoNome(f.nome); nomesDeFuncionario.add(k); nomesDeFuncionario.add(k.split(' ')[0]!) }

  type Acc = { chave: string; rotulo: string; supplierId: string | null; description: string | null; cnpj: string | null; vezes: number; cats: Map<string, number>; meios: Map<string, number>; grupos: Map<string, number> }
  const por = new Map<string, Acc>()
  for (const l of linhas) {
    const desc = l.description.trim()
    const chave = l.supplierId ? `s:${l.supplierId}` : `d:${chaveDoNome(desc)}`
    if (chave === 'd:') continue
    let a = por.get(chave)
    if (!a) {
      a = {
        chave, rotulo: l.supplier ? (l.supplier.nomeFantasia ?? l.supplier.razaoSocial) : desc,
        supplierId: l.supplierId, description: l.supplierId ? null : desc, cnpj: l.supplier?.cnpj ?? null,
        vezes: 0, cats: new Map(), meios: new Map(), grupos: new Map(),
      }
      por.set(chave, a)
    }
    a.vezes++
    if (l.categoryId) a.cats.set(l.categoryId, (a.cats.get(l.categoryId) ?? 0) + 1)
    if (l.meioPlanejado) a.meios.set(l.meioPlanejado, (a.meios.get(l.meioPlanejado) ?? 0) + 1)
    if (l.category?.dreGroup) a.grupos.set(l.category.dreGroup, (a.grupos.get(l.category.dreGroup) ?? 0) + 1)
  }
  const topo = <K>(m: Map<K, number>): K | null => [...m.entries()].sort((x, y) => y[1] - x[1])[0]?.[0] ?? null

  const favorecidos: AtalhoDoCostume[] = [...por.values()]
    .sort((x, y) => y.vezes - x.vezes || x.rotulo.localeCompare(y.rotulo))
    .slice(0, ATALHOS_DE_FAVORECIDO)
    .map((a) => {
      const ehPJ = (a.cnpj ?? '').replace(/\D/g, '').length === 14
      const grupo = topo(a.grupos)
      const pf = !ehPJ && (nomesDeFuncionario.has(chaveDoNome(a.rotulo)) || (grupo != null && GRUPOS_DE_PESSOA.has(grupo)))
      return {
        chave: a.chave, tipo: 'favorecido' as const, rotulo: pf ? iniciais(a.rotulo) : a.rotulo, pf, vezes: a.vezes,
        preenche: { supplierId: a.supplierId, description: a.description ?? a.rotulo, categoryId: topo(a.cats), meio: topo(a.meios) },
      }
    })

  // ⭐ o atalho de CATEGORIA (o "salários · N na vida" da lei): a categoria mais usada nas contas lançadas à mão
  const cats = await db.transaction.groupBy({
    by: ['categoryId'],
    where: { AND: [DA_EMPRESA(companyId)], type: 'DEBIT', dueDate: { not: null }, origin: 'MANUAL', categoryId: { not: null } },
    _count: { _all: true },
    orderBy: { _count: { categoryId: 'desc' } },
    take: 1,
  })
  const top = cats[0]
  if (top?.categoryId) {
    const c = await db.category.findFirst({ where: { id: top.categoryId, companyId }, select: { id: true, name: true } })
    if (c) favorecidos.push({
      chave: `c:${c.id}`, tipo: 'categoria', rotulo: c.name.toLowerCase(), pf: false, vezes: top._count._all,
      preenche: { supplierId: null, description: null, categoryId: c.id, meio: null },
    })
  }
  return favorecidos
}

// ─────────────────────────── ⑭ parecidas ───────────────────────────
export interface Parecida { id: string; description: string; amount: number; dueDate: string | null }
export async function parecidasNaMesa(db: Db, companyId: string, supplierId: string, valor: number): Promise<Parecida[]> {
  if (!supplierId || !(valor > 0)) return []
  const rs = await db.transaction.findMany({
    where: {
      supplierId, supplier: { companyId }, type: 'DEBIT', lifecycle: 'PAYABLE', paymentDate: null,
      amount: { gte: valor - 0.005, lte: valor + 0.005 },
    },
    select: { id: true, description: true, amount: true, dueDate: true },
    orderBy: [{ dueDate: 'asc' }, { id: 'asc' }],
    take: 3,
  })
  return rs.map((r) => ({ id: r.id, description: r.description, amount: r.amount, dueDate: r.dueDate?.toISOString() ?? null }))
}
