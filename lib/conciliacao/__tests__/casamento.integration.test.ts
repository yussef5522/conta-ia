/**
 * ⭐⭐ R112/R113 — O CASAMENTO DO QUASE-PALPITE NO BANCO DE TESTE (01/12/2026, o caso DIVINE da lei v5).
 *
 * Um gesto, três registros certos: escolhe a conta de 1.123,00 (que veio da NOTA sem categoria) pra
 * linha de 1.191,49 → juros de 68,49 (o motivo que o casamento PALPITA) → categoria dada no fluxo →
 * confirma pela porta de sempre (schema do resolver + `resolverLinha`, a rota sem o HTTP). Resultado:
 *   ① a conta casada · ② a despesa financeira no DRE · ③ a categoria gravada NA CONTA — com rastro.
 * E o sinal errado (desconto num pagamento A MAIS) é recusado; e a rota da mesa entrega as
 * frequentes DO CREDOR pra conta sem categoria (R113).
 */
import { describe, it, expect, beforeEach, afterAll } from 'vitest'
import { prisma } from '@/lib/db'
import { resolverLinha } from '../resolver-linha'
import { schemaDoResolver } from '../schema-do-resolver'
import { entradaDoResolver } from '../prontos'
import { quadroDaDiferenca } from '../quadro-da-diferenca'
import { corpoDoCasamento, motivoPalpitado, faltaNoCasamento } from '../casamento'
import { lerExtrasDaMesa } from '../mesa-extras'
import { computeDreResult } from '@/app/api/empresas/[id]/dre/route'

const CNPJ = '30112912000177' // ⚠️ exclusivo deste arquivo
const EMAIL = 'casamento-r112@teste.local'

async function limpar() {
  const co = await prisma.company.findFirst({ where: { cnpj: CNPJ }, select: { id: true } })
  if (!co) return
  const contas = (await prisma.bankAccount.findMany({ where: { companyId: co.id }, select: { id: true } })).map((c) => c.id)
  await prisma.auditLog.deleteMany({ where: { companyId: co.id } })
  const w = { OR: [{ bankAccountId: { in: contas } }, { supplier: { companyId: co.id } }] }
  await prisma.transaction.updateMany({ where: w, data: { reconciledWithId: null } })
  await prisma.transaction.deleteMany({ where: w })
  await prisma.company.delete({ where: { id: co.id } }).catch(() => {})
  await prisma.user.deleteMany({ where: { email: EMAIL } })
}

async function mundo() {
  await limpar()
  const companyId = (await prisma.company.create({ data: { name: 'casamento r112', cnpj: CNPJ }, select: { id: true } })).id
  const user = await prisma.user.create({ data: { email: EMAIL, name: 'dono', password: 'x' }, select: { id: true } })
  const ctx = { user: { id: user.id, name: 'dono', email: EMAIL }, company: { id: companyId }, role: { id: 'r', name: 'OWNER', isSystemDefault: true }, permissions: ['*'], requirePermission: () => {} } as never
  const stone = (await prisma.bankAccount.create({ data: { companyId, name: 'stone', bankCode: '197', balance: 0 }, select: { id: true } })).id
  const mpAlim = (await prisma.category.create({ data: { companyId, name: 'MP Alimentos', type: 'EXPENSE', dreGroup: 'CUSTO_PRODUTO_VENDIDO' }, select: { id: true } })).id
  const divine = (await prisma.supplier.create({ data: { companyId, razaoSocial: 'DIVINE ALIMENTOS LTDA.' }, select: { id: true } })).id
  // o histórico do credor: uma conta antiga da DIVINE já classificada (é dela que vem a "frequente deste credor")
  await prisma.transaction.create({ data: { bankAccountId: stone, type: 'DEBIT', amount: 900, description: 'DIVINE NF antiga', date: new Date('2026-10-10T12:00:00Z'), lifecycle: 'EFFECTED', status: 'RECONCILED', origin: 'MANUAL', supplierId: divine, categoryId: mpAlim } })
  const conta = (await prisma.transaction.create({ data: { type: 'DEBIT', amount: 1123, description: 'DIVINE ALIMENTOS LTDA. — NF 171035', date: new Date('2026-11-27T00:00:00Z'), dueDate: new Date('2026-11-27T00:00:00Z'), lifecycle: 'PAYABLE', status: 'PENDING', origin: 'ESTOQUE_NF', supplierId: divine }, select: { id: true } })).id
  const linha = (await prisma.transaction.create({ data: { bankAccountId: stone, type: 'DEBIT', amount: 1191.49, description: 'DIVINE ALIMENTOS LTDA - Pagamento', date: new Date('2026-11-30T12:00:00Z'), lifecycle: 'EFFECTED', status: 'PENDING', origin: 'OFX' }, select: { id: true } })).id
  return { companyId, ctx, stone, mpAlim, divine, conta, linha }
}
type M = Awaited<ReturnType<typeof mundo>>
let m: M
beforeEach(async () => { m = await mundo() })
afterAll(limpar)

/** a rota `/api/conciliacao/resolver` sem o HTTP: o MESMO schema, a MESMA porta */
const pelaRota = (corpo: Record<string, unknown>) => resolverLinha(entradaDoResolver(schemaDoResolver.parse(corpo) as never, m.ctx), prisma)
const quadroDivine = (motivo: Parameters<typeof quadroDaDiferenca>[0]['motivo']) =>
  quadroDaDiferenca({ caminho: 'busca-manual', valorDaLinha: 1191.49, valorDaConta: 1123, dataDaLinha: '2026-11-30T12:00:00Z', vencimentoDaConta: '2026-11-27T00:00:00Z', motivo, livre: '', atrasoOk: false })

describe('⭐⭐ R113 — a mesa entrega as frequentes DO CREDOR pra conta sem categoria', () => {
  it('a conta DIVINE sem categoria vem com catsDoCredor = [MP Alimentos]', async () => {
    const x = await lerExtrasDaMesa(prisma, m.companyId, new Date('2026-12-01T12:00:00Z'))
    const a = x.abertas.find((c) => c.id === m.conta)
    expect(a?.categoria).toBeNull()
    expect(a?.catsDoCredor).toEqual([m.mpAlim])
    // e a linha do banco ganha a DIVINE como quase-palpite por nome (a porta do casamento)
    expect((x.quase[m.linha] ?? []).map((q) => q.contaId)).toContain(m.conta)
  })
})

describe('⭐⭐ R112 + R113 — DIVINE completo: um gesto, três registros certos', () => {
  it('escolhe 1.123,00 → juros 68,49 palpitado → categoria no fluxo → confirma: conta casada + despesa financeira no DRE + categoria na conta + rastro', async () => {
    const motivo = motivoPalpitado(68.49, '2026-11-30', '2026-11-27')
    expect(motivo).toBe('JUROS')
    const q = quadroDivine(motivo)
    expect(q.diferenca).toBe(68.49)
    // a coluna: sem a categoria o OK não acende; com ela, completa
    expect(faltaNoCasamento({ quadro: q, contaTemCategoria: false, categoria: null })).toEqual(['categoria'])
    expect(faltaNoCasamento({ quadro: q, contaTemCategoria: false, categoria: m.mpAlim })).toEqual([])

    await pelaRota(corpoDoCasamento({ empresaId: m.companyId, txId: m.linha, sentido: 'SAIDA', contaId: m.conta, quadro: q, livre: '', categoryId: m.mpAlim }))

    // ① a conta casada com a linha
    const conta = await prisma.transaction.findUniqueOrThrow({ where: { id: m.conta }, select: { reconciledWithId: true, status: true, categoryId: true } })
    expect(conta.reconciledWithId).toBe(m.linha)
    // ③ a categoria gravada NA CONTA (aprende: a próxima da DIVINE já vem classificada)
    expect(conta.categoryId).toBe(m.mpAlim)
    const linha = await prisma.transaction.findUniqueOrThrow({ where: { id: m.linha }, select: { status: true, categoryId: true } })
    expect(linha.status).toBe('RECONCILED')
    // ② a despesa financeira: o filho de 68,49 na linha, categoria de DESPESAS_FINANCEIRAS
    const filhos = await prisma.transaction.findMany({ where: { reconciledWithId: m.linha, origin: 'ADJUSTMENT' }, select: { amount: true, category: { select: { dreGroup: true } } } })
    expect(filhos).toEqual([{ amount: 68.49, category: { dreGroup: 'DESPESAS_FINANCEIRAS' } }])
    const r = await computeDreResult(m.companyId, {
      startDate: new Date('2026-11-01T00:00:00Z'), endDate: new Date('2026-11-30T23:59:59Z'), regime: 'cash', view: 'realizado',
      searchRange: { start: new Date('2026-11-01T00:00:00Z'), end: new Date('2026-11-30T23:59:59Z') }, comparison: undefined,
    })
    // o DRE de novembro: 1.123,00 de MP + 68,49 de juros = 1.191,49 (o que saiu do banco — nem a mais, nem a menos)
    expect(JSON.stringify(r)).toContain('68.49')
    expect(Math.round(Math.abs(r.totals.lucroLiquido ?? 0) * 100) / 100).toBe(1191.49)
    // rastro: a diferença declarada tem autor
    const audit = await prisma.auditLog.findMany({ where: { companyId: m.companyId, entityType: 'DiferencaFinanceira', action: 'CREATE' }, select: { userId: true, metadata: true } })
    expect(audit).toHaveLength(1)
    expect(audit[0].metadata).toContain('"motivo":"JUROS"')
    expect(audit[0].userId).not.toBeNull()
  })

  it('⛔ sinal errado: desconto num pagamento A MAIS — a coluna não completa E o servidor recusa; nada grava', async () => {
    const q = quadroDivine('DESCONTO')
    expect(q.sinalOk).toBe(false)
    expect(faltaNoCasamento({ quadro: q, contaTemCategoria: false, categoria: m.mpAlim })).toEqual(['diferenca'])
    // mesmo que alguém forje o corpo com o desconto, a porta recusa
    const forjado = { ...corpoDoCasamento({ empresaId: m.companyId, txId: m.linha, sentido: 'SAIDA', contaId: m.conta, quadro: quadroDivine('JUROS'), livre: '', categoryId: m.mpAlim }), motivoDaDiferenca: 'DESCONTO' }
    await expect(pelaRota(forjado)).rejects.toThrow()
    const conta = await prisma.transaction.findUniqueOrThrow({ where: { id: m.conta }, select: { reconciledWithId: true } })
    expect(conta.reconciledWithId).toBeNull()
    expect(await prisma.transaction.count({ where: { reconciledWithId: m.linha, origin: 'ADJUSTMENT' } })).toBe(0)
  })

  it('⛔ sem a categoria que faltava, a porta recusa com PEDE_CATEGORIA (o DAR NOME existe porque o servidor exige)', async () => {
    await expect(pelaRota(corpoDoCasamento({ empresaId: m.companyId, txId: m.linha, sentido: 'SAIDA', contaId: m.conta, quadro: quadroDivine('JUROS'), livre: '', categoryId: null })))
      .rejects.toMatchObject({ code: 'PEDE_CATEGORIA' })
  })
})
