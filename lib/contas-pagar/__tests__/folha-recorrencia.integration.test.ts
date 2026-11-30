/**
 * ⭐⭐ R91 — folha em lote (22 de uma vez, ligadas ao funcionário) e recorrência OFERECIDA. Banco de TESTE.
 */
import { describe, it, expect, beforeEach, afterAll } from 'vitest'
import { prisma } from '@/lib/db'
import { lerLista, previaDaFolha, lancarFolha, nomeDaContaDeSalario } from '../folha'
import { candidatosDeRecorrencia, ligarRecorrencia, avaliarRepeticao } from '../recorrencia'

const CNPJ = '30112941000155'
const EMAIL = 'folha-r91@teste.local'
async function limpar() {
  const co = await prisma.company.findFirst({ where: { cnpj: CNPJ }, select: { id: true } })
  if (!co) return
  await prisma.auditLog.deleteMany({ where: { companyId: co.id } })
  await prisma.transaction.deleteMany({ where: { OR: [{ category: { companyId: co.id } }, { supplier: { companyId: co.id } }, { employee: { companyId: co.id } }] } })
  await prisma.recurringSchedule.deleteMany({ where: { companyId: co.id } })
  await prisma.employee.deleteMany({ where: { companyId: co.id } })
  await prisma.company.delete({ where: { id: co.id } }).catch(() => {})
  await prisma.user.deleteMany({ where: { email: EMAIL } })
}
async function mundo() {
  await limpar()
  const companyId = (await prisma.company.create({ data: { name: 'folha', cnpj: CNPJ }, select: { id: true } })).id
  const user = await prisma.user.create({ data: { email: EMAIL, name: 'dono', password: 'x' }, select: { id: true } })
  const ctx = { user: { id: user.id, name: 'dono', email: EMAIL }, company: { id: companyId }, role: { id: 'r', name: 'OWNER', isSystemDefault: true }, permissions: ['*'], requirePermission: () => {} } as never
  const sal = (await prisma.category.create({ data: { companyId, name: 'Salários', type: 'EXPENSE', dreGroup: 'DESPESAS_PESSOAL' }, select: { id: true } })).id
  return { companyId, ctx, sal }
}
let m: Awaited<ReturnType<typeof mundo>>
beforeEach(async () => { m = await mundo() })
afterAll(limpar)
const venc = new Date('2026-12-05T00:00:00Z')

describe('⭐ R91 — a folha em lote', () => {
  it('lê a lista colada (nome; valor BR, TAB, ou espaço)', () => {
    expect(lerLista('tiele; 1.234,56\ntauan\t900\n\nmaria 1500.5\nlixo')).toEqual([
      { nome: 'tiele', valor: 1234.56 }, { nome: 'tauan', valor: 900 }, { nome: 'maria', valor: 1500.5 },
    ])
    expect(nomeDaContaDeSalario('Salário — tiele')).toBe('tiele')
  })

  it('22 de UMA vez, cada uma ligada ao funcionário, total 17.944,89 — e regravar é recusado', async () => {
    const itens = Array.from({ length: 22 }, (_, i) => ({ nome: `funcionario ${i + 1}`, valor: i === 21 ? 1144.89 : 800 }))
    const r = await lancarFolha(prisma, m.ctx, { companyId: m.companyId, categoryId: m.sal, vencimento: venc, mes: '2026-11', itens })
    expect(r).toMatchObject({ criadas: 22, funcionariosNovos: 22, total: 17944.89 })
    const contas = await prisma.transaction.findMany({ where: { category: { companyId: m.companyId } }, select: { employeeId: true, lifecycle: true } })
    expect(contas).toHaveLength(22)
    expect(contas.every((c) => c.employeeId && c.lifecycle === 'PAYABLE')).toBe(true)
    expect(await prisma.auditLog.count({ where: { companyId: m.companyId, metadata: { contains: '"gesto":"FOLHA_EM_LOTE"' } } })).toBe(22)
    await expect(lancarFolha(prisma, m.ctx, { companyId: m.companyId, categoryId: m.sal, vencimento: venc, mes: '2026-11', itens })).rejects.toMatchObject({ code: 'JA_LANCADA' })
    expect(await prisma.transaction.count({ where: { category: { companyId: m.companyId } } })).toBe(22)
    const p = await previaDaFolha(prisma, m.companyId, { fonte: 'lista', texto: 'funcionario 1; 800', categoryId: m.sal, vencimento: venc })
    expect(p).toMatchObject({ repetidas: 1, novos: 0, total: 0 })
  })

  it('repete a do mês anterior (a folha manual de novembro, sem funcionário): lê nome e valor e LIGA', async () => {
    for (const [n, v] of [['tiele', 1500], ['tauan', 1300]] as const) {
      await prisma.transaction.create({ data: { type: 'DEBIT', amount: v, description: n, date: new Date('2026-11-22T00:00:00Z'), dueDate: new Date('2026-11-22T00:00:00Z'), lifecycle: 'PAYABLE', status: 'PENDING', origin: 'MANUAL', categoryId: m.sal } })
    }
    const p = await previaDaFolha(prisma, m.companyId, { fonte: 'mes-anterior', mesAnterior: '2026-11', categoryId: m.sal, vencimento: venc })
    expect(p.itens.map((i) => [i.nome, i.valor, i.novo])).toEqual([['tauan', 1300, true], ['tiele', 1500, true]])
    const r = await lancarFolha(prisma, m.ctx, { companyId: m.companyId, categoryId: m.sal, vencimento: venc, mes: '2026-12', itens: p.itens })
    expect(r.criadas).toBe(2)
    // ⛔ o passado não se reprocessa: as de novembro seguem como estavam (sem funcionário)
    expect(await prisma.transaction.count({ where: { category: { companyId: m.companyId }, dueDate: new Date('2026-11-22T00:00:00Z'), employeeId: null } })).toBe(2)
  })
})

describe('⭐ R91 — a recorrência oferecida', () => {
  it('a régua: ≥2 meses oferece, ≥5 é certeira, valor que varia vai com "~"', () => {
    const h = (meses: number, varia = false) => Array.from({ length: meses }, (_, i) => ({ dueDate: new Date(Date.UTC(2026, 5 + i, 10)), amount: varia && i % 2 ? 230 : 200 }))
    expect(avaliarRepeticao(h(1)).oferece).toBe(false)
    expect(avaliarRepeticao(h(2))).toMatchObject({ oferece: true, certeiro: false, aproximado: false, dia: 10 })
    expect(avaliarRepeticao(h(5, true))).toMatchObject({ certeiro: true, aproximado: true })
  })

  it('detecta sem gravar nada; o DONO liga → 3 geradas, editáveis; ligada sai da lista e não liga duas vezes', async () => {
    const sup = (await prisma.supplier.create({ data: { companyId: m.companyId, razaoSocial: 'CEEE EQUATORIAL' }, select: { id: true } })).id
    const um = (await prisma.supplier.create({ data: { companyId: m.companyId, razaoSocial: 'UMA VEZ SO' }, select: { id: true } })).id
    for (let i = 0; i < 5; i++) await prisma.transaction.create({ data: { type: 'DEBIT', amount: 2100 + i * 60, description: 'CEEE', date: new Date(Date.UTC(2026, 6 + i, 25)), dueDate: new Date(Date.UTC(2026, 6 + i, 25)), lifecycle: 'EFFECTED', status: 'RECONCILED', origin: 'MANUAL', supplierId: sup, categoryId: m.sal } })
    await prisma.transaction.create({ data: { type: 'DEBIT', amount: 99, description: 'x', date: new Date('2026-11-01T00:00:00Z'), dueDate: new Date('2026-11-01T00:00:00Z'), lifecycle: 'PAYABLE', status: 'PENDING', origin: 'MANUAL', supplierId: um } })
    const hoje = new Date('2026-11-30T15:00:00Z')
    const antes = await prisma.transaction.count({ where: { supplier: { companyId: m.companyId } } })
    const c = await candidatosDeRecorrencia(prisma, m.companyId, hoje)
    expect(await prisma.transaction.count({ where: { supplier: { companyId: m.companyId } } })).toBe(antes)
    expect(c.map((x) => x.supplierId)).toEqual([sup])
    expect(c[0]).toMatchObject({ meses: 5, certeiro: true, aproximado: true, dia: 25 })

    const r = await ligarRecorrencia(prisma, m.ctx, { companyId: m.companyId, supplierId: sup, valor: c[0].valor, dia: c[0].dia, categoryId: c[0].categoryId, aproximado: c[0].aproximado, hoje })
    expect(r.geradas).toBe(3)
    const geradas = await prisma.transaction.findMany({ where: { recurringScheduleId: r.scheduleId }, select: { lifecycle: true, dueDate: true }, orderBy: { dueDate: 'asc' } })
    expect(geradas.map((g) => g.dueDate!.toISOString().slice(0, 10))).toEqual(['2026-12-25', '2027-01-25', '2027-02-25'])
    expect(geradas.every((g) => g.lifecycle === 'PAYABLE')).toBe(true)
    expect(await candidatosDeRecorrencia(prisma, m.companyId, hoje)).toEqual([])
    await expect(ligarRecorrencia(prisma, m.ctx, { companyId: m.companyId, supplierId: sup, valor: 100, dia: 25, categoryId: null, aproximado: false, hoje })).rejects.toMatchObject({ code: 'JA_LIGADA' })
  })
})
