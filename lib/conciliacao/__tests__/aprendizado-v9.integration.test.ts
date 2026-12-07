/**
 * ⭐⭐⭐ v9 — O LOTE DO APRENDIZADO contra o BANCO DE TESTE (R120 · R121 · R122, 03/12/2026).
 *
 * Nada mockado: o gesto passa pelo `schemaDoResolver` + `comAntesDoGesto` + `resolverLinha` (o que a
 * rota `/api/conciliacao/resolver` roda), o aprender é o `aprenderDoGesto` (a rota `regra-oferta`), os
 * palpites são os da caixa (`palpitesDaCaixa`) e o lote é o `confirmarProntos` (a rota `bulk-confirmar`)
 * chamado pelas FATIAS do cliente (`confirmarEmFatias`).
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { prisma } from '@/lib/db'
import { resolverLinha } from '../resolver-linha'
import { schemaDoResolver } from '../schema-do-resolver'
import { comAntesDoGesto } from '../antes-do-gesto'
import { corpoDoGesto, confirmarProntos, ehPronto } from '../prontos'
import { palpitesDaCaixa } from '../palpites-da-caixa'
import { lerCaixa, paraLei } from '../leitura-da-caixa'
import { estacaoDaLinha } from '../caixa-de-entrada'
import { aprenderDoGesto } from '../regras-na-caixa'
import { GRUPO_DA_PROPRIA_EMPRESA } from '../propria-empresa'
import { gruposDaPrevia, marcadasIniciais, idsMarcados, confirmarEmFatias, chaveDoGrupo, type LinhaDaPrevia } from '../previa-do-lote'
import { TIPO_CONTA_DESCRICAO, padraoContaDescricao } from '@/lib/fluxo-caixa/fila'

const CNPJS = { A: '29120301000111', B: '29120302000122' } // ⚠️ exclusivos deste arquivo
const NOME_A = 'PROFIT ACADEMIA TESTE LTDA'

async function limpar(cnpj: string) {
  const co = await prisma.company.findFirst({ where: { cnpj }, select: { id: true } })
  if (!co) return
  const contas = (await prisma.bankAccount.findMany({ where: { companyId: co.id }, select: { id: true } })).map((c) => c.id)
  await prisma.auditLog.deleteMany({ where: { companyId: co.id } })
  await prisma.conciliacaoAvulsaConfirmada.deleteMany({ where: { companyId: co.id } })
  await prisma.transaction.updateMany({ where: { bankAccountId: { in: contas } }, data: { reconciledWithId: null } })
  await prisma.transaction.deleteMany({ where: { bankAccountId: { in: contas } } })
  await prisma.aiLearningRule.deleteMany({ where: { companyId: co.id } })
  await prisma.company.delete({ where: { id: co.id } })
  await prisma.user.deleteMany({ where: { email: `v9-${cnpj}@teste.local` } })
}

async function criarMundo(cnpj: string, name: string) {
  await limpar(cnpj)
  const companyId = (await prisma.company.create({ data: { name, cnpj }, select: { id: true } })).id
  const user = await prisma.user.create({ data: { email: `v9-${cnpj}@teste.local`, name: 'dono', password: 'x' }, select: { id: true } })
  const ctx = {
    user: { id: user.id, name: 'dono', email: `v9-${cnpj}@teste.local` },
    company: { id: companyId }, role: { id: 'r', name: 'OWNER', isSystemDefault: true },
    permissions: ['*'], requirePermission: () => {},
  } as never
  const conta = (await prisma.bankAccount.create({ data: { companyId, name: 'banrisul', bankCode: '041', balance: 0 }, select: { id: true } })).id
  // ⭐ R131 ① (v12) — a OUTRA conta da casa: é nela que mora a perna espelho da transferência de verdade
  const conta2 = (await prisma.bankAccount.create({ data: { companyId, name: 'sicredi', bankCode: '748', balance: 0 }, select: { id: true } })).id
  const cat = async (n: string, type: string, dreGroup: string) => (await prisma.category.create({ data: { companyId, name: n, type, dreGroup }, select: { id: true } })).id
  let seq = 0
  const linha = async (type: 'DEBIT' | 'CREDIT', amount: number, description: string, counterpartyName: string | null = null, naConta: string = conta) =>
    (await prisma.transaction.create({
      data: {
        bankAccountId: naConta, type, amount, description, counterpartyName,
        date: new Date(Date.UTC(2026, 10, 1 + (seq++ % 28), 12)), lifecycle: 'EFFECTED', status: 'PENDING', origin: 'OFX',
      },
      select: { id: true },
    })).id
  return { companyId, ctx, conta, conta2, cat, linha }
}
type Mundo = Awaited<ReturnType<typeof criarMundo>>

/** o gesto da linha, pela MESMA sequência da rota `/api/conciliacao/resolver` */
async function gesto(m: Mundo, corpo: Record<string, unknown>) {
  const p = schemaDoResolver.parse(corpo)
  return comAntesDoGesto(prisma, m.ctx, { companyId: p.empresaId, txId: p.txId, acao: p.acao },
    () => resolverLinha({ ...p, companyId: p.empresaId, userId: (m.ctx as { user: { id: string } }).user.id, authCtx: m.ctx } as never, prisma))
}

/** os PRONTOS da caixa agora, como a mesa os vê (palpite + régua do pronto) */
async function prontosDaCaixa(m: Mundo): Promise<LinhaDaPrevia[]> {
  const { rows } = await lerCaixa(m.companyId, prisma)
  const naCaixa = rows.filter((r) => estacaoDaLinha(paraLei(r)) === 'CAIXA')
  const ps = await palpitesDaCaixa(m.companyId, naCaixa, prisma)
  return naCaixa.flatMap((r) => {
    const p = ps.get(r.id)
    return p && ehPronto(p, { categoriaDaConta: null }) ? [{ id: r.id, data: r.date.toISOString().slice(0, 10), descricao: r.description ?? '', valor: Number(r.amount), palpite: p }] : []
  })
}

const loteDe = (m: Mundo) => (f: string[]) => confirmarProntos(prisma, m.companyId, f, m.ctx)
const foto = (id: string) => prisma.transaction.findUnique({ where: { id } })
const rastros = (companyId: string, ids: string[]) => prisma.auditLog.count({ where: { companyId, entityType: 'Transaction', entityId: { in: ids } } })

let A: Mundo, B: Mundo
const C: Record<string, string> = {}
const L: Record<string, string[]> = {}

beforeAll(async () => {
  A = await criarMundo(CNPJS.A, NOME_A)
  B = await criarMundo(CNPJS.B, 'OUTRA EMPRESA TESTE')
  C.mens = await A.cat('Receita de Mensalidades', 'INCOME', 'RECEITA_BRUTA')
  C.cartao = await A.cat('Receita de Cartão', 'INCOME', 'RECEITA_BRUTA')
  C.sal = await A.cat('Salários', 'EXPENSE', 'DESPESAS_PESSOAL')
  C.salB = await B.cat('Mensalidade paga', 'INCOME', 'RECEITA_BRUTA')
  // R.C.A.: 13 PIX (valor VARIA — a regra nunca usa valor) + 1 TED fora do padrão
  L.rca = []
  for (let i = 0; i < 13; i++) L.rca.push(await A.linha('CREDIT', 200 + i * 37.5, `PIX RECEBIDO - R C A ${100 + i}`, 'RAFAEL CANDIDO ALVES'))
  L.ted = [await A.linha('CREDIT', 31050, 'TED RECEBIDA 0605 R C A', 'RAFAEL CANDIDO ALVES')]
  L.stone = []
  for (let i = 0; i < 6; i++) L.stone.push(await A.linha('CREDIT', 1000 + i * 111.11, `STONE CRED VISA ${2000 + i}`))
  L.casa = []
  for (let i = 0; i < 3; i++) {
    L.casa.push(await A.linha('CREDIT', 4000 + i, 'PIX RECEBIDO - PRO FIT ACADEMIA TESTE LTDA'))
    // ⭐ R131 ① — a casa pagando a si mesma DE VERDADE: a saída espelho na outra conta (D+1, mesmo valor)
    await A.linha('DEBIT', 4000 + i, 'PIX ENVIADO - PRO FIT ACADEMIA TESTE LTDA', null, A.conta2)
  }
  L.joao = [await A.linha('DEBIT', 1800, 'PIX ENVIADO', 'JOAO DA SILVA TESTE')]
  L.joaoB = [await B.linha('DEBIT', 1800, 'PIX ENVIADO', 'JOAO DA SILVA TESTE')]
  // R121: a regra POR PAGADOR que a tela de Transações ensinou (só na A)
  await prisma.aiLearningRule.create({ data: { companyId: A.companyId, tipoMatch: 'CONTRAPARTE', padrao: 'JOAO DA SILVA TESTE', categoryId: C.sal, fonte: 'MANUAL', confianca: 1, vezesAplicada: 4 } })
  // a B ensinou o MESMO pagador da A como receita dela — não pode vazar pra A
  await prisma.aiLearningRule.create({ data: { companyId: B.companyId, tipoMatch: 'CONTRAPARTE', padrao: 'RAFAEL CANDIDO ALVES', categoryId: C.salB, fonte: 'MANUAL', confianca: 1 } })
}, 60_000)

afterAll(async () => { await limpar(CNPJS.A); await limpar(CNPJS.B) })

describe('R121 — as regras por pagador acordam (e só na empresa delas)', () => {
  it('a saída do pagador ensinado ganha palpite; a regra da OUTRA empresa não vaza', async () => {
    const ps = await prontosDaCaixa(A)
    const joao = ps.find((p) => p.id === L.joao[0])
    expect(joao?.palpite).toMatchObject({ familia: '⚙︎ REGRA APRENDIDA', titulo: 'Salários', detalhe: 'tua regra do pagador · aplicada 4×' })
    // a regra da B pro RAFAEL não dá palpite nas linhas da A
    expect(ps.filter((p) => L.rca.includes(p.id) || L.ted.includes(p.id))).toHaveLength(0)
    // e a B, sem regra do JOAO, não herda a da A
    expect((await prontosDaCaixa(B)).find((p) => p.id === L.joaoB[0])).toBeUndefined()
  })
})

describe('R120 — UM gesto ensina, e as parecidas aparecem na hora', () => {
  it('respondi UMA entrada do R.C.A. → regra POR PAGADOR nasce → 13 parecidas (12 PIX + a TED), valor variando', async () => {
    await gesto(A, corpoDoGesto(A.companyId, L.rca[0]!, 'RECEBIMENTO_VENDA', {}, { categoryId: C.mens }))
    const r = await aprenderDoGesto(prisma, A.companyId, L.rca[0]!, C.mens)
    expect(r).toMatchObject({ tipo: 'CONTRAPARTE', padrao: 'RAFAEL CANDIDO ALVES', categoria: 'Receita de Mensalidades', nasceu: true })
    C.regraRca = r!.regraId
    const ps = await prontosDaCaixa(A)
    const parecidas = ps.filter((p) => chaveDoGrupo(p.palpite) === r!.regraId).map((p) => p.id).sort()
    expect(parecidas).toEqual([...L.rca.slice(1), ...L.ted].sort())
    // ensinar de novo a mesma coisa não "nasce" outra regra
    expect((await aprenderDoGesto(prisma, A.companyId, L.rca[1]!, C.mens))?.nasceu).toBe(false)
    expect(await prisma.aiLearningRule.count({ where: { companyId: A.companyId, tipoMatch: 'CONTRAPARTE', padrao: 'RAFAEL CANDIDO ALVES' } })).toBe(1)
  })
  it('sem pagador declarado, aprende pela CHAVE da descrição (números fora)', async () => {
    await gesto(A, corpoDoGesto(A.companyId, L.stone[0]!, 'RECEBIMENTO_VENDA', {}, { categoryId: C.cartao }))
    const r = await aprenderDoGesto(prisma, A.companyId, L.stone[0]!, C.cartao)
    expect(r).toMatchObject({ tipo: TIPO_CONTA_DESCRICAO, padrao: padraoContaDescricao(A.conta, 'STONE CRED VISA 2000'), rotulo: 'STONE CRED VISA' })
    C.regraStone = r!.regraId
    const ps = await prontosDaCaixa(A)
    expect(ps.filter((p) => chaveDoGrupo(p.palpite) === r!.regraId).map((p) => p.id).sort()).toEqual(L.stone.slice(1).sort())
  })
})

describe('⛔ TRAVA DE OURO — a própria empresa nunca vira receita', () => {
  it('o gesto na linha da casa NÃO ensina; o palpite é transferência mesmo com regra torta de receita', async () => {
    expect(await aprenderDoGesto(prisma, A.companyId, L.casa[0]!, C.mens)).toBeNull()
    // uma regra torta (alguém ensinou a descrição da casa como receita) — a trava vem ANTES dela
    await prisma.aiLearningRule.create({ data: { companyId: A.companyId, tipoMatch: TIPO_CONTA_DESCRICAO, padrao: padraoContaDescricao(A.conta, 'PIX RECEBIDO - PRO FIT ACADEMIA TESTE LTDA'), categoryId: C.mens, fonte: 'MANUAL', confianca: 1 } })
    const casa = (await prontosDaCaixa(A)).filter((p) => L.casa.includes(p.id))
    expect(casa).toHaveLength(3)
    for (const p of casa) {
      expect(p.palpite.acao).toBe('TRANSFERENCIA_RECEBIDA')
      expect(p.palpite.alvo).toMatchObject({ propriaEmpresa: true, regraId: GRUPO_DA_PROPRIA_EMPRESA })
    }
  })
})

describe('R122 — a prévia: desmarcar fica, outlier não grava, casa vira transferência, cada linha UMA vez', () => {
  it('confirma as MARCADAS pela porta do lote; a TED (fora do padrão) e a desmarcada ficam intactas na caixa', async () => {
    const grupos = gruposDaPrevia(await prontosDaCaixa(A))
    const rca = grupos.find((g) => g.chave === C.regraRca)!
    expect([...rca.foraDoPadrao]).toEqual(L.ted)
    const marcadas = marcadasIniciais(grupos)
    expect(marcadas.has(L.ted[0]!)).toBe(false)
    // o dono desmarca UMA do STONE
    const desmarcada = L.stone[3]!
    marcadas.delete(desmarcada)
    const antes = { ted: await foto(L.ted[0]!), desm: await foto(desmarcada) }
    const ids = idsMarcados(grupos, marcadas)
    const r = await confirmarEmFatias(ids, loteDe(A))
    expect(r.erros).toEqual([])
    expect(r.confirmadas).toBe(ids.length)
    // a TED e a desmarcada: byte a byte iguais, e seguem na caixa
    expect(await foto(L.ted[0]!)).toEqual(antes.ted)
    expect(await foto(desmarcada)).toEqual(antes.desm)
    const caixa = new Set((await prontosDaCaixa(A)).map((p) => p.id))
    expect(caixa.has(L.ted[0]!) && caixa.has(desmarcada)).toBe(true)
    // R90: cada recebimento confirmado é UM lançamento próprio, na categoria da regra
    for (const id of L.rca.slice(1)) expect(await foto(id)).toMatchObject({ status: 'RECONCILED', categoryId: C.mens })
    for (const id of L.stone.slice(1).filter((x) => x !== desmarcada)) expect(await foto(id)).toMatchObject({ status: 'RECONCILED', categoryId: C.cartao })
    // a casa: transferência aguardando o par — sem categoria de receita
    for (const id of L.casa) {
      const t = await foto(id)
      expect(t?.categoryId).toBeNull()
      expect(t?.pendingTransfer).toBe(true)
    }
    // rodar de novo: tudo "já tinha saído", nenhum rastro novo (nunca grava 2×)
    const n = await rastros(A.companyId, ids)
    const r2 = await confirmarEmFatias(ids, loteDe(A))
    expect(r2).toMatchObject({ confirmadas: 0, puladas: ids.length })
    expect(await rastros(A.companyId, ids)).toBe(n)
  }, 60_000)
})

describe('R87 — a equivalência: lote × uma a uma, campo a campo', () => {
  it('duas gêmeas do STONE: uma pelo lote, outra pelo OK da linha → registro idêntico', async () => {
    const g1 = await A.linha('CREDIT', 777.77, 'STONE CRED VISA 9001')
    const g2 = await A.linha('CREDIT', 777.77, 'STONE CRED VISA 9002')
    const ps = await prontosDaCaixa(A)
    const p2 = ps.find((p) => p.id === g2)!.palpite
    expect(ps.find((p) => p.id === g1)!.palpite.alvo.regraId).toBe(C.regraStone)
    await confirmarEmFatias([g1], loteDe(A))
    await gesto(A, corpoDoGesto(A.companyId, g2, p2.acao, p2.alvo))
    const limpa = (t: Record<string, unknown> | null) => {
      const { id: _i, description: _d, date: _dt, createdAt: _c, updatedAt: _u, ...resto } = t ?? {}
      return Object.fromEntries(Object.entries(resto).filter(([, v]) => !(v instanceof Date)))
    }
    expect(limpa(await foto(g1) as never)).toEqual(limpa(await foto(g2) as never))
    const meta = async (id: string) => {
      const l = await prisma.auditLog.findMany({ where: { companyId: A.companyId, entityId: id }, select: { action: true, entityType: true, metadata: true } })
      // ⚠️ ordem determinística: são 2 rastros por gesto e o findMany sem orderBy devolve em qualquer ordem
      return l.map((x) => ({ ...x, metadata: JSON.parse(x.metadata ?? '{}') })).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)))
    }
    expect(await meta(g1)).toEqual(await meta(g2))
  }, 30_000)
})

describe('R122 — mais de 200 prontas: fatiado, cada linha gravada UMA vez', () => {
  it('205 da mesma regra → 2 chamadas (200 + 5), 205 conciliadas, o rastro de UM gesto por linha', async () => {
    const ids: string[] = []
    for (let i = 0; i < 206; i++) ids.push(await A.linha('CREDIT', 10 + i, `REDE MAQUININHA ${i}`))
    await gesto(A, corpoDoGesto(A.companyId, ids[0]!, 'RECEBIMENTO_VENDA', {}, { categoryId: C.cartao }))
    const r = await aprenderDoGesto(prisma, A.companyId, ids[0]!, C.cartao)
    const alvo = (await prontosDaCaixa(A)).filter((p) => chaveDoGrupo(p.palpite) === r!.regraId).map((p) => p.id)
    expect(alvo).toHaveLength(205)
    const tamanhos: number[] = []
    const placar = await confirmarEmFatias(alvo, (f) => { tamanhos.push(f.length); return loteDe(A)(f) })
    expect(tamanhos).toEqual([200, 5])
    expect(placar).toMatchObject({ confirmadas: 205, puladas: 0, erros: [] })
    expect(await prisma.transaction.count({ where: { id: { in: alvo }, status: 'RECONCILED', categoryId: C.cartao } })).toBe(205)
    // o rastro de cada linha do lote = o rastro que o OK avulso deixou na 1ª (o mesmo gesto, a mesma conta)
    const k = await rastros(A.companyId, [ids[0]!])
    expect(k).toBeGreaterThan(0)
    for (const id of [alvo[0]!, alvo[199]!, alvo[204]!]) expect(await rastros(A.companyId, [id])).toBe(k)
    expect(await rastros(A.companyId, alvo)).toBe(205 * k)
  }, 300_000)
})
