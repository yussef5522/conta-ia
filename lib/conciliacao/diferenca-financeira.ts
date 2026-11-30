/**
 * ⭐⭐⭐ R88 — A DIFERENÇA DECLARADA TEM SINAL E TEM DESTINO (30/11/2026, lei `docs/contas-referencia.html`).
 *
 * **O defeito (dossiê de 30/11, medido no banco de teste):** a linha de 135 casou com a conta de 110
 * declarando "juros" — e (1) o servidor aceitava "juros" com a diferença NEGATIVA (pagou a MENOS),
 * e (2) os R$ 25 de juros viravam só TEXTO nas notas: o DRE contava 110 na categoria da conta e
 * os juros não existiam em despesa financeira nenhuma.
 *
 * ⭐ SINAL: juros/multa = pagou A MAIS (diferença > 0); desconto = pagou A MENOS (< 0).
 * ⭐ DESTINO: juros/multa numa SAÍDA viram um lançamento de DESPESA FINANCEIRA, FILHO da linha do
 *    banco (`reconciledWithId` = a linha) — exatamente como a conta casada:
 *      · DRE realizado conta as filhas e exclui a linha-pai (`dre/route.ts`): 110 + 25 = 135 ✓
 *      · saldo e fluxo leem só `reconciledWithId: null`: a linha de 135 conta UMA vez ✓
 *    O rastro aponta a conta e a linha (notas + audit). O desfazer da conta apaga o filho junto.
 * ⛔ Desconto e tarifa/outro ficam como "ajuste declarado" (rastro), sem lançamento — a lei.
 */
import type { Prisma } from '@prisma/client'
import { ADJUSTMENT_CATEGORY_TEMPLATES } from './adjustment-categories'
import type { MotivoDaDiferenca } from './regua-da-diferenca'

type Trx = Prisma.TransactionClient
export interface Autor { id?: string | null; name?: string | null; email?: string | null }
const quem = (a?: Autor | null) => ({ userId: a?.id ?? null, userName: a?.name ?? 'sistema', userEmail: a?.email ?? '' })

export const MOTIVOS_FINANCEIROS: readonly MotivoDaDiferenca[] = ['JUROS', 'MULTA']

/** a régua do sinal — `diferenca` = o que saiu do banco − o valor da conta */
export function sinalConfere(motivo: MotivoDaDiferenca | null | undefined, diferenca: number): boolean {
  if (motivo === 'JUROS' || motivo === 'MULTA') return diferenca > 0
  if (motivo === 'DESCONTO') return diferenca < 0
  return true
}

export function porqueDoSinal(motivo: MotivoDaDiferenca, diferenca: number): string {
  return motivo === 'DESCONTO'
    ? `Desconto é pagar A MENOS — aqui saiu R$ ${Math.abs(diferenca).toFixed(2)} a mais.`
    : `${motivo === 'JUROS' ? 'Juros' : 'Multa'} é pagar A MAIS — aqui saiu R$ ${Math.abs(diferenca).toFixed(2)} a menos.`
}

export function destinoDaDiferenca(motivo: MotivoDaDiferenca | null | undefined, diferenca: number) {
  const fin = !!motivo && MOTIVOS_FINANCEIROS.includes(motivo) && diferenca > 0
  return { lancamento: fin ? 'DESPESA_FINANCEIRA' as const : 'AJUSTE_DECLARADO' as const, valor: Math.round(Math.abs(diferenca) * 100) / 100, dre: fin }
}

/** a marca do filho — o desfazer acha por ela (e só por ela) */
export const grupoDaDiferenca = (donoId: string) => `dif-${donoId}`

/** a categoria de juros da empresa: a do template, por nome exato; sem ela, nasce do template */
export async function categoriaDeJuros(trx: Trx, companyId: string): Promise<string> {
  const tpl = ADJUSTMENT_CATEGORY_TEMPLATES.find((t) => t.key === 'JUROS_MULTAS_BANCARIAS')!
  const existentes = await trx.category.findMany({
    where: { companyId, type: 'EXPENSE', isActive: true, dreGroup: 'DESPESAS_FINANCEIRAS' },
    select: { id: true, name: true },
  })
  const exata = existentes.find((c) => c.name.trim().toLowerCase() === tpl.name.toLowerCase())
    ?? existentes.find((c) => /juros|multa/i.test(c.name))
  if (exata) return exata.id
  const nova = await trx.category.create({
    data: { companyId, name: tpl.name, type: tpl.type, dreGroup: tpl.dreGroup, color: tpl.color, icon: tpl.icon } as never,
    select: { id: true },
  })
  return nova.id
}

export interface LancarDiferencaInput {
  companyId: string
  /** a linha do banco (o pai) */
  linha: { id: string; bankAccountId: string | null; date: Date; amount: number }
  /** quem carrega a marca: a conta casada (ou a própria linha, na fatura) */
  donoId: string
  descricaoDoDono: string
  supplierId?: string | null
  valor: number
  motivo: MotivoDaDiferenca
  autor?: Autor | null
}

/** cria o filho de despesa financeira — idempotente pela marca (regravar não duplica) */
export async function lancarDiferencaFinanceira(trx: Trx, i: LancarDiferencaInput): Promise<string | null> {
  const d = destinoDaDiferenca(i.motivo, i.valor)
  if (!d.dre || !i.linha.bankAccountId) return null
  const grupo = grupoDaDiferenca(i.donoId)
  const ja = await trx.transaction.findFirst({ where: { reconcileGroupId: grupo, origin: 'ADJUSTMENT' }, select: { id: true } })
  if (ja) return ja.id
  const categoryId = await categoriaDeJuros(trx, i.companyId)
  const rotulo = i.motivo === 'JUROS' ? 'Juros de atraso' : 'Multa'
  const criado = await trx.transaction.create({
    data: {
      bankAccountId: i.linha.bankAccountId, date: i.linha.date, paymentDate: i.linha.date,
      description: `${rotulo} — ${i.descricaoDoDono}`.slice(0, 250),
      amount: d.valor, type: 'DEBIT', status: 'RECONCILED', origin: 'ADJUSTMENT', lifecycle: 'EFFECTED',
      categoryId, supplierId: i.supplierId ?? null,
      reconciledWithId: i.linha.id, reconcileGroupId: grupo,
      notes: `diferença declarada (${rotulo.toLowerCase()}, R$ ${d.valor.toFixed(2)}) ao conciliar «${i.descricaoDoDono}» com a linha do banco de ${i.linha.date.toISOString().slice(0, 10)} (R$ ${i.linha.amount.toFixed(2)})`,
      isInternalTransfer: false, cashCoded: false,
    },
    select: { id: true },
  })
  await trx.auditLog.create({
    data: {
      companyId: i.companyId, ...quem(i.autor), action: 'CREATE', entityType: 'DiferencaFinanceira', entityId: criado.id,
      metadata: JSON.stringify({ linhaId: i.linha.id, donoId: i.donoId, motivo: i.motivo, valor: d.valor, categoryId }),
    } as never,
  })
  return criado.id
}

/** o desfazer: apaga SÓ o filho que este dono gerou */
export async function apagarDiferencaFinanceira(trx: Trx, donoId: string, companyId?: string | null, autor?: Autor | null): Promise<number> {
  const grupo = grupoDaDiferenca(donoId)
  const filhos = await trx.transaction.findMany({ where: { reconcileGroupId: grupo, origin: 'ADJUSTMENT' }, select: { id: true, amount: true } })
  if (!filhos.length) return 0
  await trx.transaction.deleteMany({ where: { id: { in: filhos.map((f) => f.id) } } })
  if (companyId) {
    for (const f of filhos) {
      await trx.auditLog.create({
        data: { companyId, ...quem(autor), action: 'DELETE', entityType: 'DiferencaFinanceira', entityId: f.id, metadata: JSON.stringify({ donoId, valor: f.amount, desfeito: true }) } as never,
      })
    }
  }
  return filhos.length
}

/** ⭐ o filho da diferença não é "conta casada" — quem conta reconciledFrom pula ele */
export const ehFilhoDaDiferenca = (t: { origin?: string | null; reconcileGroupId?: string | null }) =>
  t.origin === 'ADJUSTMENT' && !!t.reconcileGroupId?.startsWith('dif-')
