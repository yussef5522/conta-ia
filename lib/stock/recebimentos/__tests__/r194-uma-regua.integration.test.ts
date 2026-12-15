// ⭐⭐ R194 ① (lei docs/recebimentos-referencia-v3.html · emenda v3.1, 14/12) — UM NÚMERO, UMA RÉGUA, no SERVIDOR.
// O caso (print do dono 14/12 14:13): cartão RECEBIDAS 85 × aba 81 — as 4 eram ENTRADAS MANUAIS do mês que o cartão
// somava no cliente (outra régua) e a aba nunca listava. Agora a lista das recebidas traz as duas (NF-e conferida no
// mês + entrada manual do mês), e `numerosDosCartoes` conta o que a aba lista.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { prisma } from '@/lib/db'
import { listRecebimentos } from '../../sefaz/recebimentos'
import { numerosDosCartoes } from '../numeros-dos-cartoes'
import { filtrarPorAba } from '../fila-da-tela'

const CNPJ = '88194194000171'
let companyId = ''
let seq = 0
const chave = () => `4326${String(Date.now()).slice(-9)}${String(++seq).padStart(6, '0')}`.padEnd(44, '9').slice(0, 44)

async function recebida(confirmadoEm: string, vNF: number, itens: number) {
  const ch = chave()
  const n = await prisma.stockNfe.create({ data: { companyId, chave: ch, nsu: `${Date.now()}${seq}`.slice(-15), emitCnpj: '11222333000144', emitNome: 'FORN', vNF, tpNF: '1', status: 'CONFIRMADA', temXmlCompleto: true, docXml: '<x/>', dataEmissao: new Date('2026-11-28T12:00:00Z') } })
  for (let i = 1; i <= itens; i++) await prisma.stockNfeItem.create({ data: { companyId, nfeId: n.id, chave: ch, nItem: i, xProd: `I${i}`, cfop: '5102', qCom: 1, vProd: vNF / itens } })
  await prisma.stockReceiptConference.create({ data: { companyId, nfeId: n.id, chave: ch, status: 'CONFIRMADA', confirmadoEm: new Date(confirmadoEm) } })
  return n
}
async function manual(data: string, valor: number, itens: number) {
  const e = await prisma.stockEntradaManual.create({ data: { companyId, supplierId: 'sup', fornecedorNome: 'BIG GELO', data: new Date(data), valorTotal: valor } })
  for (let i = 0; i < itens; i++) await prisma.stockEntradaManualItem.create({ data: { companyId, entradaId: e.id, itemId: 'it', nome: 'gelo', quantidade: 1, custoUnitario: valor / itens, custoTotal: valor / itens, movementId: `mv${i}` } })
  return e
}

beforeEach(async () => {
  await prisma.company.deleteMany({ where: { cnpj: CNPJ } })
  companyId = (await prisma.company.create({ data: { cnpj: CNPJ, name: 'R194 UMA REGUA' } })).id
})
afterEach(async () => {
  for (const t of ['stockEntradaManualItem', 'stockEntradaManual', 'stockReceiptConference', 'stockNfeItem', 'stockNfe'] as const) {
    // @ts-expect-error dinâmico
    await prisma[t].deleteMany({ where: { companyId } })
  }
  await prisma.company.deleteMany({ where: { id: companyId } })
})

describe('R194 ① — o cartão RECEBIDAS conta o que a aba lista', () => {
  it('2 NF-e conferidas em dezembro + 2 entradas manuais de dezembro (e 1 de novembro, fora) = 4 na lista E 4 no cartão, com ITENS e EMISSÃO', async () => {
    await recebida('2026-12-05T15:00:00Z', 100, 3)
    await recebida('2026-12-11T15:00:00Z', 50, 1)
    await recebida('2026-11-20T15:00:00Z', 999, 1) // conferida em novembro: fora de dezembro
    const m1 = await manual('2026-12-05T15:00:00Z', 258.07, 2)
    await manual('2026-12-06T15:00:00Z', 70, 1)
    await manual('2026-11-30T15:00:00Z', 183.84, 1) // novembro: fora
    const r = await listRecebimentos(companyId, prisma, new Date('2026-12-14T15:00:00Z'), '2026-12')
    expect(r.recebidas.map((x) => x.tipo).sort()).toEqual(['MANUAL', 'MANUAL', 'NFE', 'NFE'])
    const n = numerosDosCartoes({ fila: r.fila, arquivadas: r.arquivadas, recebidas: r.recebidas })
    expect(n.recebidas).toEqual({ entradas: r.recebidas.length, valor: 478.07 })
    expect(r.recebidas.find((x) => x.nfeId === m1.id)).toMatchObject({ tipo: 'MANUAL', nItens: 2, emitNome: 'BIG GELO', dataEmissao: '2026-12-05T15:00:00.000Z' })
    expect(r.recebidas.filter((x) => x.tipo === 'NFE').map((x) => x.nItens).sort()).toEqual([1, 3])
  })

  it('o cartão NÃO É COMPRA conta a MESMA função da aba (filtrarPorAba "nao")', async () => {
    const r = await listRecebimentos(companyId, prisma, new Date('2026-12-14T15:00:00Z'), '2026-12')
    expect(numerosDosCartoes({ fila: r.fila, arquivadas: r.arquivadas, recebidas: r.recebidas }).naoCompra.notas).toBe(filtrarPorAba(r.fila, 'nao').length)
  })
})
