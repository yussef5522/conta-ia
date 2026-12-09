/**
 * ⭐⭐ FLUXO DE CAIXA v1 contra um banco DE VERDADE (SQLite de teste) — R67/R69/R70/R71.
 *
 * O mês da lei em miniatura: a RENOVAÇÃO de limite (26/11: +608.600,00 / −604.208,90, Banrisul), o
 * crédito "com garantia" SEM par (fica dentro), um par TRANSFER, os 2 PIX pra própria casa sem
 * entrada em conta cadastrada, a entrada órfã "CREDITO TRANSFERENCIA CAIXA", o contrato Sicredi
 * C41033828 (3 linhas = a parcela 24), e as contas a pagar (uma vencida antiga, duas na janela).
 * Os replantios da sprint mordem aqui: (a) renovação somando · (b) par TRANSFER contando ·
 * (c) vencida antiga somada na semana.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { PrismaClient } from '@prisma/client'
import { lerTelaDoFluxo } from '../tela'
import { whereFluxoCaixa, whereTransferenciaPropria } from '../motor'
import { renovacoesDoPeriodo, idsDosPares } from '../renovacao'
import { resolverDaFila } from '../resolver-fila'
import { TIPO_CONTA_DESCRICAO } from '../fila'
import type { AuthContext } from '@/lib/auth/rbac'

const db = new PrismaClient()
/** ⚠️ CNPJ exclusivo deste arquivo (0 ocorrências no repo antes dele) */
const CNPJ = '28112811000128'
const NOME = 'Casa Fluxo Teste'
const AGORA = new Date('2026-11-28T15:00:00.000Z')
const NOV = { de: new Date(Date.UTC(2026, 10, 1)), ate: new Date(Date.UTC(2026, 10, 30, 23, 59, 59, 999)) }
const dia = (s: string) => new Date(`${s}T00:00:00.000Z`)

let companyId = '', userId = ''
const conta: Record<string, string> = {}
const cat: Record<string, string> = {}
const id: Record<string, string> = {}

async function tx(k: string, d: { conta: string; type: string; amount: number; date: string; desc: string; cat?: string; extra?: Record<string, unknown> }) {
  id[k] = (await db.transaction.create({
    data: {
      bankAccountId: conta[d.conta], type: d.type, amount: d.amount, date: dia(d.date), description: d.desc,
      categoryId: d.cat ? cat[d.cat] : null, lifecycle: 'EFFECTED', status: 'RECONCILED', origin: 'OFX', ...(d.extra ?? {}),
    } as never,
  })).id
}
async function aPagar(k: string, venc: string, amount: number) {
  id[k] = (await db.transaction.create({
    data: { categoryId: cat.mp, type: 'DEBIT', amount, date: dia(venc), dueDate: dia(venc), description: `boleto ${k}`, lifecycle: 'PAYABLE', status: 'PENDING', origin: 'MANUAL' } as never,
  })).id
}
const ctx = (): AuthContext => ({
  user: { id: userId, name: 'dono', email: 'dono@fluxo.teste' }, company: { id: companyId }, role: null,
  permissions: ['*'], hasPermission: () => true, requirePermission: () => {},
})

beforeAll(async () => {
  await db.company.deleteMany({ where: { cnpj: CNPJ } })
  await db.user.deleteMany({ where: { email: 'dono@fluxo.teste' } })
  userId = (await db.user.create({ data: { name: 'dono', email: 'dono@fluxo.teste', password: 'x' } as never })).id
  companyId = (await db.company.create({ data: { name: NOME, cnpj: CNPJ } })).id
  for (const [k, name, accountType] of [['banrisul', 'banrisul', 'CHECKING'], ['sicredi', 'sicredi ', 'CHECKING'], ['cofre', 'caixa loja/cofre', 'CASH']] as const) {
    conta[k] = (await db.bankAccount.create({ data: { companyId, name, bankName: name, accountType } })).id
  }
  for (const [k, name, type, dreGroup] of [
    ['receita', 'Receita de Vendas', 'INCOME', 'RECEITA_BRUTA'],
    ['embal', 'Embalagens - Delivery', 'EXPENSE', 'CUSTO_PRODUTO_VENDIDO'],
    ['mp', 'Matéria-Prima - Alimentos', 'EXPENSE', 'CUSTO_PRODUTO_VENDIDO'],
    ['propria', 'Entre Contas Próprias', 'TRANSFER', 'TRANSFERENCIA'],
    ['salarios', 'Salários', 'EXPENSE', 'DESPESAS_PESSOAL'],
    ['aluguel', 'Aluguel', 'EXPENSE', 'DESPESAS_ADMINISTRATIVAS'],
    ['tarifa', 'Tarifas Bancárias', 'EXPENSE', 'DESPESAS_FINANCEIRAS'],
  ] as const) cat[k] = (await db.category.create({ data: { companyId, name, type, dreGroup } })).id

  await tx('venda', { conta: 'sicredi', type: 'CREDIT', amount: 10000, date: '2026-11-10', desc: 'RECEBIMENTO PIX-PIX_CRED', cat: 'receita' })
  await tx('renE', { conta: 'banrisul', type: 'CREDIT', amount: 608600, date: '2026-11-26', desc: 'OPERACAO DE CREDITO' })
  await tx('renS', { conta: 'banrisul', type: 'DEBIT', amount: 604208.9, date: '2026-11-26', desc: 'OPERACAO DE CRED COM GARANTIA' })
  await tx('garantiaSemPar', { conta: 'banrisul', type: 'CREDIT', amount: 5304.09, date: '2026-11-13', desc: 'OPERACAO DE CRED COM GARANTIA' })
  await tx('forn', { conta: 'sicredi', type: 'DEBIT', amount: 3000, date: '2026-11-16', desc: 'FORNECEDOR X', cat: 'mp' })
  await tx('trA', { conta: 'sicredi', type: 'TRANSFER', amount: 2000, date: '2026-11-12', desc: 'transf', extra: { transferGroupId: 'g-fluxo-teste', transferDirection: 'OUT' } })
  await tx('trB', { conta: 'cofre', type: 'TRANSFER', amount: 2000, date: '2026-11-12', desc: 'transf', extra: { transferGroupId: 'g-fluxo-teste', transferDirection: 'IN' } })
  await tx('pixCasa1', { conta: 'sicredi', type: 'DEBIT', amount: 4400, date: '2026-11-27', desc: `PAGAMENTO PIX-PIX_DEB ${CNPJ} CASA FLUXO TESTE` })
  await tx('pixCasa2', { conta: 'banrisul', type: 'DEBIT', amount: 2500, date: '2026-11-27', desc: 'PIX - CASA FLUXO TESTE' })
  await tx('orfa', { conta: 'banrisul', type: 'CREDIT', amount: 6290.64, date: '2026-11-27', desc: 'CREDITO TRANSFERENCIA CAIXA' })
  // a própria casa COM a entrada do outro lado: não é destino desconhecido
  await tx('pixComPar', { conta: 'sicredi', type: 'DEBIT', amount: 1000, date: '2026-11-20', desc: 'PIX - CASA FLUXO TESTE' })
  await tx('depositoCofre', { conta: 'cofre', type: 'CREDIT', amount: 1000, date: '2026-11-20', desc: 'deposito' })
  // a história da conta: o dono já disse o que é BOX PAPER no banrisul
  await tx('boxOut', { conta: 'banrisul', type: 'DEBIT', amount: 3300, date: '2026-10-10', desc: 'BOX PAPER EMBALAGENS LTDA - Pagamento', cat: 'embal' })
  await tx('boxNov', { conta: 'banrisul', type: 'DEBIT', amount: 3438.48, date: '2026-11-16', desc: 'BOX PAPER EMBALAGENS LTDA - Pagamento' })
  // o contrato Sicredi: 3 linhas sem categoria = a parcela 24 em aberto
  const loan = await db.loan.create({
    data: { companyId, bankAccountId: conta.sicredi, lender: 'Sicredi', contractNumber: 'C41033828-8', principal: 100000, interestRateMonthly: 0.02, termMonths: 24, firstDueDate: dia('2024-12-25'), disbursementDate: dia('2024-11-25'), amortizationSystem: 'PRICE', status: 'ACTIVE' },
  })
  id.loan = loan.id
  await db.loanInstallment.create({ data: { loanId: loan.id, number: 24, dueDate: dia('2026-11-25'), openingBalance: 10000, interest: 234.35, amortization: 10000, correcao: 0, payment: 10234.35, closingBalance: 0, status: 'PENDING' } })
  await tx('amort1', { conta: 'sicredi', type: 'DEBIT', amount: 7353.39, date: '2026-11-25', desc: 'AMORTIZACAO CONTRATO-C41033828' })
  await tx('amort2', { conta: 'sicredi', type: 'DEBIT', amount: 244.18, date: '2026-11-25', desc: 'AMORTIZACAO CONTRATO-C41033828' })
  await tx('liq', { conta: 'sicredi', type: 'DEBIT', amount: 2636.78, date: '2026-11-25', desc: 'LIQUIDACAO CONTRATO-C41033828' })
  // contas a pagar: uma vencida antiga, duas na janela
  await aPagar('vencida', '2026-11-20', 1500)
  await aPagar('semana1', '2026-11-30', 2000)
  await aPagar('semana2', '2026-12-07', 700)
})

afterAll(async () => {
  await db.company.deleteMany({ where: { cnpj: CNPJ } })
  await db.user.deleteMany({ where: { email: 'dono@fluxo.teste' } })
  await db.$disconnect()
})

describe('⛔ R67 — a renovação de limite NÃO é fluxo (replantio a)', () => {
  it('o par se acha (e só ele): a diferença é +4.391,10', async () => {
    const pares = await renovacoesDoPeriodo(db, companyId, NOV)
    expect(pares).toHaveLength(1)
    expect(pares[0]).toMatchObject({ creditoId: id.renE, debitoId: id.renS, entrou: 608600, saiu: 604208.9, diferenca: 4391.1 })
  })

  it('⭐ o entrou/saiu da tela é o dinheiro real — o crédito "com garantia" SEM par fica dentro', async () => {
    const t = await lerTelaDoFluxo(companyId, { mes: '2026-11' }, AGORA, db)
    expect(t.entrou).toBe(22594.73) // 10.000 + 5.304,09 + 6.290,64 + 1.000
    expect(t.saiu).toBe(24572.83)
    expect(t.foraDaConta.renovacao).toEqual({ total: 1212808.9, pares: 1 })
    expect(t.foraDaConta.texto).toBe('renovação de limite 1,21 mi ✓ · transferências internas 4,0k (2) ✓')
    const d26 = t.dias.find((d) => d.dia === '2026-11-26')!
    expect(d26.entrou + d26.saiu, 'o dia 26 não carrega o par').toBe(0)
  })

  it('⭐ INVARIANTE: fluxo + transferências próprias + renovação = todo efetivado do mês (nada some, nada conta 2×)', async () => {
    const noFluxo = await db.transaction.count({ where: await whereFluxoCaixa(companyId, NOV, db) })
    const proprias = await db.transaction.count({ where: whereTransferenciaPropria(companyId, NOV) })
    const ren = idsDosPares(await renovacoesDoPeriodo(db, companyId, NOV)).length
    const todos = await db.transaction.count({ where: { bankAccount: { companyId }, lifecycle: 'EFFECTED', date: { gte: NOV.de, lte: NOV.ate } } })
    expect(noFluxo + proprias + ren).toBe(todos)
  })

  it('o saldo dia a dia ANDA com o par (as duas linhas mexeram o saldo de verdade)', async () => {
    const t = await lerTelaDoFluxo(companyId, { mes: '2026-11' }, AGORA, db)
    const p25 = t.curva.find((p) => p.dia === '2026-11-25')!.saldo
    const p26 = t.curva.find((p) => p.dia === '2026-11-26')!.saldo
    expect(Math.round((p26 - p25) * 100) / 100).toBe(4391.1)
  })
})

describe('⛔ o par TRANSFER nunca conta (replantio b)', () => {
  it('nenhuma linha TRANSFER passa pela porta do dinheiro real', async () => {
    const w = await whereFluxoCaixa(companyId, NOV, db)
    expect(await db.transaction.count({ where: { AND: [w, { type: 'TRANSFER' }] } })).toBe(0)
  })
})

// R69 (as 4 semanas) → R147 (lei v1, 08/12): o radar substituiu as semanas; a regra que este bloco protegia segue
describe('⛔ R147③ — o vencido fica À PARTE, nunca numa semana nem num dia (replantio c)', () => {
  it('as contas da janela caem no dia e na semana delas; a vencida de 20/11 só no VENCIDO', async () => {
    const t = await lerTelaDoFluxo(companyId, { mes: '2026-11' }, AGORA, db)
    expect(t.radar.dias.find((d) => d.dia === '2026-11-30')?.porFonte.conta).toBe(2000)
    expect(t.radar.dias.find((d) => d.dia === '2026-12-07')?.porFonte.conta).toBe(700)
    expect(t.radar.semanas.reduce((s, x) => s + x.porFonte.conta, 0), 'a vencida de 20/11 nunca soma numa semana').toBe(2700)
    expect(t.radar.vencido.porFonte.conta).toBe(1500)
    expect(t.radar.vencido.itens.every((i) => i.vence < '2026-11-28')).toBe(true)
  })
})

describe('⭐ R70/R71 — a fila viva', () => {
  it('a renovação vira pergunta SEM palpite; os PIX pra casa gritam; a órfã também; o contrato vira a parcela 24', async () => {
    const { fila } = await lerTelaDoFluxo(companyId, { mes: '2026-11' }, AGORA, db)
    const ren = fila.find((i) => i.tipo === 'renovacao')!
    expect(ren).toMatchObject({ descricao: 'variação da renovação · Conta Única', valor: 4391.1, par: { creditoId: id.renE, debitoId: id.renS } })
    expect(ren.chips.some((c) => c.palpite), 'nunca se categoriza sozinha').toBe(false)
    const casa = fila.find((i) => i.chave === 'destino:saida')!
    expect(casa.tipo).toBe('destino')
    expect(casa.txIds.sort()).toEqual([id.pixCasa1, id.pixCasa2].sort())
    expect(casa.valor).toBe(6900)
    expect(casa.chips[0].rotulo).toBe('cadastrar a conta…')
    const orfa = fila.find((i) => i.txIds.includes(id.orfa))!
    expect(orfa.tipo).toBe('destino')
    expect(fila.find((i) => i.txIds.includes(id.pixComPar))!.tipo, 'com a entrada do outro lado, não grita').not.toBe('destino')
    const parcela = fila.find((i) => i.txIds.includes(id.amort1))!
    expect(parcela.txIds.sort()).toEqual([id.amort1, id.amort2, id.liq].sort())
    expect(parcela.chips[0]).toMatchObject({ palpite: true, acao: { kind: 'PARCELA', loanId: id.loan, numero: 24 } })
    const box = fila.find((i) => i.txIds.includes(id.boxNov))!
    expect(box.chips[0]).toMatchObject({ rotulo: 'Embalagens - Delivery', palpite: true })
    expect(box.chips).toHaveLength(5)
  })

  it('⭐ confirmar 1 clique: categoriza, vira regra banco+descrição e sai da fila', async () => {
    const r = await resolverDaFila(db, ctx(), { acao: 'CATEGORIA', txIds: [id.boxNov], categoryId: cat.embal })
    expect(r).toMatchObject({ resolvidas: 1, regrasAprendidas: 1 })
    expect((await db.transaction.findUnique({ where: { id: id.boxNov } }))!.categoryId).toBe(cat.embal)
    const regra = await db.aiLearningRule.findFirst({ where: { companyId, tipoMatch: TIPO_CONTA_DESCRICAO } })
    expect(regra?.padrao).toBe(`${conta.banrisul}|box paper embalagens ltda pagamento`)
    const { fila } = await lerTelaDoFluxo(companyId, { mes: '2026-11' }, AGORA, db)
    expect(fila.some((i) => i.txIds.includes(id.boxNov))).toBe(false)
  })

  it('⭐ "é transferência minha": os 2 PIX saem do fluxo (aguardando par), o saiu cai 6.900', async () => {
    const antes = (await lerTelaDoFluxo(companyId, { mes: '2026-11' }, AGORA, db)).saiu
    await resolverDaFila(db, ctx(), { acao: 'TRANSFERENCIA_MINHA', txIds: [id.pixCasa1, id.pixCasa2] })
    const depois = await lerTelaDoFluxo(companyId, { mes: '2026-11' }, AGORA, db)
    expect(Math.round((antes - depois.saiu) * 100) / 100).toBe(6900)
    expect(depois.fila.some((i) => i.chave === 'destino:saida')).toBe(false)
  })

  it('⭐ o destino da renovação: o dono responde, a pergunta sai — e o número da tela não muda', async () => {
    const antes = await lerTelaDoFluxo(companyId, { mes: '2026-11' }, AGORA, db)
    await resolverDaFila(db, ctx(), { acao: 'RENOVACAO', creditoId: id.renE, debitoId: id.renS, destino: 'DIVIDA_NOVA' })
    const depois = await lerTelaDoFluxo(companyId, { mes: '2026-11' }, AGORA, db)
    expect(depois.fila.some((i) => i.tipo === 'renovacao')).toBe(false)
    expect(depois.entrou).toBe(antes.entrou)
    expect((await db.fluxoRenovacaoDestino.findFirst({ where: { companyId } }))?.diferenca).toBe(4391.1)
  })
})

describe('⭐ R73 — a conta é uma lente', () => {
  it('o chip do banrisul recorta o entrou, o dia a dia e a fila', async () => {
    const t = await lerTelaDoFluxo(companyId, { mes: '2026-11', contaId: conta.banrisul }, AGORA, db)
    expect(t.contaId).toBe(conta.banrisul)
    expect(t.entrou).toBe(11594.73) // 5.304,09 + 6.290,64 — a renovação fora
    expect(t.fila.every((i) => i.conta === '' || i.conta.includes('banrisul'))).toBe(true)
  })
})

describe('⛔ REGRA 5 — a porta é async e ninguém a espalha sem esperar', () => {
  /**
   * `...whereFluxoCaixa(x)` sem await espalha uma PROMISE: vira `{}` e o where deixa de filtrar
   * QUALQUER coisa — e o `tsc` não acusa spread de Promise (foi assim que o contrafactual do
   * capital-de-terceiros contou 34 milhões na 1ª rodada desta sprint).
   */
  const varrer = (dir: string, out: string[] = []): string[] => {
    for (const f of readdirSync(dir)) {
      if (f === 'node_modules' || f.startsWith('.')) continue
      const p = join(dir, f)
      if (statSync(p).isDirectory()) varrer(p, out)
      else if (/\.(ts|tsx)$/.test(f)) out.push(p)
    }
    return out
  }
  it('nenhum arquivo espalha a porta do dinheiro real sem await', () => {
    const raiz = join(__dirname, '..', '..', '..')
    const culpados = ['app', 'lib', 'components', 'scripts'].flatMap((d) => varrer(join(raiz, d)))
      // ⛔ lido SEM comentário: o arquivo que documenta o defeito não pode ser o que o acusa (nem o absolve)
      .filter((p) => /\.\.\.\s*whereFluxoCaixa\(/.test(readFileSync(p, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')))
    expect(culpados).toEqual([])
  })
})
