/**
 * ⭐⭐⭐ R150 — PAGO NÃO É VENCIDO, contra um banco DE VERDADE (SQLite de teste).
 *
 * Uma casa com os 3 vencidos que a régua tem que distinguir:
 *   · fatura "caixa" de OUT (falta 800, venceu 15/10) com UM débito ao centavo no extrato → baixa SOZINHA;
 *   · fatura "caixa" de SET (falta 500) com DOIS débitos de 500 → NÃO baixa sozinha (vários) — candidato;
 *   · parcela Caixa 3/36 pós-fixada (7.093,19 ~, venceu 24/11) e o débito real 7.125,46 (≠ ao centavo) → candidato;
 * e o vizinho (outra empresa) com um débito de 800 que NUNCA pode virar prova daqui.
 *
 * ⛔⛔ PARTE 1.4 (perene): baixa NUNCA cria/edita/apaga transaction; DRE (out/nov/dez, competência e caixa) e o
 * realizado do fluxo (entrou/saiu de out/nov/dez) IDÊNTICOS antes × depois de TODAS as portas (automático,
 * casar, paguei, desfazer). A agenda do empréstimo, as faturas e as pontes também.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { createHash } from 'node:crypto'
import { PrismaClient } from '@prisma/client'
import { lerTelaDoFluxo } from '../tela'
import { baixar, baixaveis, candidatosDoExtrato, casarComProvaUnica, desfazerBaixa, lerBaixas, BaixaRecusada } from '../baixa'
import { alvoDoItem } from '../alvo-da-baixa'
import { whereDaDre } from '@/lib/dre/where-da-dre'

const db = new PrismaClient()
/** ⚠️ CNPJs exclusivos deste arquivo */
const CNPJ_C = '08120812000103'
const CNPJ_V = '08120812000104'
const AGORA = new Date('2026-12-09T15:00:00.000Z')
const HOJE = '2026-12-09'
const dia = (s: string) => new Date(`${s}T00:00:00.000Z`)

let C = '', V = '', banco = '', bancoV = '', cardId = '', parcelaId = ''
const tx: Record<string, string> = {}
const ALVO = { out: '', set: '', parcela: '' }

async function debito(conta: string, data: string, amount: number, description: string, categoryId?: string) {
  return (await db.transaction.create({ data: { bankAccountId: conta, type: 'DEBIT', amount, date: dia(data), description, lifecycle: 'EFFECTED', status: 'RECONCILED', origin: 'OFX', categoryId } as never })).id
}

/** a foto de controle: tudo que a baixa NÃO pode mexer (só desta casa — outro arquivo grava nas mesmas tabelas) */
async function fotoDeControle() {
  const txs = await db.transaction.findMany({ where: { OR: [{ bankAccount: { companyId: C } }, { businessCreditCard: { companyId: C } }] }, orderBy: { id: 'asc' } })
  const parcelas = await db.loanInstallment.findMany({ where: { loan: { companyId: C } }, orderBy: { id: 'asc' } })
  const faturas = await db.faturaCartaoPJ.findMany({ where: { companyId: C }, orderBy: { id: 'asc' } })
  const pontes = await db.loanInstallmentPayment.count({ where: { installment: { loan: { companyId: C } } } })
  const dre: Record<string, unknown> = {}
  for (const [mes, start, end] of [['out', '2026-10-01', '2026-10-31'], ['nov', '2026-11-01', '2026-11-30'], ['dez', '2026-12-01', '2026-12-31']] as const) {
    for (const regime of ['competence', 'cash'] as const) {
      const r = await db.transaction.aggregate({
        where: whereDaDre({ companyId: C, regime, view: 'realizado', searchRange: { start: dia(start), end: new Date(`${end}T23:59:59.999Z`) } }),
        _sum: { amount: true }, _count: true,
      })
      dre[`${mes}:${regime}`] = [r._count, r._sum.amount]
    }
  }
  const fluxo: Record<string, [number, number]> = {}
  for (const mes of ['2026-10', '2026-11', '2026-12']) {
    const t = await lerTelaDoFluxo(C, { mes }, AGORA, db)
    fluxo[mes] = [t.entrou, t.saiu]
  }
  const h = (x: unknown) => createHash('md5').update(JSON.stringify(x)).digest('hex')
  return { txs: h(txs), nTxs: txs.length, parcelas: h(parcelas), faturas: h(faturas), pontes, dre, fluxo }
}

beforeAll(async () => {
  await db.company.deleteMany({ where: { cnpj: { in: [CNPJ_C, CNPJ_V] } } })
  C = (await db.company.create({ data: { name: 'Baixa Teste C', cnpj: CNPJ_C } })).id
  V = (await db.company.create({ data: { name: 'Baixa Vizinha', cnpj: CNPJ_V } })).id
  banco = (await db.bankAccount.create({ data: { companyId: C, name: 'stone', bankName: 'stone', accountType: 'CHECKING', balance: 0 } })).id
  bancoV = (await db.bankAccount.create({ data: { companyId: V, name: 'stone', bankName: 'stone', accountType: 'CHECKING', balance: 0 } })).id
  const cat = (await db.category.create({ data: { companyId: C, name: 'Despesas diversas', type: 'EXPENSE', dreGroup: 'DESPESAS_OPERACIONAIS' } as never })).id

  // o cartão: SET (500) e OUT (800) fechadas, sem pagamento vinculado; NOV registrada e paga (fora)
  cardId = (await db.businessCreditCard.create({ data: { companyId: C, name: 'banco caixa', creditLimit: 10000, closingDay: 5, dueDay: 15 } })).id
  for (const [mes, valor] of [['2026-09', 500], ['2026-10', 800], ['2026-11', 300]] as const) {
    await db.faturaCartaoPJ.create({ data: { companyId: C, cardId, mes, origem: 'IMPORT' } })
    await db.transaction.create({ data: { businessCreditCardId: cardId, invoiceMonth: mes, isCardPayment: false, type: 'DEBIT', amount: valor, date: dia(`${mes}-01`), description: 'COMPRAS', lifecycle: 'EFFECTED', status: 'PENDING', origin: 'PDF_FATURA' } as never })
  }
  await db.transaction.create({ data: { bankAccountId: banco, businessCreditCardId: cardId, isCardPayment: true, paidInvoiceMonth: '2026-11', type: 'DEBIT', amount: 300, date: dia('2026-11-15'), description: 'PAG FATURA', lifecycle: 'EFFECTED', status: 'RECONCILED', origin: 'OFX' } as never })

  // a parcela pós-fixada vencida (e uma PAGA, fora)
  const loan = await db.loan.create({ data: { companyId: C, lender: 'Caixa', contractNumber: 'CX1', principal: 200000, interestRateMonthly: 0.02, termMonths: 36, firstDueDate: dia('2026-09-24'), disbursementDate: dia('2026-08-24'), amortizationSystem: 'PRICE', status: 'ACTIVE' } as never })
  const parc = (number: number, venc: string, payment: number, extra: Record<string, unknown> = {}) =>
    db.loanInstallment.create({ data: { loanId: loan.id, number, dueDate: dia(venc), openingBalance: 0, interest: 0, amortization: payment, correcao: 0, payment, closingBalance: 0, status: 'OPEN', ...extra } as never })
  await parc(2, '2026-10-24', 7000, { status: 'PAID', paidDate: dia('2026-10-24') })
  parcelaId = (await parc(3, '2026-11-24', 7093.19, { isEstimate: true })).id

  // o extrato (com categoria: ENTRA no DRE — a baixa não pode tirá-lo de lá)
  tx.out800 = await debito(banco, '2026-10-20', 800, 'PAGTO FATURA CAIXA', cat)
  tx.set500a = await debito(banco, '2026-09-16', 500, 'PAGAMENTO A', cat)
  tx.set500b = await debito(banco, '2026-09-18', 500, 'PAGAMENTO B', cat)
  tx.caixa = await debito(banco, '2026-11-19', 7125.46, 'CAIXA ECONOMICA FEDERAL', cat)
  tx.longe = await debito(banco, '2026-08-01', 800, 'FORA DA JANELA', cat) // 75 dias antes: fora
  tx.vizinha = await debito(bancoV, '2026-10-20', 800, 'DA VIZINHA')

  ALVO.out = `cartao:${cardId}:2026-10`
  ALVO.set = `cartao:${cardId}:2026-09`
  ALVO.parcela = `parcela:${parcelaId}`
})

afterAll(async () => {
  await db.company.deleteMany({ where: { cnpj: { in: [CNPJ_C, CNPJ_V] } } })
  await db.$disconnect()
})

describe('⭐ R150 — a régua da prova', () => {
  it('os baixáveis de hoje: as 2 faturas fechadas sem pagamento + a parcela vencida (a NOV paga e a parcela PAGA fora)', async () => {
    const b = await baixaveis(C, HOJE, db)
    expect(b.map((i) => [alvoDoItem(i.id), i.valor]).sort()).toEqual([[ALVO.out, 800], [ALVO.parcela, 7093.19], [ALVO.set, 500]].sort())
  })

  it('candidatos: exato primeiro, ±3% depois, só desta empresa, só na janela −5/+45', async () => {
    const out = await candidatosDoExtrato(C, { valor: 800, vence: '2026-10-15' }, db)
    expect(out.map((c) => [c.txId, c.exato])).toEqual([[tx.out800, true]])
    const parc = await candidatosDoExtrato(C, { valor: 7093.19, vence: '2026-11-24' }, db)
    expect(parc.map((c) => [c.txId, c.exato, c.valor])).toEqual([[tx.caixa, false, 7125.46]])
  })

  it('automático (só mede): prova ÚNICA e exata → baixa; vários exatos ou nenhum → candidato pro dono', async () => {
    const r = await casarComProvaUnica(C, HOJE, db, { gravar: false })
    expect(r.baixadas).toEqual([{ alvo: ALVO.out, txId: tx.out800 }])
    expect(r.semProva.sort((a, b) => a.alvo.localeCompare(b.alvo))).toEqual(
      [{ alvo: ALVO.set, exatos: 2, aproximados: 0 }, { alvo: ALVO.parcela, exatos: 0, aproximados: 1 }].sort((a, b) => a.alvo.localeCompare(b.alvo)),
    )
    expect(await db.baixaDoRadar.count({ where: { companyId: C } })).toBe(0)
  })
})

describe('⛔⛔ PARTE 1.4 — baixa NUNCA vira conta (perene)', () => {
  it('automático + casar + paguei + desfazer: transactions, agenda, faturas, pontes, DRE e fluxo realizado IDÊNTICOS', async () => {
    const antes = await fotoDeControle()
    const vencidoAntes = (await lerTelaDoFluxo(C, {}, AGORA, db)).radar.vencido
    expect(vencidoAntes.total).toBe(8393.19)

    // ① automático: a fatura de out casa sozinha com o débito de 800
    expect((await casarComProvaUnica(C, HOJE, db, { gravar: true })).baixadas).toHaveLength(1)
    // ② o dono casa a parcela com o débito real (≠ ao centavo: só ele decide)
    await baixar({ companyId: C, alvo: ALVO.parcela, origem: 'CASADA', hoje: HOJE, txId: tx.caixa, userId: 'u1' }, db)
    // ③ o dono diz que pagou a de set por fora
    await baixar({ companyId: C, alvo: ALVO.set, origem: 'DONO', hoje: HOJE, pagoEm: '2026-09-15', userId: 'u1' }, db)

    const t = await lerTelaDoFluxo(C, {}, AGORA, db)
    // zerou de verdade → o vencido some (coluna, pill e painel leem daqui)
    expect(t.radar.vencido.total).toBe(0)
    expect(t.radar.vencido.itens).toEqual([])
    expect(t.baixas.lista.map((b) => [b.alvo, b.origem, b.pagoEm]).sort()).toEqual([
      [ALVO.out, 'EXTRATO', '2026-10-20'], [ALVO.parcela, 'CASADA', '2026-11-19'], [ALVO.set, 'DONO', '2026-09-15'],
    ].sort())
    const rastro = t.baixas.lista.find((b) => b.alvo === ALVO.parcela)!
    expect(rastro.quem).toBe('Caixa · parcela 3/36')
    expect(rastro.prova).toEqual({ data: '2026-11-19', descricao: 'CAIXA ECONOMICA FEDERAL', valor: 7125.46, conta: 'stone' })

    expect(await fotoDeControle()).toEqual(antes)

    // ④ desfazer: a parcela volta pro painel, o débito fica livre de novo; a foto segue idêntica
    await desfazerBaixa({ companyId: C, id: rastro.id, userId: 'u1' }, db)
    const depois = await lerTelaDoFluxo(C, {}, AGORA, db)
    expect(depois.radar.vencido.itens.map((i) => [alvoDoItem(i.id), i.valor])).toEqual([[ALVO.parcela, 7093.19]])
    expect((await candidatosDoExtrato(C, { valor: 7093.19, vence: '2026-11-24' }, db)).map((c) => c.txId)).toEqual([tx.caixa])
    expect(await fotoDeControle()).toEqual(antes)
    // o rastro fica (desfeita carimbada), nada é apagado
    expect((await lerBaixas(C, db)).find((b) => b.id === rastro.id)?.desfeitaEm).toBeTruthy()

    // ⑤ o que CRESCEU depois da baixa volta a aparecer (vencido verdadeiro nunca se esconde)
    await db.transaction.create({ data: { businessCreditCardId: cardId, invoiceMonth: '2026-09', isCardPayment: false, type: 'DEBIT', amount: 100, date: dia('2026-09-03'), description: 'COMPRA ATRASADA', lifecycle: 'EFFECTED', status: 'PENDING', origin: 'PDF_FATURA' } as never })
    const cresceu = await lerTelaDoFluxo(C, {}, AGORA, db)
    expect(cresceu.radar.vencido.itens.map((i) => [alvoDoItem(i.id), i.valor]).sort()).toEqual([[ALVO.parcela, 7093.19], [ALVO.set, 100]].sort())
  })
})

describe('⛔ R150 — as recusas da porta', () => {
  const recusa = async (p: Promise<unknown>, motivo: RegExp) => {
    const e = await p.then(() => null, (x) => x)
    expect(e).toBeInstanceOf(BaixaRecusada)
    expect((e as BaixaRecusada).motivo).toMatch(motivo)
  }
  it('alvo de outra empresa, já baixado, débito da vizinha, débito preso, data no futuro, automático sem exato', async () => {
    await recusa(baixar({ companyId: V, alvo: ALVO.parcela, origem: 'DONO', hoje: HOJE, pagoEm: '2026-11-24' }, db), /não está em aberto/)
    await recusa(baixar({ companyId: C, alvo: ALVO.out, origem: 'DONO', hoje: HOJE, pagoEm: '2026-10-20' }, db), /não está em aberto/)
    await recusa(baixar({ companyId: C, alvo: ALVO.parcela, origem: 'CASADA', hoje: HOJE, txId: tx.vizinha }, db), /não é candidato/)
    await recusa(baixar({ companyId: C, alvo: ALVO.parcela, origem: 'CASADA', hoje: HOJE, txId: tx.out800 }, db), /não é candidato/)
    await recusa(baixar({ companyId: C, alvo: ALVO.parcela, origem: 'CASADA', hoje: HOJE, txId: tx.longe }, db), /não é candidato/)
    await recusa(baixar({ companyId: C, alvo: ALVO.parcela, origem: 'DONO', hoje: HOJE, pagoEm: '2026-12-10' }, db), /futuro/)
    await recusa(baixar({ companyId: C, alvo: ALVO.parcela, origem: 'EXTRATO', hoje: HOJE, txId: tx.caixa }, db), /exato/)
    await recusa(desfazerBaixa({ companyId: V, id: (await lerBaixas(C, db))[0].id }, db), /não encontrada/)
  })
  it('UMA viva por alvo é impossibilidade (índice único), não disciplina', async () => {
    const viva = (await lerBaixas(C, db)).find((b) => !b.desfeitaEm)!
    const dup = await db.baixaDoRadar.create({ data: { companyId: C, alvo: viva.alvo, valor: 1, pagoEm: dia('2026-11-01'), origem: 'DONO', ativa: viva.alvo } }).then(() => null, (e) => e)
    expect((dup as { code?: string })?.code).toBe('P2002')
  })
})
