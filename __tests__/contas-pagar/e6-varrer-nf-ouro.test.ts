/**
 * ⭐ E6 (emenda v2.1, 16/12/2026) — "NF nnn · parcela nnn" NO VARRER, SÓ COMO CAMPO DE LEITURA.
 *
 * O dono autorizou UMA coisa: o retorno do motor do varrer (`lerVarrer`) ganha a ORIGEM da conta (nº da nota e da
 * parcela, pela mesma porta da mesa — `origemCurta`). Regra nenhuma muda: mesma ordem, mesmas sugestões, mesmos totais.
 *
 * (a) OURO — a saída do motor ANTES (gravada com o motor velho em `__ouro__/varrer-antes.json`, antes de mexer) é
 *     idêntica à de DEPOIS tirando o campo novo;
 * (b) duas contas do MESMO fornecedor e MESMO valor deixam de ser linhas iguais: a origem as distingue.
 *
 * Empresa de teste com CNPJ exclusivo deste arquivo; ids viram a CHAVE da conta no ouro (o cuid muda a cada semeadura).
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { prisma } from '@/lib/db'
import { lerVarrer } from '@/lib/contas-pagar/regra-do-fornecedor'

const CNPJ = '16122026000505' // ⚠️ exclusivo deste arquivo
const OURO = join(process.cwd(), '__tests__/contas-pagar/__ouro__/varrer-antes.json')
const d = (iso: string) => new Date(`${iso}T12:00:00.000Z`)

let empresa = ''
const contas: Record<string, string> = {}

async function limpar() {
  const co = await prisma.company.findFirst({ where: { cnpj: CNPJ }, select: { id: true } })
  if (!co) return
  const bancos = (await prisma.bankAccount.findMany({ where: { companyId: co.id }, select: { id: true } })).map((b) => b.id)
  const ramos = { OR: [{ supplier: { companyId: co.id } }, { category: { companyId: co.id } }, { bankAccountId: { in: bancos } }] }
  await prisma.transaction.deleteMany({ where: ramos })
  await prisma.supplier.deleteMany({ where: { companyId: co.id } })
  await prisma.category.deleteMany({ where: { companyId: co.id } })
  await prisma.bankAccount.deleteMany({ where: { companyId: co.id } })
  await prisma.company.delete({ where: { id: co.id } })
}

beforeAll(async () => {
  await limpar()
  empresa = (await prisma.company.create({ data: { name: 'E6 VARRER TESTE', cnpj: CNPJ }, select: { id: true } })).id
  const banco = (await prisma.bankAccount.create({ data: { companyId: empresa, name: 'Stone', bankCode: '197', balance: 0 }, select: { id: true } })).id
  const mp = (await prisma.category.create({ data: { companyId: empresa, name: 'Matéria-Prima', type: 'EXPENSE' }, select: { id: true } })).id
  const forn = async (razaoSocial: string) => (await prisma.supplier.create({ data: { companyId: empresa, razaoSocial }, select: { id: true } })).id
  const fruta = await forn('CIA DA FRUTA COMERCIO LTDA')
  const box = await forn('BOX PAPER EMBALAGENS LTDA')
  const aberta = async (k: string, x: { v: number; venc: string; supplierId?: string; categoryId?: string; meio?: string; nota?: string; desc: string; parc?: [number, number] }) => {
    contas[k] = (await prisma.transaction.create({
      data: { type: 'DEBIT', lifecycle: 'PAYABLE', status: 'PENDING', origin: 'MANUAL', amount: x.v, description: x.desc, date: d(x.venc), dueDate: d(x.venc),
        supplierId: x.supplierId ?? null, categoryId: x.categoryId ?? null, meioPlanejado: x.meio ?? null, numeroNota: x.nota ?? null,
        installmentNumber: x.parc?.[0] ?? null, installmentTotal: x.parc?.[1] ?? null },
      select: { id: true },
    })).id
  }
  // a história que gera sugestão (2 pagas da fruta em MP, por pix)
  for (const [i, v] of [[1, 90], [2, 95]] as const) {
    contas[`hist${i}`] = (await prisma.transaction.create({
      data: { type: 'DEBIT', lifecycle: 'EFFECTED', status: 'RECONCILED', origin: 'MANUAL', amount: v, description: `CIA DA FRUTA — NF 10${i}`, date: d('2026-11-10'), dueDate: d('2026-11-10'),
        paymentDate: d('2026-11-10'), bankAccountId: banco, supplierId: fruta, categoryId: mp, meioPlanejado: 'pix' },
      select: { id: true },
    })).id
  }
  // ⭐ o caso do dono: MESMO fornecedor, MESMO valor, notas/parcelas diferentes
  await aberta('gemea1', { v: 177, venc: '2026-12-18', supplierId: fruta, nota: '1214', desc: 'CIA DA FRUTA — NF 1214 (parcela 001)' })
  await aberta('gemea2', { v: 177, venc: '2026-12-18', supplierId: fruta, nota: '1215', desc: 'CIA DA FRUTA — NF 1215 (parcela 002)' })
  await aberta('box1', { v: 500, venc: '2026-12-20', supplierId: box, meio: 'boleto', desc: 'BOX PAPER — compra', parc: [2, 3] })
  await aberta('box2', { v: 500, venc: '2027-01-20', supplierId: box, desc: 'BOX PAPER — compra', parc: [3, 3] })
  await aberta('soMeio', { v: 300, venc: '2026-12-17', supplierId: fruta, categoryId: mp, desc: 'CIA DA FRUTA — sem meio' })
}, 60_000)
afterAll(async () => { await limpar() })

/** troca cada id de conta pela sua chave do teste; regras/ids de fornecedor viram marcador estável */
function normalizar(v: unknown): unknown {
  const porId = new Map(Object.entries(contas).map(([k, id]) => [id, `conta:${k}`]))
  return JSON.parse(JSON.stringify(v), (_k, x) => (typeof x === 'string' && porId.has(x) ? porId.get(x) : typeof x === 'string' && /^c[a-z0-9]{20,}$/.test(x) ? 'id' : x))
}
const semOrigem = (v: Awaited<ReturnType<typeof lerVarrer>>) => ({ ...v, linhas: v.linhas.map(({ origem: _o, ...l }) => l) })

describe('E6 — o varrer traz NF e parcela como LEITURA, sem mudar regra nenhuma', () => {
  it('(a) ouro: a saída do motor depois == antes, tirando o campo novo (mesma ordem, sugestões e totais)', async () => {
    const v = await lerVarrer(prisma, empresa)
    if (process.env.GRAVAR_OURO_E6 === '1') { writeFileSync(OURO, JSON.stringify(normalizar(v), null, 1) + '\n'); return }
    const antes = JSON.parse(readFileSync(OURO, 'utf8'))
    expect(antes.linhas.length, 'o ouro tem as linhas da semeadura').toBe(5)
    expect(normalizar(semOrigem(v))).toEqual(antes)
  })

  it('(b) mesmo fornecedor e mesmo valor deixam de ser linhas iguais: cada uma diz a sua nota e a sua parcela', async () => {
    const v = await lerVarrer(prisma, empresa)
    const l = (k: string) => v.linhas.find((x) => x.id === contas[k])!
    expect(l('gemea1').origem).toEqual({ nf: 'NF 1214', resto: 'parcela 001' })
    expect(l('gemea2').origem).toEqual({ nf: 'NF 1215', resto: 'parcela 002' })
    expect(l('box1').origem).toEqual({ nf: null, resto: 'avulsa · parcela 2/3' })
    expect(l('box2').origem).toEqual({ nf: null, resto: 'avulsa · parcela 3/3' })
  })
})
