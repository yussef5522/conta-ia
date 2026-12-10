/**
 * ⭐⭐⭐ O RADAR DE TUDO contra um banco DE VERDADE (SQLite de teste) — R147/R148/R149.
 *
 * Duas casas: a "CAÇULA" (as 4 fontes com os casos negativos: parcela PAGA, contrato ARQUIVADO, conta PAGA,
 * conta da VIZINHA, mês de consórcio JÁ PAGO, regra cujo dia já passou) e a "PROFIT" (extrato parado em
 * novembro, cartão sem fatura com parcelas velhas sem baixa).
 * ⛔⛔ R147④ — LEITURA, NUNCA CONTA: as tabelas são contadas antes e depois de ler a tela — idênticas.
 * ⭐ R149 — os chips somam o SALDO HOJE ao centavo; o CDB tem chip próprio, fora da soma.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { PrismaClient } from '@prisma/client'
import { lerTelaDoFluxo } from '../tela'
import { lerItensDoRadar, fimDaJanela } from '../radar-de-tudo'
import { lerRadar } from '@/lib/contas-pagar/radar'

const db = new PrismaClient()
/** ⚠️ CNPJs exclusivos deste arquivo (0 ocorrências no repo antes dele) */
const CNPJ_A = '08120812000101'
const CNPJ_B = '08120812000102'
const AGORA = new Date('2026-12-08T15:00:00.000Z')
const HOJE = '2026-12-08'
const dia = (s: string) => new Date(`${s}T00:00:00.000Z`)

let A = '', B = ''
const conta: Record<string, string> = {}

async function payable(companyBank: string, venc: string, amount: number, extra: Record<string, unknown> = {}) {
  return db.transaction.create({
    data: { bankAccountId: companyBank, type: 'DEBIT', amount, date: dia(venc), dueDate: dia(venc), description: `boleto ${venc}`, lifecycle: 'PAYABLE', status: 'PENDING', origin: 'MANUAL', ...extra } as never,
  })
}

/** ⚠️ contado SÓ nas 2 casas deste arquivo: outro arquivo rodando em paralelo grava nas mesmas tabelas */
async function contarTudo() {
  const casas = { in: [A, B] }
  const [t, li, f, p, ic, ib] = await Promise.all([
    db.transaction.count({ where: { OR: [{ bankAccount: { companyId: casas } }, { businessCreditCard: { companyId: casas } }] } }),
    db.loanInstallment.count({ where: { loan: { companyId: casas } } }),
    db.faturaCartaoPJ.count({ where: { companyId: casas } }),
    db.parcelaFuturaPJ.count({ where: { companyId: casas } }),
    db.investmentContribution.count({ where: { contract: { companyId: casas } } }),
    db.bankAccount.count({ where: { companyId: casas } }),
  ])
  return { t, li, f, p, ic, ib }
}

beforeAll(async () => {
  await db.company.deleteMany({ where: { cnpj: { in: [CNPJ_A, CNPJ_B] } } })
  A = (await db.company.create({ data: { name: 'Radar Teste A', cnpj: CNPJ_A } })).id
  B = (await db.company.create({ data: { name: 'Radar Teste B', cnpj: CNPJ_B } })).id
  for (const [k, companyId, name, accountType, isActive, balance] of [
    ['banrisul', 'A', 'banrisul', 'CHECKING', true, -5000],
    ['cofre', 'A', 'caixa loja/cofre', 'CASH', true, 3000],
    ['velha', 'A', 'conta velha', 'CHECKING', false, 0],
    ['inativaComSaldo', 'A', 'conta encerrada', 'CHECKING', false, 250],
    ['cdb', 'A', 'CDB · Banrisul', 'INVESTMENT', true, 12000],
    ['sicrediB', 'B', 'sicredi', 'CHECKING', true, 100],
  ] as const) {
    conta[k] = (await db.bankAccount.create({ data: { companyId: companyId === 'A' ? A : B, name, bankName: name, accountType, isActive, balance } })).id
  }
  // o extrato: A tem dezembro; B parou em 30/11
  await db.transaction.create({ data: { bankAccountId: conta.banrisul, type: 'CREDIT', amount: 10, date: dia('2026-12-05'), description: 'PIX', lifecycle: 'EFFECTED', status: 'RECONCILED', origin: 'OFX' } as never })
  await db.transaction.create({ data: { bankAccountId: conta.sicrediB, type: 'CREDIT', amount: 10, date: dia('2026-11-30'), description: 'PIX', lifecycle: 'EFFECTED', status: 'RECONCILED', origin: 'OFX' } as never })

  // ⓐ contas: 1 na janela, 1 vencida, 1 paga (fora), 1 da vizinha (fora)
  await payable(conta.banrisul, '2026-12-10', 1000)
  await payable(conta.banrisul, '2026-11-30', 400)
  await payable(conta.banrisul, '2026-12-12', 777, { paymentDate: dia('2026-12-01') })
  await payable(conta.sicrediB, '2026-12-10', 999)

  // ⓑ empréstimo: paga (fora), parcial (1.500), estimada (~); contrato arquivado (fora)
  const base = { interestRateMonthly: 0.02, termMonths: 24, firstDueDate: dia('2026-11-11'), disbursementDate: dia('2026-10-11'), amortizationSystem: 'PRICE', status: 'ACTIVE' }
  const l1 = await db.loan.create({ data: { companyId: A, lender: 'Sicredi', contractNumber: 'C61', principal: 100000, ...base } as never })
  const l2 = await db.loan.create({ data: { companyId: A, lender: 'Banrisul', contractNumber: 'ARQ', principal: 5000, archivedAt: dia('2026-11-01'), ...base } as never })
  const parc = (loanId: string, number: number, venc: string, payment: number, extra: Record<string, unknown> = {}) =>
    db.loanInstallment.create({ data: { loanId, number, dueDate: dia(venc), openingBalance: 0, interest: 0, amortization: payment, correcao: 0, payment, closingBalance: 0, status: 'OPEN', ...extra } as never })
  // a PAGA do jeito LEGADO (1:1, sem paidTotal): só o status a tira — sem ele, cobraria 2.222 de novo
  await parc(l1.id, 1, '2026-11-11', 2222, { status: 'PAID', paidDate: dia('2026-11-11') })
  await parc(l1.id, 2, '2026-12-15', 2000, { paidTotal: 500 })
  await parc(l1.id, 3, '2027-01-15', 2100, { isEstimate: true })
  await parc(l2.id, 1, '2026-12-20', 888)

  // ⓒ cartão: fatura de nov 3.000 com 1.000 pago (falta 2.000, venceu 15/11) + parcelas futuras dez/jan
  const card = await db.businessCreditCard.create({ data: { companyId: A, name: 'Carter banrisul', creditLimit: 60000, closingDay: 5, dueDay: 15 } })
  await db.transaction.create({ data: { businessCreditCardId: card.id, invoiceMonth: '2026-11', isCardPayment: false, type: 'DEBIT', amount: 3000, date: dia('2026-10-20'), description: 'COMPRAS', lifecycle: 'EFFECTED', status: 'PENDING', origin: 'PDF_FATURA' } as never })
  await db.transaction.create({ data: { bankAccountId: conta.banrisul, businessCreditCardId: card.id, isCardPayment: true, paidInvoiceMonth: '2026-11', type: 'DEBIT', amount: 1000, date: dia('2026-11-15'), description: 'PAG FATURA', lifecycle: 'EFFECTED', status: 'RECONCILED', origin: 'OFX' } as never })
  const pf = (cardId: string, companyId: string, mes: string, valor: number, extra: Record<string, unknown> = {}) =>
    db.parcelaFuturaPJ.create({ data: { companyId, cardId, grupo: `g-${mes}-${valor}`, descricao: 'LOJA 02/03', numero: 2, total: 3, valor, mes, origemTxId: 'x', ...extra } })
  await pf(card.id, A, '2026-12', 300)
  await pf(card.id, A, '2027-01', 300)

  // ⓓ consórcio: dez JÁ PAGO (pula), jan entra; a regra do dia 3 não vira vencido em dez
  const cons = await db.investmentContract.create({ data: { companyId: A, nome: 'Consórcio Banrisul', tipo: 'CONSORCIO', valorParcela: 500, diaDoMes: 9 } })
  await db.investmentContract.create({ data: { companyId: A, nome: 'Capitalização RG', tipo: 'CAPITALIZACAO', valorParcela: 70, diaDoMes: 3 } })
  const pagoDez = await db.transaction.create({ data: { bankAccountId: conta.banrisul, type: 'DEBIT', amount: 500, date: dia('2026-12-02'), description: 'CONSORCIO', lifecycle: 'EFFECTED', status: 'RECONCILED', origin: 'OFX' } as never })
  await db.investmentContribution.create({ data: { contractId: cons.id, transactionId: pagoDez.id, competencia: '2026-12', valor: 500 } })

  // B (o formato MEDIDO na Profit em 08/12): UMA fatura antiga registrada (jul) + parcelas de set/out sem baixa —
  // a carteira as trata como "futuras pelo ciclo" já vencidas: resto parado 350 (a cancelada fora), nunca VENCIDO.
  // E um 2º cartão SEM fatura nenhuma, com parcela de ago sem baixa: resto 40 pelo outro caminho.
  const cardB = await db.businessCreditCard.create({ data: { companyId: B, name: 'caixa', creditLimit: 10000, closingDay: 5, dueDay: 15 } })
  await db.faturaCartaoPJ.create({ data: { companyId: B, cardId: cardB.id, mes: '2026-07', origem: 'IMPORT', totalDeclarado: 0 } })
  await pf(cardB.id, B, '2026-09', 200)
  await pf(cardB.id, B, '2026-10', 150)
  await pf(cardB.id, B, '2026-10', 99, { canceladaEm: dia('2026-10-20') })
  const cardB2 = await db.businessCreditCard.create({ data: { companyId: B, name: 'nubank', creditLimit: 1000, closingDay: 1, dueDay: 8 } })
  await pf(cardB2.id, B, '2026-08', 40)
})

afterAll(async () => {
  await db.company.deleteMany({ where: { cnpj: { in: [CNPJ_A, CNPJ_B] } } })
  await db.$disconnect()
})

describe('⛔⛔ R147④ — LEITURA, NUNCA CONTA', () => {
  it('ler as duas telas inteiras não grava nada (tabelas idênticas antes × depois)', async () => {
    const antes = await contarTudo()
    await lerTelaDoFluxo(A, {}, AGORA, db)
    await lerTelaDoFluxo(B, {}, AGORA, db)
    expect(await contarTudo()).toEqual(antes)
  })
})

describe('R147 — as 4 fontes da casa A', () => {
  it('o VENCIDO: a conta de 30/11 + a fatura de nov (falta 2.000) — a regra de consórcio NÃO vence', async () => {
    const t = await lerTelaDoFluxo(A, {}, AGORA, db)
    expect(t.radar.vencido.porFonte).toEqual({ conta: 400, emprestimo: 0, cartao: 2000, consorcio: 0 })
    expect(t.radar.vencido.total).toBe(2400)
  })
  it('dezembro (08–31): conta 1.000 · parcela 1.500 (payment − paidTotal) · cartão 300 · consórcio 0 (dez já pago)', async () => {
    const t = await lerTelaDoFluxo(A, {}, AGORA, db)
    expect(t.radar.esteMes.porFonte).toEqual({ conta: 1000, emprestimo: 1500, cartao: 300, consorcio: 0 })
    expect(t.radar.dias.find((d) => d.dia === '2026-12-15')?.porFonte).toEqual({ conta: 0, emprestimo: 1500, cartao: 300, consorcio: 0 })
  })
  it('janeiro: parcela estimada (~) · cartão 300 · consórcio 500 + capitalização 70', async () => {
    const t = await lerTelaDoFluxo(A, {}, AGORA, db)
    expect(t.radar.proximoMes.porFonte).toEqual({ conta: 0, emprestimo: 2100, cartao: 300, consorcio: 570 })
    const est = t.radar.semanas.flatMap((s) => s.maiores).filter((i) => i.fonte === 'emprestimo' && i.vence === '2027-01-15')
    expect(est[0]?.estimado).toBe(true)
  })
  it('⛔ fora: a parcela PAGA, o contrato ARQUIVADO, a conta PAGA e a conta da VIZINHA', async () => {
    const { itens } = await lerItensDoRadar(A, HOJE, fimDaJanela(HOJE), db)
    const valores = itens.map((i) => i.valor)
    for (const v of [888, 777, 999, 2222]) expect(valores, String(v)).not.toContain(v)
  })
  it('"se nada entrar" fecha o mês em saldo − dezembro', async () => {
    const t = await lerTelaDoFluxo(A, {}, AGORA, db)
    expect(t.radar.seNadaEntrar.marcos.at(-1)).toEqual({ dia: '2026-12-31', saldo: -1750 - 2800 })
  })
  it('PORTA ÚNICA das contas: o radar de tudo bate com o radar do Contas a Pagar nos mesmos 7 dias', async () => {
    const t = await lerTelaDoFluxo(A, {}, AGORA, db)
    const cp = await lerRadar(db, A, HOJE)
    expect(t.radar.dias.slice(0, 7).map((d) => d.porFonte.conta)).toEqual(cp.dias.slice(0, 7).map((d) => d.v))
  })

  /**
   * ⭐⭐⭐ R153③ (10/12, lei docs/cap-referencia-v1-3.html) — TESTE PERENE: o radar do Contas a Pagar ≡ a fonte
   * CONTAS do fluxo — nos 14 dias, no VENCIDO e no TOTAL em aberto (em prod hoje: 90 · 163.317,55 nos dois).
   */
  it('⭐ R153 — radar das contas ≡ fonte contas do fluxo: 14 dias, vencido e total ao centavo', async () => {
    const t = await lerTelaDoFluxo(A, {}, AGORA, db)
    const cp = await lerRadar(db, A, HOJE)
    expect(cp.dias).toHaveLength(14)
    expect(t.radar.dias).toHaveLength(14)
    expect(t.radar.dias.map((d) => d.porFonte.conta)).toEqual(cp.dias.map((d) => d.v))
    expect(t.radar.vencido.porFonte.conta).toBe(cp.vencido.v)
    const { itens } = await lerItensDoRadar(A, HOJE, '2099-12-31', db)
    const contas = itens.filter((i) => i.fonte === 'conta')
    expect(contas.length).toBe(cp.total.n - cp.semVencimento.n)
    expect(Math.round(contas.reduce((s, i) => s + i.valor, 0) * 100) / 100).toBe(Math.round((cp.total.v - cp.semVencimento.v) * 100) / 100)
    expect(cp.vencido).toMatchObject({ n: 1, v: 400 })
  })
})

describe('⭐ R149 — os chips e o SALDO HOJE na mesma régua', () => {
  it('Σ chips = SALDO HOJE ao centavo; inativa com saldo aparece, inativa zerada não; o CDB fora da soma', async () => {
    const t = await lerTelaDoFluxo(A, {}, AGORA, db)
    expect(t.saldoHoje).toBe(-1750)
    expect(Math.round(t.contas.reduce((s, c) => s + c.saldo, 0) * 100) / 100).toBe(t.saldoHoje)
    expect(t.contas.map((c) => c.nome).sort()).toEqual(['banrisul', 'caixa loja/cofre', 'conta encerrada'])
    expect(t.investimentos).toEqual([{ id: conta.cdb, nome: 'CDB · Banrisul', saldo: 12000 }])
  })
})

describe('os avisos de estado', () => {
  it('A: extrato de dezembro presente e cartão com fatura → nenhum aviso', async () => {
    expect((await lerTelaDoFluxo(A, {}, AGORA, db)).avisos).toEqual({ restoDeCartaoVencido: null, extratoAte: null, resto: [] })
  })
  it('B: extrato parado em 30/11 + resto de cartão 390 (os dois caminhos; a cancelada fora) — NUNCA no VENCIDO; só a conta DELA (999) no radar', async () => {
    const t = await lerTelaDoFluxo(B, {}, AGORA, db)
    expect({ restoDeCartaoVencido: t.avisos.restoDeCartaoVencido, extratoAte: t.avisos.extratoAte }).toEqual({ restoDeCartaoVencido: 390, extratoAte: '2026-11-30' })
    // R150 — o mesmo resto, POR cartão+mês (cada pedaço baixável): Σ = o aviso, ao centavo
    expect(t.avisos.resto.map((i) => [i.quem, i.vence, i.valor])).toEqual([
      ['fatura nubank · ago', '2026-08-08', 40], ['fatura caixa · set', '2026-09-15', 200], ['fatura caixa · out', '2026-10-15', 150],
    ])
    expect(t.radar.vencido.porFonte.cartao).toBe(0)
    expect(t.radar.esteMes.porFonte).toEqual({ conta: 999, emprestimo: 0, cartao: 0, consorcio: 0 })
  })
})
