/**
 * ⭐ R92 relógio de Brasília · R93 a busca acha (nº da nota, valor, vencimento) · R94 a linha conta a
 * história. Banco de TESTE.
 */
import { describe, it, expect, afterAll } from 'vitest'
import { readFileSync } from 'fs'
import { prisma } from '@/lib/db'
import { diaEmBrasilia, chaveDoDiaEmBrasilia } from '@/lib/datas/relogio-de-brasilia'
import { inicioDoDiaBrasil } from '../escopo'
import { buildPayableListWhere, listPayableSchema } from '../list-filters'
import { idsDaNota, orDaBusca, numeroDeNota, valorDaBusca, vencimentoDaBusca, porqueZeroNaBusca } from '../busca'
import { historiaDaConta } from '../historia'
import { pagarContas } from '../pagar'

const CNPJ = '30112951000144'
const EMAIL = 'busca-r93@teste.local'
async function limpar() {
  const co = await prisma.company.findFirst({ where: { cnpj: CNPJ }, select: { id: true } })
  if (!co) return
  await prisma.auditLog.deleteMany({ where: { companyId: co.id } })
  await prisma.stockPayableLink.deleteMany({ where: { companyId: co.id } })
  const contas = (await prisma.bankAccount.findMany({ where: { companyId: co.id }, select: { id: true } })).map((c) => c.id)
  await prisma.transaction.deleteMany({ where: { OR: [{ supplier: { companyId: co.id } }, { bankAccountId: { in: contas } }] } })
  await prisma.company.delete({ where: { id: co.id } }).catch(() => {})
  await prisma.user.deleteMany({ where: { email: EMAIL } })
}
afterAll(limpar)

describe('⭐ R92 — o relógio de Brasília', () => {
  it('23h47 de 30/11 em Brasília é 30/11 (em UTC já seria 01/12)', () => {
    const t = new Date('2026-11-30T23:47:00-03:00')
    expect(t.toISOString().slice(0, 10)).toBe('2026-12-01')
    expect(diaEmBrasilia(t)).toBe('2026-11-30')
    expect(inicioDoDiaBrasil(t).toISOString()).toBe('2026-11-30T00:00:00.000Z')
    expect(chaveDoDiaEmBrasilia(new Date('2026-12-01T02:10:00Z')).toISOString().slice(0, 10)).toBe('2026-11-30')
  })
  it('USO (sem comentário): os diálogos de pagar sugerem o dia de Brasília, nunca o de UTC', () => {
    for (const f of ['EfetivarDialog', 'MarcarPagaDialog', 'MarkPaidBulkDialog']) {
      const src = readFileSync(`components/contas-pagar/${f}.tsx`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
      expect(src, f).not.toContain('new Date().toISOString().slice(0, 10)')
      expect(src, f).toContain('diaEmBrasilia()')
    }
  })
})

describe('⭐ R93 — a busca acha sempre', () => {
  it('a régua: nota, valor, vencimento', () => {
    expect(numeroDeNota('48.112')).toBe('48112')
    expect(numeroDeNota('nf 48112')).toBe('48112')
    expect(numeroDeNota('casper')).toBeNull()
    expect(valorDaBusca('259,92')).toBe(259.92)
    expect(valorDaBusca('1.234,56')).toBe(1234.56)
    expect(vencimentoDaBusca('18/11', new Date('2026-11-30T12:00:00Z'))).toBe('2026-11-18')
    expect(porqueZeroNaBusca('zzz', 147)).toContain('147')
  })

  it('pelo Nº DA NOTA acha a conta da NF (antes: nada); por valor e por vencimento também', async () => {
    await limpar()
    const companyId = (await prisma.company.create({ data: { name: 'r93', cnpj: CNPJ }, select: { id: true } })).id
    const sup = (await prisma.supplier.create({ data: { companyId, razaoSocial: 'CASPER ALIMENTOS' }, select: { id: true } })).id
    const mk = (amount: number, venc: string, origin = 'ESTOQUE_NF') => prisma.transaction.create({ data: { type: 'DEBIT', amount, description: 'CASPER NF', date: new Date(`${venc}T00:00:00Z`), dueDate: new Date(`${venc}T00:00:00Z`), lifecycle: 'PAYABLE', status: 'PENDING', origin, supplierId: sup }, select: { id: true } })
    const a = (await mk(8218.47, '2026-11-24')).id
    const b = (await mk(259.92, '2026-11-18', 'MANUAL')).id
    const chave = '43' + '2611' + '29756732000198' + '55' + '001' + '000048112' + '1' + '12345678' + '9'
    expect(chave).toHaveLength(44)
    await prisma.stockPayableLink.create({ data: { companyId, origem: 'NFE', refId: 'nfe-1', transactionId: a, chave, valor: 8218.47, dVenc: new Date('2026-11-24T00:00:00Z') } as never })

    // ⚠️ o banco de teste é SQLite (sem `mode: insensitive` do texto): roda o FRAGMENTO novo contra o
    // banco, e prova à parte que o where da lista o carrega (o texto antigo segue como era)
    const achar = async (q: string) => {
      const ids = await idsDaNota(prisma, companyId, q)
      const or = orDaBusca(q, ids, new Date('2026-11-30T12:00:00Z'))
      if (!or.length) return []
      return (await prisma.transaction.findMany({ where: { supplierId: sup, OR: or } as never, select: { id: true } })).map((x) => x.id)
    }
    expect(await achar('48.112')).toEqual([a])
    expect(await achar('259,92')).toEqual([b])
    expect(await achar('18/11')).toEqual([b])
    expect(await achar('zzz-inexistente')).toEqual([])
    const input = listPayableSchema.parse({ empresaId: companyId, q: '48.112' })
    input.idsDaNota = await idsDaNota(prisma, companyId, '48.112')
    expect(JSON.stringify(buildPayableListWhere(input, new Date('2026-11-30T12:00:00Z')))).toContain(JSON.stringify({ id: { in: [a] } }))
  })
})

describe('⭐ R94 — a linha conta a história', () => {
  it('nasceu da NF 48112 · categoria dada · paga — lido do rastro', async () => {
    const companyId = (await prisma.company.findFirstOrThrow({ where: { cnpj: CNPJ }, select: { id: true } })).id
    const user = await prisma.user.create({ data: { email: EMAIL, name: 'dono', password: 'x' }, select: { id: true } })
    const ctx = { user: { id: user.id, name: 'dono', email: EMAIL }, company: { id: companyId }, role: { id: 'r', name: 'OWNER', isSystemDefault: true }, permissions: ['*'], requirePermission: () => {} } as never
    const conta = (await prisma.stockPayableLink.findFirstOrThrow({ where: { companyId }, select: { transactionId: true } })).transactionId
    await prisma.auditLog.create({ data: { companyId, userId: user.id, userName: 'dono', userEmail: EMAIL, action: 'UPDATE', entityType: 'Transaction', entityId: conta, fieldsChanged: JSON.stringify({ categoryId: { before: null, after: 'c1' } }) } })
    const banco = (await prisma.bankAccount.create({ data: { companyId, name: 'banrisul', balance: 0 }, select: { id: true } })).id
    await pagarContas(prisma, ctx, { companyId, ids: [conta], paymentDate: new Date('2026-11-28T00:00:00Z'), bankAccountId: banco, via: 'individual' })
    const h = (await historiaDaConta(prisma, companyId, conta))!
    expect(h.map((x) => x.ato)).toEqual(['nasceu da NF 48112', 'categoria dada', 'paga pelo banco — aguardando o extrato'])
  })
})
