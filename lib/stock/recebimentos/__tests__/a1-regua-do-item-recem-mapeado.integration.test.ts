// ⭐⭐ SPRINT "CONSERTO ÚNICO" (22/12/2026) — A1: a régua do item recém-mapeado, dos DOIS lados.
// O caso real (perícia 22/12): nota 2085 do fornecedor 08.850.740 — "ESPONJA DE LOUCA ALKLIN" (cód. 14105, 0,90 UND), item
// NOVO na nota, mapeado na tela pra "ESPONJA DE LOUCA LIMPAKI" (UN, costuma 1,65 em 6 compras). O servidor perguntava
// (SENTINELA) e a tela não (julgava com a régua vazia da carga) → 422 em loop, sem "veio assim".
// Agora: a régua do item escolhido (`reguaDaLinha`, a mesma do servidor) faz a tela perguntar; "veio assim" destrava; o
// confirmar aceita.
import { classificacaoDeTeste } from '../../__tests__/_classificacao-de-teste'
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { prisma } from '@/lib/db'
import { confirmarConferencia } from '../../confirmar-conferencia'
import { buildConferenceView } from '../../conference'
import { perguntasDeEmbalagemPendentes, reguaDaLinha } from '../catalogo-db'
import { embalagemDaLinha } from '@/components/recebimentos/embalagem-da-linha'

const CNPJ_EMPRESA = '88123456000777'
const FORN = '08850740000129'
let companyId = '', limpaki = '', nfeId = '', nfeItemId = ''

beforeEach(async () => {
  await prisma.company.deleteMany({ where: { cnpj: CNPJ_EMPRESA } })
  companyId = (await prisma.company.create({ data: { cnpj: CNPJ_EMPRESA, name: 'A1 REGUA' } })).id
  limpaki = (await prisma.stockItem.create({ data: { companyId, nome: 'ESPONJA DE LOUCA LIMPAKI MULTI', unidadeControle: 'UN', categoria: 'LIMPEZA', criadoVia: 'TESTE' } })).id
  // a história do LIMPAKI: 6 entradas a 1,65/UN (a mediana da perícia)
  for (let i = 0; i < 6; i++) {
    await prisma.stockMovement.create({ data: { companyId, itemId: limpaki, tipo: 'ENTRADA_NF', quantidade: 6, custoUnitario: 1.65, custoTotal: 9.9, origem: 'SEFAZ', dataMovimento: new Date(Date.UTC(2026, 10, 1 + i * 5, 15)) } })
  }
  const ch = '43261208850740000129550010000020851000000000'
  const n = await prisma.stockNfe.create({ data: { companyId, chave: ch, nsu: '000000000016860', emitCnpj: FORN, emitNome: 'ALA', vNF: 3.6, tpNF: '1', status: 'AGUARDANDO_MERCADORIA', temXmlCompleto: true, dataEmissao: new Date('2026-12-19T21:47:00Z') } })
  nfeId = n.id
  nfeItemId = (await prisma.stockNfeItem.create({ data: { companyId, nfeId, chave: ch, nItem: 4, cProd: '14105', xProd: 'ESPONJA DE LOUCA ALKLIN DUPLA FA', cfop: '5102', uCom: 'UND', qCom: 4, vUnCom: 0.9, vProd: 3.6 } })).id
})

afterEach(async () => {
  for (const t of ['stockEmbalagem', 'stockMovement', 'stockSaldoCache', 'stockItemCustoVigente', 'stockCustoConfirmado', 'stockConferenceItem', 'stockReceiptConference', 'stockPayableSuggestion',
    'stockSupplierProdutoNome', 'stockSupplierProduct', 'stockSupplier', 'stockSefazEvent', 'stockNfeItem', 'stockNfe', 'stockItem'] as const) {
    // @ts-expect-error dinâmico
    await prisma[t].deleteMany({ where: { companyId } })
  }
  await prisma.company.deleteMany({ where: { id: companyId } })
})

const linhaServidor = (respondida = false) => ({ nfeItemId, xProd: 'ESPONJA DE LOUCA ALKLIN DUPLA FA', cProd: '14105', uCom: 'UND', fator: 1, itemId: limpaki, respondida, vUnCom: 0.9 })
const confirmar = (respondida: boolean) => confirmarConferencia({ classificacao: undefined, companyId, nfeId, userId: 'u', fornecedor: { cnpj: FORN, nome: 'ALA' },
  itens: [{ nfeItemId, cProd: '14105', xProd: 'ESPONJA DE LOUCA ALKLIN DUPLA FA', uCom: 'UND', qtdNota: 4, vUnCom: 0.9, qtdRecebida: 4,
    mapeado: { itemId: limpaki, nome: 'ESPONJA DE LOUCA LIMPAKI MULTI', unidadeControle: 'UN', fatorConversao: 1, novo: false }, ...(respondida ? { embalagemRespondida: true } : {}) }],
  pagamento: { semDataDefinirDepois: true },
} as never)

describe('A1 — ESPONJA ALKLIN → ESPONJA LIMPAKI: a tela e o servidor com a MESMA régua', () => {
  it('na carga a linha é item novo (régua vazia); a régua do item ESCOLHIDO faz a tela perguntar igual ao servidor (SENTINELA, 0,90 contra 1,65)', async () => {
    const v = await buildConferenceView(companyId, nfeId)
    const it = v!.itens.find((x) => x.nfeItemId === nfeItemId)!
    expect(it.mapeado).toBeNull()
    expect(it.historicoDeCusto).toEqual([])

    // o servidor pergunta
    expect((await perguntasDeEmbalagemPendentes(prisma, { companyId, supplierCnpj: FORN, linhas: [linhaServidor()] })).map((p) => p.estado)).toEqual(['SENTINELA'])
    // a tela, com a régua do item escolhido (o que a rota `…/regua` devolve), pergunta TAMBÉM — com a conta na linha
    const regua = await reguaDaLinha(prisma, { companyId, supplierCnpj: FORN, cProd: '14105', itemId: limpaki })
    const tela = embalagemDaLinha({ uCom: 'UND', vUnCom: 0.9, fator: 1, catalogo: regua.catalogo, historicoDeCusto: regua.historicoDeCusto, custoConfirmado: regua.custoConfirmado, cProd: '14105', respondida: false })
    expect(tela.pendente).toBe(true)
    expect(tela.sentinela).toMatchObject({ estado: 'FORA', mediana: 1.65, entradas: 6 })
  })

  it('sem resposta o confirmar recusa (422 com a linha); com "veio assim" o servidor aceita e o custo confirmado fica gravado', async () => {
    await expect(confirmar(false)).rejects.toMatchObject({ codigo: 'PERGUNTA_DE_EMBALAGEM', linhas: [{ nfeItemId, estado: 'SENTINELA' }] })
    expect(await perguntasDeEmbalagemPendentes(prisma, { companyId, supplierCnpj: FORN, linhas: [linhaServidor(true)] })).toEqual([])
    const classificacao = await classificacaoDeTeste(prisma, companyId)
    await confirmarConferencia({ classificacao, companyId, nfeId, userId: 'u', fornecedor: { cnpj: FORN, nome: 'ALA' },
      itens: [{ nfeItemId, cProd: '14105', xProd: 'ESPONJA DE LOUCA ALKLIN DUPLA FA', uCom: 'UND', qtdNota: 4, vUnCom: 0.9, qtdRecebida: 4,
        mapeado: { itemId: limpaki, nome: 'ESPONJA DE LOUCA LIMPAKI MULTI', unidadeControle: 'UN', fatorConversao: 1, novo: false }, embalagemRespondida: true }],
      pagamento: { semDataDefinirDepois: true } } as never)
    expect((await prisma.stockNfe.findUniqueOrThrow({ where: { id: nfeId } })).status).toBe('CONFIRMADA')
    expect(await prisma.stockCustoConfirmado.count({ where: { companyId, itemId: limpaki } })).toBe(1)
  })

  it('o lado são (guard de 2 lados): item escolhido com preço na régua → nem a tela nem o servidor perguntam', async () => {
    await prisma.stockMovement.updateMany({ where: { companyId, itemId: limpaki }, data: { custoUnitario: 0.92 } })
    const regua = await reguaDaLinha(prisma, { companyId, supplierCnpj: FORN, cProd: '14105', itemId: limpaki })
    expect(embalagemDaLinha({ uCom: 'UND', vUnCom: 0.9, fator: 1, ...regua, cProd: '14105', respondida: false }).pendente).toBe(false)
    expect(await perguntasDeEmbalagemPendentes(prisma, { companyId, supplierCnpj: FORN, linhas: [linhaServidor()] })).toEqual([])
  })
})
