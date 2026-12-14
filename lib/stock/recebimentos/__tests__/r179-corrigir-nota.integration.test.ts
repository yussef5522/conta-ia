// ⭐⭐⭐ R179 ④ (lei docs/recebimentos-referencia-v3.html) + a trava do dono (13/12): "corrigir esta nota"
// respeita a âncora — CONTAGEM = ÂNCORA (05/10) e "passado fica" (09/11).
// Fixture modelada no creme de leite do raio-x: 10 UN de 200 g conferidas com fator 1 (10 KG a R$ 5)
// quando o certo era 0,2 (2 KG a R$ 25).
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { prisma } from '@/lib/db'
import { previewCorrigirNota, corrigirNota } from '../corrigir-nota'
import { saldoItem } from '../../saldo'
import { buildRecibo } from '../../recibo'

const CNPJ = '88123456000333'
const FORN = '11222333000144'
let companyId = ''
let itemId = ''
let nfeId = ''
let movId = ''
const T1 = new Date('2026-11-01T13:00:00Z') // a entrada errada
const T2 = new Date('2026-11-10T13:00:00Z') // a contagem

beforeEach(async () => {
  await prisma.company.deleteMany({ where: { cnpj: CNPJ } })
  companyId = (await prisma.company.create({ data: { cnpj: CNPJ, name: 'R179 CORRIGIR' } })).id
  itemId = (await prisma.stockItem.create({ data: { companyId, nome: 'Creme de leite', unidadeControle: 'KG', categoria: 'MATERIA_PRIMA', criadoVia: 'TESTE' } })).id
  const ch = `4326${Date.now()}`.padEnd(44, '3')
  const n = await prisma.stockNfe.create({ data: { companyId, chave: ch, nsu: '000000000000123', emitCnpj: FORN, emitNome: 'ITALAC', vNF: 50, tpNF: '1', status: 'CONFIRMADA', temXmlCompleto: true } })
  nfeId = n.id
  await prisma.stockNfeItem.create({ data: { companyId, nfeId, chave: ch, nItem: 1, cProd: 'CR200', xProd: 'CREME DE LEITE 200G', uCom: 'UN', qCom: 10, vUnCom: 5, vProd: 50 } })
  const rc = await prisma.stockReceiptConference.create({ data: { companyId, nfeId, chave: ch, status: 'CONFIRMADA', confirmadoEm: T1 } })
  movId = (await prisma.stockMovement.create({ data: { companyId, itemId, tipo: 'ENTRADA_NF', quantidade: 10, custoUnitario: 5, custoTotal: 50, receiptId: rc.id, nfeChave: ch, nItem: 1, origem: 'SEFAZ', dataMovimento: T1, criadoEm: T1 } })).id
  await prisma.stockSupplierProduct.create({ data: { companyId, supplierCnpj: FORN, cProd: 'CR200', xProd: 'CREME', itemId, fatorConversao: 1, unidadeNota: 'UN' } })
})

afterEach(async () => {
  for (const t of ['stockNotaCorrigida', 'stockConferenceItem', 'stockContagemItem', 'stockContagem', 'stockMovement', 'stockSaldoCache', 'stockItemCustoVigente', 'stockReceiptConference',
    'stockSupplierProduct', 'stockEmbalagem', 'stockNfeItem', 'stockNfe', 'stockItem'] as const) {
    // @ts-expect-error dinâmico
    await prisma[t].deleteMany({ where: { companyId } })
  }
  await prisma.company.deleteMany({ where: { id: companyId } })
})

async function contar(qtdContada: number, status = 'FINALIZADA') {
  const c = await prisma.stockContagem.create({ data: { companyId, tipo: 'ROTINA', status } })
  await prisma.stockContagemItem.create({ data: { companyId, contagemId: c.id, itemId, saldoSistema: 10, qtdContada, divergencia: qtdContada - 10, custoUnitario: 5, valorDivergencia: (qtdContada - 10) * 5, contadoEm: T2 } })
  if (status !== 'CANCELADA') {
    await prisma.stockMovement.create({ data: { companyId, itemId, tipo: 'AJUSTE_CONTAGEM', quantidade: qtdContada - 10, custoUnitario: 5, custoTotal: (qtdContada - 10) * 5, origem: 'CONTAGEM', dataMovimento: T2, criadoEm: T2 } })
  }
}

describe('R179 ④ — corrigir esta nota respeita a âncora', () => {
  it('POSTERIOR (nunca contado): o preview diz o caso e o saldo de hoje muda EXATAMENTE a diferença (10 → 2 KG, R$ 5 → R$ 25)', async () => {
    const [p] = await previewCorrigirNota({ companyId, linhas: [{ movimentoId: movId, fatorNovo: 0.2 }] }, prisma)
    expect(p).toMatchObject({ caso: 'POSTERIOR', fatorAntigo: 1, fatorNovo: 0.2, quantidadeDepois: 2, custoUnitarioDepois: 25, saldo: { antes: 10, depois: 2 }, custoMedio: { antes: 5, depois: 25 }, compensacao: null })
    await corrigirNota({ companyId, nfeId, linhas: [{ movimentoId: movId, fatorNovo: 0.2 }] }, prisma)
    const s = await saldoItem(prisma, companyId, itemId)
    expect([s.saldo, s.valor]).toEqual([2, 50])
  })

  it('ANTERIOR (a contagem de 10/11 achou 2 KG): o saldo de hoje NÃO muda — muda o custo daqui pra frente (R$ 5 → R$ 25), nunca desconta em dobro', async () => {
    await contar(2)
    const antes = await saldoItem(prisma, companyId, itemId)
    expect([antes.saldo, antes.valor]).toEqual([2, 10])
    const [p] = await previewCorrigirNota({ companyId, linhas: [{ movimentoId: movId, fatorNovo: 0.2 }] }, prisma)
    expect(p).toMatchObject({ caso: 'ANTERIOR', contagemEm: T2.toISOString(), saldo: { antes: 2, depois: 2 }, custoMedio: { antes: 5, depois: 25 }, compensacao: { quantidade: 8, custoUnitario: 5, custoTotal: 40 } })
    await corrigirNota({ companyId, nfeId, linhas: [{ movimentoId: movId, fatorNovo: 0.2 }] }, prisma)
    const s = await saldoItem(prisma, companyId, itemId)
    expect([s.saldo, s.valor]).toEqual([2, 50])
    expect(await prisma.stockNotaCorrigida.findFirstOrThrow({ where: { companyId } })).toMatchObject({ caso: 'ANTERIOR', saldoAntes: 2, saldoDepois: 2, custoAntes: 5, custoDepois: 25 })
  })

  it('contagem CANCELADA não é âncora: a correção é POSTERIOR', async () => {
    await contar(2, 'CANCELADA')
    const [p] = await previewCorrigirNota({ companyId, linhas: [{ movimentoId: movId, fatorNovo: 0.2 }] }, prisma)
    expect(p.caso).toBe('POSTERIOR')
  })

  it('o ledger é imutável: a original fica, com o estorno ao lado e o relançamento; o rastro aponta os três', async () => {
    await corrigirNota({ companyId, nfeId, userId: 'dono', linhas: [{ movimentoId: movId, fatorNovo: 0.2 }] }, prisma)
    const movs = await prisma.stockMovement.findMany({ where: { companyId }, orderBy: { criadoEm: 'asc' }, select: { id: true, tipo: true, quantidade: true, estornoDeId: true } })
    expect(movs.find((m) => m.id === movId)).toMatchObject({ tipo: 'ENTRADA_NF', quantidade: 10 })
    expect(movs.filter((m) => m.tipo === 'ESTORNO')).toEqual([expect.objectContaining({ quantidade: -10, estornoDeId: movId })])
    const r = await prisma.stockNotaCorrigida.findFirstOrThrow({ where: { companyId } })
    expect(r).toMatchObject({ movimentoOriginalId: movId, caso: 'POSTERIOR', criadoPorId: 'dono', compensacaoId: null })
  })

  it('⛔ corrigir NÃO toca os mapas nem o catálogo (ensinar a embalagem é a próxima conferência)', async () => {
    await corrigirNota({ companyId, nfeId, linhas: [{ movimentoId: movId, fatorNovo: 0.2 }] }, prisma)
    expect((await prisma.stockSupplierProduct.findFirstOrThrow({ where: { companyId } })).fatorConversao).toBe(1)
    expect(await prisma.stockEmbalagem.count({ where: { companyId } })).toBe(0)
  })

  it('negativos: corrigir 2× a mesma linha é 409; fator igual é 422; nota fora de RECEBIDA é 409 — e nada grava', async () => {
    await corrigirNota({ companyId, nfeId, linhas: [{ movimentoId: movId, fatorNovo: 0.2 }] }, prisma)
    const n = await prisma.stockMovement.count({ where: { companyId } })
    await expect(corrigirNota({ companyId, nfeId, linhas: [{ movimentoId: movId, fatorNovo: 0.2 }] }, prisma)).rejects.toMatchObject({ http: 409 })
    expect(await prisma.stockMovement.count({ where: { companyId } })).toBe(n)
    const novo = await prisma.stockMovement.findFirstOrThrow({ where: { companyId, tipo: 'ENTRADA_NF', NOT: { id: movId } } })
    await expect(previewCorrigirNota({ companyId, linhas: [{ movimentoId: novo.id, fatorNovo: 0.2 }] }, prisma)).rejects.toMatchObject({ http: 422 })
    await prisma.stockNfe.update({ where: { id: nfeId }, data: { status: 'ARQUIVADA' } })
    await expect(corrigirNota({ companyId, nfeId, linhas: [{ movimentoId: novo.id, fatorNovo: 1 }] }, prisma)).rejects.toMatchObject({ http: 409 })
  })

  it('Parte 7.1 — o RECIBO depois de corrigir: o valor que entrou segue R$ 50 (a compensação não é entrada), a linha do tempo mostra a correção e só a relançada é corrigível', async () => {
    await contar(2)
    const rc = (await prisma.stockReceiptConference.findFirstOrThrow({ where: { companyId } })).id
    await prisma.stockConferenceItem.create({ data: { companyId, conferenceId: rc, itemId, xProd: 'CREME DE LEITE 200G', qtdNota: 10, unidadeNota: 'UN', qtdRecebida: 10 } })
    await corrigirNota({ companyId, nfeId, linhas: [{ movimentoId: movId, fatorNovo: 0.2 }] }, prisma)
    const r = (await buildRecibo(companyId, rc, prisma))!
    expect(r.valorEntrada).toBe(50)
    expect(r.linhaDoTempo.map((a) => a.tipo)).toContain('CORRECAO')
    expect(r.linhaDoTempo.find((a) => a.tipo === 'CORRECAO')!.texto).toContain('fator 1 → 0,2 · antes da última contagem (saldo de hoje mantido)')
    expect(r.corrigiveis).toHaveLength(1)
    expect(r.corrigiveis[0]).toMatchObject({ quantidade: 2, fatorEfetivo: 0.2 })
    expect(r.itens[0]).toMatchObject({ quantidade: 2, custoTotal: 50 })
  })
})
