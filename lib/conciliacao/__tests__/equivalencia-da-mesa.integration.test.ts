/**
 * ⭐⭐⭐ R87 — A PROVA DE EQUIVALÊNCIA: A CASCA MUDA, AS PORTAS NÃO (29/11/2026).
 *
 * Cada gesto roda DUAS vezes, em dois mundos idênticos:
 *   · mundo A — o corpo que o BOTÃO VELHO montava, pela porta de hoje. ⛔ A tela velha MORREU
 *     (faxina fase 1, 07/12/2026): o corpo dela agora é FIXTURE CONGELADA
 *     (`fixtures/corpos-do-botao-velho.json`, md5 PINADO abaixo), gerada uma vez pela régua de
 *     `caixa-de-entrada.tsx` (`gesto` + `comCategoria`, conferida contra a tela antes de ela sair)
 *     com PAPÉIS no lugar dos ids (`«L.casar1»`, `«p1»`, `«companyId»`) — o teste troca os papéis
 *     pelos ids do mundo A. Nenhuma linha deste teste depende mais da tela morta;
 *   · mundo B — o corpo que a MESA monta (`corpoDoGesto`), pela mesma porta;
 * e o banco dos dois é comparado CAMPO A CAMPO (linhas, contas, parcelas, aportes, avulsas,
 * faturas e o rastro do audit), com os ids trocados pelo PAPEL de cada registro.
 * ⛔ QUALQUER diferença = vermelho = o sprint não sobe. Nada é mockado: o `resolverLinha`, o
 * `reconcileTransactions` e as portas de volta rodam de verdade contra o banco de teste.
 */
import { describe, it, expect, beforeEach, afterAll } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { prisma } from '@/lib/db'
import { resolverLinha } from '../resolver-linha'
import { schemaDoResolver } from '../schema-do-resolver'
import { corpoDoGesto, entradaDoResolver, confirmarProntos } from '../prontos'
import { desfazerNaMesa } from '../desfazer-da-mesa'
import { undoReconciliation } from '../reconcile'
import { desfazerVinculoDeParcela } from '@/lib/loans/desfazer-vinculo'
import { desfazerCasamentoDeCartao } from '@/lib/credit-card-pj/casar-pagamento'
import { desfazerAporte } from '@/lib/investimentos/registrar-aporte'
import { applyTransferCandidate } from '@/lib/conciliation/active-transfer-detector'
import { aplicarParComRastro, parearNaChegada, AUTOR_SISTEMA } from '@/lib/transfers/pareador-de-lei'
import { palpitesDaCaixa } from '../palpites-da-caixa'
import { quadroDaDiferenca } from '../quadro-da-diferenca'
import { ehFilhoDaDiferenca } from '../diferenca-financeira'
import { lerCaixa } from '../leitura-da-caixa'
import { corpoDoCasamento, motivoPalpitado } from '../casamento'

const CNPJS = { A: '29112901000111', B: '29112902000122' } // ⚠️ exclusivos deste arquivo
type Mundo = Awaited<ReturnType<typeof criarMundo>>
const mundos: Partial<Record<'A' | 'B', Mundo>> = {}

async function limpar(cnpj: string) {
  const co = await prisma.company.findFirst({ where: { cnpj }, select: { id: true } })
  if (!co) return
  const contas = (await prisma.bankAccount.findMany({ where: { companyId: co.id }, select: { id: true } })).map((c) => c.id)
  await prisma.auditLog.deleteMany({ where: { companyId: co.id } })
  await prisma.conciliacaoAvulsaConfirmada.deleteMany({ where: { companyId: co.id } })
  await prisma.investmentContribution.deleteMany({ where: { contract: { companyId: co.id } } })
  await prisma.loanInstallmentPayment.deleteMany({ where: { installment: { loan: { companyId: co.id } } } })
  await prisma.transferSuggestionEvent.deleteMany({ where: { companyId: co.id } })
  await prisma.transaction.updateMany({ where: { OR: [{ bankAccountId: { in: contas } }, { supplier: { companyId: co.id } }, { customer: { companyId: co.id } }, { businessCreditCard: { companyId: co.id } }] }, data: { reconciledWithId: null } })
  await prisma.loanInstallment.updateMany({ where: { loan: { companyId: co.id } }, data: { reconciledTransactionId: null } as never }).catch(() => {})
  await prisma.transaction.deleteMany({ where: { OR: [{ bankAccountId: { in: contas } }, { supplier: { companyId: co.id } }, { customer: { companyId: co.id } }, { businessCreditCard: { companyId: co.id } }] } })
  await prisma.faturaCartaoPJ.deleteMany({ where: { card: { companyId: co.id } } as never }).catch(() => {})
  await prisma.company.delete({ where: { id: co.id } }).catch(async () => {
    await prisma.loanInstallment.deleteMany({ where: { loan: { companyId: co.id } } })
    await prisma.loan.deleteMany({ where: { companyId: co.id } })
    await prisma.company.delete({ where: { id: co.id } })
  })
  await prisma.user.deleteMany({ where: { email: `equiv-${cnpj}@teste.local` } })
}

async function criarMundo(cnpj: string) {
  await limpar(cnpj)
  const co = await prisma.company.create({ data: { name: `equivalencia ${cnpj}`, cnpj }, select: { id: true } })
  const companyId = co.id
  const user = await prisma.user.create({ data: { email: `equiv-${cnpj}@teste.local`, name: 'dono', password: 'x' }, select: { id: true } })
  const ctx = {
    user: { id: user.id, name: 'dono', email: `equiv-${cnpj}@teste.local` },
    company: { id: companyId }, role: { id: 'r', name: 'OWNER', isSystemDefault: true },
    permissions: ['*'], requirePermission: () => {},
  } as never
  const conta = async (name: string) => (await prisma.bankAccount.create({ data: { companyId, name, bankCode: '041', balance: 0 }, select: { id: true } })).id
  const banrisul = await conta('banrisul')
  const caixa = await conta('banco caixa')
  const cat = async (name: string, type: string, dreGroup: string) =>
    (await prisma.category.create({ data: { companyId, name, type, dreGroup }, select: { id: true } })).id
  const catTarifa = await cat('Tarifas bancárias', 'EXPENSE', 'DESPESAS_FINANCEIRAS')
  const catVenda = await cat('Receita de Vendas', 'INCOME', 'RECEITA_BRUTA')
  const catMP = await cat('Matéria-Prima', 'EXPENSE', 'CUSTO_PRODUTO_VENDIDO')
  const catEstorno = await cat('Estornos', 'INCOME', 'OUTRAS_RECEITAS')
  const sup = (await prisma.supplier.create({ data: { companyId, razaoSocial: 'BORTOLAZZO BEBIDAS' }, select: { id: true } })).id
  const cli = (await prisma.customer.create({ data: { companyId, razaoSocial: 'CLIENTE ATACADO' } as never, select: { id: true } })).id
  const linha = async (bankAccountId: string, type: 'DEBIT' | 'CREDIT', amount: number, description: string, dia: string, extra: Record<string, unknown> = {}) =>
    (await prisma.transaction.create({
      data: { bankAccountId, type, amount, description, date: new Date(`${dia}T12:00:00Z`), lifecycle: 'EFFECTED', status: 'PENDING', origin: 'OFX', ...extra },
      select: { id: true },
    })).id
  const conta_ = async (lifecycle: 'PAYABLE' | 'RECEIVABLE', amount: number, description: string, dia: string, extra: Record<string, unknown>) =>
    (await prisma.transaction.create({
      data: { type: lifecycle === 'PAYABLE' ? 'DEBIT' : 'CREDIT', amount, description, date: new Date(`${dia}T00:00:00Z`), dueDate: new Date(`${dia}T00:00:00Z`), lifecycle, status: 'PENDING', origin: 'ESTOQUE_NF', ...extra },
      select: { id: true },
    })).id

  const p1 = await conta_('PAYABLE', 5479.2, 'BORTOLAZZO NF 1', '2026-11-28', { supplierId: sup, categoryId: catMP })
  const pN1 = await conta_('PAYABLE', 180, 'BORTOLAZZO frete 10/11', '2026-11-12', { supplierId: sup, categoryId: catMP })
  const pN2 = await conta_('PAYABLE', 100, 'BORTOLAZZO frete 12/11', '2026-11-13', { supplierId: sup, categoryId: catMP })
  const r1 = await conta_('RECEIVABLE', 900, 'CLIENTE ATACADO NF 9', '2026-11-20', { customerId: cli, categoryId: catVenda })
  const pSemCat = await conta_('PAYABLE', 77.7, 'BORTOLAZZO sem categoria', '2026-11-20', { supplierId: sup })
  // ⭐ R88 (30/11) — o 110 × 135 do dono (juros+atraso) e o desconto (pagou a menos)
  const pJuros = await conta_('PAYABLE', 110, 'CEEE EQUATORIAL fatura out', '2026-11-10', { supplierId: sup, categoryId: catMP })
  const pDesc = await conta_('PAYABLE', 120, 'BORTOLAZZO NF desconto', '2026-11-10', { supplierId: sup, categoryId: catMP })
  const catDist = await cat('Distribuição de lucros', 'EXPENSE', 'DISTRIBUICAO_LUCROS')
  // ⭐⭐ R99 (30/11) — o caso OESA: contas a mais de 5% da linha (o palpite cala) + a entrada sem par
  const supOesa = (await prisma.supplier.create({ data: { companyId, razaoSocial: 'OESA COMERCIO E REPRESENTACOES SA' }, select: { id: true } })).id
  const pOesaDesc = await conta_('PAYABLE', 740, 'OESA COMERCIO E REPRESENTACOES SA — NF 51340 (parcela 001)', '2026-11-25', { supplierId: supOesa, categoryId: catMP })
  const pOesaJuros = await conta_('PAYABLE', 665.01, 'OESA COMERCIO E REPRESENTACOES SA — NF 4086444 (parcela 001)', '2026-11-26', { supplierId: supOesa, categoryId: catMP })
  const r2 = await conta_('RECEIVABLE', 650, 'CLIENTE ATACADO NF 77', '2026-11-20', { customerId: cli, categoryId: catVenda })
  // ⭐⭐ R112/R113 (01/12) — o caso DIVINE: conta da nota SEM categoria, paga com 68,49 de juros
  const supDivine = (await prisma.supplier.create({ data: { companyId, razaoSocial: 'DIVINE ALIMENTOS LTDA.' }, select: { id: true } })).id
  const pDivine = await conta_('PAYABLE', 1123, 'DIVINE ALIMENTOS LTDA. — NF 171035', '2026-11-27', { supplierId: supDivine })

  const loanId = (await prisma.loan.create({
    data: {
      companyId, bankAccountId: banrisul, lender: 'Sicredi', contractNumber: 'C41099999-9',
      principal: 8333.32, interestRateMonthly: 0, rateType: 'PRE', termMonths: 2,
      disbursementDate: new Date('2026-09-15T00:00:00Z'), firstDueDate: new Date('2026-11-15T00:00:00Z'),
      amortizationSystem: 'SAC', scheduleSource: 'IMPORTED', installmentsPaidBefore: 0, status: 'ACTIVE',
    } as never, select: { id: true },
  })).id
  await prisma.loanInstallment.create({ data: { loanId, number: 1, dueDate: new Date('2026-11-15T00:00:00Z'), status: 'OPEN', isEstimate: false, openingBalance: 8333.32, interest: 0, amortization: 4166.66, correcao: 0, payment: 4166.66, closingBalance: 4166.66 } as never })
  await prisma.loanInstallment.create({ data: { loanId, number: 2, dueDate: new Date('2026-12-15T00:00:00Z'), status: 'OPEN', isEstimate: false, openingBalance: 4166.66, interest: 0, amortization: 4166.66, correcao: 0, payment: 4166.66, closingBalance: 0 } as never })

  const cardId = (await prisma.businessCreditCard.create({ data: { companyId, name: 'Carter banrisul', creditLimit: 60000, closingDay: 5, dueDay: 15 }, select: { id: true } })).id
  await prisma.transaction.create({ data: { businessCreditCardId: cardId, invoiceMonth: '2026-09', isCardPayment: false, type: 'DEBIT', amount: 1500, date: new Date('2026-08-20T12:00:00Z'), description: 'COMPRAS DE SETEMBRO', lifecycle: 'EFFECTED', status: 'PENDING', origin: 'PDF_FATURA' } })
  const contractId = (await prisma.investmentContract.create({ data: { companyId, nome: 'Consórcio Banco Caixa', tipo: 'CONSORCIO', valorParcela: 669.31, diaDoMes: 27, bankAccountId: banrisul }, select: { id: true } })).id

  const L = {
    casar1: await linha(banrisul, 'DEBIT', 5479.2, 'BOLETO BORTOLAZZO BEBIDAS', '2026-11-28'),
    casarN: await linha(banrisul, 'DEBIT', 280, 'PAGAMENTO PIX BORTOLAZZO', '2026-11-13'),
    casarSemCat: await linha(banrisul, 'DEBIT', 77.7, 'PIX BORTOLAZZO', '2026-11-20'),
    receber: await linha(banrisul, 'CREDIT', 900, 'TED CLIENTE ATACADO', '2026-11-20'),
    tarifa: await linha(banrisul, 'DEBIT', 39.9, 'TARIFA PACOTE', '2026-11-05'),
    venda: await linha(banrisul, 'CREDIT', 120, 'BANRICOMPRAS A VISTA', '2026-11-29'),
    avulsa: await linha(banrisul, 'DEBIT', 150, 'PIX - LURDES DA SILVA', '2026-11-18'),
    parcela: await linha(banrisul, 'DEBIT', 4166.66, 'AMORTIZACAO CONTRATO C41099999', '2026-11-15'),
    fatura: await linha(banrisul, 'DEBIT', 1500, 'PAGAMENTO CARTAO CARTER', '2026-10-16'),
    aporte: await linha(banrisul, 'DEBIT', 669.31, 'DEBITO CONSORCIO', '2026-11-27'),
    estornoOrig: await linha(banrisul, 'DEBIT', 89.43, 'COMPRA INDEVIDA', '2026-11-24', { status: 'RECONCILED', categoryId: catMP }),
    estorno: await linha(banrisul, 'CREDIT', 89.43, 'ESTORNO CREDITO INDEVIDO', '2026-11-26'),
    ignorar: await linha(banrisul, 'DEBIT', 50, 'TRANSFERENCIA/PAGAMENTO ELETRONICO', '2026-11-16'),
    juros: await linha(banrisul, 'DEBIT', 135, 'PAGAMENTO CEEE EQUATORIAL', '2026-11-20'),
    desconto: await linha(banrisul, 'DEBIT', 110, 'BOLETO BORTOLAZZO', '2026-11-12'),
    retirada: await linha(banrisul, 'DEBIT', 3000, 'PIX ENVIADO SOCIO', '2026-11-25'),
    parD: await linha(banrisul, 'DEBIT', 2500, 'PIX - CACULA MIX', '2026-11-27'),
    parC: await linha(caixa, 'CREDIT', 2500, 'CRED PIX QR COD EST - Yussef', '2026-11-27', { origin: 'PDF' }),
    oesaDesc: await linha(banrisul, 'DEBIT', 700.47, 'OESA COMERCIO E REPRESENTACOES S A - Pagamento', '2026-11-30'),
    oesaJuros: await linha(banrisul, 'DEBIT', 700.47, 'OESA COMERCIO E REPRESENTACOES S A - Pagamento', '2026-11-30'),
    entradaSemPar: await linha(banrisul, 'CREDIT', 650, 'CREDITO TRANSFERENCIA CLIENTE ATACADO', '2026-11-21'),
    divine: await linha(banrisul, 'DEBIT', 1191.49, 'DIVINE ALIMENTOS LTDA - Pagamento', '2026-11-30'),
  }
  const papeis = new Map<string, string>([
    [companyId, 'EMPRESA'], [user.id, 'DONO'], [banrisul, 'BANRISUL'], [caixa, 'CAIXA'], [catTarifa, 'CAT_TARIFA'], [catVenda, 'CAT_VENDA'],
    [catMP, 'CAT_MP'], [catEstorno, 'CAT_ESTORNO'], [sup, 'FORN'], [cli, 'CLI'], [p1, 'P1'], [pN1, 'PN1'], [pN2, 'PN2'], [r1, 'R1'], [pSemCat, 'P_SEMCAT'], [pJuros, 'P_JUROS'], [pDesc, 'P_DESC'], [catDist, 'CAT_DIST'],
    [supOesa, 'FORN_OESA'], [pOesaDesc, 'P_OESA_DESC'], [pOesaJuros, 'P_OESA_JUROS'], [r2, 'R2'], [supDivine, 'FORN_DIVINE'], [pDivine, 'P_DIVINE'],
    [loanId, 'LOAN'], [cardId, 'CARD'], [contractId, 'CONTRATO'], ...Object.entries(L).map(([k, v]) => [v, `L_${k}`] as [string, string]),
  ])
  return { companyId, userId: user.id, ctx, banrisul, caixa, catTarifa, catVenda, catMP, catEstorno, catDist, p1, pN1, pN2, r1, pSemCat, pJuros, pDesc, pOesaDesc, pOesaJuros, r2, pDivine, loanId, cardId, contractId, L, papeis }
}

/** ⭐ o retrato do banco do mundo, com cada id trocado pelo PAPEL (o que importa é a forma) */
async function retrato(m: Mundo) {
  const ids = [...m.papeis.keys()].sort((a, b) => b.length - a.length)
  const troca = (v: unknown): unknown => {
    if (v instanceof Date) return v.toISOString()
    if (typeof v === 'string') { let s = v; for (const id of ids) s = s.split(id).join(m.papeis.get(id)!); return s.replace(/\bc[a-z0-9]{20,}\b/g, '<novo>') }
    if (Array.isArray(v)) return v.map(troca).map((x) => JSON.stringify(x)).sort().map((x) => JSON.parse(x))
    if (v && typeof v === 'object') {
      const o: Record<string, unknown> = {}
      for (const [k, x] of Object.entries(v)) {
        if (['id', 'createdAt', 'updatedAt', 'timestamp', 'resolvedAt'].includes(k)) continue
        // ⚠️ "quando" é relógio (dois mundos rodam em ms diferentes): vale SE está gravado
        if (/(At|Since|Em)$/.test(k) && (x == null || x instanceof Date)) { o[k] = x == null ? null : 'gravado'; continue }
        o[k] = troca(x)
      }
      return o
    }
    return v
  }
  const contas = [m.banrisul, m.caixa]
  const [txs, parcelas, pagamentos, aportes, avulsas, faturas, audit] = await Promise.all([
    prisma.transaction.findMany({ where: { OR: [{ bankAccountId: { in: contas } }, { supplierId: { not: null }, supplier: { companyId: m.companyId } }, { customer: { companyId: m.companyId } }, { businessCreditCardId: m.cardId }] } }),
    prisma.loanInstallment.findMany({ where: { loanId: m.loanId } }),
    prisma.loanInstallmentPayment.findMany({ where: { installment: { loanId: m.loanId } } }),
    prisma.investmentContribution.findMany({ where: { contract: { companyId: m.companyId } } }),
    prisma.conciliacaoAvulsaConfirmada.findMany({ where: { companyId: m.companyId } }),
    prisma.faturaCartaoPJ.findMany({ where: { cardId: m.cardId } as never }).catch(() => []),
    prisma.auditLog.findMany({ where: { companyId: m.companyId }, select: { action: true, entityType: true, entityId: true, userName: true, metadata: true } }),
  ])
  const loan = await prisma.loan.findUnique({ where: { id: m.loanId }, select: { status: true } })
  return troca({ txs, parcelas, pagamentos, aportes, avulsas, faturas, audit, loan })
}

/**
 * ⭐⭐ O CORPO DO BOTÃO VELHO, CONGELADO (faxina fase 1, 07/12/2026).
 *
 * ⛔ O md5 é PINADO: mexer na fixture (ou "consertá-la" pra fazer a mesa passar) fica vermelho aqui
 * antes de qualquer comparação de banco. A fixture é o que a tela morta FAZIA — ela não evolui.
 */
const FIXTURE_DO_BOTAO_VELHO = join(__dirname, 'fixtures', 'corpos-do-botao-velho.json')
const MD5_DO_BOTAO_VELHO = '65f91cd21a33e0b944c1c6a639f7ab0c'
const CORPOS_DO_BOTAO_VELHO = JSON.parse(readFileSync(FIXTURE_DO_BOTAO_VELHO, 'utf8')) as Record<string, Record<string, unknown>>

/** troca cada `«papel»` da fixture pelo id do mundo: `«companyId»`, `«L.<linha>»`, `«<campo do mundo>»` */
function corpoDoBotaoVelho(m: Mundo, nomeDoGesto: string): Record<string, unknown> {
  const corpo = CORPOS_DO_BOTAO_VELHO[nomeDoGesto]
  if (!corpo) throw new Error(`a fixture congelada não tem o gesto "${nomeDoGesto}"`)
  const resolver = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(resolver)
    if (typeof v !== 'string') return v
    const papel = /^«(.+)»$/.exec(v)?.[1]
    if (!papel) return v
    const id = papel === 'companyId' ? m.companyId
      : papel.startsWith('L.') ? m.L[papel.slice(2) as keyof Mundo['L']]
      : (m as unknown as Record<string, unknown>)[papel]
    if (typeof id !== 'string') throw new Error(`o papel «${papel}» não existe no mundo`)
    return id
  }
  return Object.fromEntries(Object.entries(corpo).map(([k, v]) => [k, resolver(v)]))
}

/** a rota `/api/conciliacao/resolver` sem o HTTP: o MESMO schema, a MESMA porta */
async function pelaRota(m: Mundo, corpo: Record<string, unknown>) {
  const p = schemaDoResolver.parse(corpo)
  return resolverLinha({ ...p, companyId: p.empresaId, userId: (m.ctx as { user: { id: string } }).user.id, authCtx: m.ctx } as never, prisma)
}
async function pelaMesa(m: Mundo, corpo: Record<string, unknown>) {
  const p = schemaDoResolver.parse(corpo)
  return resolverLinha(entradaDoResolver(p as never, m.ctx), prisma)
}

interface Gesto {
  nome: string; acao: string; linha: keyof Mundo['L']; alvo: (m: Mundo) => Record<string, unknown>; categoria?: (m: Mundo) => string
  /** ⭐ R88 — o que a MESA manda: as escolhas saem do QUADRO (o mesmo do palpite), pela busca manual */
  quadro?: Parameters<typeof quadroDaDiferenca>[0]
  /** ⭐ R112 — a MESA grava pelo casamento do quase-palpite (`corpoDoCasamento`), não pela busca */
  casamento?: true
}
const GESTOS: Gesto[] = [
  { nome: 'casar conta a pagar (1)', acao: 'CASAR_PAGAR', linha: 'casar1', alvo: (m) => ({ contaId: m.p1 }) },
  { nome: 'casar conta a pagar (N)', acao: 'CASAR_PAGAR', linha: 'casarN', alvo: (m) => ({ contaIds: [m.pN1, m.pN2] }) },
  { nome: 'casar conta a pagar sem categoria (a categoria vai na conta)', acao: 'CASAR_PAGAR', linha: 'casarSemCat', alvo: (m) => ({ contaId: m.pSemCat }), categoria: (m) => m.catMP },
  { nome: 'casar conta a receber', acao: 'CASAR_RECEBER', linha: 'receber', alvo: (m) => ({ contaId: m.r1 }) },
  { nome: 'categoria direta', acao: 'CATEGORIA', linha: 'tarifa', alvo: () => ({}), categoria: (m) => m.catTarifa },
  { nome: 'recebimento de venda', acao: 'RECEBIMENTO_VENDA', linha: 'venda', alvo: () => ({}), categoria: (m) => m.catVenda },
  { nome: 'despesa avulsa', acao: 'AVULSA_CONFIRMADA', linha: 'avulsa', alvo: () => ({}), categoria: (m) => m.catMP },
  { nome: 'parcela de empréstimo (porta única)', acao: 'PARCELA_EMPRESTIMO', linha: 'parcela', alvo: (m) => ({ loanId: m.loanId, installmentNumber: 1 }) },
  { nome: 'fatura de cartão', acao: 'PGTO_CARTAO', linha: 'fatura', alvo: (m) => ({ cardId: m.cardId, invoiceMonth: '2026-09' }) },
  { nome: 'aporte', acao: 'APORTE_INVESTIMENTO', linha: 'aporte', alvo: (m) => ({ contractId: m.contractId, competencia: '2026-11' }) },
  { nome: 'estorno', acao: 'ESTORNO', linha: 'estorno', alvo: (m) => ({ estornoDeTxId: m.L.estornoOrig }), categoria: (m) => m.catEstorno },
  { nome: 'ignorar', acao: 'IGNORAR', linha: 'ignorar', alvo: () => ({}) },
  // ⭐⭐ R88 (30/11) — as sub-telas, gesto a gesto (foi por não cobrir que os furos passaram na 15/15)
  {
    nome: 'pagar com JUROS declarados + atraso (busca manual com o quadro)', acao: 'CASAR_PAGAR', linha: 'juros', alvo: (m) => ({ contaId: m.pJuros }),
    quadro: { caminho: 'busca-manual', valorDaLinha: 135, valorDaConta: 110, dataDaLinha: '2026-11-20T12:00:00Z', vencimentoDaConta: '2026-11-10T00:00:00Z', motivo: 'JUROS', atrasoOk: true },
  },
  {
    nome: 'pagar com DESCONTO (pagou a menos, busca manual com o quadro)', acao: 'CASAR_PAGAR', linha: 'desconto', alvo: (m) => ({ contaId: m.pDesc }),
    quadro: { caminho: 'busca-manual', valorDaLinha: 110, valorDaConta: 120, dataDaLinha: '2026-11-12T12:00:00Z', vencimentoDaConta: '2026-11-10T00:00:00Z', motivo: 'DESCONTO', atrasoOk: false },
  },
  { nome: 'distribuição de lucros (o passo 1; a ponte abre o painel do sócio)', acao: 'CATEGORIA', linha: 'retirada', alvo: () => ({}), categoria: (m) => m.catDist },
  // ⭐⭐ R99 (30/11) — os gestos NOVOS da mesa: o sem-palpite oferece contas; a gravação é a de sempre
  {
    nome: 'R99 sem palpite → quase-palpite/busca → casa com DESCONTO declarado (OESA)', acao: 'CASAR_PAGAR', linha: 'oesaDesc', alvo: (m) => ({ contaId: m.pOesaDesc }),
    quadro: { caminho: 'busca-manual', valorDaLinha: 700.47, valorDaConta: 740, dataDaLinha: '2026-11-30T12:00:00Z', vencimentoDaConta: '2026-11-25T00:00:00Z', motivo: 'DESCONTO', atrasoOk: false },
  },
  {
    nome: 'R99 sem palpite → casa com JUROS declarados (o par real da OESA, 665,01 + 35,46)', acao: 'CASAR_PAGAR', linha: 'oesaJuros', alvo: (m) => ({ contaId: m.pOesaJuros }),
    quadro: { caminho: 'busca-manual', valorDaLinha: 700.47, valorDaConta: 665.01, dataDaLinha: '2026-11-30T12:00:00Z', vencimentoDaConta: '2026-11-26T00:00:00Z', motivo: 'JUROS', atrasoOk: false },
  },
  { nome: 'R99 entrada sem par → é conta a receber (busca nas abertas)', acao: 'CASAR_RECEBER', linha: 'entradaSemPar', alvo: (m) => ({ contaId: m.r2 }) },
  {
    nome: '⭐ R112/R113 quase-palpite → CASAMENTO → juros 68,49 + categoria dada no fluxo (DIVINE) ≡ busca manual/botão velho',
    acao: 'CASAR_PAGAR', linha: 'divine', alvo: (m) => ({ contaId: m.pDivine }), categoria: (m) => m.catMP, casamento: true,
    // ⭐ o motivo é o que o casamento PALPITA (o dono confirma no OK), não um valor fixo da prova
    quadro: { caminho: 'busca-manual', valorDaLinha: 1191.49, valorDaConta: 1123, dataDaLinha: '2026-11-30T12:00:00Z', vencimentoDaConta: '2026-11-27T00:00:00Z', motivo: motivoPalpitado(68.49, '2026-11-30', '2026-11-27'), atrasoOk: false },
  },
]

/** a VOLTA de cada gesto pela porta VELHA (o que o "Desfazer" de cada tela chama) */
async function desfazerPelaPortaVelha(m: Mundo, g: Gesto) {
  const tx = m.L[g.linha]
  switch (g.acao) {
    case 'CASAR_PAGAR': case 'CASAR_RECEBER': {
      // ⭐ R88 — o undo da conta leva junto o filho de juros/multa (é a porta velha também)
      // ⚠️ a tela velha desfaz pelas CONTAS casadas (desfazer/[id]); o filho de juros sai com a conta dele
      const cs = (await prisma.transaction.findMany({ where: { reconciledWithId: tx }, select: { id: true, origin: true, reconcileGroupId: true } })).filter((c) => !ehFilhoDaDiferenca(c))
      for (const c of cs) await undoReconciliation(c.id, m.ctx)
      return
    }
    case 'PARCELA_EMPRESTIMO':
      await prisma.$transaction((t) => desfazerVinculoDeParcela({ db: t as never, companyId: m.companyId, loanId: m.loanId, installmentNumber: 1, transactionIds: [tx] }))
      return
    case 'PGTO_CARTAO': await desfazerCasamentoDeCartao({ companyId: m.companyId, cardId: m.cardId, txId: tx }, prisma as never); return
    case 'APORTE_INVESTIMENTO': await desfazerAporte(prisma, m.companyId, tx); return
    case 'AVULSA_CONFIRMADA': await pelaRota(m, { empresaId: m.companyId, txId: tx, acao: 'DESFAZER_AVULSA' }); return
    default: return null // categoria / venda / estorno / ignorar: não havia volta — a prova é "voltou ao antes"
  }
}

beforeEach(async () => {
  mundos.A = await criarMundo(CNPJS.A)
  mundos.B = await criarMundo(CNPJS.B)
})
afterAll(async () => { await limpar(CNPJS.A); await limpar(CNPJS.B) })

describe('⭐⭐⭐ R87 — cada gesto da MESA grava IDÊNTICO ao botão velho', () => {
  it('⛔ a fixture do botão velho está CONGELADA (md5 pinado) e cobre exatamente os gestos da prova', () => {
    expect(createHash('md5').update(readFileSync(FIXTURE_DO_BOTAO_VELHO)).digest('hex')).toBe(MD5_DO_BOTAO_VELHO)
    expect(Object.keys(CORPOS_DO_BOTAO_VELHO).sort()).toEqual(GESTOS.map((g) => g.nome).sort())
  })
  for (const g of GESTOS) {
    it(`⭐ ${g.nome}: registro idêntico, e o desfazer também`, async () => {
      const A = mundos.A!, B = mundos.B!
      const antesA = await retrato(A)
      const rVelho = await pelaRota(A, corpoDoBotaoVelho(A, g.nome))
      const q = g.quadro ? quadroDaDiferenca(g.quadro) : null
      if (q) expect(q.respondido).toBe(true)
      const corpoB = g.casamento
        ? corpoDoCasamento({ empresaId: B.companyId, txId: B.L[g.linha], sentido: 'SAIDA', contaId: g.alvo(B).contaId as string, quadro: q, livre: '', categoryId: g.categoria?.(B) ?? null })
        : corpoDoGesto(B.companyId, B.L[g.linha], g.acao as never, g.alvo(B), { categoryId: g.categoria?.(B) ?? null, ...(q ? q.escolhas : {}) })
      const rMesa = await pelaMesa(B, corpoB)
      expect(await retrato(B)).toEqual(await retrato(A))
      // ⭐ o que a tela recebe de volta (a consequência abre o painel do sócio) é o MESMO
      expect(rMesa.consequencia ?? null).toEqual(rVelho.consequencia ?? null)
      if (g.linha === 'retirada') expect(rMesa.consequencia?.tipo).toBe('PONTE_PJ_PF')
      if (g.linha === 'juros' || g.linha === 'oesaJuros' || g.linha === 'divine') expect(await prisma.transaction.count({ where: { reconciledWithId: B.L[g.linha], origin: 'ADJUSTMENT' } })).toBe(1)

      // ⭐ o desfazer: porta velha em A, o "U" da mesa em B
      const velha = await desfazerPelaPortaVelha(A, g)
      if (velha === null) {
        await desfazerNaMesa(prisma, A.ctx, { companyId: A.companyId, txId: A.L[g.linha], categoriaAnterior: null })
      }
      await desfazerNaMesa(prisma, B.ctx, { companyId: B.companyId, txId: B.L[g.linha], categoriaAnterior: null })
      const rA = await retrato(A) as { audit: unknown[] }
      const rB = await retrato(B) as { audit: unknown[] }
      // ⚠️ o rastro do desfazer da mesa é ACRESCENTADO (R79: todo gesto loga) — o resto é idêntico
      const semDesfazer = (r: { audit: unknown[] }) => ({ ...r, audit: r.audit.filter((a) => !JSON.stringify(a).includes('"gesto\\":\\"DESFAZER\\"')) })
      expect(semDesfazer(rB)).toEqual(semDesfazer(rA))
      if (velha === null) {
        // ⭐ sem porta velha de volta: o desfazer devolve a linha ao estado de ANTES do gesto
        const { audit: _a, ...semAuditDepois } = rB as Record<string, unknown>
        const { audit: _b, ...semAuditAntes } = antesA as Record<string, unknown>
        void _a; void _b
        expect(semAuditDepois).toEqual(semAuditAntes)
      }
    })
  }

  it('⭐ parear transferência: a porta da mesa (com rastro) grava o MESMO par que o /parear gravava', async () => {
    const A = mundos.A!, B = mundos.B!
    const ler = (id: string) => prisma.transaction.findUniqueOrThrow({ where: { id }, select: { id: true, type: true, amount: true, date: true, paymentDate: true, description: true, bankAccountId: true } })
    await applyTransferCandidate({ debit: await ler(A.L.parD), credit: await ler(A.L.parC), confidence: 0.85, matchType: 'WITHIN_3DAYS', daysApart: 0 } as never)
    await aplicarParComRastro(prisma, { companyId: B.companyId, debitoId: B.L.parD, creditoId: B.L.parC, confianca: 0.85, autor: { id: B.userId, nome: 'dono', email: 'x' }, gesto: 'PAREAR_TRANSFERENCIA', origem: 'mesa' })
    const rA = await retrato(A) as { txs: unknown; audit: unknown[] }
    const rB = await retrato(B) as { txs: unknown; audit: unknown[] }
    expect(rB.txs).toEqual(rA.txs)
    // ⭐ e a mesa LOGA as duas pontas (o /parear velho não logava nada — a cura do 4.400)
    expect(rB.audit.filter((a) => JSON.stringify(a).includes('PAREAR_TRANSFERENCIA'))).toHaveLength(2)
  })

  it('⭐ o par AUTOMÁTICO (camada 1) grava pela MESMA porta e loga com autor "sistema"', async () => {
    const B = mundos.B!
    await prisma.transaction.update({ where: { id: B.L.parD }, data: { description: 'PAGAMENTO PIX-PIX_DEB 29112902000122 CACULA MIX' } })
    const r = await parearNaChegada(B.companyId, [B.L.parC], 'PDF', prisma)
    expect(r.automaticos).toBe(1)
    const par = await prisma.transaction.findMany({ where: { id: { in: [B.L.parD, B.L.parC] } }, select: { type: true, transferGroupId: true, categoryId: true, status: true } })
    expect(par.every((t) => t.type === 'TRANSFER' && t.transferGroupId === `tx_${B.L.parD}_${B.L.parC}` && t.status === 'RECONCILED')).toBe(true)
    const log = await prisma.auditLog.findMany({ where: { companyId: B.companyId, userName: AUTOR_SISTEMA.nome } })
    expect(log.map((l) => JSON.parse(l.metadata!).gesto)).toEqual(['PAR_AUTOMATICO', 'PAR_AUTOMATICO'])
  })

  it('⭐ o LOTE ("confirmar N prontos") grava IDÊNTICO ao OK de um por um — e rodar 2× não grava de novo', async () => {
    const A = mundos.A!, B = mundos.B!
    // ⭐ os prontos do mundo: o palpite que o motor dá HOJE pras linhas
    const naCaixa = async (m: Mundo) => (await lerCaixa(m.companyId, prisma)).rows.filter((r) => r.id === m.L.casar1)
    const pA = await palpitesDaCaixa(A.companyId, await naCaixa(A), prisma)
    const palpite = pA.get(A.L.casar1)
    expect(palpite?.acao).toBe('CASAR_PAGAR')
    // ⭐ o OK de um por um da tela velha = o corpo CONGELADO do "casar (1)"; e o palpite de HOJE tem que
    // apontar a MESMA conta que a fixture (senão a comparação seria contra um gesto que o motor não dá)
    const corpoVelho = corpoDoBotaoVelho(A, 'casar conta a pagar (1)')
    const idsDoPalpite = Array.isArray(palpite!.alvo.contaIds) ? palpite!.alvo.contaIds : [palpite!.alvo.contaId]
    expect(idsDoPalpite).toEqual(corpoVelho.contaIds)
    await pelaRota(A, corpoVelho)
    const r1 = await confirmarProntos(prisma, B.companyId, [B.L.casar1], B.ctx)
    expect(r1.confirmadas).toBe(1)
    expect(await retrato(B)).toEqual(await retrato(A))
    const r2 = await confirmarProntos(prisma, B.companyId, [B.L.casar1], B.ctx)
    expect(r2).toEqual({ confirmadas: 0, puladas: 1, erros: [] })
    expect(await retrato(B)).toEqual(await retrato(A))
  })
})
