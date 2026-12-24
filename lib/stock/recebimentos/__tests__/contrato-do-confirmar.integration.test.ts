// ⭐⭐ SPRINT "O DIA DO ROBÔ E O SEM DATA" (23/12/2026) — B3: TESTE DE CONTRATO DO CONFIRMAR.
// Tudo que a TELA consegue mandar no confirmar, a ROTA aceita — e o efeito é o certo (a conta nasce ou não, e de quanto).
// ⛔ O corpo NÃO é escrito à mão: sai de `montarCorpoDoConfirmar`, a MESMA função que a tela chama no clique
// (`components/estoque/conferencia-view.tsx`). É a 2ª vez da classe (22/12 o resíduo sem `code`; 23/12 o "sem data" → 400).
// As portas: boletos da nota · boletos ajustados · informar o vencimento (1 e 3 parcelas) · sem data · cortesia.
// O "sem data" segue até o fim: a lista "sem data" mostra a nota, e definir as parcelas depois (o recibo) cria a conta.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { NextRequest } from 'next/server'
import { prisma } from '@/lib/db'
import { signToken, COOKIE_NAME } from '@/lib/auth'
import { POST as confirmarRota } from '@/app/api/empresas/[id]/estoque/recebimentos/[nfeId]/confirmar/route'
import { PUT as parcelasRota } from '@/app/api/empresas/[id]/estoque/notas/[nfeId]/parcelas/route'
import { POST as definirParcelasRota } from '@/app/api/empresas/[id]/estoque/notas/[nfeId]/definir-parcelas/route'
import { GET as semVencimentoRota } from '@/app/api/empresas/[id]/estoque/notas-sem-vencimento/route'
import { montarCorpoDoConfirmar, type TelaDoConfirmar } from '../corpo-do-confirmar'
import { classificacaoDeTeste } from '../../__tests__/_classificacao-de-teste'

const CNPJ = '88123456001091' // ⚠️ exclusivo deste arquivo
const FORN = '11222333000144'
const CH = '43261211222333000144550010000099101000000001'
let companyId = '', userId = '', token = '', nfeId = '', sal = '', l1 = '', categoryId = ''

/** a nota: 1 item, R$ 80. `dups` = os boletos do XML (vazio = "esta nota não traz boleto no XML") */
async function nota(dups: { nDup: string; dVenc: string; vDup: number }[]) {
  nfeId = (await prisma.stockNfe.create({ data: { companyId, chave: CH, nsu: '000000000099101', emitCnpj: FORN, emitNome: 'ATACADO X', vNF: 80, tpNF: '1', cSitNFe: '1', status: 'AGUARDANDO_MERCADORIA', temXmlCompleto: true, dataEmissao: new Date('2026-12-20T15:00:00Z') } })).id
  l1 = (await prisma.stockNfeItem.create({ data: { companyId, nfeId, chave: CH, nItem: 1, cProd: 'S1', xProd: 'SAL REFINADO 1KG', cfop: '5102', uCom: 'KG', qCom: 16, vUnCom: 5, vProd: 80 } })).id
  for (const d of dups) await prisma.stockNfeDup.create({ data: { companyId, nfeId, nDup: d.nDup, dVenc: new Date(`${d.dVenc}T00:00:00Z`), vDup: d.vDup } })
}

beforeEach(async () => {
  await prisma.company.deleteMany({ where: { cnpj: CNPJ } })
  companyId = (await prisma.company.create({ data: { cnpj: CNPJ, name: 'CONTRATO CONFIRMAR' } })).id
  const u = await prisma.user.create({ data: { email: `contrato-${Date.now()}@t.com`, password: 'x', name: 'Dono' } })
  userId = u.id
  const role = (await prisma.role.findFirst({ where: { name: 'OWNER' } })) ?? (await prisma.role.create({ data: { name: 'OWNER', isSystemDefault: true } }))
  await prisma.userCompanyRole.create({ data: { userId, companyId, roleId: role.id } })
  token = await signToken({ sub: userId, email: u.email, name: 'Dono', role: 'USER' })
  sal = (await prisma.stockItem.create({ data: { companyId, nome: 'SAL REFINADO', unidadeControle: 'KG', categoria: 'MATERIA_PRIMA', criadoVia: 'TESTE' } })).id
  categoryId = (await classificacaoDeTeste(prisma, companyId)).categoryId
})

afterEach(async () => {
  for (const t of ['stockEmbalagem', 'stockMovement', 'stockSaldoCache', 'stockItemCustoVigente', 'stockCustoConfirmado', 'stockConferenceItem', 'stockReceiptConference', 'stockPayableLink', 'stockPayableSuggestion',
    'stockNfeCortesia', 'stockNfeClassificacao', 'stockSupplierProdutoNome', 'stockSupplierProduct', 'stockSupplier', 'stockSefazEvent', 'stockNfeDup', 'stockNfeItem', 'stockNfe', 'stockItem'] as const) {
    // @ts-expect-error dinâmico
    await prisma[t].deleteMany({ where: { companyId } })
  }
  await prisma.transaction.deleteMany({ where: { OR: [{ category: { companyId } }, { supplier: { companyId } }] } })
  await prisma.regraDoFornecedor.deleteMany({ where: { companyId } })
  await prisma.supplier.deleteMany({ where: { companyId } })
  await prisma.category.deleteMany({ where: { companyId } })
  await prisma.userCompanyRole.deleteMany({ where: { companyId } })
  await prisma.user.deleteMany({ where: { id: userId } })
  await prisma.company.deleteMany({ where: { id: companyId } })
})

/** o estado da tela no clique — cada porta muda só o que a pessoa mexe nela */
function tela(p: Partial<TelaDoConfirmar>): TelaDoConfirmar {
  return {
    fornecedor: { cnpj: FORN, nome: 'ATACADO X', uf: 'RS' },
    itens: [{ nfeItemId: l1, cProd: 'S1', xProd: 'SAL REFINADO 1KG', uCom: 'KG', uTrib: null, qtdNota: 16, vUnCom: 5, qtdRecebida: 16, unidadeEntrada: null, motivo: null, fotoBase64: null,
      mapeado: { itemId: sal, nome: 'SAL REFINADO', unidadeControle: 'KG', fatorConversao: 1, novo: false }, destino: null, equipamentoNome: null, embalagemRespondida: true }],
    boletos: [], cadastrarFornecedor: true, confirmouResiduo: false, cortesia: false, parcelasPapel: [], semDataDefinirDepois: false,
    geraConta: true, categoria: { categoryId, fonte: 'ESCOLHA' }, meio: { meio: 'pix', fonte: 'ESCOLHA' }, lembrar: false,
    ...p,
  }
}

const req = (url: string, method: string, body?: unknown) => {
  const r = new NextRequest(`http://localhost${url}`, { method, ...(body ? { body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } } : {}) })
  r.cookies.set(COOKIE_NAME, token)
  return r
}
async function confirmar(t: TelaDoConfirmar) {
  const res = await confirmarRota(req(`/api/empresas/${companyId}/estoque/recebimentos/${nfeId}/confirmar`, 'POST', montarCorpoDoConfirmar(t)), { params: Promise.resolve({ id: companyId, nfeId }) })
  return { status: res.status, j: await res.json() }
}
/** as contas a pagar que nasceram, por valor e vencimento */
const contas = async () => (await prisma.transaction.findMany({ where: { OR: [{ category: { companyId } }, { supplier: { companyId } }] }, select: { amount: true, dueDate: true, categoryId: true, meioPlanejado: true, lifecycle: true }, orderBy: { dueDate: 'asc' } }))
  .map((t) => ({ valor: Math.abs(t.amount), venc: t.dueDate?.toISOString().slice(0, 10) ?? null, cat: t.categoryId === categoryId, meio: t.meioPlanejado, lifecycle: t.lifecycle }))
const entrouNoEstoque = async () => (await prisma.stockMovement.aggregate({ where: { companyId, tipo: 'ENTRADA_NF' }, _sum: { custoTotal: true } }))._sum.custoTotal

describe('B3 — contrato: toda porta da tela de pagamento passa pela rota, com o efeito certo', () => {
  it('boletos da nota (XML com 2 duplicatas): 2 contas, R$ 50 + R$ 30', async () => {
    await nota([{ nDup: '001', dVenc: '2027-01-10', vDup: 50 }, { nDup: '002', dVenc: '2027-02-10', vDup: 30 }])
    const { status, j } = await confirmar(tela({ boletos: ['001', '002'] }))
    expect(status, JSON.stringify(j)).toBe(200)
    expect(await contas()).toEqual([
      { valor: 50, venc: '2027-01-10', cat: true, meio: 'pix', lifecycle: 'PAYABLE' },
      { valor: 30, venc: '2027-02-10', cat: true, meio: 'pix', lifecycle: 'PAYABLE' },
    ])
    expect(await entrouNoEstoque()).toBe(80)
  })

  it('boletos ajustados ("ajustar parcelas" antes de confirmar): as contas são as do combinado, não as do XML', async () => {
    await nota([{ nDup: '001', dVenc: '2027-01-10', vDup: 80 }])
    // o mesmo PUT que o EditorParcelas da tela faz (valor já em número, data ISO)
    const put = await parcelasRota(req(`/api/empresas/${companyId}/estoque/notas/${nfeId}/parcelas`, 'PUT', { parcelas: [{ valor: 40, dVenc: '2027-01-15' }, { valor: 40, dVenc: '2027-02-15' }], motivo: 'combinado com o fornecedor' }), { params: Promise.resolve({ id: companyId, nfeId }) })
    expect(put.status, JSON.stringify(await put.clone().json())).toBe(200)
    const { status, j } = await confirmar(tela({ boletos: ['001'] }))
    expect(status, JSON.stringify(j)).toBe(200)
    expect((await contas()).map((c) => [c.valor, c.venc])).toEqual([[40, '2027-01-15'], [40, '2027-02-15']])
  })

  it('informar o vencimento — 1 parcela: 1 conta de R$ 80 na data digitada', async () => {
    await nota([])
    const { status, j } = await confirmar(tela({ parcelasPapel: [{ dVenc: '2027-01-20', valor: '80,00' }] }))
    expect(status, JSON.stringify(j)).toBe(200)
    expect(await contas()).toEqual([{ valor: 80, venc: '2027-01-20', cat: true, meio: 'pix', lifecycle: 'PAYABLE' }])
  })

  it('informar o vencimento — 3 parcelas: 3 contas que somam R$ 80 ao centavo', async () => {
    await nota([])
    const { status, j } = await confirmar(tela({ parcelasPapel: [{ dVenc: '2027-01-20', valor: '26,67' }, { dVenc: '2027-02-20', valor: '26,67' }, { dVenc: '2027-03-20', valor: '26,66' }] }))
    expect(status, JSON.stringify(j)).toBe(200)
    expect((await contas()).map((c) => [c.valor, c.venc])).toEqual([[26.67, '2027-01-20'], [26.67, '2027-02-20'], [26.66, '2027-03-20']])
  })

  it('⭐ SEM DATA (defino depois): confirma, o estoque entra, NENHUMA conta nasce; a nota vai pra lista "sem data" com a categoria e o meio guardados; definir as parcelas depois cria a conta', async () => {
    await nota([])
    const corpo = montarCorpoDoConfirmar(tela({ semDataDefinirDepois: true }))
    expect(corpo.pagamento).toEqual({ semDataDefinirDepois: true }) // o que a tela manda — sem parcela nenhuma
    const { status, j } = await confirmar(tela({ semDataDefinirDepois: true }))
    expect(status, JSON.stringify(j)).toBe(200)
    expect((await prisma.stockNfe.findUniqueOrThrow({ where: { id: nfeId } })).status).toBe('CONFIRMADA')
    expect(await entrouNoEstoque()).toBe(80)
    expect(await contas()).toEqual([]) // ⛔ nenhuma conta agora
    // a parcela "A DEFINIR": R$ 80, sem data inventada
    expect((await prisma.stockPayableSuggestion.findMany({ where: { companyId, nfeId }, select: { dVenc: true, valor: true } }))).toEqual([{ dVenc: null, valor: 80 }])
    // o que fica guardado pra quando a data chegar: a categoria e o meio escolhidos na tela
    expect(await prisma.stockNfeClassificacao.findUnique({ where: { companyId_nfeId: { companyId, nfeId } }, select: { categoryId: true, meio: true, fonteCategoria: true } }))
      .toEqual({ categoryId, meio: 'pix', fonteCategoria: 'ESCOLHA' })
    // a lista "sem data" (components/estoque/lista-notas-sem-vencimento.tsx lê esta rota)
    const lista = await (await semVencimentoRota(req(`/api/empresas/${companyId}/estoque/notas-sem-vencimento`, 'GET'), { params: Promise.resolve({ id: companyId }) })).json()
    expect(lista.notas.map((n: { nfeId: string }) => n.nfeId)).toEqual([nfeId])
    // depois, no recibo: definir as parcelas (o mesmo corpo de `definir-parcelas-da-nota.tsx`) → a conta nasce com a categoria e o meio
    const def = await definirParcelasRota(req(`/api/empresas/${companyId}/estoque/notas/${nfeId}/definir-parcelas`, 'POST', { confirmar: true, motivo: null, cadastrarFornecedores: true, parcelas: [{ valor: 80, dVenc: '2027-01-30' }] }), { params: Promise.resolve({ id: companyId, nfeId }) })
    expect(def.status, JSON.stringify(await def.clone().json())).toBe(200)
    expect(await contas()).toEqual([{ valor: 80, venc: '2027-01-30', cat: true, meio: 'pix', lifecycle: 'PAYABLE' }])
    const depois = await (await semVencimentoRota(req(`/api/empresas/${companyId}/estoque/notas-sem-vencimento`, 'GET'), { params: Promise.resolve({ id: companyId }) })).json()
    expect(depois.notas).toEqual([])
  })

  it('cortesia/bonificação: confirma, o estoque entra, nenhuma conta, nada na lista "sem data"', async () => {
    await nota([])
    const { status, j } = await confirmar(tela({ cortesia: true, geraConta: false }))
    expect(status, JSON.stringify(j)).toBe(200)
    expect(await entrouNoEstoque()).toBe(80)
    expect(await contas()).toEqual([])
    expect(await prisma.stockNfeCortesia.count({ where: { companyId, nfeId } })).toBe(1)
    expect(await prisma.stockPayableSuggestion.count({ where: { companyId, nfeId } })).toBe(0)
  })

  it('o lado da trava: nota sem boleto e SEM resposta segue recusada (a porta não virou "confirma calado")', async () => {
    await nota([])
    const { status, j } = await confirmar(tela({}))
    expect(status).toBe(422)
    expect(j.erro).toContain('sem data, defino depois')
    expect(await contas()).toEqual([])
    expect((await prisma.stockNfe.findUniqueOrThrow({ where: { id: nfeId } })).status).toBe('AGUARDANDO_MERCADORIA')
  })
})

// ⭐ v4 parte 1 (B6, 23/12/2026) — "lembrar pra este fornecedor" grava a regra em TODA porta, a "sem data" incluída.
// ⛔ Antes: a regra só nascia se a ponte tivesse criado a conta (o link) — no "sem data" o lembrar morria calado.
// REGRA 14 — o MESMO caso nas portas irmãs (boletos da nota · informar o vencimento), com o campo ≠ do default (lembrar: true).
describe('B6 — lembrar pra este fornecedor: a regra nasce em toda porta', () => {
  const regraViva = async () => Promise.all((await prisma.regraDoFornecedor.findMany({ where: { companyId, ativa: { not: null } }, select: { categoryId: true, meio: true, supplierId: true } }))
    .map(async (r) => ({ categoryId: r.categoryId, meio: r.meio, supplier: { cnpj: (await prisma.supplier.findUnique({ where: { id: r.supplierId }, select: { cnpj: true } }))?.cnpj ?? null } })))
  it('⭐ SEM DATA + lembrar: a regra nasce (categoria + meio) no fornecedor do CNPJ da nota; nenhuma conta nasce', async () => {
    await nota([])
    const { status, j } = await confirmar(tela({ semDataDefinirDepois: true, lembrar: true }))
    expect(status, JSON.stringify(j)).toBe(200)
    expect(j.regra).toMatchObject({ trocou: null })
    expect(await regraViva()).toEqual([{ categoryId, meio: 'pix', supplier: { cnpj: FORN } }])
    expect(await contas()).toEqual([])
  })
  it('espelho — boletos da nota + lembrar: a regra nasce (a porta que já funcionava segue)', async () => {
    await nota([{ nDup: '001', dVenc: '2027-01-10', vDup: 80 }])
    const { status, j } = await confirmar(tela({ boletos: ['001'], lembrar: true }))
    expect(status, JSON.stringify(j)).toBe(200)
    expect(await regraViva()).toEqual([{ categoryId, meio: 'pix', supplier: { cnpj: FORN } }])
  })
  it('espelho — informar o vencimento + lembrar: a regra nasce', async () => {
    await nota([])
    const { status, j } = await confirmar(tela({ parcelasPapel: [{ dVenc: '2027-01-30', valor: '80,00' }], lembrar: true }))
    expect(status, JSON.stringify(j)).toBe(200)
    expect(await regraViva()).toEqual([{ categoryId, meio: 'pix', supplier: { cnpj: FORN } }])
  })
  it('lado são: SEM DATA sem o lembrar — nenhuma regra, e nenhum fornecedor nasce por causa dela', async () => {
    await nota([])
    const { status } = await confirmar(tela({ semDataDefinirDepois: true, lembrar: false }))
    expect(status).toBe(200)
    expect(await regraViva()).toEqual([])
    expect(await prisma.supplier.count({ where: { companyId } })).toBe(0)
  })
})
