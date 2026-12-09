/**
 * ⭐⭐⭐ R151 — A FATURA QUE ROLA, contra um banco DE VERDADE (SQLite de teste). Lei `docs/fluxo-referencia-v1-2.html`.
 *
 * O caso real do dono (09/12): a fatura SICREDI de NOV (3.968,34, venceu 13/11) NÃO foi paga — o banco a anexou na
 * de DEZ (fechada, 5.210,55, vence 13/12). Os 3 sabores, um de cada vez, sobre a MESMA fatura:
 *   s1 ROLOU    → sai do vencido; a DEZ não muda de valor (o banco já somou); ⓘ nos dois lados.
 *   s2 PARCIAL  → débito de 1.500 casado (prova) + 2.468,34 rolado = 3.968,34 AO CENTAVO (torto recusado).
 *   s3 PARCELOU → 3× de 1.400 (do CONTRATO, com juros dele) em jan/fev/mar: entram na fonte CARTÃO do radar.
 * Desfazer devolve TUDO (s3: o plano é apagado). E a vizinha nunca empresta prova.
 *
 * ⛔⛔ PERENE (DÍVIDA VIVE NUM LUGAR SÓ): no A PAGAR, a rolada NUNCA soma junto da destino; a parcelada NUNCA soma
 * junto do plano. ⛔⛔ PERENE (R147④): transactions, faturas e DRE (out/nov/dez, competência e caixa) e o realizado
 * do fluxo IDÊNTICOS antes × depois de cada sabor e de cada desfazer — a foto guarda os IDS (lição da v1.1).
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { createHash } from 'node:crypto'
import { PrismaClient } from '@prisma/client'
import { lerTelaDoFluxo } from '../tela'
import { lerItensDoRadar } from '../radar-de-tudo'
import { rolar, desfazerBaixa, lerBaixas, baixaveis, candidatosParciais, baixar, BaixaRecusada, GRUPO_DO_ACORDO } from '../baixa'
import { alvoDoItem } from '../alvo-da-baixa'
import { whereDaDre } from '@/lib/dre/where-da-dre'
import { planoDeParcelas } from '@/lib/credit-card-pj/materializar'

const db = new PrismaClient()
/** ⚠️ CNPJs exclusivos deste arquivo */
const CNPJ_C = '15115115000101'
const CNPJ_V = '15115115000102'
const AGORA = new Date('2026-12-09T15:00:00.000Z')
const HOJE = '2026-12-09'
const dia = (s: string) => new Date(`${s}T00:00:00.000Z`)
const r2 = (n: number) => Math.round(n * 100) / 100

let C = '', V = '', banco = '', bancoV = '', card = ''
const tx: Record<string, string> = {}
let NOV = '', DEZ = '', JAN = ''

async function debito(conta: string, data: string, amount: number, description: string, categoryId?: string) {
  return (await db.transaction.create({ data: { bankAccountId: conta, type: 'DEBIT', amount, date: dia(data), description, lifecycle: 'EFFECTED', status: 'RECONCILED', origin: 'OFX', categoryId } as never })).id
}

/** a foto de controle COM IDS: tudo que a rolagem NÃO pode mexer + QUAIS obrigações estão abertas */
async function fotoDeControle() {
  const txs = await db.transaction.findMany({ where: { OR: [{ bankAccount: { companyId: C } }, { businessCreditCard: { companyId: C } }] }, orderBy: { id: 'asc' } })
  const faturas = await db.faturaCartaoPJ.findMany({ where: { companyId: C }, orderBy: { id: 'asc' } })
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
  return { txIds: txs.map((t) => t.id), txs: h(txs), faturaIds: faturas.map((f) => f.id), faturas: h(faturas), dre, fluxo }
}

/** a régua do A PAGAR: o vencido + tudo que vence até 31/03 — por ID de obrigação (alvo) */
async function aPagar() {
  const { itens, avisos } = await lerItensDoRadar(C, HOJE, '2027-03-31', db)
  const todos = [...itens, ...avisos.resto]
  const porAlvo = new Map<string, number>()
  for (const i of todos) porAlvo.set(i.id, r2((porAlvo.get(i.id) ?? 0) + i.valor))
  return { porAlvo, total: r2(todos.reduce((s, i) => s + i.valor, 0)), vencido: todos.filter((i) => i.vence < HOJE).map((i) => i.id), itens: todos }
}

beforeAll(async () => {
  await db.company.deleteMany({ where: { cnpj: { in: [CNPJ_C, CNPJ_V] } } })
  C = (await db.company.create({ data: { name: 'Rolagem Teste C', cnpj: CNPJ_C } })).id
  V = (await db.company.create({ data: { name: 'Rolagem Vizinha', cnpj: CNPJ_V } })).id
  banco = (await db.bankAccount.create({ data: { companyId: C, name: 'sicredi', bankName: 'sicredi', accountType: 'CHECKING', balance: 0 } })).id
  bancoV = (await db.bankAccount.create({ data: { companyId: V, name: 'sicredi', bankName: 'sicredi', accountType: 'CHECKING', balance: 0 } })).id
  const cat = (await db.category.create({ data: { companyId: C, name: 'Despesas diversas', type: 'EXPENSE', dreGroup: 'DESPESAS_OPERACIONAIS' } as never })).id

  // o cartão sicredi: NOV fechada e NÃO paga (vencida 13/11); DEZ fechada (o banco já somou a nov + encargos), vence 13/12
  card = (await db.businessCreditCard.create({ data: { companyId: C, name: 'sicredi', creditLimit: 20000, closingDay: 5, dueDay: 13 } })).id
  for (const [mes, valor] of [['2026-11', 3968.34], ['2026-12', 5210.55]] as const) {
    await db.faturaCartaoPJ.create({ data: { companyId: C, cardId: card, mes, origem: 'IMPORT' } })
    await db.transaction.create({ data: { businessCreditCardId: card, invoiceMonth: mes, isCardPayment: false, type: 'DEBIT', amount: valor, date: dia(`${mes}-01`), description: 'COMPRAS', lifecycle: 'EFFECTED', status: 'PENDING', origin: 'PDF_FATURA' } as never })
  }
  // o extrato: o pagamento PARCIAL de 1.500 (dentro da janela) + um débito MAIOR que a fatura (nunca é parcial) + a vizinha
  tx.parcial = await debito(banco, '2026-11-14', 1500, 'PAG PARCIAL FATURA SICREDI', cat)
  tx.grande = await debito(banco, '2026-11-20', 9000, 'FORNECEDOR', cat)
  tx.vizinha = await debito(bancoV, '2026-11-14', 1500, 'DA VIZINHA')

  NOV = `cartao:${card}:2026-11`
  DEZ = `cartao:${card}:2026-12`
  JAN = `cartao:${card}:2027-01`
})

afterAll(async () => {
  await db.company.deleteMany({ where: { cnpj: { in: [CNPJ_C, CNPJ_V] } } })
  await db.$disconnect()
})

describe('⭐ R151 — os 3 sabores, com a foto de controle COM IDS', () => {
  let FOTO: Awaited<ReturnType<typeof fotoDeControle>>
  let ANTES: Awaited<ReturnType<typeof aPagar>>

  it('o estado de partida: NOV no vencido (3.968,34) e DEZ no A PAGAR (5.210,55) — a mesma dívida está nos DOIS (o defeito)', async () => {
    FOTO = await fotoDeControle()
    ANTES = await aPagar()
    expect(ANTES.vencido).toEqual([`fatura:${card}:2026-11`])
    expect(ANTES.porAlvo.get(`fatura:${card}:2026-11`)).toBe(3968.34)
    expect(ANTES.porAlvo.get(`fatura:${card}:2026-12`)).toBe(5210.55)
    expect(ANTES.total).toBe(9178.89)
  })

  it('s1 ROLOU TUDO → sai do vencido; DEZ fica 5.210,55 (zero encargo inventado); ⓘ "inclui rolagem" na DEZ; dívida num lugar só', async () => {
    const b = await rolar({ companyId: C, alvo: NOV, hoje: HOJE, sabor: 'TUDO' }, db)
    expect([b.tipo, b.destino, b.valorRolado, b.origem, b.txId]).toEqual(['ROLOU', DEZ, 3968.34, 'DONO', null])
    const d = await aPagar()
    expect(d.vencido).toEqual([])
    expect(d.porAlvo.get(`fatura:${card}:2026-12`)).toBe(5210.55)
    // ⛔ PERENE: a rolada NUNCA soma junto da destino
    expect(d.porAlvo.has(`fatura:${card}:2026-11`)).toBe(false)
    expect(d.total).toBe(r2(ANTES.total - 3968.34))
    expect(d.itens.find((i) => i.id === `fatura:${card}:2026-12`)?.rolagens).toEqual([{ valor: 3968.34, de: '2026-11' }])
    // o lado VELHO: o rastro diz "rolou p/ dez" (não é pago)
    const [r] = await lerBaixas(C, db)
    expect([r.tipo, r.destinoMes, r.quem]).toEqual(['ROLOU', 'dez', 'fatura sicredi · nov'])
    // baixada E rolada é impossível (o único `ativa`): nem paguei, nem rolar de novo
    await expect(baixar({ companyId: C, alvo: NOV, origem: 'DONO', hoje: HOJE, pagoEm: HOJE }, db)).rejects.toBeInstanceOf(BaixaRecusada)
    await expect(rolar({ companyId: C, alvo: NOV, hoje: HOJE, sabor: 'TUDO' }, db)).rejects.toBeInstanceOf(BaixaRecusada)
    expect(await fotoDeControle()).toEqual(FOTO)
    await desfazerBaixa({ companyId: C, id: b.id }, db)
    expect((await aPagar()).vencido).toEqual([`fatura:${card}:2026-11`])
    expect(await fotoDeControle()).toEqual(FOTO)
  })

  it('s2 PAGUEI PARTE → só parcial + rolado = fatura AO CENTAVO; o torto é recusado; o débito parcial fica preso', async () => {
    const item = (await baixaveis(C, HOJE, db)).find((i) => alvoDoItem(i.id) === NOV)!
    const cands = await candidatosParciais(C, item, db)
    expect(cands.map((c) => [c.txId, c.valor])).toEqual([[tx.parcial, 1500]]) // nem o maior que a fatura, nem a vizinha
    // tortos: 1 centavo a menos, 1 a mais, débito da vizinha, débito maior que a fatura, sem débito
    await expect(rolar({ companyId: C, alvo: NOV, hoje: HOJE, sabor: 'PARTE', txId: tx.parcial, valorRolado: 2468.33 }, db)).rejects.toThrow(/≠ fatura/)
    await expect(rolar({ companyId: C, alvo: NOV, hoje: HOJE, sabor: 'PARTE', txId: tx.parcial, valorRolado: 2468.35 }, db)).rejects.toThrow(/≠ fatura/)
    await expect(rolar({ companyId: C, alvo: NOV, hoje: HOJE, sabor: 'PARTE', txId: tx.vizinha, valorRolado: 2468.34 }, db)).rejects.toThrow(/não é candidato/)
    await expect(rolar({ companyId: C, alvo: NOV, hoje: HOJE, sabor: 'PARTE', txId: tx.grande, valorRolado: 2468.34 }, db)).rejects.toThrow(/não é candidato/)
    await expect(rolar({ companyId: C, alvo: NOV, hoje: HOJE, sabor: 'PARTE', txId: '', valorRolado: 2468.34 }, db)).rejects.toThrow(/obrigatório/)
    expect(await db.baixaDoRadar.count({ where: { companyId: C, desfeitaEm: null } })).toBe(0)

    const b = await rolar({ companyId: C, alvo: NOV, hoje: HOJE, sabor: 'PARTE', txId: tx.parcial, valorRolado: 2468.34 }, db)
    expect([b.tipo, b.origem, b.txId, b.valor, b.valorRolado, b.destino, b.pagoEm]).toEqual(['PARCIAL', 'CASADA', tx.parcial, 3968.34, 2468.34, DEZ, '2026-11-14'])
    const d = await aPagar()
    expect(d.vencido).toEqual([])
    expect(d.total).toBe(r2(ANTES.total - 3968.34))
    expect(d.itens.find((i) => i.id === `fatura:${card}:2026-12`)?.rolagens).toEqual([{ valor: 2468.34, de: '2026-11' }])
    const [r] = await lerBaixas(C, db)
    expect(r.prova).toMatchObject({ data: '2026-11-14', valor: 1500 })
    expect(await fotoDeControle()).toEqual(FOTO)
    await desfazerBaixa({ companyId: C, id: b.id }, db)
    expect((await aPagar()).vencido).toEqual([`fatura:${card}:2026-11`])
    expect(await fotoDeControle()).toEqual(FOTO)
  })

  it('s3 PARCELEI → 3× do contrato (jan/fev/mar) entram na fonte CARTÃO; a velha sai; dívida num lugar só; desfazer APAGA o plano', async () => {
    const plano = [{ mes: '2027-01', valor: 1400 }, { mes: '2027-02', valor: 1400 }, { mes: '2027-03', valor: 1400 }]
    // tortos: vazio, mês antes/igual da fatura velha, fora de ordem, valor zero
    for (const ps of [[], [{ mes: '2026-11', valor: 100 }], [{ mes: '2027-02', valor: 1 }, { mes: '2027-01', valor: 1 }], [{ mes: '2027-01', valor: 0 }]]) {
      await expect(rolar({ companyId: C, alvo: NOV, hoje: HOJE, sabor: 'PARCELEI', parcelas: ps }, db)).rejects.toBeInstanceOf(BaixaRecusada)
    }
    expect(await db.parcelaFuturaPJ.count({ where: { companyId: C } })).toBe(0)

    const b = await rolar({ companyId: C, alvo: NOV, hoje: HOJE, sabor: 'PARCELEI', parcelas: plano }, db)
    expect([b.tipo, b.destino, b.valorRolado]).toEqual(['PARCELOU', null, null])
    const prev = await db.parcelaFuturaPJ.findMany({ where: { companyId: C }, orderBy: { mes: 'asc' } })
    expect(prev.map((p) => [p.grupo, p.numero, p.total, p.mes, p.valor, p.cardId])).toEqual(plano.map((p, k) => [GRUPO_DO_ACORDO(b.id), k + 1, 3, p.mes, p.valor, card]))
    const d = await aPagar()
    expect(d.vencido).toEqual([])
    // ⛔ PERENE: a parcelada NUNCA soma junto do plano — a velha sumiu, o plano conta UMA vez (a fonte é CARTÃO)
    expect(d.porAlvo.has(`fatura:${card}:2026-11`)).toBe(false)
    for (const p of plano) {
      const it = d.itens.find((i) => i.id === `futura:${card}:${p.mes}`)
      expect([it?.fonte, it?.valor], p.mes).toEqual(['cartao', 1400])
    }
    expect(d.total).toBe(r2(ANTES.total - 3968.34 + 4200))
    const [r] = await lerBaixas(C, db)
    expect([r.tipo, r.plano]).toEqual(['PARCELOU', { n: 3, total: 4200, de: '2027-01', ate: '2027-03' }])
    expect(await fotoDeControle()).toEqual(FOTO)

    await desfazerBaixa({ companyId: C, id: b.id }, db)
    expect(await db.parcelaFuturaPJ.count({ where: { companyId: C } })).toBe(0)
    const depois = await aPagar()
    expect(depois.vencido).toEqual([`fatura:${card}:2026-11`])
    expect(depois.total).toBe(ANTES.total)
    expect(await fotoDeControle()).toEqual(FOTO)
  })

  it('a destino: só do MESMO cartão, depois da velha, e nunca uma já baixada (esconderia a dívida)', async () => {
    await expect(rolar({ companyId: C, alvo: NOV, hoje: HOJE, sabor: 'TUDO', destino: `cartao:outro:2026-12` }, db)).rejects.toThrow(/MESMO cartão/)
    await expect(rolar({ companyId: C, alvo: NOV, hoje: HOJE, sabor: 'TUDO', destino: `cartao:${card}:2026-10` }, db)).rejects.toThrow(/vem depois/)
    // a JAN pode ser escolhida no lugar da DEZ
    const b = await rolar({ companyId: C, alvo: NOV, hoje: HOJE, sabor: 'TUDO', destino: JAN }, db)
    expect(b.destino).toBe(JAN)
    await desfazerBaixa({ companyId: C, id: b.id }, db)
    // empréstimo/conta nunca rolam; a vizinha não rola a fatura daqui
    await expect(rolar({ companyId: C, alvo: 'parcela:x', hoje: HOJE, sabor: 'TUDO' }, db)).rejects.toThrow(/só fatura de cartão/)
    await expect(rolar({ companyId: V, alvo: NOV, hoje: HOJE, sabor: 'TUDO' }, db)).rejects.toThrow(/não está vencida/)
    expect(await fotoDeControle()).toEqual(FOTO)
  })
})

describe('⭐ R151 s3 — quando a fatura do banco traz a parcela do acordo, a previsão do acordo cede (nunca 2×)', () => {
  const acordo = (numero: number, mes: string) => ({ id: `a${numero}`, grupo: 'acordo:b1', numero, total: 3, valor: 1400, mes, realizadaTxId: null, canceladaEm: null })
  const existentes = [acordo(1, '2027-01'), acordo(2, '2027-02'), acordo(3, '2027-03')]
  const linha = (amount: number, mes: string, n = 1, total = 3) => ({ id: 'tx1', description: 'PARCELAMENTO FATURA', amount, installmentNumber: n, installmentTotal: total, invoiceMonth: mes })
  it('a 1/3 do banco (mesmo nº, N, mês, valor ao centavo) REALIZA a 1 do acordo e CANCELA as que faltam — o grupo do banco projeta as dele', () => {
    const p = planoDeParcelas('card', [linha(1400, '2027-01')], existentes, '2027-01')
    expect(p.realizar).toEqual([{ id: 'a1', txId: 'tx1' }])
    expect(p.cancelar.sort()).toEqual(['a2', 'a3'])
    expect(p.novas.map((n) => [n.numero, n.mes, n.valor])).toEqual([[2, '2027-02', 1400], [3, '2027-03', 1400]])
  })
  it('valor ≠ ao centavo, N diferente ou mês diferente → o acordo fica (heurística não decide)', () => {
    for (const l of [linha(1400.01, '2027-01'), linha(1400, '2027-01', 1, 4), linha(1400, '2027-02')]) {
      const p = planoDeParcelas('card', [l], existentes, l.invoiceMonth)
      expect(p.realizar.filter((r) => r.id.startsWith('a')), JSON.stringify(l)).toEqual([])
      expect(p.cancelar.filter((c) => c.startsWith('a'))).toEqual([])
    }
  })
})
