/**
 * ⭐⭐⭐ R129 (v12, 07/12/2026) — NÃO SÃO PAR, pela porta única (/resolver). Caso real (dossiê 07/12):
 * −129,89 PAGAMENTO BOLETO (Banrisul 16/11) × +129,90 RECEBIMENTO PIX-CX… CNPJ de terceiro (Sicredi 17/11).
 * A recusa grava IGNORED na memória que já existe e o pareador nunca mais sugere a dupla — nem re-rodando.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { prisma } from '@/lib/db'
import { resolverLinha, ResolverError } from '../resolver-linha'
import { sugestoesDePar } from '@/lib/transfers/pareador-de-lei'

const CNPJ = '50607080012902' // ⚠️ exclusivo deste arquivo
let companyId = ''
let banrisul = ''
let sicredi = ''
let boleto = ''
let pix = ''
const janela = { de: '2026-11-10', ate: '2026-11-20' }

beforeAll(async () => {
  await prisma.company.deleteMany({ where: { cnpj: CNPJ } })
  companyId = (await prisma.company.create({ data: { name: 'nao-sao-par', cnpj: CNPJ }, select: { id: true } })).id
  banrisul = (await prisma.bankAccount.create({ data: { companyId, name: 'banrisul', bankCode: '041', balance: 0 }, select: { id: true } })).id
  sicredi = (await prisma.bankAccount.create({ data: { companyId, name: 'sicredi', bankCode: '748', balance: 0 }, select: { id: true } })).id
  const mk = (bankAccountId: string, type: string, amount: number, dia: string, description: string) =>
    prisma.transaction.create({ data: { bankAccountId, type, amount, description, date: new Date(`${dia}T12:00:00Z`), origin: 'OFX', lifecycle: 'EFFECTED', status: 'PENDING' }, select: { id: true } }).then((t) => t.id)
  boleto = await mk(banrisul, 'DEBIT', 129.89, '2026-11-16', 'PAGAMENTO BOLETO')
  pix = await mk(sicredi, 'CREDIT', 129.9, '2026-11-17', 'RECEBIMENTO PIX-CX567148  55356726000153 IRGO FAGUNDES 55356726')
})

afterAll(async () => {
  await prisma.transferSuggestionEvent.deleteMany({ where: { companyId } })
  await prisma.transaction.deleteMany({ where: { bankAccountId: { in: [banrisul, sicredi] } } })
  await prisma.bankAccount.deleteMany({ where: { companyId } })
  await prisma.auditLog.deleteMany({ where: { companyId } })
  await prisma.company.deleteMany({ where: { id: companyId } })
})

describe('⭐⭐⭐ R129 — a recusa ensina', () => {
  it('antes: o pareador sugere o par falso — com os alertas do texto', async () => {
    const pares = await sugestoesDePar(prisma, companyId, janela)
    expect(pares).toHaveLength(1)
    expect(pares[0].evidencias).toEqual(expect.arrayContaining(['CNPJ de terceiro no texto ⚠', 'BOLETO × PIX ⚠']))
  })

  it('⛔ recusar sem dizer a outra linha / com a mesma direção / de outra empresa é recusado com frase', async () => {
    await expect(resolverLinha({ companyId, txId: boleto, acao: 'NAO_SAO_PAR' }, prisma)).rejects.toBeInstanceOf(ResolverError)
    await expect(resolverLinha({ companyId, txId: boleto, acao: 'NAO_SAO_PAR', parTxId: boleto }, prisma)).rejects.toBeInstanceOf(ResolverError)
    await expect(resolverLinha({ companyId: 'outra', txId: boleto, acao: 'NAO_SAO_PAR', parTxId: pix }, prisma)).rejects.toBeInstanceOf(ResolverError)
  })

  it('⭐ "não são par" pela porta única: grava IGNORED (débito×crédito certos, clicado de QUALQUER lado) e a linha fica na caixa', async () => {
    const r = await resolverLinha({ companyId, txId: pix, acao: 'NAO_SAO_PAR', parTxId: boleto }, prisma)
    expect(r.efeito).toContain('não são par')
    expect(r.saiuDaCaixa).toBe(false) // a linha segue pro caminho individual dela
    const ev = await prisma.transferSuggestionEvent.findMany({ where: { companyId } })
    expect(ev).toHaveLength(1)
    expect(ev[0]).toMatchObject({ debitTxId: boleto, creditTxId: pix, outcome: 'IGNORED' })
    // ⛔ nada mais mudou nas linhas (a recusa é só memória)
    const linhas = await prisma.transaction.findMany({ where: { id: { in: [boleto, pix] } }, select: { status: true, transferGroupId: true, categoryId: true, ignoredAt: true } })
    expect(linhas.every((x) => x.status === 'PENDING' && !x.transferGroupId && !x.categoryId && !x.ignoredAt)).toBe(true)
  })

  it('⛔⛔ e o pareador NUNCA mais sugere a dupla — nem re-rodando', async () => {
    expect(await sugestoesDePar(prisma, companyId, janela)).toEqual([])
    expect(await sugestoesDePar(prisma, companyId, janela)).toEqual([])
  })

  it('⭐ recusar de novo é idempotente (upsert — nunca duas memórias)', async () => {
    await resolverLinha({ companyId, txId: boleto, acao: 'NAO_SAO_PAR', parTxId: pix }, prisma)
    expect(await prisma.transferSuggestionEvent.count({ where: { companyId } })).toBe(1)
  })
})
