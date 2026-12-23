// ⭐⭐ SPRINT "CONSERTOS DO RAIO-X" (23/12/2026) — A: a pergunta do resíduo CHEGA À TELA.
// O defeito (dossiê 22/12, PARTE 7 ①): a rota do confirmar caía no `return {erro}` 422 genérico, sem `code` — a tela
// testa `code === 'RESIDUO_AO_CRUZAR_O_ZERO'` e nunca casava: a pessoa via ~55 palavras em rosa e não tinha como confirmar.
// Agora a rota responde por `respostaDeErroDoEstoque` (409 + code + os números de CADA item com resíduo), e reenviar com
// `confirmouResiduo` fecha a nota. ⛔ O ajuste grava SÓ estoque (AJUSTE_RESIDUO): nenhuma conta, nenhum lançamento.
// Roda a ROTA de verdade (NextRequest + cookie), contra o banco.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { NextRequest } from 'next/server'
import { prisma } from '@/lib/db'
import { signToken, COOKIE_NAME } from '@/lib/auth'
import { POST as confirmarRota } from '@/app/api/empresas/[id]/estoque/recebimentos/[nfeId]/confirmar/route'
import { classificacaoDeTeste } from '../../__tests__/_classificacao-de-teste'

const CNPJ = '88123456000858' // ⚠️ exclusivo deste arquivo
const FORN = '11222333000144'
const CH = '43261211222333000144550010000099001000000001'
let companyId = '', userId = '', token = '', nfeId = '', sal = '', oleo = '', l1 = '', l2 = ''

beforeEach(async () => {
  await prisma.company.deleteMany({ where: { cnpj: CNPJ } })
  companyId = (await prisma.company.create({ data: { cnpj: CNPJ, name: 'A RESIDUO' } })).id
  const u = await prisma.user.create({ data: { email: `residuo-${Date.now()}@t.com`, password: 'x', name: 'Dono' } })
  userId = u.id
  const role = (await prisma.role.findFirst({ where: { name: 'OWNER' } })) ?? (await prisma.role.create({ data: { name: 'OWNER', isSystemDefault: true } }))
  await prisma.userCompanyRole.create({ data: { userId, companyId, roleId: role.id } })
  token = await signToken({ sub: userId, email: u.email, name: 'Dono', role: 'USER' })
  // 2 itens NEGATIVOS com custo pendurado (vendeu antes de a compra entrar)
  sal = (await prisma.stockItem.create({ data: { companyId, nome: 'SAL REFINADO', unidadeControle: 'KG', categoria: 'MATERIA_PRIMA', criadoVia: 'TESTE' } })).id
  oleo = (await prisma.stockItem.create({ data: { companyId, nome: 'OLEO DE SOJA', unidadeControle: 'UN', categoria: 'MATERIA_PRIMA', criadoVia: 'TESTE' } })).id
  await prisma.stockMovement.create({ data: { companyId, itemId: sal, tipo: 'BAIXA_VENDA', quantidade: -10, custoUnitario: 10, custoTotal: -100, origem: 'MANUAL' } })
  await prisma.stockMovement.create({ data: { companyId, itemId: oleo, tipo: 'BAIXA_VENDA', quantidade: -4, custoUnitario: 12.5, custoTotal: -50, origem: 'MANUAL' } })
  nfeId = (await prisma.stockNfe.create({ data: { companyId, chave: CH, nsu: '000000000099001', emitCnpj: FORN, emitNome: 'ATACADO X', vNF: 80, tpNF: '1', cSitNFe: '1', status: 'AGUARDANDO_MERCADORIA', temXmlCompleto: true, dataEmissao: new Date('2026-12-20T15:00:00Z') } })).id
  l1 = (await prisma.stockNfeItem.create({ data: { companyId, nfeId, chave: CH, nItem: 1, cProd: 'S1', xProd: 'SAL REFINADO 1KG', cfop: '5102', uCom: 'KG', qCom: 12, vUnCom: 5, vProd: 60 } })).id
  await prisma.stockNfeDup.create({ data: { companyId, nfeId, nDup: '001', dVenc: new Date('2027-01-10T00:00:00Z'), vDup: 80 } })
  l2 = (await prisma.stockNfeItem.create({ data: { companyId, nfeId, chave: CH, nItem: 2, cProd: 'O1', xProd: 'OLEO SOJA 900ML', cfop: '5102', uCom: 'UN', qCom: 5, vUnCom: 4, vProd: 20 } })).id
})

afterEach(async () => {
  for (const t of ['stockEmbalagem', 'stockMovement', 'stockSaldoCache', 'stockItemCustoVigente', 'stockCustoConfirmado', 'stockConferenceItem', 'stockReceiptConference', 'stockPayableSuggestion',
    'stockSupplierProdutoNome', 'stockSupplierProduct', 'stockSupplier', 'stockSefazEvent', 'stockNfeDup', 'stockNfeItem', 'stockNfe', 'stockItem'] as const) {
    // @ts-expect-error dinâmico
    await prisma[t].deleteMany({ where: { companyId } })
  }
  await prisma.stockPayableLink.deleteMany({ where: { companyId } })
  await prisma.transaction.deleteMany({ where: { OR: [{ category: { companyId } }, { supplier: { companyId } }] } })
  await prisma.supplier.deleteMany({ where: { companyId } })
  await prisma.category.deleteMany({ where: { companyId } })
  await prisma.userCompanyRole.deleteMany({ where: { companyId } })
  await prisma.user.deleteMany({ where: { id: userId } })
  await prisma.company.deleteMany({ where: { id: companyId } })
})

async function post(confirmouResiduo: boolean) {
  const classificacao = await classificacaoDeTeste(prisma, companyId)
  const body = {
    fornecedor: { cnpj: FORN, nome: 'ATACADO X' },
    itens: [
      { nfeItemId: l1, cProd: 'S1', xProd: 'SAL REFINADO 1KG', uCom: 'KG', qtdNota: 12, vUnCom: 5, qtdRecebida: 12, mapeado: { itemId: sal, nome: 'SAL REFINADO', unidadeControle: 'KG', fatorConversao: 1, novo: false }, embalagemRespondida: true },
      { nfeItemId: l2, cProd: 'O1', xProd: 'OLEO SOJA 900ML', uCom: 'UN', qtdNota: 5, vUnCom: 4, qtdRecebida: 5, mapeado: { itemId: oleo, nome: 'OLEO DE SOJA', unidadeControle: 'UN', fatorConversao: 1, novo: false }, embalagemRespondida: true },
    ],
    classificacao,
    ...(confirmouResiduo ? { confirmouResiduo: true } : {}),
  }
  const r = new NextRequest(`http://localhost/api/empresas/${companyId}/estoque/recebimentos/${nfeId}/confirmar`, { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } })
  r.cookies.set(COOKIE_NAME, token)
  const res = await confirmarRota(r, { params: Promise.resolve({ id: companyId, nfeId }) })
  return { status: res.status, j: await res.json() }
}

const somaTx = async () => (await prisma.transaction.findMany({ where: { OR: [{ category: { companyId } }, { supplier: { companyId } }] }, select: { amount: true } })).map((t) => Math.abs(t.amount))

describe('A — o resíduo ao cruzar o zero é PERGUNTA com os números, e a resposta fecha a nota', () => {
  it('a rota devolve 409 + code + o resíduo de CADA item (nada gravado)', async () => {
    const { status, j } = await post(false)
    expect(status).toBe(409)
    expect(j.code).toBe('RESIDUO_AO_CRUZAR_O_ZERO')
    // SAL: −100 + 12×5 = −40 · ÓLEO: −50 + 5×4 = −30 — os dois na MESMA resposta, uma linha por item
    expect(j.residuos).toEqual([
      { itemId: sal, item: 'SAL REFINADO', residuo: -40, explicacao: expect.stringContaining('SAL REFINADO') },
      { itemId: oleo, item: 'OLEO DE SOJA', residuo: -30, explicacao: expect.stringContaining('OLEO DE SOJA') },
    ])
    expect((await prisma.stockNfe.findUniqueOrThrow({ where: { id: nfeId } })).status).toBe('AGUARDANDO_MERCADORIA')
    expect(await prisma.stockMovement.count({ where: { companyId, tipo: { in: ['ENTRADA_NF', 'AJUSTE_RESIDUO'] } } })).toBe(0)
  })

  it('"confirmar com ajuste do resíduo" fecha a nota; o ajuste é SÓ estoque (AJUSTE_RESIDUO), nenhuma conta nem lançamento', async () => {
    expect(await somaTx()).toEqual([])
    const { status, j } = await post(true)
    expect(status, JSON.stringify(j)).toBe(200)
    expect((await prisma.stockNfe.findUniqueOrThrow({ where: { id: nfeId } })).status).toBe('CONFIRMADA')
    const ajustes = await prisma.stockMovement.findMany({ where: { companyId, tipo: 'AJUSTE_RESIDUO' }, select: { itemId: true, custoTotal: true, quantidade: true, nfeChave: true } })
    expect(ajustes.map((a) => [a.itemId, a.custoTotal, a.quantidade, a.nfeChave]).sort()).toEqual([[oleo, 30, 0.001, null], [sal, 40, 0.001, null]].sort())
    // a nota entra pelo valor dela (E16): Σ ENTRADA_NF == Σ vProd
    const ent = await prisma.stockMovement.aggregate({ where: { companyId, tipo: 'ENTRADA_NF' }, _sum: { custoTotal: true } })
    expect(ent._sum.custoTotal).toBe(80)
    // ⛔ o dinheiro que nasce é SÓ a conta da nota (R$ 80, a duplicata) — o resíduo (40 + 30) não vira conta nem lançamento
    expect(await somaTx()).toEqual([80])
  })

  it('o lado são: item SEM resíduo confirma direto, sem pergunta e sem ajuste', async () => {
    await prisma.stockMovement.deleteMany({ where: { companyId, tipo: 'BAIXA_VENDA' } })
    const { status } = await post(false)
    expect(status).toBe(200)
    expect(await prisma.stockMovement.count({ where: { companyId, tipo: 'AJUSTE_RESIDUO' } })).toBe(0)
  })
})
