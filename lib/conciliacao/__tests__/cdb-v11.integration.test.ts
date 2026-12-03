/**
 * ⭐⭐⭐ v11 — O BOLSO DO CDB (R125 · R126 · R127) contra o BANCO DE TESTE (03/12/2026).
 *
 * Nada mockado: o gesto passa pela sequência da rota `/api/conciliacao/resolver` (schema → comAntesDoGesto →
 * resolverLinha); os palpites são os da caixa; o lote é o `confirmarProntos` (rota `bulk-confirmar`) chamado
 * pelas FATIAS do cliente; o aprender é `aprenderDoGesto` (rota `regra-oferta`) e `aprenderAFamilia`; a fila
 * do fluxo é `resolverDaFila`; a posição do bolso é `informarPosicaoInicial` (rota `bolso-cdb`); o /cdb-reclass
 * é `reclassificarCdb` (a rota `confirm` só valida e chama). A RECEITA é a do DRE real (`computeDreResult`).
 *
 * O caso é o da profit · Banrisul (dossiê 03/12 17h32): 11 resgates + 6 aplicações abertas em novembro.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { prisma } from '@/lib/db'
import { resolverLinha, ResolverError } from '../resolver-linha'
import { schemaDoResolver } from '../schema-do-resolver'
import { comAntesDoGesto } from '../antes-do-gesto'
import { confirmarProntos, entraNoLote, ehPronto } from '../prontos'
import { palpitesDaCaixa } from '../palpites-da-caixa'
import { lerCaixa, paraLei } from '../leitura-da-caixa'
import { estacaoDaLinha } from '../caixa-de-entrada'
import { aprenderDoGesto, aprenderAFamilia } from '../regras-na-caixa'
import { gruposDaPrevia, marcadasIniciais, idsMarcados, confirmarEmFatias, somaPorSentido, cabecalhoDaPrevia, type LinhaDaPrevia } from '../previa-do-lote'
import { secoesDaMesa, secoesDoMenu } from '../categorias-do-gesto'
import { modoDaResposta } from '../regua-da-mesa'
import type { PalpiteDaLinha } from '../palpite-da-linha'
import { detectCdbNature, sweepDaLinha, RELACAO_DO_BOLSO, CODIGO_DA_VENDA_EM_SWEEP, SECAO_DE_TRANSFERENCIAS, SELO_NAO_AFETA_DRE } from '@/lib/cdb/detect'
import { acharBolso, saldoDoBolso, informarPosicaoInicial, GESTO_DA_POSICAO_INICIAL } from '@/lib/cdb/bolso'
import { reclassificarCdb } from '@/lib/cdb/reclassificar'
import { resolverDaFila } from '@/lib/fluxo-caixa/resolver-fila'
import { lerDinheiroReal } from '@/lib/fluxo-caixa/motor'
import { statusFromCategoryId } from '@/lib/transacoes/needs-review'
import { computeDreResult } from '@/app/api/empresas/[id]/dre/route'

const CNPJ = '29120310000236' // ⚠️ exclusivo deste arquivo
const NOME = 'ACADEMIA CDB TESTE LTDA'
const R2 = (n: number) => Math.round(n * 100) / 100
// os valores de novembro (a forma da profit: resgates maiores, aplicações miúdas e graúdas)
const RESGATES = [2295.09, 12410, 5800, 7000, 8150.5, 6500, 9000, 7200, 6839.5, 7390, 5010]
const APLICACOES = [102.01, 9000, 6100, 7893.75, 8000, 5900]

let companyId = '', conta = '', ctx: never
const C: Record<string, string> = {}
const L: Record<string, string[]> = {}

async function limpar() {
  const co = await prisma.company.findFirst({ where: { cnpj: CNPJ }, select: { id: true } })
  if (!co) return
  const contas = (await prisma.bankAccount.findMany({ where: { companyId: co.id }, select: { id: true } })).map((c) => c.id)
  await prisma.auditLog.deleteMany({ where: { companyId: co.id } })
  await prisma.transaction.updateMany({ where: { bankAccountId: { in: contas } }, data: { reconciledWithId: null } })
  await prisma.transaction.deleteMany({ where: { bankAccountId: { in: contas } } })
  await prisma.bankAccountOpeningEvent.deleteMany({ where: { bankAccountId: { in: contas } } })
  await prisma.aiLearningRule.deleteMany({ where: { companyId: co.id } })
  await prisma.bankAccount.deleteMany({ where: { companyId: co.id } })
  await prisma.category.deleteMany({ where: { companyId: co.id } })
  await prisma.company.delete({ where: { id: co.id } })
  await prisma.user.deleteMany({ where: { email: `v11-${CNPJ}@teste.local` } })
}
const linha = async (amount: number, description: string, type: 'CREDIT' | 'DEBIT', dia: number, mes = 10, extra: Record<string, unknown> = {}) =>
  (await prisma.transaction.create({
    data: { bankAccountId: conta, type, amount, description, date: new Date(Date.UTC(2026, mes, dia, 12)), lifecycle: 'EFFECTED', status: 'PENDING', origin: 'OFX', ...extra },
    select: { id: true },
  })).id
async function gesto(corpo: Record<string, unknown>) {
  const p = schemaDoResolver.parse(corpo)
  return comAntesDoGesto(prisma, ctx, { companyId: p.empresaId, txId: p.txId, acao: p.acao },
    () => resolverLinha({ ...p, companyId: p.empresaId, userId: (ctx as { user: { id: string } }).user.id, authCtx: ctx } as never, prisma))
}
async function caixa() {
  const { rows } = await lerCaixa(companyId, prisma)
  const cx = rows.filter((r) => estacaoDaLinha(paraLei(r)) === 'CAIXA')
  const ps = await palpitesDaCaixa(companyId, cx, prisma)
  return cx.map((r) => ({ id: r.id, data: r.date.toISOString().slice(0, 10), descricao: r.description ?? '', valor: Number(r.amount), sentido: r.type === 'CREDIT' ? 'ENTRADA' as const : 'SAIDA' as const, palpite: ps.get(r.id) ?? null }))
}
const lote = (f: string[]) => confirmarProntos(prisma, companyId, f, ctx)
const foto = (id: string) => prisma.transaction.findUnique({ where: { id } })
const NOV = { de: new Date(Date.UTC(2026, 10, 1)), ate: new Date(Date.UTC(2026, 10, 30, 23, 59, 59)) }
/** ⭐ a RECEITA do mês pelo DRE de verdade (a mesma função da tela de relatórios) */
async function receitaDeNovembro() {
  const r = await computeDreResult(companyId, { startDate: NOV.de, endDate: NOV.ate, regime: 'cash', view: 'realizado', searchRange: { start: NOV.de, end: NOV.ate }, comparison: { type: 'none' } as never })
  return { bruta: R2(r.totals.receitaBruta), liquida: R2(r.totals.receitaLiquida) }
}
const noFluxo = async (id: string) => (await prisma.transaction.count({ where: { AND: [(await lerDinheiroReal(companyId, NOV, prisma)).where, { id }] } })) === 1

beforeAll(async () => {
  await limpar()
  companyId = (await prisma.company.create({ data: { name: NOME, cnpj: CNPJ }, select: { id: true } })).id
  const user = await prisma.user.create({ data: { email: `v11-${CNPJ}@teste.local`, name: 'dono', password: 'x' }, select: { id: true } })
  ctx = { user: { id: user.id, name: 'dono', email: `v11-${CNPJ}@teste.local` }, company: { id: companyId }, role: { id: 'r', name: 'OWNER', isSystemDefault: true }, permissions: ['*'], requirePermission: () => {} } as never
  conta = (await prisma.bankAccount.create({ data: { companyId, name: 'banrisul', bankName: 'Banrisul', bankCode: '041', balance: 0 }, select: { id: true } })).id
  const cat = async (name: string, type: string, dreGroup: string) => (await prisma.category.create({ data: { companyId, name, type, dreGroup }, select: { id: true } })).id
  // ⚠️ as categorias certas JÁ EXISTEM no plano (template `_common.ts` 0.0.02/0.0.03) — o teste as cria como o plano cria
  C.resgate = await cat('Resgate de Aplicação (entrada)', 'TRANSFER', 'TRANSFERENCIA')
  C.aplicacao = await cat('Aplicação Financeira (saída)', 'TRANSFER', 'TRANSFERENCIA')
  C.entreContas = await cat('Entre Contas Próprias', 'TRANSFER', 'TRANSFERENCIA')
  C.cartao = await cat('Receita Cartão', 'INCOME', 'RECEITA_BRUTA')
  C.despesa = await cat('Material de Escritório', 'EXPENSE', 'DESPESAS_ADMINISTRATIVAS')
  C.iof = await cat('IOF', 'EXPENSE', 'DESPESAS_FINANCEIRAS')
  // a venda de verdade de novembro (já classificada): é ELA que a receita mede
  for (const [i, v] of [3100.5, 4250, 2870.25].entries()) await linha(v, `STONE CRED VISA ${i}`, 'CREDIT', 3 + i, 10, { categoryId: C.cartao, status: 'RECONCILED' })
  L.resgates = []; L.aplicacoes = []
  for (const [i, v] of RESGATES.entries()) L.resgates.push(await linha(v, i % 2 ? 'RESGATE CDB AUTOMATICO' : 'RESGATE AUTOMATICO CDB', 'CREDIT', 2 + i * 2))
  for (const [i, v] of APLICACOES.entries()) L.aplicacoes.push(await linha(v, 'APLICACAO AUTOMATICA CDB', 'DEBIT', 3 + i * 4))
  // ⛔ a ressalva do dossiê: RESGATE solto (consórcio) NÃO é sweep
  L.consorcio = [await linha(1500, 'RESGATE CONSORCIO GRUPO 0412 COTA 77', 'CREDIT', 20)]
}, 60_000)
afterAll(limpar)

describe('R125 — o detector fala na mesa: palpite CERTO, etiqueta CDB ⇄ BOLSO, nunca venda', () => {
  it('os 17 chegam com o palpite do bolso (resgate → Resgate de Aplicação · aplicação → Aplicação Financeira), ALTA e prontos', async () => {
    const cx = await caixa()
    const cdb = cx.filter((l) => [...L.resgates!, ...L.aplicacoes!].includes(l.id))
    expect(cdb).toHaveLength(17)
    for (const l of cdb) {
      const p = l.palpite!
      expect(p, l.descricao).not.toBeNull()
      expect(p.alvo.categoryId).toBe(l.sentido === 'ENTRADA' ? C.resgate : C.aplicacao)
      expect(p.titulo).toBe(l.sentido === 'ENTRADA' ? 'Resgate de Aplicação (entrada)' : 'Aplicação Financeira (saída)')
      expect(p.confianca).toBe('ALTA')
      expect(p.acao).toBe('CATEGORIA') // ⛔ nunca RECEBIMENTO_VENDA
      expect(modoDaResposta({ acao: p.acao, familia: p.familia })).toBe('CDB')
      expect(ehPronto(p, { categoriaDaConta: null })).toBe(true)
      expect(p.detalhe).toBe(l.sentido === 'ENTRADA' ? 'bolso CDB Banrisul → conta corrente' : 'conta corrente → bolso CDB Banrisul')
    }
  })
  it('⛔ a linha com RESGATE solto (consórcio) NÃO é marcada pelo detector — a ressalva do dossiê virou teste', async () => {
    const d = 'RESGATE CONSORCIO GRUPO 0412 COTA 77'
    expect(detectCdbNature(d)).toBeNull()
    expect(sweepDaLinha(d, 'CREDIT')).toBeNull()
    const l = (await caixa()).find((x) => x.id === L.consorcio![0])!
    expect(l.palpite?.alvo.cdb).toBeUndefined()
  })
})

describe('⭐⭐⭐ O TESTE-OURO — o lote dos 17 num confirmar só: a RECEITA DE NOVEMBRO antes e depois é IDÊNTICA', () => {
  it('um grupo só "⚙ CDB AUTOMÁTICO · bolso Banrisul" → UM confirmar → receita igual, 17 fora do DRE e do fluxo, bolso soma', async () => {
    const antes = await receitaDeNovembro()
    expect(antes.bruta).toBe(R2(3100.5 + 4250 + 2870.25)) // só a venda de verdade
    const linhasAntes = await Promise.all([...L.resgates!, ...L.aplicacoes!].map(foto))

    const cx = await caixa()
    const doLote: LinhaDaPrevia[] = cx.filter((l) => entraNoLote(l.palpite, { categoriaDaConta: null })).map((l) => ({ ...l, palpite: l.palpite as PalpiteDaLinha }))
    const grupos = gruposDaPrevia(doLote)
    expect(grupos).toHaveLength(1)
    const g = grupos[0]!
    expect(g.cdb).toBe(true)
    expect(g.rotulo).toBe('CDB AUTOMÁTICO · bolso Banrisul')
    expect(g.categoria).toBe('Transferências e Aplicações')
    expect(cabecalhoDaPrevia(grupos)).toBe('17 prontas · 1 família')
    const marcadas = marcadasIniciais(grupos)
    expect(marcadas.size).toBe(17)
    // as somas do cabeçalho do grupo: entrada e saída SEPARADAS
    expect(somaPorSentido(g.linhas, marcadas)).toEqual({ entra: R2(RESGATES.reduce((a, b) => a + b, 0)), sai: R2(APLICACOES.reduce((a, b) => a + b, 0)) })

    let chamadas = 0
    const placar = await confirmarEmFatias(idsMarcados(grupos, marcadas), (f) => { chamadas++; return lote(f) })
    expect(chamadas).toBe(1)
    expect(placar.confirmadas).toBe(17)
    expect(placar.erros).toEqual([])

    // ⭐⭐⭐ O OURO: a receita do mês não mexeu UM centavo
    const depois = await receitaDeNovembro()
    expect(depois).toEqual(antes)

    const bolso = await acharBolso(prisma, companyId, 'Banrisul')
    expect(bolso).not.toBeNull()
    expect((await prisma.bankAccount.findUnique({ where: { id: bolso!.id } }))!.accountType).toBe('INVESTMENT')
    for (const [i, id] of [...L.resgates!, ...L.aplicacoes!].entries()) {
      const t = (await foto(id))!
      expect(t.categoryId).toBe(i < RESGATES.length ? C.resgate : C.aplicacao)
      expect(t.status).toBe('RECONCILED')
      expect(t.relatedPartyType).toBe(RELACAO_DO_BOLSO)
      expect(t.relatedPartyId).toBe(bolso!.id)
      // ⛔ nunca toca dinheiro: valor, data, tipo e sinal intactos
      expect([t.amount, t.date.toISOString(), t.type]).toEqual([linhasAntes[i]!.amount, linhasAntes[i]!.date.toISOString(), linhasAntes[i]!.type])
      expect(await noFluxo(id), 'perna do bolso fora do fluxo').toBe(false)
    }
    // e saíram da caixa
    const resta = (await caixa()).filter((l) => [...L.resgates!, ...L.aplicacoes!].includes(l.id))
    expect(resta).toEqual([])
    // o bolso: sem posição informada o saldo é "a apurar" (null), nunca 0 — mas as 17 pernas estão ligadas
    const s = (await saldoDoBolso(prisma, bolso!.id))!
    expect(s.saldo).toBeNull()
    expect(s.pernas).toBe(17)
    expect(s.resgatado).toBe(R2(RESGATES.reduce((a, b) => a + b, 0)))
    expect(s.aplicado).toBe(R2(APLICACOES.reduce((a, b) => a + b, 0)))
  })
})

describe('R127 — o bolso visível: posição inicial do dono (com rastro) + Σ das pernas', () => {
  it('posição em 31/10 + aplicado − resgatado de novembro = saldo; o evento e o rastro ficam gravados', async () => {
    const r = await informarPosicaoInicial(prisma, ctx, { companyId, banco: 'Banrisul', valor: 60000, data: new Date('2026-10-31T00:00:00.000Z') })
    const s = (await saldoDoBolso(prisma, r.bolsoId))!
    const aplic = R2(APLICACOES.reduce((a, b) => a + b, 0)), resg = R2(RESGATES.reduce((a, b) => a + b, 0))
    expect(s.inicial).toBe(60000)
    expect(s.saldo).toBe(R2(60000 + aplic - resg))
    const ev = await prisma.bankAccountOpeningEvent.findMany({ where: { bankAccountId: r.bolsoId } })
    expect(ev).toHaveLength(1)
    expect(ev[0]!.valorNovo).toBe(60000)
    expect(ev[0]!.valorAnterior).toBeNull()
    expect(ev[0]!.userId).toBe((ctx as { user: { id: string } }).user.id)
    const audit = await prisma.auditLog.findMany({ where: { companyId, entityId: r.bolsoId } })
    expect(audit.map((a) => (JSON.parse(a.metadata ?? '{}') as { gesto?: string }).gesto)).toEqual([GESTO_DA_POSICAO_INICIAL])
  })
  it('a posição informada HOJE (como o app do banco mostra) já contém as pernas de antes: saldo = posição', async () => {
    const r = await informarPosicaoInicial(prisma, ctx, { companyId, banco: 'Banrisul', valor: 18500.4, data: new Date('2026-12-03T00:00:00.000Z') })
    expect((await saldoDoBolso(prisma, r.bolsoId))!.saldo).toBe(18500.4)
    // a mudança é EVENTO (valor anterior escrito), nunca edição silenciosa
    const ev = await prisma.bankAccountOpeningEvent.findMany({ where: { bankAccountId: r.bolsoId }, orderBy: { criadoEm: 'asc' } })
    expect(ev.map((e) => [e.valorAnterior, e.valorNovo])).toEqual([[null, 60000], [60000, 18500.4]])
  })
})

describe('R125 ① ② — a venda em sweep: sem a dupla o servidor RECUSA; com ela grava e NENHUMA regra nasce', () => {
  it('sem a dupla → 422 VENDA_EM_SWEEP e a linha intacta; com a dupla → grava, rastro diz vendaEmSweep, aprender recusa', async () => {
    const id = await linha(3333.33, 'RESGATE CDB AUTOMATICO', 'CREDIT', 2, 11)
    const regrasAntes = await prisma.aiLearningRule.count({ where: { companyId } })
    const antes = await foto(id)
    let erro: unknown = null
    try { await gesto({ empresaId: companyId, txId: id, acao: 'RECEBIMENTO_VENDA', categoryId: C.cartao }) } catch (e) { erro = e }
    expect(erro).toBeInstanceOf(ResolverError)
    expect((erro as ResolverError).code).toBe(CODIGO_DA_VENDA_EM_SWEEP)
    expect(await foto(id)).toEqual(antes)
    // CATEGORIA (não só RECEBIMENTO_VENDA) também trava
    await expect(gesto({ empresaId: companyId, txId: id, acao: 'CATEGORIA', categoryId: C.cartao })).rejects.toMatchObject({ code: CODIGO_DA_VENDA_EM_SWEEP })

    await gesto({ empresaId: companyId, txId: id, acao: 'RECEBIMENTO_VENDA', categoryId: C.cartao, vendaEmSweep: true })
    const t = (await foto(id))!
    expect(t.categoryId).toBe(C.cartao)
    expect(t.relatedPartyType).toBeNull() // venda não é perna do bolso
    const rastro = await prisma.auditLog.findMany({ where: { companyId, entityId: id } })
    expect(rastro.some((a) => (JSON.parse(a.metadata ?? '{}') as { vendaEmSweep?: boolean }).vendaEmSweep === true)).toBe(true)
    // ⛔ ② — o aprender (rota regra-oferta) e a família recusam: NENHUMA regra nasce
    expect(await aprenderDoGesto(prisma, companyId, id, C.cartao)).toBeNull()
    expect(await aprenderAFamilia(prisma, companyId, id, C.cartao)).toBeNull()
    expect(await prisma.aiLearningRule.count({ where: { companyId } })).toBe(regrasAntes)
  })
  it('a fila do fluxo (outra porta que grava categoria e aprende) recusa a venda em sweep', async () => {
    const id = await linha(1200, 'RESGATE AUTOMATICO CDB', 'CREDIT', 3, 11)
    await expect(resolverDaFila(prisma, ctx, { acao: 'CATEGORIA', txIds: [id], categoryId: C.cartao })).rejects.toMatchObject({ code: CODIGO_DA_VENDA_EM_SWEEP })
    expect((await foto(id))!.categoryId).toBeNull()
  })
  it('linha comum (não-sweep) com receita segue livre: a trava não vaza', async () => {
    const id = await linha(500, 'STONE CRED VISA 9', 'CREDIT', 4, 11)
    await gesto({ empresaId: companyId, txId: id, acao: 'RECEBIMENTO_VENDA', categoryId: C.cartao })
    expect((await foto(id))!.categoryId).toBe(C.cartao)
  })
})

describe('R126 — o menu da mesa: TRANSFERÊNCIAS E APLICAÇÕES nas DUAS direções', () => {
  it('entrada e saída mostram a seção (com o selo), DEPOIS das de sempre; o menu antigo segue sem ela', async () => {
    const cats = await prisma.category.findMany({ where: { companyId }, select: { id: true, name: true, type: true, dreGroup: true, isActive: true } })
    for (const sentido of ['ENTRADA', 'SAIDA'] as const) {
      const s = secoesDaMesa(cats, sentido)
      const t = s[s.length - 1]!
      expect(t.titulo, sentido).toBe(SECAO_DE_TRANSFERENCIAS)
      expect(t.selo).toBe(SELO_NAO_AFETA_DRE)
      expect(t.itens.map((c) => c.id).sort()).toEqual([C.resgate, C.aplicacao, C.entreContas].sort())
      // a tela antiga (intocada até a faxina) e o seletor de despesas leem o menu de sempre
      expect(secoesDoMenu(cats, sentido).some((x) => x.titulo === SECAO_DE_TRANSFERENCIAS)).toBe(false)
    }
  })
})

describe('R127 · 3.4 — o /cdb-reclass pela porta única: campo a campo o que o antigo gravava, MAIS rastro e bolso', () => {
  it('gêmeas: antigo (update direto) × novo (resolver) → mesmos campos; o novo tem rastro e o vínculo do bolso', async () => {
    const velha = await linha(4100, 'APLICACAO AUTOMATICA CDB', 'DEBIT', 10, 11)
    const nova = await linha(4100, 'APLICACAO AUTOMATICA CDB', 'DEBIT', 10, 11)
    const iofVelha = await linha(1.37, 'IOF CDB', 'DEBIT', 11, 11)
    const iofNova = await linha(1.37, 'IOF CDB', 'DEBIT', 11, 11)
    // o que o confirm ANTIGO fazia (o código de 02/08, literal): categoryId + status pela escada + MANUAL
    for (const [id, cat] of [[velha, C.aplicacao], [iofVelha, C.iof]] as const) {
      await prisma.transaction.update({ where: { id }, data: { categoryId: cat, status: statusFromCategoryId(cat), classificationSource: 'MANUAL' } })
    }
    const r = await reclassificarCdb(prisma, ctx, companyId, [{ txId: nova, categoryId: C.aplicacao }, { txId: iofNova, categoryId: C.iof }], new Set([C.aplicacao, C.iof, C.resgate]))
    expect(r).toEqual({ written: 2, skipped: 0, recusas: [] })
    const campos = (t: Awaited<ReturnType<typeof foto>>) => ({ categoryId: t!.categoryId, status: t!.status, classificationSource: t!.classificationSource, amount: t!.amount, date: t!.date.toISOString(), type: t!.type, lifecycle: t!.lifecycle })
    expect(campos(await foto(nova))).toEqual(campos(await foto(velha)))
    expect(campos(await foto(iofNova))).toEqual(campos(await foto(iofVelha)))
    // MAIS: o rastro (o antigo não deixava nenhum) e o vínculo do bolso (só na perna aplicação/resgate)
    expect(await prisma.auditLog.count({ where: { companyId, entityId: velha } })).toBe(0)
    expect(await prisma.auditLog.count({ where: { companyId, entityId: nova } })).toBeGreaterThan(0)
    const bolso = await acharBolso(prisma, companyId, 'Banrisul')
    expect((await foto(nova))!.relatedPartyId).toBe(bolso!.id)
    expect((await foto(iofNova))!.relatedPartyType).toBeNull()
  })
})
