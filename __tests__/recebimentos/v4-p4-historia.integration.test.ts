/**
 * ⭐⭐⭐ R243 + R246 ① (v4 · parte 4, 25/12/2026) — A HISTÓRIA DA NOTA, CONTRA O BANCO.
 *
 * `historiasDasNotas` é a ÚNICA função que diz estoque · conta · banco (o recibo e os 3 pontos da aba leem ela).
 * Os 2 lados de cada regra:
 *  ③ "fechou até o banco" SÓ com TODAS as parcelas conciliadas — 2 de 2 fecha; 1 de 2 NÃO fecha (REGRA 11: reposto `> 0`);
 *  ② o que falta tem nome — conta apagada (a amarra aponta pra conta que sumiu) · sem entrada no estoque · sem conta ·
 *    cortesia · entrada manual à vista; a entrada estornada não conta, a relançada conta;
 *  o banco: linha só desta nota entra inteira (os juros nomeados); linha dividida com conta de FORA entra só a parcela;
 *  ⚡ B3: a lista custa um número FIXO de consultas — 1 nota e 12 notas fazem as MESMAS consultas (nunca uma por nota).
 * Números da NF 2485865 (o exemplo da lei): 2 parcelas de 1.157,21, linhas de 1.160,68 (16/12) e 1.157,21 (22/12).
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { prisma } from '@/lib/db'
import type { PrismaClient } from '@prisma/client'
import { historiasDasNotas, pontosDaHistoria, type RefDaHistoria } from '@/lib/stock/recebimentos/historia-da-nota'

const CNPJ = '50607080000488'
const CNPJ_FORN = '88728027000146'
let companyId = '', supplierId = '', contaId = '', itemId = '', stockSupplierId = ''
let seq = 0

async function nota(vNF = 2314.42) {
  seq++
  const chave = `432612887280270001465500100248586${String(seq).padStart(2, '0')}0000000001`.slice(0, 44)
  const nfe = await prisma.stockNfe.create({ data: { companyId, chave, nsu: String(seq), status: 'CONFIRMADA', temXmlCompleto: true, emitNome: 'FRIGORIFICO SILVA', emitCnpj: CNPJ_FORN, vNF } })
  const conf = await prisma.stockReceiptConference.create({ data: { companyId, nfeId: nfe.id, chave, status: 'CONFIRMADA', confirmadoEm: new Date('2026-12-09T21:34:00Z') } })
  return { nfeId: nfe.id, conferenceId: conf.id, chave }
}
const entrada = (receiptId: string, quantidade = 45.61, custoUnitario = 49.7001, tipo = 'ENTRADA_NF') =>
  prisma.stockMovement.create({ data: { companyId, itemId, tipo, quantidade, custoUnitario, custoTotal: Math.round(quantidade * custoUnitario * 100) / 100, receiptId, origem: 'SEFAZ' } })
const conta = (valor: number, venc: string) => prisma.transaction.create({
  data: { description: 'FRIGORIFICO SILVA — parcela', amount: -valor, date: new Date(venc), dueDate: new Date(venc), type: 'DEBIT', lifecycle: 'PAYABLE', status: 'PENDING', origin: 'ESTOQUE_NF', supplierId },
})
const linha = (valor: number, dia: string) => prisma.transaction.create({
  data: { description: 'PAGAMENTO BOLETO', amount: -valor, date: new Date(`${dia}T12:00:00Z`), type: 'DEBIT', lifecycle: 'EFFECTED', status: 'RECONCILED', origin: 'OFX', bankAccountId: contaId },
})
const conciliar = (contaId_: string, linhaId: string) => prisma.transaction.update({ where: { id: contaId_ }, data: { reconciledWithId: linhaId } })
const amarrar = (n: { nfeId: string; chave: string }, nDup: string, valor: number, venc: string, transactionId: string) =>
  prisma.stockPayableLink.create({ data: { companyId, origem: 'NFE', refId: n.nfeId, nDup, chave: n.chave, transactionId, supplierId, valor, dVenc: new Date(venc) } })
const ref = (n: { nfeId: string; conferenceId: string }): RefDaHistoria => ({ tipo: 'NFE', nfeId: n.nfeId, conferenceId: n.conferenceId })

/** a NF 2485865 inteira: entrada no estoque + 2 contas; `pagas` diz quantas estão conciliadas */
async function a2485865(pagas: 0 | 1 | 2) {
  const n = await nota()
  await entrada(n.conferenceId)
  const c1 = await conta(1157.21, '2026-12-15'), c2 = await conta(1157.21, '2026-12-22')
  await amarrar(n, '001', 1157.21, '2026-12-15', c1.id); await amarrar(n, '002', 1157.21, '2026-12-22', c2.id)
  if (pagas >= 1) await conciliar(c1.id, (await linha(1160.68, '2026-12-16')).id)
  if (pagas >= 2) await conciliar(c2.id, (await linha(1157.21, '2026-12-22')).id)
  return { n, c1, c2 }
}

beforeEach(async () => {
  await prisma.company.deleteMany({ where: { cnpj: CNPJ } })
  companyId = (await prisma.company.create({ data: { cnpj: CNPJ, name: 'EMPRESA HISTORIA' } })).id
  supplierId = (await prisma.supplier.create({ data: { companyId, razaoSocial: 'FRIGORIFICO SILVA', cnpj: CNPJ_FORN } })).id
  contaId = (await prisma.bankAccount.create({ data: { companyId, name: 'stone', bankName: 'Stone' } })).id
  itemId = (await prisma.stockItem.create({ data: { companyId, nome: 'Patinho', unidadeControle: 'KG', categoria: 'MATERIA_PRIMA', criadoVia: 'MANUAL' } })).id
  stockSupplierId = (await prisma.stockSupplier.create({ data: { companyId, cnpj: CNPJ_FORN, razaoSocial: 'FRIGORIFICO SILVA', criadoVia: 'MANUAL' } })).id
})

afterEach(async () => {
  // ⛔ teardown escopado: só o que esta empresa criou
  await prisma.stockPayableLink.deleteMany({ where: { companyId } })
  await prisma.stockMovement.deleteMany({ where: { companyId } })
  await prisma.stockEntradaManual.deleteMany({ where: { companyId } })
  await prisma.stockNfeCortesia.deleteMany({ where: { companyId } })
  await prisma.stockReceiptConference.deleteMany({ where: { companyId } })
  await prisma.stockNfe.deleteMany({ where: { companyId } })
  await prisma.transaction.updateMany({ where: { OR: [{ supplier: { companyId } }, { bankAccount: { companyId } }] }, data: { reconciledWithId: null } })
  await prisma.transaction.deleteMany({ where: { OR: [{ supplier: { companyId } }, { bankAccount: { companyId } }] } })
  await prisma.stockSupplier.deleteMany({ where: { companyId } })
  await prisma.stockItem.deleteMany({ where: { companyId } })
  await prisma.bankAccount.deleteMany({ where: { companyId } })
  await prisma.supplier.deleteMany({ where: { companyId } })
  await prisma.company.deleteMany({ where: { id: companyId } })
})

describe('⭐⭐⭐ R243 ③ — "fechou até o banco" só com TODAS as parcelas conciliadas', () => {
  it('2 de 2 conciliadas: fecha; o banco é a soma das linhas (2.317,89) e os juros de atraso aparecem (3,47)', async () => {
    const { n } = await a2485865(2)
    const h = (await historiasDasNotas(prisma, companyId, [ref(n)])).get(n.nfeId)!
    expect(h.fechouAteBanco).toBe(true)
    expect(h.estoque).toMatchObject({ estado: 'ENTROU', valor: 2266.82, itens: 1, unico: { itemId, quantidade: 45.61 } })
    expect(h.conta).toMatchObject({ estado: 'CRIADA', parcelas: 2, valor: 2314.42, valores: [1157.21, 1157.21], vencimentos: ['2026-12-15', '2026-12-22'], abertas: [] })
    expect(h.banco).toMatchObject({ estado: 'FECHOU', conciliadas: 2, de: 2, valor: 2317.89, juros: 3.47, contas: ['stone'], dias: ['2026-12-16', '2026-12-22'] })
    expect(pontosDaHistoria(h).map((p) => [p.k, p.ok])).toEqual([['estoque', true], ['conta', true], ['banco', true]])
  })

  it('⛔ 1 de 2 conciliada: NÃO fecha — a estação diz quantas e a conta aberta tem porta', async () => {
    const { n, c2 } = await a2485865(1)
    const h = (await historiasDasNotas(prisma, companyId, [ref(n)])).get(n.nfeId)!
    expect(h.fechouAteBanco).toBe(false)
    expect(h.banco).toMatchObject({ estado: 'PARCIAL', conciliadas: 1, de: 2, valorConciliado: 1157.21 })
    expect(h.conta.abertas).toEqual([c2.id])
    expect(pontosDaHistoria(h).find((p) => p.k === 'banco')).toMatchObject({ ok: false, texto: 'banco 1/2' })
  })

  it('⛔ nenhuma conciliada: A_PAGAR; marcada paga na mão sem linha do extrato também NÃO fecha', async () => {
    const { n, c1, c2 } = await a2485865(0)
    expect((await historiasDasNotas(prisma, companyId, [ref(n)])).get(n.nfeId)!.banco.estado).toBe('A_PAGAR')
    await prisma.transaction.updateMany({ where: { id: { in: [c1.id, c2.id] } }, data: { lifecycle: 'EFFECTED', paymentDate: new Date('2026-12-16') } })
    const h = (await historiasDasNotas(prisma, companyId, [ref(n)])).get(n.nfeId)!
    expect(h.fechouAteBanco).toBe(false)
    expect(h.banco).toMatchObject({ estado: 'A_PAGAR', semLinha: 2, conciliadas: 0 })
  })
})

describe('⭐⭐ R243 ② — o que falta tem nome', () => {
  it('conta apagada: a amarra aponta pra conta que não existe mais → APAGADA, e não fecha mesmo com a outra conciliada', async () => {
    const { n, c1 } = await a2485865(2)
    await prisma.transaction.update({ where: { id: c1.id }, data: { reconciledWithId: null } })
    await prisma.transaction.delete({ where: { id: c1.id } })
    const h = (await historiasDasNotas(prisma, companyId, [ref(n)])).get(n.nfeId)!
    expect(h.conta).toMatchObject({ estado: 'APAGADA', parcelas: 2, apagadas: 1 })
    expect(h.fechouAteBanco).toBe(false)
    expect(pontosDaHistoria(h).find((p) => p.k === 'conta')).toMatchObject({ falta: true, texto: 'conta apagada' })
  })

  it('sem entrada no estoque; a entrada ESTORNADA não conta e a relançada conta', async () => {
    const n = await nota()
    expect((await historiasDasNotas(prisma, companyId, [ref(n)])).get(n.nfeId)!.estoque.estado).toBe('SEM_ENTRADA')
    const e1 = await entrada(n.conferenceId, 10, 5)
    await prisma.stockMovement.create({ data: { companyId, itemId, tipo: 'ESTORNO', quantidade: -10, custoUnitario: 5, custoTotal: -50, receiptId: n.conferenceId, estornoDeId: e1.id, origem: 'SEFAZ' } })
    expect((await historiasDasNotas(prisma, companyId, [ref(n)])).get(n.nfeId)!.estoque.estado).toBe('SEM_ENTRADA')
    await entrada(n.conferenceId, 2, 25)
    expect((await historiasDasNotas(prisma, companyId, [ref(n)])).get(n.nfeId)!.estoque).toMatchObject({ estado: 'ENTROU', valor: 50, unico: { quantidade: 2, custoUnitario: 25 } })
  })

  it('sem conta · cortesia · entrada manual à vista · entrada manual com a parcela conciliada', async () => {
    const semConta = await nota(); await entrada(semConta.conferenceId)
    const cortesia = await nota(); await entrada(cortesia.conferenceId)
    await prisma.stockNfeCortesia.create({ data: { companyId, nfeId: cortesia.nfeId, chave: cortesia.chave } })
    const manual = await prisma.stockEntradaManual.create({ data: { companyId, supplierId: stockSupplierId, fornecedorNome: 'B.G.', data: new Date('2026-12-22T15:00:00Z'), valorTotal: 70 } })
    await entrada(manual.id, 7, 10, 'ENTRADA_MANUAL')
    const manualPaga = await prisma.stockEntradaManual.create({ data: { companyId, supplierId: stockSupplierId, fornecedorNome: 'comercial valoni ltda', data: new Date('2026-12-22T15:00:00Z'), valorTotal: 331.54, geraPayable: true } })
    await entrada(manualPaga.id, 1, 331.54, 'ENTRADA_MANUAL')
    const cm = await conta(331.54, '2026-12-23')
    await prisma.stockPayableLink.create({ data: { companyId, origem: 'ENTRADA_MANUAL', refId: manualPaga.id, transactionId: cm.id, supplierId, valor: 331.54, dVenc: new Date('2026-12-23') } })
    await conciliar(cm.id, (await linha(331.54, '2026-12-23')).id)

    const m = await historiasDasNotas(prisma, companyId, [ref(semConta), ref(cortesia), { tipo: 'MANUAL', entradaId: manual.id }, { tipo: 'MANUAL', entradaId: manualPaga.id }])
    expect(pontosDaHistoria(m.get(semConta.nfeId)!).map((p) => p.texto)).toEqual(['estoque', 'sem conta'])
    expect(pontosDaHistoria(m.get(cortesia.nfeId)!).map((p) => p.texto)).toEqual(['estoque', 'cortesia'])
    expect(pontosDaHistoria(m.get(manual.id)!).map((p) => p.texto)).toEqual(['estoque', 'sem parcela'])
    expect(m.get(manual.id)!.estoque).toMatchObject({ estado: 'ENTROU', valor: 70 })
    expect(m.get(manualPaga.id)!.fechouAteBanco).toBe(true)
    for (const k of [semConta.nfeId, cortesia.nfeId, manual.id]) expect(m.get(k)!.fechouAteBanco).toBe(false)
  })
})

describe('o banco: a linha dividida com conta de FORA entra só com a parcela', () => {
  it('N:1 com outra nota: a estação desta nota diz a parcela dela, não a linha inteira (sem juros inventados)', async () => {
    const a = await nota(), b = await nota(500)
    const ca = await conta(1157.21, '2026-12-22'), cb = await conta(500, '2026-12-22')
    await amarrar(a, '001', 1157.21, '2026-12-22', ca.id); await amarrar(b, '001', 500, '2026-12-22', cb.id)
    const l = await linha(1657.21, '2026-12-22')
    await conciliar(ca.id, l.id); await conciliar(cb.id, l.id)
    const m = await historiasDasNotas(prisma, companyId, [ref(a), ref(b)])
    expect(m.get(a.nfeId)!.banco).toMatchObject({ estado: 'FECHOU', valor: 1157.21, juros: 0 })
    expect(m.get(b.nfeId)!.banco).toMatchObject({ estado: 'FECHOU', valor: 500, juros: 0 })
  })
})

describe('⚡ B3 — a lista inteira custa um número FIXO de consultas (nunca uma por nota)', () => {
  /** conta as consultas que a função faz (cada chamada de modelo do Prisma) */
  function contador() {
    let n = 0
    const db = new Proxy(prisma, {
      get(alvo, k) {
        const m = (alvo as unknown as Record<string | symbol, unknown>)[k]
        if (m && typeof m === 'object' && 'findMany' in (m as object)) {
          return new Proxy(m as object, { get(mm, f) { const fn = (mm as Record<string | symbol, unknown>)[f]; return typeof fn === 'function' ? (...a: unknown[]) => { n++; return (fn as (...x: unknown[]) => unknown).apply(mm, a) } : fn } })
        }
        return m
      },
    }) as unknown as PrismaClient
    return { db, n: () => n }
  }
  it('1 nota e 12 notas fazem as MESMAS consultas (≤ 6)', async () => {
    const notas = [] as Array<{ n: { nfeId: string; conferenceId: string } }>
    for (let i = 0; i < 12; i++) notas.push(await a2485865(i % 3 === 0 ? 2 : i % 3 === 1 ? 1 : 0))
    const um = contador(); await historiasDasNotas(um.db, companyId, [ref(notas[0].n)])
    const doze = contador(); const m = await historiasDasNotas(doze.db, companyId, notas.map((x) => ref(x.n)))
    expect(m.size).toBe(12)
    expect(doze.n()).toBe(um.n())
    expect(doze.n()).toBeLessThanOrEqual(6)
  })
})

describe('⭐ R246 ① — a aba recebidas: o DIA no fuso da empresa e a história junto, pela lista do servidor', () => {
  it('conferida às 22:30 de 16/12 (Brasília) = 01:30 de 17/12 em UTC → o grupo é 16/12; a soma dos dias fecha com a lista', async () => {
    const { listRecebimentos } = await import('@/lib/stock/sefaz/recebimentos')
    const { diasDasRecebidas, gruposFecham } = await import('@/lib/stock/recebimentos/abas-da-mesa')
    const { n } = await a2485865(2)
    await prisma.stockReceiptConference.update({ where: { id: n.conferenceId }, data: { confirmadoEm: new Date('2026-12-17T01:30:00Z') } })
    const outra = await nota(100)
    await prisma.stockReceiptConference.update({ where: { id: outra.conferenceId }, data: { confirmadoEm: new Date('2026-12-17T14:00:00Z') } })
    const d = await listRecebimentos(companyId, prisma, new Date('2026-12-22T15:00:00Z'), '2026-12')
    const r = d.recebidas.find((x) => x.nfeId === n.nfeId)!
    expect(r.dia).toBe('2026-12-16')
    expect(r.historia?.fechouAteBanco).toBe(true)
    expect(d.recebidas.find((x) => x.nfeId === outra.nfeId)!.dia).toBe('2026-12-17')
    const dias = diasDasRecebidas(d.recebidas)
    expect(dias.map((g) => [g.chave, g.n, g.v])).toEqual([['2026-12-17', 1, 100], ['2026-12-16', 1, 2314.42]])
    expect(gruposFecham(dias, d.recebidas)).toBe(true)
  })
})
