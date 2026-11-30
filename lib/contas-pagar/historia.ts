/**
 * ⭐⭐ R94 — A LINHA CONTA SUA HISTÓRIA (30/11/2026, lei P26).
 *
 * De onde veio (NF ✓ · manual · folha · repetição) e por onde andou (categoria dada · paga · casada
 * pela mesa · desfeita). ⭐ O rastro JÁ EXISTE no banco (audit + vínculo do estoque): aqui só se LÊ.
 * ⛔ Nada se inventa: ato sem rastro não aparece (ausência ≠ "não aconteceu" — a tela diz "sem rastro").
 */
import type { PrismaClient } from '@prisma/client'
import { notasDeOrigem } from '@/lib/stock/ponte/nota-de-origem'

export interface AtoDaHistoria { quando: string | null; quem: string | null; ato: string }

const brl = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const ler = <T,>(s: string | null): T | null => { try { return s ? JSON.parse(s) as T : null } catch { return null } }

export async function historiaDaConta(db: PrismaClient, companyId: string, id: string): Promise<AtoDaHistoria[] | null> {
  const t = await db.transaction.findFirst({
    where: { id, OR: [{ supplier: { companyId } }, { employee: { companyId } }, { category: { companyId } }, { bankAccount: { companyId } }] },
    select: {
      id: true, origin: true, createdAt: true, notes: true, recurringScheduleId: true, amount: true,
      reconciledWith: { select: { date: true, description: true, bankAccount: { select: { name: true } } } },
    },
  })
  if (!t) return null
  const atos: AtoDaHistoria[] = []
  const [audits, notas] = await Promise.all([
    db.auditLog.findMany({
      where: { companyId, entityId: id, entityType: { in: ['Transaction', 'Reconciliation'] } },
      orderBy: { timestamp: 'asc' }, select: { timestamp: true, userName: true, action: true, entityType: true, fieldsChanged: true, metadata: true },
    }),
    t.origin === 'ESTOQUE_NF' ? notasDeOrigem(companyId, [id], db) : Promise.resolve(new Map()),
  ])

  // ── de onde veio ──
  const folha = audits.find((a) => a.action === 'CREATE' && (a.metadata ?? '').includes('"gesto":"FOLHA_EM_LOTE"'))
  const nota = notas.get(id)
  const nasceu = t.origin === 'ESTOQUE_NF' ? `nasceu da NF${nota?.nNF ? ` ${nota.nNF}` : ''}`
    : folha ? 'folha lançada em lote'
      : t.recurringScheduleId ? 'gerada pela repetição mensal'
        : t.origin === 'IMPORT_EXCEL' ? 'importada da planilha' : 'criada à mão'
  atos.push({ quando: t.createdAt.toISOString(), quem: folha?.userName ?? null, ato: nasceu })

  // ── por onde andou ──
  for (const a of audits) {
    const m = ler<Record<string, unknown>>(a.metadata) ?? {}
    const f = ler<Record<string, { before?: unknown; after?: unknown }>>(a.fieldsChanged) ?? {}
    const q = { quando: a.timestamp.toISOString(), quem: a.userName ?? null }
    if (m.gesto === 'FOLHA_EM_LOTE') continue
    if (a.entityType === 'Reconciliation') {
      atos.push({ ...q, ato: m.undone ? 'conciliação desfeita' : 'paga → casada com a linha do banco' })
      continue
    }
    if (m.gesto === 'CONTA_PAGA') {
      atos.push({ ...q, ato: m.casavel ? 'paga pelo banco — aguardando o extrato' : 'paga pelo caixa/cofre' })
      continue
    }
    if (m.gesto === 'DESFAZER_PAGAMENTO') { atos.push({ ...q, ato: 'pagamento desfeito — voltou a aberta' }); continue }
    if (f.categoryId && f.categoryId.after) atos.push({ ...q, ato: f.categoryId.before ? 'categoria trocada' : 'categoria dada' })
    if (f.amount && f.amount.after != null) atos.push({ ...q, ato: `valor mudou para ${brl(Number(f.amount.after))}` })
    if (f.dueDate && f.dueDate.after) atos.push({ ...q, ato: 'vencimento mudou' })
  }
  if (t.reconciledWith && !atos.some((x) => x.ato.startsWith('paga → casada'))) {
    atos.push({ quando: t.reconciledWith.date.toISOString(), quem: null, ato: `paga → linha do banco ${t.reconciledWith.bankAccount?.name ?? ''}`.trim() })
  }
  return atos
}
