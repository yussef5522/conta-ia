// R144 — O MEIO É DA VENDA, NÃO DA CONTA (lei docs/vendas-referencia-v1.html).
//
// O caso medido em prod (08/12): as 2 contas da Profit têm SÓ regra CARTAO D+0, então os
// 43 lançamentos de "Receita Pix" de nov (3.495,36) viravam `meio: 'CARTAO'` — e as 3 linhas
// de nov que os carregam eram MISTAS (pix + cartão na mesma linha).
//
// ⚠️ O PRAZO continua sendo o da regra da conta: re-rotular o meio nunca muda o dia.

import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { PrismaClient } from '@prisma/client'
import { recomputeVendas } from '../recompute-vendas'
import { meioDaCategoria, meioDaTransacao, rotuloDoMeio, meioDoPagamentoSuit } from '../meio'

const db = new PrismaClient()
const INICIO = new Date(Date.UTC(2026, 6, 1))
let companyId = ''

describe('meioDaCategoria — só a categoria DECLARADA decide', () => {
  it('os nomes reais de prod', () => {
    expect(meioDaCategoria('Receita Pix')).toBe('PIX')
    expect(meioDaCategoria('Receita Cartão')).toBe('CARTAO')
    expect(meioDaCategoria('Receita Cartao')).toBe('CARTAO')
    expect(meioDaCategoria('Venda em dinheiro')).toBe('DINHEIRO')
    // sem sinal → null (a regra da conta decide)
    expect(meioDaCategoria('Receita de Vendas')).toBeNull()
    expect(meioDaCategoria('Receita Delivery (iFood)')).toBeNull()
    expect(meioDaCategoria('Receita TED')).toBeNull()
    expect(meioDaCategoria(null)).toBeNull()
  })
  it('ordem: categoria → conta → OUTRO', () => {
    expect(meioDaTransacao('Receita Pix', 'CARTAO')).toBe('PIX')
    expect(meioDaTransacao('Receita de Vendas', 'CARTAO')).toBe('CARTAO')
    expect(meioDaTransacao('Receita de Vendas', undefined)).toBe('OUTRO')
  })
  it('UM rótulo, com acento (morre o "cartao" sem til)', () => {
    expect(rotuloDoMeio('CARTAO')).toBe('cartão')
    expect(rotuloDoMeio('PIX')).toBe('PIX')
    expect(rotuloDoMeio('DINHEIRO')).toBe('dinheiro')
    expect(rotuloDoMeio('OUTRO')).toBe('outros')
    expect(rotuloDoMeio('LIXO')).toBe('outros')
  })
  it('SuitAPI: os tipos medidos em prod (suit_pedido_pagamento.tipo)', () => {
    expect(meioDoPagamentoSuit('PIX')).toBe('PIX')
    expect(meioDoPagamentoSuit('Cartão')).toBe('CARTAO')
    expect(meioDoPagamentoSuit('Dinheiro')).toBe('DINHEIRO')
    expect(meioDoPagamentoSuit('Saldo')).toBe('OUTRO')
    expect(meioDoPagamentoSuit(null)).toBe('OUTRO')
  })
})

describe('recompute — conta com regra só CARTAO e um crédito de "Receita Pix"', () => {
  beforeAll(async () => {
    const c = await db.company.create({ data: { name: 'meio-da-venda', cnpj: `${Date.now()}`.slice(-14).padStart(14, '7') } })
    companyId = c.id
    const acc = await db.bankAccount.create({ data: { companyId, name: 'sicredi t', bankCode: '748', accountNumber: '1', balance: 0 } })
    const cartao = await db.category.create({ data: { companyId, name: 'Receita Cartão', type: 'INCOME', dreGroup: 'RECEITA_BRUTA' } })
    const pix = await db.category.create({ data: { companyId, name: 'Receita Pix', type: 'INCOME', dreGroup: 'RECEITA_BRUTA' } })
    const perfil = await db.perfilRecebimento.create({ data: { companyId } })
    await db.regraRecebimento.create({ data: { perfilId: perfil.id, companyId, bankAccountId: acc.id, meio: 'CARTAO',
      diasUteisAtraso: 0, recebeSabDom: true, vigenteDe: INICIO, confirmadoPeloDono: true } })
    const dia = new Date(Date.UTC(2026, 10, 10))
    for (const [cat, v] of [[cartao.id, 1000], [cartao.id, 250.5], [pix.id, 30.25], [pix.id, 9.75]] as const) {
      await db.transaction.create({ data: { bankAccountId: acc.id, categoryId: cat, date: dia, description: 'x',
        amount: v, type: 'CREDIT', status: 'RECONCILED', lifecycle: 'EFFECTED' } })
    }
    await recomputeVendas(db, companyId, INICIO)
  })
  afterAll(async () => { await db.company.delete({ where: { id: companyId } }).catch(() => {}); await db.$disconnect() })

  it('⭐ o PIX sai como PIX (antes: tudo CARTAO numa linha só)', async () => {
    const linhas = await db.vendaDiaria.findMany({ where: { companyId }, orderBy: { meio: 'asc' } })
    expect(linhas.map((l) => [l.meio, l.valorLiquido])).toEqual([['CARTAO', 1250.5], ['PIX', 40]])
  })

  it('o prazo é o da CONTA: D+0 sáb/dom → mesmo dia, nas duas linhas (nada caiu no default D+1)', async () => {
    const linhas = await db.vendaDiaria.findMany({ where: { companyId } })
    for (const l of linhas) {
      expect(l.dataCompetencia.toISOString().slice(0, 10)).toBe('2026-11-10')
      expect(l.confirmadoPerfil).toBe(true)
    }
  })

  it('a soma não muda: Σ = 1.290,50 e Σ links = Σ valor', async () => {
    const linhas = await db.vendaDiaria.findMany({ where: { companyId }, include: { origens: true } })
    const soma = linhas.reduce((s, l) => s + l.valorLiquido, 0)
    const links = linhas.flatMap((l) => l.origens).reduce((s, o) => s + o.valor, 0)
    expect(Math.round(soma * 100) / 100).toBe(1290.5)
    expect(Math.round(links * 100) / 100).toBe(1290.5)
  })
})
