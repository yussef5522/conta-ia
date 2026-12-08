/**
 * ⭐⭐⭐ R142 — UM NÚMERO SÓ: o PDV escreve na VendaDiaria (P-1 da Vendas 1, 08/12/2026).
 *
 *  1. o dia materializado pela SuitAPI vira VendaDiaria origem PDV, com o MEIO do pagamento
 *     real e Σ = Σ das linhas do PDV ao centavo (a mesma régua do materializado);
 *  2. o recompute do extrato roda DEPOIS e a linha PDV FICA (só EXTRATO_INFERIDO é recriada);
 *  3. o dia que entrou por XLS (sem meio no arquivo) vira UMA linha OUTRO — nunca inventa meio;
 *  4. a trava de isolamento do estoque continua cega pra linha PDV e acesa pro resto.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { prisma } from '@/lib/db'
import { materializarDia } from '@/lib/suit/materializar'
import { upsertVendaMap } from '@/lib/stock/vendas/venda-map'
import { reprocessarDia } from '@/lib/stock/vendas/baixa-venda'
import { snapshotClosedModules } from '@/lib/stock/stock-invariants'
import { recomputeVendas } from '../recompute-vendas'
import { repartirCentavos } from '../venda-do-pdv'

const CNPJ = '16111611000142'
const D = '2026-11-12'
const FECHA = new Date('2026-11-13T06:20:00Z')
let companyId = ''

async function limpar() {
  const cs = await prisma.company.findMany({ where: { cnpj: CNPJ }, select: { id: true } })
  for (const { id } of cs) {
    await prisma.suitPedido.deleteMany({ where: { companyId: id } })
    await prisma.suitDiaMaterializado.deleteMany({ where: { companyId: id } })
    await prisma.aviso.deleteMany({ where: { companyId: id } })
    for (const t of ['stockMovement', 'stockSaldoCache', 'stockVendaLinha', 'stockVendaImport', 'stockVendaArquivo', 'stockVendaProdutoMap', 'stockItem'] as const) {
      await (prisma[t] as unknown as { deleteMany: (a: unknown) => Promise<unknown> }).deleteMany({ where: { companyId: id } })
    }
  }
  await prisma.company.deleteMany({ where: { cnpj: CNPJ } })
}

beforeEach(async () => {
  await limpar()
  companyId = (await prisma.company.create({ data: { cnpj: CNPJ, name: 'DONA UNICA' } })).id
  const xis = await prisma.stockItem.create({ data: { companyId, nome: 'XIS PRONTO', unidadeControle: 'UN', categoria: 'REVENDA', criadoVia: 'CONFERENCIA' } })
  await prisma.stockMovement.create({ data: { companyId, itemId: xis.id, tipo: 'ENTRADA_NF', quantidade: 500, custoUnitario: 5, custoTotal: 2500, origem: 'SEFAZ' } })
  await upsertVendaMap(companyId, 'XIS COMPLETO', { tipo: 'REVENDA', itemId: xis.id }, 'u', prisma)
  // histórico (a sanidade lê) — 6 dias normais antes de D
  for (let i = 1; i <= 6; i++) {
    const d = new Date(Date.UTC(2026, 10, 12, 15) - i * 86_400_000)
    const imp = await prisma.stockVendaImport.create({ data: { companyId, data: d, totalLinhas: 1, totalUnidades: 3, status: 'CONFIRMADO' } })
    await prisma.stockVendaLinha.create({ data: { companyId, importId: imp.id, data: d, nomeSuitable: 'XIS COMPLETO', quantidade: 3, valorTotal: 60 } })
  }
})
afterEach(limpar)

let api = 100
async function pedido(itensCent: number[], pagamentos: [string, number][], opts: { status?: string; cancelado?: number } = {}) {
  api++
  await prisma.suitPedido.create({
    data: {
      companyId, apiId: api, dia: D, status: opts.status ?? 'delivered', criadoApiEm: new Date(`${D}T21:00:00Z`),
      produtosCent: 0, entregaCent: 0, servicoCent: 0, descontoCent: 0, adicionalCent: 0, totalCent: 0, pago: true, impressao: 'h', conteudo: 'h',
      itens: { create: itensCent.map((c, k) => ({ companyId, apiItemId: api * 10 + k, nome: 'XIS COMPLETO', quantidade: 1, unitarioCent: c, precoCent: c, canceladoEm: k === opts.cancelado ? new Date() : null })) },
      pagamentos: { create: pagamentos.map(([tipo, v], k) => ({ companyId, ordem: k, tipo, valorCent: v })) },
    },
  })
}

const linhasPdv = () => prisma.vendaDiaria.findMany({ where: { companyId, origem: 'PDV' }, orderBy: { meio: 'asc' } })

describe('repartirCentavos — Σ das partes = total, sempre', () => {
  it('maior resto', () => {
    const r = repartirCentavos(1000, new Map([['PIX', 1], ['CARTAO', 1], ['DINHEIRO', 1]]))
    expect([...r.values()].reduce((s, v) => s + v, 0)).toBe(1000)
    expect(repartirCentavos(500, new Map())).toEqual(new Map([['OUTRO', 500]]))
  })
})

describe('R142 ① — o dia da SuitAPI vira VendaDiaria PDV com o meio REAL', () => {
  it('⭐ meio do pagamento, Σ = Σ itens não cancelados (a régua do materializado), status CONFIRMADO', async () => {
    await pedido([2000, 1500], [['PIX', 3500]])                         // 35,00 PIX
    await pedido([2000], [['Cartão', 9999]])                              // 20,00 cartão (pagamento MAIOR que o pedido — o tipo vale, o valor não)
    await pedido([1000, 1000], [['Dinheiro', 1000], ['PIX', 1000]])       // 10 + 10
    await pedido([3000, 700], [['PIX', 3000]], { cancelado: 1 })          // item de 7,00 cancelado → 30,00 PIX
    await pedido([5000], [['PIX', 5000]], { status: 'abandoned' })        // fora da régua
    await pedido([1234], [])                                              // sem pagamento → OUTRO
    const r = await materializarDia(prisma, companyId, D, FECHA)
    expect(r.status).toBe('MATERIALIZADO')

    const l = await linhasPdv()
    expect(l.map((x) => [x.meio, x.valorLiquido, x.status, x.dataCompetencia.toISOString().slice(0, 10)])).toEqual([
      ['CARTAO', 20, 'CONFIRMADO', D],
      ['DINHEIRO', 10, 'CONFIRMADO', D],
      ['OUTRO', 12.34, 'CONFIRMADO', D],
      ['PIX', 75, 'CONFIRMADO', D],
    ])
    const somaPdv = l.reduce((s, x) => s + Math.round(x.valorLiquido * 100), 0)
    const somaLinhas = (await prisma.stockVendaLinha.findMany({ where: { companyId, data: new Date(`${D}T12:00:00`) } }))
      .reduce((s, x) => s + Math.round(x.valorTotal * 100), 0)
    expect(somaPdv).toBe(somaLinhas)
    expect(somaPdv).toBe(11734)
  })

  it('reentregar o dia SUBSTITUI (idempotente) — nunca duplica', async () => {
    await pedido([2000], [['PIX', 2000]])
    await materializarDia(prisma, companyId, D, FECHA)
    await materializarDia(prisma, companyId, D, FECHA, { reentregar: true })
    expect((await linhasPdv()).map((x) => [x.meio, x.valorLiquido])).toEqual([['PIX', 20]])
  })

  it('⛔ a trava de isolamento do estoque continua: o snapshot (sem as linhas PDV) não se mexe', async () => {
    await pedido([2000], [['PIX', 2000]])
    const antes = await snapshotClosedModules(prisma, companyId)
    await materializarDia(prisma, companyId, D, FECHA)
    expect(await snapshotClosedModules(prisma, companyId)).toEqual(antes)
    expect(await linhasPdv()).toHaveLength(1)
  })
})

describe('R142 ① — o recompute do extrato NÃO apaga a linha do PDV', () => {
  it('⭐ PDV fica, EXTRATO_INFERIDO é recriada', async () => {
    await pedido([2000], [['PIX', 2000]])
    await materializarDia(prisma, companyId, D, FECHA)
    const acc = await prisma.bankAccount.create({ data: { companyId, name: 'sicredi t', bankCode: '748', accountNumber: '1', balance: 0 } })
    const cat = await prisma.category.create({ data: { companyId, name: 'Receita de Vendas', type: 'INCOME', dreGroup: 'RECEITA_BRUTA' } })
    const perfil = await prisma.perfilRecebimento.create({ data: { companyId } })
    const inicio = new Date(Date.UTC(2026, 10, 1))
    await prisma.regraRecebimento.create({ data: { perfilId: perfil.id, companyId, bankAccountId: acc.id, meio: 'PIX', diasUteisAtraso: 0, recebeSabDom: true, vigenteDe: inicio, confirmadoPeloDono: true } })
    await prisma.transaction.create({ data: { bankAccountId: acc.id, categoryId: cat.id, date: new Date(`${D}T00:00:00Z`), description: 'PIX', amount: 19.5, type: 'CREDIT', status: 'RECONCILED', lifecycle: 'EFFECTED' } })
    const pdvAntes = (await linhasPdv()).map((x) => x.id)
    for (let i = 0; i < 3; i++) await recomputeVendas(prisma, companyId, inicio)
    expect((await linhasPdv()).map((x) => x.id)).toEqual(pdvAntes)
    const ext = await prisma.vendaDiaria.findMany({ where: { companyId, origem: 'EXTRATO_INFERIDO' } })
    expect(ext.map((x) => [x.meio, x.valorLiquido])).toEqual([['PIX', 19.5]])
  })
})

describe('R142 ① — o dia do XLS não diz o meio: UMA linha OUTRO', () => {
  it('⛔ nunca inventa meio (reprocesso de um dia que não é da Suit)', async () => {
    const dia = '2026-11-11'
    await reprocessarDia(companyId, dia, undefined, prisma)
    const l = await prisma.vendaDiaria.findMany({ where: { companyId, origem: 'PDV' } })
    expect(l.map((x) => [x.meio, x.valorLiquido, x.dataCompetencia.toISOString().slice(0, 10)])).toEqual([['OUTRO', 60, dia]])
  })
})
