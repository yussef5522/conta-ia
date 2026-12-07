/**
 * ⭐⭐⭐ R128 (v12, 07/12/2026) — O OK NUNCA MENTE: `saiuDaCaixa` é LIDO DA ESTAÇÃO relida.
 *
 * O caso real (dossiê 07/12): as "3 travadas" da Profit — Material de Limpeza / Software de
 * Gestão (DESPESAS_ADMINISTRATIVAS, grupo que NÃO resolve sozinho). Cada OK regravava a mesma
 * categoria, o servidor respondia "saiu" cravado no código e a linha voltava a cada recarga.
 * ⛔ Este teste ficou VERMELHO com o `saiuDaCaixa: true` fixo (REGRA 1).
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { prisma } from '@/lib/db'
import { lerCaixa, paraLei, estacaoRelida, FICA_SEM_RESPOSTA } from '../leitura-da-caixa'
import { estacaoDaLinha } from '../caixa-de-entrada'
import { resolverLinha } from '../resolver-linha'
import { AVISO_CATEGORIZADA_SEM_VINCULO } from '../categoria-nao-quita'

const CNPJ = '50607080012801' // ⚠️ exclusivo deste arquivo
let companyId = ''
let contaId = ''
let catAdm = ''
let catVenda = ''
let linhaId = ''

beforeAll(async () => {
  await prisma.company.deleteMany({ where: { cnpj: CNPJ } })
  companyId = (await prisma.company.create({ data: { name: 'ok-nunca-mente', cnpj: CNPJ }, select: { id: true } })).id
  contaId = (await prisma.bankAccount.create({ data: { companyId, name: 'banrisul', bankCode: '041', balance: 0 }, select: { id: true } })).id
  catAdm = (await prisma.category.create({ data: { companyId, name: 'Software de Gestão', type: 'EXPENSE', dreGroup: 'DESPESAS_ADMINISTRATIVAS' }, select: { id: true } })).id
  catVenda = (await prisma.category.create({ data: { companyId, name: 'Receita Pix', type: 'INCOME', dreGroup: 'RECEITA_BRUTA' }, select: { id: true } })).id
})

afterAll(async () => {
  await prisma.conciliacaoAvulsaConfirmada.deleteMany({ where: { companyId } })
  await prisma.transaction.deleteMany({ where: { bankAccountId: contaId } })
  await prisma.category.deleteMany({ where: { companyId } })
  await prisma.bankAccount.deleteMany({ where: { companyId } })
  await prisma.auditLog.deleteMany({ where: { companyId } })
  await prisma.company.deleteMany({ where: { id: companyId } })
})

const criar = async (type: 'DEBIT' | 'CREDIT', categoryId: string | null) =>
  (await prisma.transaction.create({
    data: {
      bankAccountId: contaId, description: 'PIX ENVIADO', amount: 510.85, type,
      date: new Date('2026-07-16T12:00:00.000Z'), origin: 'OFX', lifecycle: 'EFFECTED',
      status: categoryId ? 'RECONCILED' : 'PENDING', categoryId,
    },
    select: { id: true },
  })).id

const naCaixaPelaTela = async (id: string) => {
  const { rows } = await lerCaixa(companyId, prisma)
  const r = rows.find((x) => x.id === id)
  return r ? estacaoDaLinha(paraLei(r)) === 'CAIXA' : false
}

beforeEach(async () => {
  await prisma.conciliacaoAvulsaConfirmada.deleteMany({ where: { companyId } })
  await prisma.transaction.deleteMany({ where: { bankAccountId: contaId } })
})

describe('⭐⭐⭐ R128 — a estação manda no "saiu da caixa"', () => {
  it('⛔ a armadilha real: CATEGORIA de grupo que não resolve → FICA, e a resposta diz por quê', async () => {
    linhaId = await criar('DEBIT', catAdm)
    const r = await resolverLinha({ companyId, txId: linhaId, acao: 'CATEGORIA', categoryId: catAdm }, prisma)
    expect(await naCaixaPelaTela(linhaId), 'a fixture deixou de ser a armadilha').toBe(true)
    expect(r.saiuDaCaixa, 'o servidor disse "saiu" e a tela mostra a linha — o OK mentiu').toBe(false)
    expect(r.porQueFica).toBe(AVISO_CATEGORIZADA_SEM_VINCULO)
  })

  it('⭐ o gesto que RESOLVE (avulsa — sem nota) → sai, e a estação confirma', async () => {
    linhaId = await criar('DEBIT', catAdm)
    const r = await resolverLinha({ companyId, txId: linhaId, acao: 'AVULSA_CONFIRMADA', categoryId: catAdm }, prisma)
    expect(r.saiuDaCaixa).toBe(true)
    expect(r.porQueFica ?? null).toBeNull()
    expect(await naCaixaPelaTela(linhaId)).toBe(false)
  })

  it('⭐ categoria que resolve sozinha (venda) → sai de verdade', async () => {
    linhaId = await criar('CREDIT', null)
    const r = await resolverLinha({ companyId, txId: linhaId, acao: 'RECEBIMENTO_VENDA', categoryId: catVenda }, prisma)
    expect(r.saiuDaCaixa).toBe(true)
    expect(await naCaixaPelaTela(linhaId)).toBe(false)
  })

  it('⭐ o desfazer da avulsa devolve → a resposta diz que ficou (a mesma régua, nos dois sentidos)', async () => {
    linhaId = await criar('DEBIT', catAdm)
    await resolverLinha({ companyId, txId: linhaId, acao: 'AVULSA_CONFIRMADA', categoryId: catAdm }, prisma)
    const r = await resolverLinha({ companyId, txId: linhaId, acao: 'DESFAZER_AVULSA' }, prisma)
    expect(r.saiuDaCaixa).toBe(false)
    expect(r.porQueFica).toBe(AVISO_CATEGORIZADA_SEM_VINCULO)
  })

  it('⛔ linha sem categoria nenhuma relida → a frase genérica, nunca null calado', async () => {
    linhaId = await criar('DEBIT', null)
    const e = await estacaoRelida(prisma, linhaId, companyId)
    expect(e).toEqual({ estacao: 'CAIXA', porQueFica: FICA_SEM_RESPOSTA })
  })

  it('⛔ multi-tenant: a releitura não enxerga linha de outra empresa', async () => {
    linhaId = await criar('DEBIT', catAdm)
    const e = await estacaoRelida(prisma, linhaId, 'empresa-que-nao-e-dona')
    expect(e.estacao).toBe('CAIXA')
    expect(e.porQueFica).toContain('não achei')
  })
})
