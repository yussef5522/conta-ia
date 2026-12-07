/**
 * ⭐⭐⭐ v10 — A FAMÍLIA (R123) + O FAROL POR VALOR (R124) contra o BANCO DE TESTE (03/12/2026).
 *
 * Nada mockado: o gesto passa pela sequência da rota `/api/conciliacao/resolver`; o aprender é
 * `aprenderDoGesto` (rota `regra-oferta`) e `aprenderAFamilia` (rota `regra-familia`); os palpites são
 * os da caixa; o lote é o `confirmarProntos` (rota `bulk-confirmar`) chamado pelas FATIAS do cliente;
 * desativar é o que a rota `/regras/:id/pause` grava (`isActive: false`).
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { prisma } from '@/lib/db'
import { resolverLinha } from '../resolver-linha'
import { schemaDoResolver } from '../schema-do-resolver'
import { comAntesDoGesto } from '../antes-do-gesto'
import { corpoDoGesto, confirmarProntos, entraNoLote, ehPronto } from '../prontos'
import { palpitesDaCaixa } from '../palpites-da-caixa'
import { lerCaixa, paraLei } from '../leitura-da-caixa'
import { estacaoDaLinha } from '../caixa-de-entrada'
import { aprenderDoGesto, aprenderAFamilia } from '../regras-na-caixa'
import { familiaDaDescricao, contagemDaFamilia, TIPO_FAMILIA } from '../familia'
import { gruposDaPrevia, marcadasIniciais, idsMarcados, confirmarEmFatias, chaveDoGrupo, type LinhaDaPrevia } from '../previa-do-lote'
import type { PalpiteDaLinha } from '../palpite-da-linha'

const CNPJ = '29120310000155' // ⚠️ exclusivo deste arquivo
const NOME = 'ACADEMIA FAMILIA TESTE LTDA'
const ALUNO = (i: number, doc = 11111111100 + i) => `RECEBIMENTO PIX-PIX_CRED ${doc} ALUNO ${String.fromCharCode(65 + (i % 26))}${String.fromCharCode(65 + Math.floor(i / 26))} SOUZA`

let companyId = '', conta = '', catMens = '', ctx: never
let seq = 0
const L: Record<string, string[]> = {}

async function limpar() {
  const co = await prisma.company.findFirst({ where: { cnpj: CNPJ }, select: { id: true } })
  if (!co) return
  const contas = (await prisma.bankAccount.findMany({ where: { companyId: co.id }, select: { id: true } })).map((c) => c.id)
  await prisma.auditLog.deleteMany({ where: { companyId: co.id } })
  await prisma.conciliacaoAvulsaConfirmada.deleteMany({ where: { companyId: co.id } })
  await prisma.transaction.updateMany({ where: { bankAccountId: { in: contas } }, data: { reconciledWithId: null } })
  await prisma.transaction.deleteMany({ where: { bankAccountId: { in: contas } } })
  await prisma.aiLearningRule.deleteMany({ where: { companyId: co.id } })
  await prisma.company.delete({ where: { id: co.id } })
  await prisma.user.deleteMany({ where: { email: `v10-${CNPJ}@teste.local` } })
}
const linha = async (amount: number, description: string, type: 'CREDIT' | 'DEBIT' = 'CREDIT') =>
  (await prisma.transaction.create({
    data: { bankAccountId: conta, type, amount, description, date: new Date(Date.UTC(2026, 10, 1 + (seq++ % 28), 12)), lifecycle: 'EFFECTED', status: 'PENDING', origin: 'OFX' },
    select: { id: true },
  })).id
async function gesto(corpo: Record<string, unknown>) {
  const p = schemaDoResolver.parse(corpo)
  return comAntesDoGesto(prisma, ctx, { companyId: p.empresaId, txId: p.txId, acao: p.acao },
    () => resolverLinha({ ...p, companyId: p.empresaId, userId: (ctx as { user: { id: string } }).user.id, authCtx: ctx } as never, prisma))
}
/** a caixa como a mesa a recebe: linha + palpite */
async function caixa() {
  const { rows } = await lerCaixa(companyId, prisma)
  const cx = rows.filter((r) => estacaoDaLinha(paraLei(r)) === 'CAIXA')
  const ps = await palpitesDaCaixa(companyId, cx, prisma)
  return cx.map((r) => ({ id: r.id, data: r.date.toISOString().slice(0, 10), descricao: r.description ?? '', valor: Number(r.amount), sentido: r.type === 'CREDIT' ? 'ENTRADA' as const : 'SAIDA' as const, conta: 'sicredi', palpite: ps.get(r.id) ?? null }))
}
const doLote = (cx: Awaited<ReturnType<typeof caixa>>): LinhaDaPrevia[] =>
  cx.filter((l) => entraNoLote(l.palpite, { categoriaDaConta: null })).map((l) => ({ ...l, palpite: l.palpite as PalpiteDaLinha }))
const lote = (f: string[]) => confirmarProntos(prisma, companyId, f, ctx)
const foto = (id: string) => prisma.transaction.findUnique({ where: { id } })

beforeAll(async () => {
  await limpar()
  companyId = (await prisma.company.create({ data: { name: NOME, cnpj: CNPJ }, select: { id: true } })).id
  const user = await prisma.user.create({ data: { email: `v10-${CNPJ}@teste.local`, name: 'dono', password: 'x' }, select: { id: true } })
  ctx = { user: { id: user.id, name: 'dono', email: `v10-${CNPJ}@teste.local` }, company: { id: companyId }, role: { id: 'r', name: 'OWNER', isSystemDefault: true }, permissions: ['*'], requirePermission: () => {} } as never
  conta = (await prisma.bankAccount.create({ data: { companyId, name: 'sicredi', bankCode: '748', balance: 0 }, select: { id: true } })).id
  catMens = (await prisma.category.create({ data: { companyId, name: 'Receita de Mensalidades', type: 'INCOME', dreGroup: 'RECEITA_BRUTA' }, select: { id: true } })).id
  // 37 alunos a 99,90 (cada um um PAGADOR diferente) + 1 plano maior 199,80 + 1 aluna de 5.000
  L.alunos = []
  for (let i = 0; i < 37; i++) L.alunos.push(await linha(99.9, ALUNO(i)))
  L.plano = [await linha(199.8, ALUNO(40))]
  L.cinco = [await linha(5000, ALUNO(41))]
  L.semFamilia = [await linha(1200, 'STONE CRED VISA 1')]
  L.casa = [await linha(4000, 'RECEBIMENTO PIX-PIX_CRED 29120310000155 ACADEMIA FAMILIA TESTE LTDA')]
  // ⭐ R131 ① (v12) — a casa pagando a si mesma DE VERDADE: a saída espelho na OUTRA conta (mesmo valor, D+1)
  const conta2 = (await prisma.bankAccount.create({ data: { companyId, name: 'banrisul', bankCode: '041', balance: 0 }, select: { id: true } })).id
  await prisma.transaction.create({ data: { bankAccountId: conta2, type: 'DEBIT', amount: 4000, description: 'PIX ENVIADO', date: new Date(Date.UTC(2026, 10, 1 + (seq++ % 28), 12)), lifecycle: 'EFFECTED', status: 'PENDING', origin: 'OFX' } })
}, 60_000)
afterAll(limpar)

describe('R123 — a oferta em DOIS níveis', () => {
  it('a 1ª resposta: o pagador aprende sozinho (v9, chave sem irmã) e a família oferece 38 na caixa · 38 pagadores', async () => {
    await gesto(corpoDoGesto(companyId, L.alunos[0]!, 'RECEBIMENTO_VENDA', {}, { categoryId: catMens }))
    const pag = await aprenderDoGesto(prisma, companyId, L.alunos[0]!, catMens)
    expect(pag?.tipo).toBe('CONTA_DESCRICAO')
    const cx = await caixa()
    // ⭐ o caso das 01h42: o nome mora no texto → a chave do pagador não tem irmã
    expect(cx.filter((l) => l.palpite && chaveDoGrupo(l.palpite) === pag!.regraId)).toHaveLength(0)
    const fam = familiaDaDescricao(ALUNO(0), 'ENTRADA')!
    const c = contagemDaFamilia(cx.map((l) => ({ ...l, propriaEmpresa: l.palpite?.alvo.propriaEmpresa === true })), { conta: 'sicredi', sentido: 'ENTRADA', prefixo: fam.prefixo })
    expect(c).toEqual({ naCaixa: 38, pagadores: 38 })
    // linha sem cara de família → um nível só
    expect(familiaDaDescricao('STONE CRED VISA 1', 'ENTRADA')).toBeNull()
  })
  it('a própria empresa: fora da família (não aprende) e segue transferência', async () => {
    expect(await aprenderAFamilia(prisma, companyId, L.casa[0]!, catMens)).toBeNull()
    const cx = await caixa()
    expect(cx.find((l) => l.id === L.casa[0])!.palpite).toMatchObject({ acao: 'TRANSFERENCIA_RECEBIDA', alvo: { propriaEmpresa: true } })
  })
})

describe('R123 + R124 — escolher a família → prévia → farol → confirmar só as marcadas', () => {
  it('a regra nasce; 38 palpites MÉDIA (nenhum pronto); o farol desmarca o 5.000 e o 199,80 passa; DRE: 37 lançamentos individuais', async () => {
    const f = await aprenderAFamilia(prisma, companyId, L.alunos[0]!, catMens)
    expect(f).toMatchObject({ prefixo: 'RECEBIMENTO PIX', nasceu: true })
    L.regra = [f!.regraId]
    const cx = await caixa()
    const daFam = cx.filter((l) => l.palpite?.alvo.regraId === f!.regraId)
    expect(daFam).toHaveLength(38)
    for (const l of daFam) {
      expect(l.palpite!.confianca).toBe('MEDIA')
      expect(ehPronto(l.palpite, { categoriaDaConta: null })).toBe(false)
    }
    // a casa NUNCA entra na família
    expect(cx.find((l) => l.id === L.casa[0])!.palpite?.alvo.regraId).not.toBe(f!.regraId)
    const grupos = gruposDaPrevia(doLote(cx), f!.regraId)
    expect(grupos).toHaveLength(1)
    expect([...grupos[0]!.foraDoPadrao]).toEqual(L.cinco)
    const marcadas = marcadasIniciais(grupos)
    expect(marcadas.has(L.plano[0]!)).toBe(true)
    const antes5000 = await foto(L.cinco[0]!)
    const placar = await confirmarEmFatias(idsMarcados(grupos, marcadas), lote)
    expect(placar).toMatchObject({ confirmadas: 37, puladas: 0, erros: [] })
    expect(await foto(L.cinco[0]!)).toEqual(antes5000)
    expect(await prisma.transaction.count({ where: { id: { in: [...L.alunos.slice(1), ...L.plano] }, status: 'RECONCILED', categoryId: catMens } })).toBe(37)
    expect((await prisma.aiLearningRule.findUnique({ where: { id: f!.regraId } }))?.vezesAplicada).toBe(37)
    // o 5.000 segue na caixa, com o palpite da família esperando o dono
    expect((await caixa()).find((l) => l.id === L.cinco[0])?.palpite?.alvo.regraId).toBe(f!.regraId)
  }, 120_000)
})

describe('R87 — linha confirmada via família = a mesma confirmada uma a uma', () => {
  it('duas gêmeas da família: lote × OK da linha → registro e rastro idênticos', async () => {
    const g1 = await linha(129.9, ALUNO(50))
    const g2 = await linha(129.9, ALUNO(51))
    const cx = await caixa()
    const p2 = cx.find((l) => l.id === g2)!.palpite!
    expect(p2.alvo.familia).toBe(true)
    await confirmarEmFatias([g1], lote)
    await gesto(corpoDoGesto(companyId, g2, p2.acao, p2.alvo))
    const limpa = (t: Record<string, unknown> | null) => {
      const { id: _i, description: _d, date: _dt, createdAt: _c, updatedAt: _u, ...r } = t ?? {}
      return Object.fromEntries(Object.entries(r).filter(([, v]) => !(v instanceof Date)))
    }
    expect(limpa(await foto(g1) as never)).toEqual(limpa(await foto(g2) as never))
    const meta = async (id: string) => (await prisma.auditLog.findMany({ where: { companyId, entityId: id }, select: { action: true, entityType: true, metadata: true } }))
      .map((x) => ({ ...x, metadata: JSON.parse(x.metadata ?? '{}') })).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)))
    expect(await meta(g1)).toEqual(await meta(g2))
  }, 60_000)
})

describe('R123 — desativar a família: os palpites somem na hora, as confirmadas ficam', () => {
  it('pausar (a porta do painel) → nenhum palpite da família; as 37 seguem conciliadas', async () => {
    const novas = [await linha(99.9, ALUNO(60)), await linha(99.9, ALUNO(61))]
    expect((await caixa()).filter((l) => novas.includes(l.id) && l.palpite?.alvo.familia === true)).toHaveLength(2)
    await prisma.aiLearningRule.update({ where: { id: L.regra[0]! }, data: { isActive: false } })
    const cx = await caixa()
    expect(cx.filter((l) => l.palpite?.alvo.familia === true)).toHaveLength(0)
    expect(cx.filter((l) => novas.includes(l.id))).toHaveLength(2)
    expect(await prisma.transaction.count({ where: { id: { in: [...L.alunos.slice(1), ...L.plano] }, status: 'RECONCILED' } })).toBe(37)
    expect(await prisma.aiLearningRule.count({ where: { companyId, tipoMatch: TIPO_FAMILIA } })).toBe(1)
  }, 60_000)
})
