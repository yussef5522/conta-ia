// ⭐⭐⭐ R179 ① ⑥ (lei docs/recebimentos-referencia-v3.html) — o catálogo no caminho REAL da confirmação.
// Fixture real: molho OESA 103180 — a entrada de 28/08 foi conferida com 12,12 e o mapa foi sobrescrito
// pra 1,01 SEM AVISO. O R179 ① mata isso: as duas embalagens convivem, nenhuma apaga a outra, e a
// próxima nota PERGUNTA antes de valer.
import { classificacaoDeTeste } from '../../__tests__/_classificacao-de-teste'
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { prisma } from '@/lib/db'
import { confirmarConferencia } from '../../confirmar-conferencia'
import { catalogoDoCodigo } from '../catalogo-db'

const CNPJ_EMPRESA = '88123456000252'
const OESA = '81611931001019'
let companyId = ''
let itemId = ''
let seq = 0
const chave = () => `4326${String(Date.now()).slice(-9)}${String(++seq).padStart(6, '0')}`.padEnd(44, '5').slice(0, 44)

async function notaNaFila(qCom: number, vUnCom: number) {
  const ch = chave()
  const n = await prisma.stockNfe.create({ data: { companyId, chave: ch, nsu: `${Date.now()}${seq}`.slice(-15), emitCnpj: OESA, emitNome: 'OESA', vNF: qCom * vUnCom, tpNF: '1', status: 'AGUARDANDO_MERCADORIA', temXmlCompleto: true, dataEmissao: new Date('2026-12-08T12:00:00Z') } })
  const ni = await prisma.stockNfeItem.create({ data: { companyId, nfeId: n.id, chave: ch, nItem: 3, cProd: '103180', xProd: 'MOLHO TOMATE PIZZA 1,01KG', cfop: '5949', uCom: 'UN', qCom, vUnCom, vProd: qCom * vUnCom } })
  return { nfeId: n.id, nfeItemId: ni.id, chave: ch }
}

const confirmar = async (n: { nfeId: string; nfeItemId: string }, qCom: number, vUnCom: number, fator: number, respondida?: boolean) => confirmarConferencia({ classificacao: await classificacaoDeTeste(prisma, companyId) /* R184: a categoria escolhida no Escolhedor */, 
  companyId, nfeId: n.nfeId, userId: 'u', fornecedor: { cnpj: OESA, nome: 'OESA' },
  itens: [{ nfeItemId: n.nfeItemId, cProd: '103180', xProd: 'MOLHO TOMATE PIZZA 1,01KG', uCom: 'UN', qtdNota: qCom, vUnCom, qtdRecebida: qCom * fator,
    mapeado: { itemId, nome: 'Molho de tomate', unidadeControle: 'KG', fatorConversao: fator, novo: false }, ...(respondida ? { embalagemRespondida: true } : {}) }],
  pagamento: { semDataDefinirDepois: true },
} as never)

beforeEach(async () => {
  await prisma.company.deleteMany({ where: { cnpj: CNPJ_EMPRESA } })
  companyId = (await prisma.company.create({ data: { cnpj: CNPJ_EMPRESA, name: 'R179 CATALOGO' } })).id
  itemId = (await prisma.stockItem.create({ data: { companyId, nome: 'Molho de tomate', unidadeControle: 'KG', categoria: 'MATERIA_PRIMA', criadoVia: 'TESTE' } })).id
  // a HISTÓRIA: 28/08, 8 UN conferidas com fator 12,12 (96,96 KG)
  const ch = chave()
  const n = await prisma.stockNfe.create({ data: { companyId, chave: ch, nsu: '000000000000001', emitCnpj: OESA, emitNome: 'OESA', vNF: 726.72, tpNF: '1', status: 'CONFIRMADA', temXmlCompleto: true } })
  await prisma.stockNfeItem.create({ data: { companyId, nfeId: n.id, chave: ch, nItem: 1, cProd: '103180', xProd: 'MOLHO', uCom: 'UN', qCom: 8, vUnCom: 90.84, vProd: 726.72 } })
  await prisma.stockMovement.create({ data: { companyId, itemId, tipo: 'ENTRADA_NF', quantidade: 96.96, custoUnitario: 7.495, custoTotal: 726.72, nfeChave: ch, origem: 'SEFAZ', dataMovimento: new Date('2026-08-28T15:00:00Z') } })
  // e o MAPA, sobrescrito em silêncio pra 1,01
  await prisma.stockSupplierProduct.create({ data: { companyId, supplierCnpj: OESA, cProd: '103180', xProd: 'MOLHO', itemId, fatorConversao: 1.01, unidadeNota: 'UN' } })
})

afterEach(async () => {
  for (const t of ['stockEmbalagem', 'stockMovement', 'stockSaldoCache', 'stockItemCustoVigente', 'stockConferenceItem', 'stockReceiptConference', 'stockPayableSuggestion',
    'stockSupplierProdutoNome', 'stockSupplierProduct', 'stockSupplier', 'stockSefazEvent', 'stockNfeItem', 'stockNfe', 'stockItem'] as const) {
    // @ts-expect-error dinâmico
    await prisma[t].deleteMany({ where: { companyId } })
  }
  await prisma.company.deleteMany({ where: { id: companyId } })
})

describe('R179 ① — o molho OESA 103180 no caminho real da confirmação', () => {
  it('o legado (12,12 na história + 1,01 no mapa) nasce A CONFIRMAR: a próxima nota PERGUNTA, mesmo propondo o fator do mapa', async () => {
    const { catalogo, gravado } = await catalogoDoCodigo(prisma, { companyId, supplierCnpj: OESA, cProd: '103180', itemId })
    expect(gravado).toBe(false)
    expect(catalogo.map((e) => `${e.unidadeNota}×${e.fator}:${e.estado}`)).toEqual(['UN×12.12:A_CONFIRMAR', 'UN×1.01:A_CONFIRMAR'])

    const n = await notaNaFila(1, 40.16)
    const antes = [await prisma.stockMovement.count({ where: { companyId } }), (await prisma.stockNfe.findUniqueOrThrow({ where: { id: n.nfeId } })).status]
    await expect(confirmar(n, 1, 40.16, 1.01)).rejects.toMatchObject({ http: 422, codigo: 'PERGUNTA_DE_EMBALAGEM', linhas: [{ nfeItemId: n.nfeItemId, estado: 'A_CONFIRMAR' }] })
    expect([await prisma.stockMovement.count({ where: { companyId } }), (await prisma.stockNfe.findUniqueOrThrow({ where: { id: n.nfeId } })).status]).toEqual(antes)
  })

  it('respondida: confirma, as DUAS embalagens ficam gravadas (nenhuma apaga a outra); a próxima nota igual não pergunta pela EMBALAGEM, mas a SENTINELA segue acesa (R192 ⑤: a banda não aprende com o erro)', async () => {
    const n = await notaNaFila(1, 40.16)
    await confirmar(n, 1, 40.16, 1.01, true)
    const rows = await prisma.stockEmbalagem.findMany({ where: { companyId }, orderBy: { chave: 'asc' } })
    expect(rows.map((r) => [r.chave, r.estado, r.origem])).toEqual([['UN|1.01', 'CONFIRMADA', 'LEGADO'], ['UN|12.12', 'A_CONFIRMAR', 'LEGADO']])
    expect(rows[0].ultimaConferenciaEm).not.toBeNull()

    const n2 = await notaNaFila(2, 40.8)
    // ⭐ B (v3.1 fecho) — A SENTINELA PERGUNTA UMA VEZ SÓ: o "veio assim" de antes gravou 39,76/KG; 40,80 ÷ 1,01 =
    // 40,40/KG está dentro da tolerância do item em torno dele → NÃO trava de novo (a banda segue sem aprender: a
    // mediana continua ~5,70 e o número âmbar continua aparecendo — isso a tela prova).
    expect((await prisma.stockCustoConfirmado.findMany({ where: { companyId } })).map((c) => Math.round(c.custo * 100) / 100)).toEqual([39.76])
    await expect(confirmar(n2, 2, 40.8, 1.01)).resolves.toBeTruthy()
    // ⛔ volta a travar se o custo FUGIR do último confirmado (o dobro: 80,32 ÷ 1,01 = 79,52/KG)
    const n4 = await notaNaFila(1, 80.32)
    await expect(confirmar(n4, 1, 80.32, 1.01)).rejects.toMatchObject({ codigo: 'PERGUNTA_DE_EMBALAGEM', linhas: [{ nfeItemId: n4.nfeItemId, estado: 'SENTINELA' }] })
    // e voltar pra caixa de 12,12 ainda PERGUNTA (está no catálogo, mas a confirmar)
    const n3 = await notaNaFila(1, 90.84)
    await expect(confirmar(n3, 1, 90.84, 12.12)).rejects.toMatchObject({ codigo: 'PERGUNTA_DE_EMBALAGEM' })
  })

  it('R179 ⑥ — o movimento NOVO grava o nItem da linha da nota', async () => {
    const n = await notaNaFila(1, 40.16)
    await confirmar(n, 1, 40.16, 1.01, true)
    const mov = await prisma.stockMovement.findFirstOrThrow({ where: { companyId, nfeChave: n.chave } })
    expect(mov.nItem).toBe(3)
  })
})
