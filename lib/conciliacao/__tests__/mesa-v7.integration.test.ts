/**
 * ⭐⭐⭐ MESA v7 — AS PROVAS NO BANCO (PARTE 5 da emenda de 01/12/2026, lei v7 P31–P34).
 *
 * Rotas REAIS, banco de teste, item a item:
 *   5.2 · fatura paga a maior (527,82 → PAGA + acréscimo 97,31, NENHUMA transação nova, DRE intocado)
 *       · parcela nomeada ao centavo (a rota de empréstimos → o rádio → o gesto → parcela paga)
 *       · aporte (o RG corrigido ganha palpite; a escolha manual grava o VALOR REAL 669,31; DRE intocado)
 *       · conta garantida (3 pedaços → um OK → vínculo à parcela, NADA em despesa financeira; desfaz junto)
 *       · a vista conta os 7 tipos (contador = soma dos chips) e desfaz cada um pela porta dele
 *   5.3 · equivalência R87: o gesto novo da mesa × o caminho antigo do mesmo tipo, campo a campo
 *   P34 · as curas de ferro: carimbo da rota de Cartões, baixa parcial no desfazer-grupo, a régua de lei
 */
import { describe, it, expect, beforeEach, afterAll, vi } from 'vitest'

const sessao = vi.hoisted(() => ({ ctx: null as unknown, userId: '' }))
vi.mock('@/lib/auth/rbac', async (orig) => ({ ...(await orig<Record<string, unknown>>()), getAuthContext: async () => sessao.ctx }))
vi.mock('@/lib/auth', async (orig) => ({ ...(await orig<Record<string, unknown>>()), getAuthUser: async () => ({ sub: sessao.userId }) }))

import { NextRequest } from 'next/server'
import { prisma } from '@/lib/db'
import { POST as resolverRota } from '@/app/api/conciliacao/resolver/route'
import { POST as casarCartaoRota } from '@/app/api/empresas/[id]/cartoes/[cardId]/casar-pagamento/route'
import { POST as pagarParcelaRota } from '@/app/api/empresas/[id]/emprestimos/[loanId]/parcelas/[number]/route'
import { GET as emprestimosRota } from '@/app/api/empresas/[id]/emprestimos/route'
import { GET as investimentosRota } from '@/app/api/empresas/[id]/investimentos/route'
import { DELETE as excluirContratoRota } from '@/app/api/empresas/[id]/investimentos/[contratoId]/route'
import { POST as desfazerRota } from '@/app/api/conciliacao/desfazer-na-mesa/route'
import { POST as unpairRota } from '@/app/api/transferencias/[groupId]/unpair/route'
import { corpoDoGesto } from '../prontos'
import { opcoesDeContrato, opcoesDeAporte, type EmprestimoDaLista, type InvestimentoDaLista } from '../sub-portas'
import { pontesDaLinha, alvosDaPonte, ACRESCIMO_DA_FATURA } from '../pontes-da-mesa'
import { gruposDaContaGarantida, parcelaDosPedacos } from '../conta-garantida-na-mesa'
import { lerConciliadas, contarConciliadas, CHIPS_DA_VISTA } from '../conciliadas'
import { lerCaixa } from '../leitura-da-caixa'
import { palpitesDaCaixa } from '../palpites-da-caixa'
import { desfazerGrupo } from '../desfazer-grupo'
import { jaPagoPorConta } from '../aplicar-baixa-parcial'
import { estadoDaFatura } from '@/lib/credit-card-pj/casar-pagamento'
import { computeDreResult } from '@/app/api/empresas/[id]/dre/route'
import { buildPairPendentes } from '@/lib/transfers/build-pair-pendentes'
import { parDeLei, diaDe } from '@/lib/transfers/pareador-de-lei'

const CNPJS = { A: '30112916000177', B: '30112917000188' } // ⚠️ exclusivos deste arquivo
const email = (cnpj: string) => `mesa-v7-${cnpj}@teste.local`
const NOV = { de: '2026-11-01', ate: '2026-11-30' }

async function limpar(cnpj: string) {
  const co = await prisma.company.findFirst({ where: { cnpj }, select: { id: true } })
  if (co) {
    const companyId = co.id
    const contas = (await prisma.bankAccount.findMany({ where: { companyId }, select: { id: true } })).map((c) => c.id)
    const cartoes = (await prisma.businessCreditCard.findMany({ where: { companyId }, select: { id: true } })).map((c) => c.id)
    await prisma.auditLog.deleteMany({ where: { companyId } })
    await prisma.conciliacaoBaixaParcial.deleteMany({ where: { companyId } })
    await prisma.conciliacaoAvulsaConfirmada.deleteMany({ where: { companyId } })
    await prisma.investmentContribution.deleteMany({ where: { contract: { companyId } } })
    await prisma.investmentContract.deleteMany({ where: { companyId } })
    await prisma.loanInstallmentPayment.deleteMany({ where: { installment: { loan: { companyId } } } })
    await prisma.loanInstallment.deleteMany({ where: { loan: { companyId } } })
    await prisma.loan.deleteMany({ where: { companyId } })
    const w = { OR: [{ bankAccountId: { in: contas } }, { businessCreditCardId: { in: cartoes } }, { supplier: { companyId } }] }
    await prisma.transaction.updateMany({ where: w, data: { reconciledWithId: null } })
    await prisma.transaction.deleteMany({ where: w })
    await prisma.faturaCartaoPJ.deleteMany({ where: { companyId } })
    await prisma.businessCreditCard.deleteMany({ where: { companyId } })
    await prisma.userCompany.deleteMany({ where: { companyId } })
    await prisma.company.delete({ where: { id: companyId } }).catch(() => {})
  }
  await prisma.user.deleteMany({ where: { email: email(cnpj) } })
}

async function mundo(cnpj: string) {
  await limpar(cnpj)
  const companyId = (await prisma.company.create({ data: { name: `mesa v7 ${cnpj}`, cnpj }, select: { id: true } })).id
  const user = await prisma.user.create({ data: { email: email(cnpj), name: 'yussef', password: 'x' }, select: { id: true } })
  await prisma.userCompany.create({ data: { userId: user.id, companyId } })
  const ctx = { user: { id: user.id, name: 'yussef', email: email(cnpj) }, company: { id: companyId }, role: { id: 'r', name: 'OWNER', isSystemDefault: true }, permissions: ['*'], requirePermission: () => {} } as never
  const conta = async (name: string) => (await prisma.bankAccount.create({ data: { companyId, name, bankCode: '000', balance: 0 }, select: { id: true } })).id
  const [banrisul, sicredi, stone, caixa] = [await conta('banrisul'), await conta('sicredi'), await conta('stone'), await conta('banco caixa')]
  const cat = async (name: string, dreGroup: string) => (await prisma.category.create({ data: { companyId, name, type: 'EXPENSE', dreGroup }, select: { id: true } })).id
  const tarifas = await cat('Tarifas Bancárias', 'DESPESAS_FINANCEIRAS')
  const outras = await cat('Outras Despesas', 'OUTRAS_DESPESAS')
  const mp = await cat('Matéria-Prima - Alimentos', 'CUSTO_PRODUTO_VENDIDO')
  // o cartão mercado pago com a fatura de novembro: 430,51 (a lei)
  const cardId = (await prisma.businessCreditCard.create({ data: { companyId, name: 'mercado pago', creditLimit: 5000, closingDay: 5, dueDay: 25 }, select: { id: true } })).id
  await prisma.transaction.create({ data: { businessCreditCardId: cardId, invoiceMonth: '2026-11', isCardPayment: false, type: 'DEBIT', amount: 430.51, date: new Date('2026-10-20T12:00:00Z'), description: 'COMPRAS DE NOVEMBRO', lifecycle: 'EFFECTED', status: 'PENDING', origin: 'PDF_FATURA' } })
  // os contratos (PRE, agenda do banco) — a parcela CEF nº34 e a Sicredi nº24 da lei
  const contrato = async (lender: string, contractNumber: string, bankAccountId: string, n: number, payment: number, venc: string) => {
    const loan = await prisma.loan.create({ data: { companyId, bankAccountId, lender, contractNumber, principal: 100000, interestRateMonthly: 0.01, rateType: 'PRE', termMonths: 60, disbursementDate: new Date('2024-01-15T00:00:00Z'), firstDueDate: new Date('2024-02-15T00:00:00Z'), amortizationSystem: 'PRICE', scheduleSource: 'IMPORTED', installmentsPaidBefore: n - 1, status: 'ACTIVE' }, select: { id: true } })
    const juros = Math.round(payment * 0.1 * 100) / 100
    await prisma.loanInstallment.create({ data: { loanId: loan.id, number: n, dueDate: new Date(`${venc}T00:00:00Z`), openingBalance: 50000, interest: juros, amortization: Math.round((payment - juros) * 100) / 100, correcao: 0, payment, closingBalance: 40000, status: 'OPEN' } })
    return loan.id
  }
  const cef = await contrato('Caixa Econômica Federal', 'SIEMP-0034', caixa, 34, 2988.34, '2026-11-27')
  const sic = await contrato('Sicredi', 'C41022227-1', sicredi, 24, 10234.35, '2026-11-25')
  // os contratos de investimento (o RG já CORRIGIDO: 297,84) e o consórcio do banco caixa (parcela 642,95)
  const rg = (await prisma.investmentContract.create({ data: { companyId, bankAccountId: banrisul, nome: 'Capitalização RG 297.84', tipo: 'CAPITALIZACAO', valorParcela: 297.84, diaDoMes: 2 }, select: { id: true } })).id
  const cbc = (await prisma.investmentContract.create({ data: { companyId, bankAccountId: caixa, nome: 'Consórcio Banco Caixa', tipo: 'CONSORCIO', valorParcela: 642.95, diaDoMes: 10 }, select: { id: true } })).id
  const linha = async (bank: string, valor: number, desc: string, dia: string, extra: Record<string, unknown> = {}) => (await prisma.transaction.create({
    data: { bankAccountId: bank, type: 'DEBIT', amount: valor, description: desc, date: new Date(`${dia}T12:00:00Z`), lifecycle: 'EFFECTED', status: 'PENDING', origin: 'OFX', ...extra },
    select: { id: true },
  })).id
  const L = {
    mp: await linha(banrisul, 527.82, 'PIX - MERCADO PAGO INSTITUICAO DE PAGAMENTO', '2026-11-23'),
    cef: await linha(caixa, 2988.34, 'DEBITO PRESTA SIEMP', '2026-11-27'),
    rg: await linha(banrisul, 297.84, 'CAPITALIZACAO RIO GRANDE', '2026-11-02'),
    cons: await linha(caixa, 669.31, 'ADMINISTRADORA DE CONSORCIO NAC', '2026-11-10'),
    p1: await linha(sicredi, 7353.39, 'AMORTIZACAO CONTRATO-C61022527', '2026-11-25'),
    p2: await linha(sicredi, 2636.78, 'LIQUIDACAO CONTRATO-C61022527', '2026-11-25'),
    p3: await linha(sicredi, 244.18, 'LIQUIDACAO CONTRATO-C61022527', '2026-11-25'),
    tar: await linha(sicredi, 89.9, 'TAR MANUT CONTA', '2026-11-27', { categoryId: outras }),
    lat: await linha(stone, 2361.25, 'LATICINIOS SANTO CRISTO - Pagamento', '2026-11-30'),
    pac: await linha(sicredi, 49.9, 'TAR PACOTE SERVICOS', '2026-11-25'),
  }
  // a transferência já pareada (o par que o pareador gravou): saída banrisul → entrada stone
  const tOut = await linha(banrisul, 15000, 'PIX ENVIADO - CONTA STONE', '2026-11-28', { type: 'TRANSFER', transferGroupId: `tx_v7_${cnpj}`, transferDirection: 'OUT', status: 'RECONCILED' })
  const tIn = await linha(stone, 15000, 'PIX RECEBIDO - CONTA BANRISUL', '2026-11-28', { type: 'TRANSFER', transferGroupId: `tx_v7_${cnpj}`, transferDirection: 'IN', status: 'RECONCILED' })
  // a conta a pagar do laticínio (com categoria — casa sem pedir nome)
  const supLat = (await prisma.supplier.create({ data: { companyId, razaoSocial: 'LATICINIOS SANTO CRISTO' }, select: { id: true } })).id
  const cLat = (await prisma.transaction.create({ data: { type: 'DEBIT', amount: 2361.25, description: 'LATICINIOS SANTO CRISTO', date: new Date('2026-11-26T00:00:00Z'), dueDate: new Date('2026-11-26T00:00:00Z'), lifecycle: 'PAYABLE', status: 'PENDING', origin: 'ESTOQUE_NF', supplierId: supLat, categoryId: mp }, select: { id: true } })).id
  return { cnpj, companyId, userId: user.id, ctx, banrisul, sicredi, stone, caixa, tarifas, outras, mp, cardId, cef, sic, rg, cbc, L, tOut, tIn, cLat, groupId: `tx_v7_${cnpj}` }
}
type M = Awaited<ReturnType<typeof mundo>>
let m: M
const entrar = (w: M) => { sessao.ctx = w.ctx; sessao.userId = w.userId }
beforeEach(async () => { m = await mundo(CNPJS.A); entrar(m) })
afterAll(async () => { await limpar(CNPJS.A); await limpar(CNPJS.B) })

const req = (url: string, method = 'GET', body?: unknown) => new NextRequest(`http://t${url}`, { method, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) })
/** ⭐ o OK da mesa: o corpo que `corpoDoGesto` monta (a mesma régua da linha) pela rota de sempre */
async function gesto(w: M, txId: string, acao: Parameters<typeof corpoDoGesto>[2], alvo: Record<string, unknown> = {}, categoryId: string | null = null) {
  const r = await resolverRota(req('/api/conciliacao/resolver', 'POST', corpoDoGesto(w.companyId, txId, acao, alvo, { categoryId, diferenca: null, distanciaAceita: null })))
  const j = await r.json()
  if (r.status !== 200) throw new Error(`${acao}: ${r.status} ${j.erro}`)
  return j
}
async function desfazer(w: M, txId: string, esperado: string) {
  const r = await desfazerRota(req('/api/conciliacao/desfazer-na-mesa', 'POST', { empresaId: w.companyId, txId, categoriaAnterior: null, esperado }))
  const j = await r.json()
  if (r.status !== 200) throw new Error(`desfazer ${esperado}: ${r.status} ${j.erro}`)
  return j
}
const contratosDaRota = async (w: M) => opcoesDeContrato(((await (await emprestimosRota(req(`/api/empresas/${w.companyId}/emprestimos`), { params: Promise.resolve({ id: w.companyId }) } as never)).json()).loans ?? []) as EmprestimoDaLista[])
const investimentosDaRota = async (w: M) => ((await (await investimentosRota(req(`/api/empresas/${w.companyId}/investimentos`), { params: Promise.resolve({ id: w.companyId }) } as never)).json()).contratos ?? []) as (InvestimentoDaLista & { id: string; totalAportado: number })[]
const contarTx = (w: M) => prisma.transaction.count({ where: { OR: [{ bankAccount: { companyId: w.companyId } }, { businessCreditCardId: w.cardId }, { supplier: { companyId: w.companyId } }] } })
const dreCru = async (w: M) => (await computeDreResult(w.companyId, {
  startDate: new Date('2026-11-01T00:00:00Z'), endDate: new Date('2026-11-30T23:59:59Z'), regime: 'cash', view: 'realizado',
  searchRange: { start: new Date('2026-11-01T00:00:00Z'), end: new Date('2026-11-30T23:59:59Z') }, comparison: undefined,
} as never)) as unknown as { metadata: unknown; uncategorized: { total: number; transactionCount: number } }
/** ⭐ o DRE que importa: tudo menos o carimbo de hora (`metadata`) e o balde "a classificar" (`uncategorized`, conferido à parte) */
const dre = async (w: M) => { const { metadata: _m, uncategorized: _u, ...resto } = await dreCru(w); return JSON.stringify(resto) }
const linhaDB = (id: string) => prisma.transaction.findUniqueOrThrow({ where: { id }, select: { status: true, categoryId: true, isCardPayment: true, businessCreditCardId: true, paidInvoiceMonth: true, notes: true } })
const parcela = (loanId: string, number: number) => prisma.loanInstallment.findFirstOrThrow({ where: { loanId, number }, select: { status: true, paidTotal: true, paidDate: true, payments: { select: { transactionId: true, amount: true } } } })

describe('5.2 · R116 — a fatura paga a maior: PAGA no cartão, acréscimo gravado, nenhuma transação nova, DRE intocado', () => {
  it('527,82 contra a fatura de 430,51 → PAGA + acréscimo 97,31 (o destino PADRÃO da porta); e o desfazer devolve TUDO', async () => {
    const [txAntes, dreAntes, aClassificar] = [await contarTx(m), await dre(m), (await dreCru(m)).uncategorized]
    // o corpo que a porta da mesa monta (gestoDaPonte / o palpite): motivo OUTRO dito "acréscimo da fatura"
    await gesto(m, m.L.mp, 'PGTO_CARTAO', { cardId: m.cardId, invoiceMonth: '2026-11', diferencaAceita: 97.31, motivoDaDiferenca: 'OUTRO', motivoLivre: ACRESCIMO_DA_FATURA })
    const f = await estadoDaFatura(prisma, m.cardId, '2026-11')
    expect(f.estado).toBe('paga'); expect(f.acrescimo).toBe(97.31); expect(f.falta).toBe(0)
    expect(await contarTx(m)).toBe(txAntes) // ⛔ R89: nenhuma transação nova (o acréscimo NÃO é despesa financeira)
    expect(await dre(m)).toBe(dreAntes)
    // a linha SAI do "a classificar" (pagamento de fatura nunca foi despesa) — e só ela
    const depoisDoGesto = (await dreCru(m)).uncategorized
    expect(Math.round((aClassificar.total - depoisDoGesto.total) * 100) / 100).toBe(527.82)
    expect(aClassificar.transactionCount - depoisDoGesto.transactionCount).toBe(1)
    expect((await linhaDB(m.L.mp)).status).toBe('RECONCILED')
    // ⭐ R115 — o desfazer (a porta da vista) devolve o acréscimo, a nota e o status
    await desfazer(m, m.L.mp, 'FATURA')
    const depois = await estadoDaFatura(prisma, m.cardId, '2026-11')
    expect(depois.acrescimo).toBe(0); expect(depois.estado).not.toBe('paga'); expect(depois.falta).toBe(430.51)
    const l = await linhaDB(m.L.mp)
    expect(l).toMatchObject({ status: 'PENDING', isCardPayment: false, businessCreditCardId: null, paidInvoiceMonth: null, notes: null })
    expect((await prisma.faturaCartaoPJ.findFirst({ where: { cardId: m.cardId, mes: '2026-11' }, select: { acrescimoMotivo: true } }))?.acrescimoMotivo ?? null).toBeNull()
  })
})

describe('5.2 · R116 — a parcela NOMEADA no rádio, ao centavo, ponta a ponta', () => {
  it('a rota de empréstimos dá o "quanto falta" → o rádio nomeia "CEF · nº 34" → o gesto paga a parcela pelo motor de sempre', async () => {
    const contratos = await contratosDaRota(m)
    const pontes = pontesDaLinha('SAIDA', 'DEBITO PRESTA SIEMP', 2988.34, { cartoes: [], contratos, investimentos: [] })
    expect(pontes[0].texto).toBe('parcela de empréstimo → CEF · nº 34')
    expect(pontes[0].candidato?.id).toBe(m.cef)
    await gesto(m, m.L.cef, 'PARCELA_EMPRESTIMO', { loanId: m.cef, installmentNumber: 34 })
    const p = await parcela(m.cef, 34)
    expect(p.status).toBe('PAID'); expect(p.paidTotal).toBe(2988.34); expect(p.payments).toEqual([{ transactionId: m.L.cef, amount: 2988.34 }])
    expect((await linhaDB(m.L.cef)).status).toBe('RECONCILED')
    // a tela de empréstimos vê: a CEF não tem mais próxima em aberto
    expect((await contratosDaRota(m)).find((c) => c.id === m.cef)).toBeUndefined()
  })
})

describe('5.2 · R116 — o aporte: o RG corrigido ganha palpite; a escolha manual grava o VALOR REAL; DRE intocado', () => {
  it('com a parcela 29.784 (o cadastro errado de prod) NÃO há palpite; com 297,84, há — e é o RG', async () => {
    const palpite = async () => {
      const { rows } = await lerCaixa(m.companyId, prisma)
      return (await palpitesDaCaixa(m.companyId, rows.filter((r) => r.id === m.L.rg), prisma)).get(m.L.rg) ?? null
    }
    await prisma.investmentContract.update({ where: { id: m.rg }, data: { valorParcela: 29784 } })
    expect((await palpite())?.acao).not.toBe('APORTE_INVESTIMENTO')
    await prisma.investmentContract.update({ where: { id: m.rg }, data: { valorParcela: 297.84 } })
    const p = await palpite()
    expect(p?.acao).toBe('APORTE_INVESTIMENTO'); expect(p?.alvo.contractId).toBe(m.rg)
  })
  it('669,31 no Consórcio Banco Caixa (parcela 642,95): o seletor mostra Δ 26,36 e o aporte grava 669,31; DRE intocado; patrimônio soma', async () => {
    const dreAntes = await dre(m)
    const invs = await investimentosDaRota(m)
    const alvos = alvosDaPonte('APORTE', 669.31, { cartoes: [], contratos: [], investimentos: opcoesDeAporte(invs) })
    expect(alvos[0]).toMatchObject({ id: m.cbc, delta: 26.36 })
    await gesto(m, m.L.cons, 'APORTE_INVESTIMENTO', { contractId: m.cbc })
    expect((await prisma.investmentContribution.findUniqueOrThrow({ where: { transactionId: m.L.cons }, select: { valor: true } })).valor).toBe(669.31)
    expect((await investimentosDaRota(m)).find((c) => c.id === m.cbc)?.totalAportado).toBe(669.31)
    expect(await dre(m)).toBe(dreAntes)
  })
  it('⭐ EXCLUIR o contrato (lei do dono): os aportes voltam pela porta do desfazer e as linhas voltam pra mesa — o extrato não some', async () => {
    await gesto(m, m.L.cons, 'APORTE_INVESTIMENTO', { contractId: m.cbc })
    const r = await excluirContratoRota(req(`/api/empresas/${m.companyId}/investimentos/${m.cbc}`, 'DELETE'), { params: Promise.resolve({ id: m.companyId, contratoId: m.cbc }) } as never)
    expect(r.status).toBe(200)
    expect(await prisma.investmentContract.count({ where: { id: m.cbc } })).toBe(0)
    expect(await prisma.transaction.count({ where: { id: m.L.cons } })).toBe(1)
    expect((await linhaDB(m.L.cons)).status).toBe('PENDING')
    expect(await prisma.auditLog.count({ where: { companyId: m.companyId, entityType: 'InvestmentContract', action: 'DELETE' } })).toBe(1)
  })
})

describe('5.2 · R117 — a conta garantida: 3 pedaços do dia → um OK → a parcela do contrato principal', () => {
  const pedacos = (w: M) => [w.L.p1, w.L.p2, w.L.p3]
  async function oGrupo(w: M) {
    const { rows, nomeConta } = await lerCaixa(w.companyId, prisma)
    return gruposDaContaGarantida(rows.map((r) => ({ id: r.id, descricao: r.description ?? '', data: diaDe(r.date), conta: nomeConta.get(r.bankAccountId ?? '') ?? null, valor: -Math.abs(r.amount), sentido: 'SAIDA' as const })))
  }
  it('os 3 aparecem juntos (Σ 10.234,35), o candidato é a Sicredi nº 24, o OK casa os 3 — e NADA vira despesa financeira', async () => {
    const g = await oGrupo(m)
    expect(g).toHaveLength(1); expect(g[0].soma).toBe(10234.35); expect(g[0].pedacos.map((p) => p.id).sort()).toEqual(pedacos(m).sort())
    const c = parcelaDosPedacos(g[0].soma, await contratosDaRota(m))
    expect(c).toMatchObject({ id: m.sic, parcela: 24 })
    const txAntes = await contarTx(m)
    // o OK da mesa (Execucao PEDACOS): a rota do detalhe do contrato com os transactionIds
    const r = await pagarParcelaRota(req(`/api/empresas/${m.companyId}/emprestimos/${m.sic}/parcelas/24`, 'POST', { transactionIds: g[0].pedacos.map((p) => p.id) }), { params: Promise.resolve({ id: m.companyId, loanId: m.sic, number: '24' }) } as never)
    expect(r.status).toBe(200)
    const p = await parcela(m.sic, 24)
    expect(p.status).toBe('PAID'); expect(p.paidTotal).toBe(10234.35); expect(p.payments).toHaveLength(3)
    expect(await contarTx(m)).toBe(txAntes)
    expect(await prisma.transaction.count({ where: { bankAccount: { companyId: m.companyId }, OR: [{ origin: 'ADJUSTMENT' }, { reconcileGroupId: { startsWith: 'dif-' } }] } })).toBe(0)
    // ⭐ P34 — o carimbo: os 3 pedaços RECONCILED (a rota do contrato também carimba agora) + rastro por linha
    for (const id of pedacos(m)) expect((await linhaDB(id)).status).toBe('RECONCILED')
    expect(await prisma.auditLog.count({ where: { companyId: m.companyId, entityId: { in: pedacos(m) }, metadata: { contains: '"gesto":"PARCELA_EMPRESTIMO"' } } })).toBe(3)
    // ⭐ o desfazer de UM pedaço devolve o GESTO inteiro (os 3 do dia) — parcela reaberta, linhas PENDING
    await desfazer(m, m.L.p2, 'PARCELA')
    const d = await parcela(m.sic, 24)
    expect(d.status).toBe('OPEN'); expect(d.payments).toHaveLength(0)
    for (const id of pedacos(m)) expect((await linhaDB(id)).status).toBe('PENDING')
  })
})

describe('5.3 · R87 — o gesto novo da mesa grava IDÊNTICO ao caminho antigo do mesmo tipo', () => {
  /** o retrato do que o gesto escreveu, com os ids trocados por rótulos */
  async function retrato(w: M) {
    const rot = new Map<string, string>([[w.cardId, 'CARD'], [w.sic, 'SIC'], [w.cef, 'CEF'], ...Object.entries(w.L).map(([k, v]) => [v, k] as [string, string])])
    const n = (x: unknown): unknown => (typeof x === 'string' && rot.has(x) ? rot.get(x) : Array.isArray(x) ? x.map(n) : x && typeof x === 'object' && !(x instanceof Date) ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, n(v)])) : x)
    const linhas = await prisma.transaction.findMany({ where: { id: { in: [w.L.mp, w.L.p1, w.L.p2, w.L.p3] } }, orderBy: { amount: 'asc' }, select: { id: true, status: true, categoryId: true, isCardPayment: true, businessCreditCardId: true, paidInvoiceMonth: true, notes: true, reconcileGroupId: true } })
    const fatura = await prisma.faturaCartaoPJ.findMany({ where: { cardId: w.cardId }, select: { mes: true, acrescimo: true, acrescimoMotivo: true, origem: true } })
    const parc = await prisma.loanInstallment.findMany({ where: { loanId: w.sic }, select: { number: true, status: true, paidTotal: true, paidInterest: true, paidPenalty: true, realPayment: true, payments: { orderBy: { amount: 'asc' }, select: { transactionId: true, amount: true } } } })
    const tx = await contarTx(w)
    return n({ linhas, fatura, parc, tx })
  }
  it('fatura a maior: mesa (corpoDoGesto da ponte) × tela antiga (o corpo cru do onGesto) → banco idêntico', async () => {
    const B = await mundo(CNPJS.B)
    // A — a mesa
    entrar(m)
    await gesto(m, m.L.mp, 'PGTO_CARTAO', { cardId: m.cardId, invoiceMonth: '2026-11', diferencaAceita: 97.31, motivoDaDiferenca: 'OUTRO', motivoLivre: ACRESCIMO_DA_FATURA })
    // B — a tela antiga: `onGesto(l, 'PGTO_CARTAO', alvo)` → POST { empresaId, txId, acao, ...alvo }
    entrar(B)
    const r = await resolverRota(req('/api/conciliacao/resolver', 'POST', { empresaId: B.companyId, txId: B.L.mp, acao: 'PGTO_CARTAO', cardId: B.cardId, invoiceMonth: '2026-11', diferencaAceita: 97.31, motivoDaDiferenca: 'OUTRO', motivoLivre: ACRESCIMO_DA_FATURA }))
    expect(r.status).toBe(200)
    expect(await retrato(m)).toEqual(await retrato(B))
  })
  it('conta garantida: o OK da mesa × o "marcar paga" do detalhe do contrato → banco idêntico (a mesma rota, o mesmo corpo)', async () => {
    const B = await mundo(CNPJS.B)
    entrar(m)
    await pagarParcelaRota(req('/x', 'POST', { transactionIds: [m.L.p1, m.L.p2, m.L.p3] }), { params: Promise.resolve({ id: m.companyId, loanId: m.sic, number: '24' }) } as never)
    entrar(B)
    // o candidatos-dialog do detalhe manda os ids do grupo do dia na ordem dele
    await pagarParcelaRota(req('/x', 'POST', { transactionIds: [B.L.p3, B.L.p1, B.L.p2] }), { params: Promise.resolve({ id: B.companyId, loanId: B.sic, number: '24' }) } as never)
    expect(await retrato(m)).toEqual(await retrato(B))
  })
})

describe('5.2 · R118 — a vista conta os 7 tipos (contador = soma dos chips) e desfaz cada um pela porta dele', () => {
  it('7 tipos com alvo; a contagem da porta = a soma dos chips; desfazer parcela · fatura · aporte · transferência · categoria; reload mantém', async () => {
    // os gestos (um de cada tipo)
    await gesto(m, m.L.lat, 'CASAR_PAGAR', { contaIds: [m.cLat] })
    await gesto(m, m.L.pac, 'AVULSA_CONFIRMADA', { motivoLivre: 'tarifa mensal' }, m.tarifas)
    await gesto(m, m.L.cef, 'PARCELA_EMPRESTIMO', { loanId: m.cef, installmentNumber: 34 })
    await gesto(m, m.L.mp, 'PGTO_CARTAO', { cardId: m.cardId, invoiceMonth: '2026-11', diferencaAceita: 97.31, motivoDaDiferenca: 'OUTRO', motivoLivre: ACRESCIMO_DA_FATURA })
    await gesto(m, m.L.cons, 'APORTE_INVESTIMENTO', { contractId: m.cbc })
    await gesto(m, m.L.tar, 'CATEGORIA', {}, m.tarifas) // ⭐ tinha "Outras Despesas" antes — o rastro guarda (ANTES_DO_GESTO)
    const v = await lerConciliadas(prisma, { companyId: m.companyId, ...NOV })
    expect(v.contagens).toMatchObject({ casamento: 1, avulsa: 1, parcela: 1, fatura: 1, aporte: 1, transferencia: 2, categoria: 1 })
    const soma = CHIPS_DA_VISTA.reduce((s, k) => s + v.contagens[k], 0)
    expect(v.contagens.todas).toBe(soma)
    expect((await contarConciliadas(prisma, m.companyId, NOV.de, NOV.ate)).noPeriodo).toBe(soma) // o número da PORTA
    const por = (id: string) => v.itens.find((i) => i.linhaId === id)!
    expect(por(m.L.cef)).toMatchObject({ tipo: 'parcela', alvo: 'contrato Caixa Econômica Federal · parcela nº 34', desfazer: { modo: 'mesa', esperado: 'PARCELA' } })
    expect(por(m.L.mp)).toMatchObject({ tipo: 'fatura', alvo: 'mercado pago · fatura nov/2026' })
    expect(por(m.L.cons)).toMatchObject({ tipo: 'aporte', alvo: 'Consórcio Banco Caixa · aporte nov/2026' })
    expect(por(m.tOut)).toMatchObject({ tipo: 'transferencia', alvo: 'par: entrada 15.000,00 na stone · 28/11', desfazer: { modo: 'unpair', esperado: null } })
    expect(por(m.tOut).valor).toBe(-15000)
    expect(por(m.L.tar)).toMatchObject({ tipo: 'categoria', alvo: 'categoria dada: Tarifas Bancárias' })
    expect(por(m.L.tar).efeitoDoDesfazer).toContain('a categoria volta pra Outras Despesas')
    expect(por(m.L.cef).quem).toBe('yussef')
    // reload: a mesma leitura devolve o mesmo
    expect(await lerConciliadas(prisma, { companyId: m.companyId, ...NOV })).toEqual(v)

    // ── os desfazeres, cada um pela porta DELE, conferidos no banco ──
    await desfazer(m, m.L.cef, 'PARCELA')
    expect((await parcela(m.cef, 34)).status).toBe('OPEN'); expect((await linhaDB(m.L.cef)).status).toBe('PENDING')
    await desfazer(m, m.L.mp, 'FATURA')
    expect((await estadoDaFatura(prisma, m.cardId, '2026-11')).estado).not.toBe('paga')
    await desfazer(m, m.L.cons, 'APORTE')
    expect(await prisma.investmentContribution.count({ where: { transactionId: m.L.cons } })).toBe(0)
    const u = await unpairRota(req(`/api/transferencias/${m.groupId}/unpair`, 'POST', { naoEPar: true }), { params: Promise.resolve({ groupId: m.groupId }) } as never)
    expect(u.status).toBe(200)
    for (const id of [m.tOut, m.tIn]) expect(await prisma.transaction.findUniqueOrThrow({ where: { id }, select: { transferGroupId: true, status: true } })).toEqual({ transferGroupId: null, status: 'PENDING' })
    await desfazer(m, m.L.tar, 'CATEGORIA')
    expect((await linhaDB(m.L.tar)).categoryId).toBe(m.outras) // ⭐ a categoria ANTERIOR de volta (do rastro, não do cliente)
    // ⛔ a trava: o mesmo desfazer de novo RECUSA e nada muda
    await expect(desfazer(m, m.L.cef, 'PARCELA')).rejects.toThrow(/já não está conciliada assim/)
    const depois = await lerConciliadas(prisma, { companyId: m.companyId, ...NOV })
    expect(depois.contagens).toMatchObject({ casamento: 1, avulsa: 1, parcela: 0, fatura: 0, aporte: 0, transferencia: 0 })
  })
  it('⛔ só-categoria ANTIGA (sem o rastro do antes): o desfazer DECLARA e a linha volta sem categoria — o passado não se reprocessa', async () => {
    await prisma.transaction.update({ where: { id: m.L.tar }, data: { categoryId: m.tarifas, status: 'RECONCILED' } }) // categorizada "antes da v7"
    const j = await desfazer(m, m.L.tar, 'CATEGORIA')
    expect(j.efeito).toContain('categoria anterior não guardada à época')
    expect(await linhaDB(m.L.tar)).toMatchObject({ categoryId: null, status: 'PENDING' })
    const rastro = await prisma.auditLog.findFirst({ where: { companyId: m.companyId, entityId: m.L.tar, metadata: { contains: '"gesto":"DESFAZER"' } }, select: { metadata: true } })
    expect(JSON.parse(rastro!.metadata!).naoDevolvido).toEqual(['categoria anterior não guardada à época — a linha volta sem categoria'])
  })
})

describe('P34 · as curas de ferro, no banco', () => {
  it('4.1 — casar pela tela de CARTÕES carimba a linha (o caso de 16/11: fatura PAGA e linha "Pendente")', async () => {
    const pag = (await prisma.transaction.create({ data: { bankAccountId: m.banrisul, type: 'DEBIT', amount: 430.51, description: 'PAGAMENTO CARTAO DE CREDITO', date: new Date('2026-11-16T12:00:00Z'), lifecycle: 'EFFECTED', status: 'PENDING', origin: 'OFX' }, select: { id: true } })).id
    const r = await casarCartaoRota(req('/x', 'POST', { txId: pag, invoiceMonth: '2026-11' }), { params: Promise.resolve({ id: m.companyId, cardId: m.cardId }) } as never)
    expect(r.status).toBe(200)
    expect((await r.json()).carimbou).toBe(true)
    expect((await linhaDB(pag)).status).toBe('RECONCILED')
    expect((await estadoDaFatura(prisma, m.cardId, '2026-11')).estado).toBe('paga')
  })
  it('4.2 — desfazer o grupo apaga a BAIXA PARCIAL dele (a conta deixa de contar como paga)', async () => {
    const extrato = (await prisma.transaction.create({ data: { bankAccountId: m.stone, type: 'DEBIT', amount: 600, description: 'LATICINIOS - PIX parcial', date: new Date('2026-11-29T12:00:00Z'), lifecycle: 'EFFECTED', status: 'PENDING', origin: 'OFX' }, select: { id: true } })).id
    // ⭐ a baixa do LEGADO, como o criador morto (faxina fase 1) a deixava no banco
    await prisma.conciliacaoBaixaParcial.create({ data: { companyId: m.companyId, payableId: m.cLat, extratoId: extrato, valor: 600, reconcileGroupId: `rg_v7_${m.cnpj}` } })
    expect((await jaPagoPorConta([m.cLat], prisma)).get(m.cLat)).toBe(600)
    const r = await desfazerGrupo(prisma, m.ctx, `rg_v7_${m.cnpj}`, [])
    expect(r.baixasDesfeitas).toBe(1)
    expect((await jaPagoPorConta([m.cLat], prisma)).get(m.cLat) ?? 0).toBe(0)
    expect(await prisma.conciliacaoBaixaParcial.count({ where: { companyId: m.companyId } })).toBe(0)
  })
})

describe('P34 · 4.3 — os detectores viram a régua de lei: NENHUM par aceito ontem é recusado hoje (teste-espelho)', () => {
  const linha = (id: string, conta: string, type: string, amount: number, quando: string) => ({ id, bankAccountId: conta, bankAccountCompanyId: 'c', type, amount, date: new Date(quando) })
  it('a régua velha do build-pair-pendentes (≤ 0,01 · ≤ 3×24h) ⊂ parDeLei — varredura de valor e hora', () => {
    let vistos = 0
    for (const dv of [0, 0.004, 0.005, 0.009, 0.01]) {
      for (const horas of [0, 5, 23, 24, 47, 48, 71, 72]) {
        const a = linha('a', 'k1', 'DEBIT', 100, '2026-11-10T10:00:00Z')
        const b = linha('b', 'k2', 'CREDIT', 100 + dv, new Date(Date.parse('2026-11-10T10:00:00Z') + horas * 3_600_000).toISOString())
        const velhaAceitava = Math.abs(a.amount - b.amount) <= 0.01 && Math.abs(a.date.getTime() - b.date.getTime()) / 86_400_000 <= 3
        if (!velhaAceitava) continue
        vistos++
        const lei = parDeLei({ id: 'a', bankAccountId: 'k1', contaDaCasa: true, type: 'DEBIT', amount: a.amount, dia: diaDe(a.date), description: '' }, { id: 'b', bankAccountId: 'k2', contaDaCasa: true, type: 'CREDIT', amount: b.amount, dia: diaDe(b.date), description: '' })
        expect(lei, `Δ${dv} +${horas}h`).toBe(true)
        expect(() => buildPairPendentes({ txA: a, txB: b } as never, 'g')).not.toThrow()
      }
    }
    expect(vistos).toBeGreaterThan(20)
  })
  it('e a régua de lei ACEITA o que a velha recusava: 1,4 centavo, e D+3 com a hora mais tarde', () => {
    expect(() => buildPairPendentes({ txA: linha('a', 'k1', 'DEBIT', 100, '2026-11-10T10:00:00Z'), txB: linha('b', 'k2', 'CREDIT', 100.014, '2026-11-10T10:00:00Z') } as never, 'g')).not.toThrow()
    expect(() => buildPairPendentes({ txA: linha('a', 'k1', 'DEBIT', 100, '2026-11-10T08:00:00Z'), txB: linha('b', 'k2', 'CREDIT', 100, '2026-11-13T20:00:00Z') } as never, 'g')).not.toThrow()
    expect(() => buildPairPendentes({ txA: linha('a', 'k1', 'DEBIT', 100, '2026-11-10T08:00:00Z'), txB: linha('b', 'k2', 'CREDIT', 100, '2026-11-14T08:00:00Z') } as never, 'g')).toThrow(/Datas distantes/)
    expect(() => buildPairPendentes({ txA: linha('a', 'k1', 'DEBIT', 100, '2026-11-10T08:00:00Z'), txB: linha('b', 'k2', 'CREDIT', 100.02, '2026-11-10T08:00:00Z') } as never, 'g')).toThrow(/Valores divergem/)
  })
})
