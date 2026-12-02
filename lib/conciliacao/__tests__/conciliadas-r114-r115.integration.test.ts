/**
 * ⭐⭐⭐ R114 + R115 — AS CONCILIADAS NA MESA e O DESFAZER QUE DEVOLVE TUDO (01/12/2026, lei v6).
 *
 * Banco de teste, portas reais (nada de mock no caminho do dinheiro — só a SESSÃO do `PUT` é
 * simulada, porque o teste não tem cookie):
 *   · casa (diferença + categoria dada no casamento) → aparece na vista → DESFAZ → devolve TUDO;
 *   · casamento ANTIGO (sem o antes) → desfaz e o rastro declara o que não voltou;
 *   · ajuste de grupo antigo (B.4.1) → desfazível pela porta da mesa;
 *   · trocar categoria inline → grava pelo PUT de hoje, vínculo intocado;
 *   · busca por extrato, valor e nº da nota; grupo inteiro no corte do lote de 100; avulsa sempre;
 *   · reload = a mesma leitura do servidor;
 *   · R87: desfazer da vista ≡ desfazer da tela antiga, campo a campo.
 */
import { describe, it, expect, beforeEach, afterAll, vi } from 'vitest'

const sessao = vi.hoisted(() => ({ ctx: null as unknown }))
vi.mock('@/lib/auth/rbac', async (orig) => ({ ...(await orig<Record<string, unknown>>()), getAuthContext: async () => sessao.ctx }))

import { NextRequest } from 'next/server'
import { prisma } from '@/lib/db'
import { resolverLinha } from '../resolver-linha'
import { schemaDoResolver } from '../schema-do-resolver'
import { entradaDoResolver } from '../prontos'
import { quadroDaDiferenca } from '../quadro-da-diferenca'
import { corpoDoCasamento } from '../casamento'
import { desfazerNaMesa } from '../desfazer-da-mesa'
import { undoReconciliation, reconcileTransactions } from '../reconcile'
import { lerConciliadas, contarConciliadas, alvosDaTrocaDeCategoria, LOTE_DAS_CONCILIADAS } from '../conciliadas'
import { lerCaixa } from '../leitura-da-caixa'
import { buildAdjustmentTxData } from '../create-adjustment'
import { computeDreResult } from '@/app/api/empresas/[id]/dre/route'
import { PUT as putTransacao } from '@/app/api/transacoes/[id]/route'

const CNPJS = { A: '30112914000155', B: '30112915000166' } // ⚠️ exclusivos deste arquivo
const email = (cnpj: string) => `conciliadas-r114-${cnpj}@teste.local`

async function limpar(cnpj: string) {
  const co = await prisma.company.findFirst({ where: { cnpj }, select: { id: true } })
  if (co) {
    const contas = (await prisma.bankAccount.findMany({ where: { companyId: co.id }, select: { id: true } })).map((c) => c.id)
    await prisma.auditLog.deleteMany({ where: { companyId: co.id } })
    await prisma.conciliacaoAvulsaConfirmada.deleteMany({ where: { companyId: co.id } })
    await prisma.stockPayableLink.deleteMany({ where: { companyId: co.id } }).catch(() => {})
    const w = { OR: [{ bankAccountId: { in: contas } }, { supplier: { companyId: co.id } }] }
    await prisma.transaction.updateMany({ where: w, data: { reconciledWithId: null } })
    await prisma.transaction.deleteMany({ where: w })
    await prisma.company.delete({ where: { id: co.id } }).catch(() => {})
  }
  await prisma.user.deleteMany({ where: { email: email(cnpj) } })
}

async function mundo(cnpj: string) {
  await limpar(cnpj)
  const companyId = (await prisma.company.create({ data: { name: `conciliadas ${cnpj}`, cnpj }, select: { id: true } })).id
  const user = await prisma.user.create({ data: { email: email(cnpj), name: 'yussef', password: 'x' }, select: { id: true } })
  const ctx = { user: { id: user.id, name: 'yussef', email: email(cnpj) }, company: { id: companyId }, role: { id: 'r', name: 'OWNER', isSystemDefault: true }, permissions: ['*'], requirePermission: () => {} } as never
  const stone = (await prisma.bankAccount.create({ data: { companyId, name: 'stone', bankCode: '197', balance: 0 }, select: { id: true } })).id
  const sicredi = (await prisma.bankAccount.create({ data: { companyId, name: 'sicredi', bankCode: '748', balance: 0 }, select: { id: true } })).id
  const cat = async (name: string, dreGroup: string) => (await prisma.category.create({ data: { companyId, name, type: 'EXPENSE', dreGroup }, select: { id: true } })).id
  const mpAlim = await cat('Matéria-Prima - Alimentos', 'CUSTO_PRODUTO_VENDIDO')
  const energia = await cat('Energia Elétrica', 'DESPESAS_OPERACIONAIS')
  const tarifas = await cat('Tarifas Bancárias', 'DESPESAS_FINANCEIRAS')
  const supLat = (await prisma.supplier.create({ data: { companyId, razaoSocial: 'LATICINIOS SANTO CRISTO' }, select: { id: true } })).id
  const conta = async (desc: string, valor: number, venc: string, extra: Record<string, unknown> = {}) => (await prisma.transaction.create({
    data: { type: 'DEBIT', amount: valor, description: desc, date: new Date(`${venc}T00:00:00Z`), dueDate: new Date(`${venc}T00:00:00Z`), lifecycle: 'PAYABLE', status: 'PENDING', origin: 'ESTOQUE_NF', supplierId: supLat, ...extra },
    select: { id: true },
  })).id
  const linha = async (bank: string, valor: number, desc: string, dia: string) => (await prisma.transaction.create({
    data: { bankAccountId: bank, type: 'DEBIT', amount: valor, description: desc, date: new Date(`${dia}T12:00:00Z`), lifecycle: 'EFFECTED', status: 'PENDING', origin: 'OFX' },
    select: { id: true },
  })).id
  // LATICINIOS — a da lei: 2.361,25 na conta (SEM categoria, vem da nota), 2.422,63 no extrato → juros 61,38
  const cLat = await conta('LATICINIOS SANTO CRISTO', 2361.25, '2026-11-26', { notes: 'nota da compra' })
  const lLat = await linha(stone, 2422.63, 'LATICINIOS SANTO CRISTO - Pagamento', '2026-11-30')
  return { cnpj, companyId, userId: user.id, ctx, stone, sicredi, mpAlim, energia, tarifas, supLat, cLat, lLat, conta, linha }
}
type M = Awaited<ReturnType<typeof mundo>>
let m: M
beforeEach(async () => { m = await mundo(CNPJS.A); sessao.ctx = m.ctx })
afterAll(async () => { await limpar(CNPJS.A); await limpar(CNPJS.B) })

const pelaRota = (w: M, corpo: Record<string, unknown>) => resolverLinha(entradaDoResolver(schemaDoResolver.parse(corpo) as never, w.ctx), prisma)
const quadroLat = () => quadroDaDiferenca({ caminho: 'busca-manual', valorDaLinha: 2422.63, valorDaConta: 2361.25, dataDaLinha: '2026-11-30T12:00:00Z', vencimentoDaConta: '2026-11-26T00:00:00Z', motivo: 'JUROS', livre: '', atrasoOk: true })
const casarLat = (w: M) => pelaRota(w, corpoDoCasamento({ empresaId: w.companyId, txId: w.lLat, sentido: 'SAIDA', contaId: w.cLat, quadro: quadroLat(), livre: '', categoryId: w.mpAlim }))
const NOV = { de: '2026-11-01', ate: '2026-11-30' }
const ler = (w: M, extra: Record<string, unknown> = {}) => lerConciliadas(prisma, { companyId: w.companyId, ...NOV, ...extra })
const dre = async (w: M) => computeDreResult(w.companyId, {
  startDate: new Date('2026-11-01T00:00:00Z'), endDate: new Date('2026-11-30T23:59:59Z'), regime: 'cash', view: 'realizado',
  searchRange: { start: new Date('2026-11-01T00:00:00Z'), end: new Date('2026-11-30T23:59:59Z') }, comparison: undefined,
})

describe('⭐⭐⭐ R115 — desfazer devolve TUDO (casamento novo, com o antes guardado)', () => {
  it('casa LATICINIOS (juros 61,38 + categoria dada) → aparece na vista → desfaz pela vista → conta aberta COM a data original, notes limpo, filho morto, DRE devolvido, linha de volta na mesa com o status devolvido, rastro DESFEZ com usuário e categoria anterior; a categoria FICA', async () => {
    await casarLat(m)
    // casou: a data da conta virou a do extrato, a nota ganhou o rastro, a linha subiu pra RECONCILED
    const casada = await prisma.transaction.findUniqueOrThrow({ where: { id: m.cLat }, select: { date: true, notes: true, categoryId: true } })
    expect(casada.date.toISOString().slice(0, 10)).toBe('2026-11-30')
    expect(casada.notes).not.toBe('nota da compra')
    expect((await prisma.transaction.findUniqueOrThrow({ where: { id: m.lLat }, select: { status: true } })).status).toBe('RECONCILED')
    expect(JSON.stringify((await dre(m)).totals)).toContain('2422.63')

    // ── a vista: o par, com categoria, diferença e quem/quando ──
    const v = await ler(m)
    expect(v.itens).toHaveLength(1)
    const it0 = v.itens[0]
    expect(it0).toMatchObject({ tipo: 'par', linhaId: m.lLat, valor: -2422.63, categoria: { id: m.mpAlim }, quem: 'yussef' })
    expect(it0.diferenca).toMatchObject({ valor: 61.38, motivo: 'juros', filho: true })
    expect(it0.efeitoDoDesfazer).toBe('a linha volta pra mesa · a conta reabre · 61,38 sai do DRE')
    // ⭐ v7 R118 — as contagens são as dos 7 tipos (a soma é o "todas")
    expect(v.contagens).toEqual({ todas: 1, casamento: 1, avulsa: 0, parcela: 0, fatura: 0, aporte: 0, transferencia: 0, categoria: 0, comDiferenca: 1 })

    // ── DESFAZ pela vista ──
    await desfazerNaMesa(prisma, m.ctx, { companyId: m.companyId, txId: m.lLat, categoriaAnterior: null, esperado: 'CASAMENTO' })

    const c = await prisma.transaction.findUniqueOrThrow({ where: { id: m.cLat }, select: { lifecycle: true, status: true, date: true, notes: true, reconciledWithId: true, paymentDate: true, bankAccountId: true, categoryId: true } })
    expect(c).toMatchObject({ lifecycle: 'PAYABLE', status: 'PENDING', notes: 'nota da compra', reconciledWithId: null, paymentDate: null, bankAccountId: null })
    expect(c.date.toISOString()).toBe('2026-11-26T00:00:00.000Z') // ① a data ORIGINAL
    expect(c.categoryId).toBe(m.mpAlim) // a categoria FICA
    expect(await prisma.transaction.count({ where: { reconcileGroupId: `dif-${m.cLat}` } })).toBe(0) // ③ filho morto
    const l = await prisma.transaction.findUniqueOrThrow({ where: { id: m.lLat }, select: { status: true, categoryId: true } })
    expect(l).toEqual({ status: 'PENDING', categoryId: null }) // ④ status devolvido
    expect((await lerCaixa(m.companyId, prisma)).rows.map((r) => r.id)).toContain(m.lLat) // de volta na mesa
    expect(JSON.stringify((await dre(m)).totals)).not.toContain('61.38') // DRE devolvido
    // ⑤ rastro DESFEZ com usuário + categoria anterior
    const desfez = await prisma.auditLog.findMany({ where: { companyId: m.companyId, entityType: 'Reconciliation', entityId: m.cLat }, orderBy: { timestamp: 'desc' }, take: 1 })
    const meta = JSON.parse(desfez[0].metadata!)
    expect(desfez[0].userId).toBe(m.userId)
    expect(meta).toMatchObject({ undone: true, categoriaAnterior: null, categoriaFica: m.mpAlim, naoDevolvido: [], devolvido: { notaLimpa: true } })
    // e a vista não mostra mais
    expect((await ler(m)).itens).toHaveLength(0)
  })

  it('⛔ a vista nunca cai no ramo "categoria": linha já desfeita noutro lugar → recusa e NADA muda', async () => {
    await casarLat(m)
    await undoReconciliation(m.cLat, m.ctx) // desfeita "na tela antiga"
    await prisma.transaction.update({ where: { id: m.lLat }, data: { categoryId: m.tarifas, status: 'RECONCILED' } }) // o dono categorizou depois
    await expect(desfazerNaMesa(prisma, m.ctx, { companyId: m.companyId, txId: m.lLat, categoriaAnterior: null, esperado: 'CASAMENTO' })).rejects.toThrow(/já não está conciliada/)
    expect((await prisma.transaction.findUniqueOrThrow({ where: { id: m.lLat }, select: { categoryId: true } })).categoryId).toBe(m.tarifas)
  })
})

describe('⭐⭐ R115 · 2.3 — casamento ANTIGO (sem o antes): desfaz com o que tem e DECLARA o que não voltou', () => {
  it('apaga o antes do rastro (o formato de antes de 01/12) → desfaz sem quebrar, status derivado, rastro com naoDevolvido', async () => {
    await casarLat(m)
    const a = await prisma.auditLog.findFirstOrThrow({ where: { companyId: m.companyId, entityType: 'Reconciliation', entityId: m.cLat }, orderBy: { timestamp: 'desc' } })
    const meta = JSON.parse(a.metadata!)
    delete meta.antes; delete meta.motivoDaDiferenca; delete meta.ofxBefore.status
    await prisma.auditLog.update({ where: { id: a.id }, data: { metadata: JSON.stringify(meta) } })

    await desfazerNaMesa(prisma, m.ctx, { companyId: m.companyId, txId: m.lLat, categoriaAnterior: null, esperado: 'CASAMENTO' })
    const c = await prisma.transaction.findUniqueOrThrow({ where: { id: m.cLat }, select: { lifecycle: true, reconciledWithId: true, date: true } })
    expect(c).toMatchObject({ lifecycle: 'PAYABLE', reconciledWithId: null })
    expect(c.date.toISOString().slice(0, 10)).toBe('2026-11-30') // não inventa a data
    expect((await prisma.transaction.findUniqueOrThrow({ where: { id: m.lLat }, select: { status: true } })).status).toBe('PENDING')
    const desfez = JSON.parse((await prisma.auditLog.findFirstOrThrow({ where: { companyId: m.companyId, entityType: 'Reconciliation', entityId: m.cLat }, orderBy: { timestamp: 'desc' } })).metadata!)
    expect(desfez.undone).toBe(true)
    expect(desfez.naoDevolvido).toEqual(expect.arrayContaining(['data original não guardada à época', 'nota anexada não guardada à época', 'categoria anterior não guardada à época']))
    expect(desfez.naoDevolvido.some((x: string) => x.startsWith('status da linha não guardado'))).toBe(true)
  })
})

describe('⭐⭐ R115 · 2.5 — ajuste de grupo antigo (B.4.1) desfaz pela porta da MESA', () => {
  for (const forma of ['ajuste solto (reconciledWithId NULL, o B.4.1)', 'ajuste apontando pra linha'] as const) {
    it(`${forma}: conta reaberta, ajuste apagado, linha livre`, async () => {
      const grupo = 'fm-grupo-antigo-01'
      const c = await m.conta('BOLETO ANTIGO', 500, '2026-11-10')
      await prisma.transaction.update({ where: { id: c }, data: { categoryId: m.mpAlim } })
      const l = await m.linha(m.stone, 570, 'PAGAMENTO BOLETO ANTIGO', '2026-11-12')
      await reconcileTransactions({ ofxTransactionId: l, candidateId: c, allowMultiReconcile: true, reconcileGroupId: grupo, force: true }, m.ctx)
      const adj = await prisma.transaction.create({ data: buildAdjustmentTxData({ ofxTransactionId: l, bankAccountId: m.stone, companyId: m.companyId, categoryId: m.tarifas, amount: 70, sign: 'DESPESA', description: 'Juros boleto', reconcileGroupId: grupo, date: new Date('2026-11-12T12:00:00Z'), userId: m.userId } as never) as never, select: { id: true } })
      if (forma === 'ajuste apontando pra linha') await prisma.transaction.update({ where: { id: adj.id }, data: { reconciledWithId: l } })

      const v = (await ler(m, { busca: 'BOLETO ANTIGO' })).itens
      expect(v).toHaveLength(1)
      expect(v[0].efeitoDoDesfazer).toBe('a linha volta pra mesa · a conta reabre · 70,00 sai do DRE')

      await desfazerNaMesa(prisma, m.ctx, { companyId: m.companyId, txId: l, categoriaAnterior: null, esperado: 'CASAMENTO' })
      expect(await prisma.transaction.count({ where: { id: adj.id } })).toBe(0)
      expect(await prisma.transaction.findUniqueOrThrow({ where: { id: c }, select: { lifecycle: true, reconciledWithId: true } })).toEqual({ lifecycle: 'PAYABLE', reconciledWithId: null })
      expect(await prisma.transaction.count({ where: { reconciledWithId: l } })).toBe(0)
    })
  }
})

describe('⭐⭐ R114 · 1.3 — trocar a categoria INLINE pela porta de hoje, sem desfazer o par', () => {
  it('PUT /api/transacoes/[id] na conta (e na linha, que tinha herdado): categoria nova, vínculo INTOCADO, rastro gravado', async () => {
    await casarLat(m)
    const antes = (await ler(m)).itens[0]
    const alvos = alvosDaTrocaDeCategoria(antes, antes.contas[0].id, m.energia)
    expect(alvos).toEqual([m.cLat, m.lLat]) // a linha herdou → acompanha
    for (const id of alvos) {
      const r = await putTransacao(new NextRequest(`http://t/api/transacoes/${id}`, { method: 'PUT', body: JSON.stringify({ categoryId: m.energia }) }), { params: Promise.resolve({ id }) } as never)
      expect(r.status).toBe(200)
    }
    const c = await prisma.transaction.findUniqueOrThrow({ where: { id: m.cLat }, select: { categoryId: true, reconciledWithId: true, lifecycle: true } })
    expect(c).toEqual({ categoryId: m.energia, reconciledWithId: m.lLat, lifecycle: 'EFFECTED' })
    expect((await prisma.transaction.findUniqueOrThrow({ where: { id: m.lLat }, select: { categoryId: true } })).categoryId).toBe(m.energia)
    expect(await prisma.transaction.count({ where: { reconcileGroupId: `dif-${m.cLat}` } })).toBe(1) // o filho segue vivo
    expect(await prisma.auditLog.count({ where: { companyId: m.companyId, entityType: 'Transaction', entityId: m.cLat, action: 'UPDATE' } })).toBeGreaterThan(0)
    expect((await ler(m)).itens[0].categoria?.id).toBe(m.energia)
  })
  it('categoria que o dono pôs NA LINHA à parte não é sobrescrita (só a conta muda)', () => {
    const c = { tipo: 'par' as const, linhaId: 'L', categoriaDaLinha: 'OUTRA', contas: [{ id: 'C', descricao: '', valor: 1, vencimento: null, nota: null, categoria: { id: 'MP', nome: 'MP' } }] }
    expect(alvosDaTrocaDeCategoria(c, 'C', 'NOVA')).toEqual(['C'])
    expect(alvosDaTrocaDeCategoria({ ...c, tipo: 'avulsa', contas: [] }, null, 'NOVA')).toEqual(['L'])
  })
})

describe('⭐⭐ R114 · 1.4/1.5 — busca, grupo inteiro no corte, avulsa sempre, reload', () => {
  it('a busca acha pela descrição do EXTRATO, pelo VALOR e pelo Nº DA NOTA', async () => {
    await prisma.stockPayableLink.create({ data: { companyId: m.companyId, transactionId: m.cLat, origem: 'NFE', refId: 'nfe-lat', valor: 2361.25, dVenc: new Date('2026-11-26T00:00:00Z'), chave: `4325111234567800019955001${'004086444'}1123456789`.slice(0, 44) } })
    await casarLat(m)
    expect((await ler(m, { busca: 'pagamento laticinios' })).itens.map((i) => i.linhaId)).toEqual([m.lLat]) // extrato
    expect((await ler(m, { busca: '2.422,63' })).itens).toHaveLength(1) // valor do extrato
    expect((await ler(m, { busca: '2361,25' })).itens).toHaveLength(1) // valor da conta
    expect((await ler(m, { busca: '4.086.444' })).itens).toHaveLength(1) // nº da nota
    expect((await ler(m, { busca: 'divine' })).itens).toHaveLength(0)
    expect((await ler(m)).itens[0].contas[0].nota).toBe('4086444')
  })

  it(`grupo N:1 no corte do lote de ${LOTE_DAS_CONCILIADAS}: vem INTEIRO, uma vez só`, async () => {
    // 99 pares (gravados direto: o que importa aqui é a FORMA no banco) + 1 grupo de 3 notas no fim do 1º lote
    for (let i = 0; i < 99; i++) {
      const l = await m.linha(m.stone, 10 + i, `PIX ${i}`, `2026-11-${String(28 - (i % 20)).padStart(2, '0')}`)
      await m.conta(`conta ${i}`, 10 + i, '2026-11-01', { lifecycle: 'EFFECTED', bankAccountId: m.stone, reconciledWithId: l, status: 'RECONCILED' })
    }
    const lg = await m.linha(m.sicredi, 300, 'PAGAMENTO FORNECEDOR FRIGORIFICO', '2026-11-02')
    for (const v of [100, 120, 80]) await m.conta(`nota ${v}`, v, '2026-11-01', { lifecycle: 'EFFECTED', bankAccountId: m.sicredi, reconciledWithId: lg, reconcileGroupId: 'grupo-frigo', status: 'RECONCILED' })
    await m.linha(m.stone, 5, 'conta 999 fora', '2026-11-01') // linha sem casamento: fica fora

    const lote1 = await ler(m)
    expect(lote1.contagens).toMatchObject({ todas: 100, casamento: 100 })
    expect(lote1.itens.filter((i) => i.tipo === 'grupo')).toHaveLength(1)
    expect(lote1.itens).toHaveLength(100)
    const g = lote1.itens.find((i) => i.tipo === 'grupo')!
    expect(g.contas.map((c) => c.valor).sort()).toEqual([100, 120, 80].sort())
    expect(lote1.proximo).toBeNull()
    // e com o lote menor que o total, o grupo segue inteiro e não repete
    const vistos: string[] = []
    let cursor: string | null = null
    do {
      const r = await ler(m, { limite: 7, cursor })
      for (const i of r.itens) { vistos.push(i.linhaId); if (i.tipo === 'grupo') expect(i.contas).toHaveLength(3) }
      cursor = r.proximo
    } while (cursor)
    expect(vistos).toHaveLength(100)
    expect(new Set(vistos).size).toBe(100)
  })

  it('busca sem pares → as AVULSAS continuam aparecendo (e o chip avulsas as conta)', async () => {
    await casarLat(m)
    const tar = await m.linha(m.sicredi, 49.9, 'TAR PACOTE SERVICOS', '2026-11-25')
    await pelaRota(m, { empresaId: m.companyId, txId: tar, acao: 'AVULSA_CONFIRMADA', categoryId: m.tarifas, motivoLivre: 'tarifa mensal' })
    const r = await ler(m, { busca: 'tar pacote' })
    expect(r.itens).toHaveLength(1)
    expect(r.itens[0]).toMatchObject({ tipo: 'avulsa', avulsa: { motivo: 'tarifa mensal' }, categoria: { id: m.tarifas }, efeitoDoDesfazer: 'a linha volta pra mesa · a categoria fica' })
    expect(r.contagens).toMatchObject({ todas: 1, avulsa: 1, casamento: 0 })
    expect((await ler(m, { filtro: 'avulsa' })).itens.map((i) => i.linhaId)).toEqual([tar])
    // ↩ trazer de volta pela mesma porta
    await desfazerNaMesa(prisma, m.ctx, { companyId: m.companyId, txId: tar, categoriaAnterior: null, esperado: 'AVULSA' })
    expect(await prisma.conciliacaoAvulsaConfirmada.count({ where: { transactionId: tar } })).toBe(0)
  })

  it('reload: a vista é do SERVIDOR — duas leituras, os mesmos dados; a porta conta o período', async () => {
    await casarLat(m)
    expect(await ler(m)).toEqual(await ler(m))
    expect(await contarConciliadas(prisma, m.companyId, NOV.de, NOV.ate)).toEqual({ noPeriodo: 1, desdeOComeco: 1 })
    expect(await contarConciliadas(prisma, m.companyId, '2026-12-01', '2026-12-31')).toEqual({ noPeriodo: 0, desdeOComeco: 1 })
  })
})

describe('⭐⭐⭐ R87 — desfazer da VISTA ≡ desfazer da TELA ANTIGA, campo a campo', () => {
  it('o MESMO casamento reposto nos dois mundos → registros idênticos', async () => {
    const A = m
    const B = await mundo(CNPJS.B)
    for (const w of [A, B]) { sessao.ctx = w.ctx; await casarLat(w) }
    await undoReconciliation(A.cLat, A.ctx) // a tela antiga: POST /api/conciliacao/desfazer/[id]
    await desfazerNaMesa(prisma, B.ctx, { companyId: B.companyId, txId: B.lLat, categoriaAnterior: null, esperado: 'CASAMENTO' }) // a vista
    const retrato = async (w: M) => {
      const papeis = new Map<string, string>([[w.cLat, 'CONTA'], [w.lLat, 'LINHA'], [w.stone, 'STONE'], [w.mpAlim, 'MP'], [w.supLat, 'FORN'], [w.companyId, 'EMP'], [w.userId, 'DONO']])
      const troca = (v: unknown): unknown => {
        if (v instanceof Date) return v.toISOString()
        if (typeof v === 'string') { let s = v; for (const [id, p] of papeis) s = s.split(id).join(p); return s.replace(/\bc[a-z0-9]{20,}\b/g, '<novo>').replace(/conciliadas-r114-\d+@/g, 'X@') }
        if (Array.isArray(v)) return v.map(troca)
        if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).filter(([k]) => !['id', 'createdAt', 'updatedAt', 'timestamp'].includes(k)).map(([k, x]) => [k, troca(x)]))
        return v
      }
      const txs = await prisma.transaction.findMany({ where: { OR: [{ bankAccountId: w.stone }, { id: w.cLat }] }, orderBy: { amount: 'asc' } })
      const rec = await prisma.auditLog.findMany({ where: { companyId: w.companyId, entityType: { in: ['Reconciliation', 'DiferencaFinanceira'] } }, orderBy: { timestamp: 'asc' }, select: { action: true, entityType: true, entityId: true, userName: true, metadata: true, fieldsChanged: true } })
      return troca({ txs, rec })
    }
    expect(await retrato(B)).toEqual(await retrato(A))
  })
})
