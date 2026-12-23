// ⭐⭐ SPRINT "CONSERTOS DO RAIO-X" (23/12/2026) — B: CANCELADA OU NEGADA NÃO SE RECEBE (completa o A4 de 22/12).
// O caso real (dossiê 22/12): SUPERGASBRAS nº 12766 (R$ 2.296,67, só resumo) na fila com a Ciência voltando 650 em 16/12
// ("NF-e cancelada ou denegada") — o robô reenviava, o E15 pedia "reenviar", e a nota estava pronta pra ser recebida
// (a CIA DA FRUTA nº 1087 foi recebida e paga assim). E o cSitNFe estava lido trocado (2 = cancelada no código).
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'

const envios: string[] = []
let respostaDaSefaz = { ok: false, cStat: '650', xMotivo: 'Rejeicao: Ciencia para NF-e cancelada ou denegada' }
vi.mock('../../sefaz/ciencia', async (orig) => ({
  ...(await orig<typeof import('../../sefaz/ciencia')>()),
  enviarEvento: vi.fn(async (i: { companyId: string; chave: string; tpEvento: string; db: import('@prisma/client').PrismaClient }) => {
    envios.push(i.chave)
    await i.db.stockSefazEvent.create({ data: { companyId: i.companyId, chave: i.chave, tpEvento: i.tpEvento, status: respostaDaSefaz.ok ? 'ENVIADO' : 'ERRO', cStat: respostaDaSefaz.cStat, xMotivo: respostaDaSefaz.xMotivo, tentativas: 1 } })
    return { chave: i.chave, tpEvento: i.tpEvento, ...respostaDaSefaz }
  }),
}))

import { prisma } from '@/lib/db'
import { reguaDoNaoSeRecebe, naoSeRecebe } from '../nao-se-recebe'
import { arquivarSeCancelada } from '../cancelada'
import { exigirNotaNaFila } from '../guarda-status'
import { listRecebimentos } from '../../sefaz/recebimentos'
import { buildSefazReport } from '../../sefaz/report'
import { garantirCienciaPendentes } from '../../sefaz/garantir-ciencia'
import { checkStockInvariants } from '../../stock-invariants'
import { ROTULO_ARQUIVO, ddmmBR } from '@/components/recebimentos/tipos'
import { seloDaSefaz } from '@/components/recebimentos/fila-v3'

const CNPJ_EMPRESA = '88123456000939' // ⚠️ exclusivo deste arquivo
const FORN = '19791896011560'
const CHAVE = '43261219791896011560550010000127661000000001'
const OUTRA = '43261219791896011560550010000127671000000002'
const D16 = new Date('2026-12-16T13:10:00Z')
let companyId = ''

const nota = (chave: string, p: { status?: string; cSitNFe?: string; vNF?: number } = {}) => prisma.stockNfe.create({ data: { companyId, chave, nsu: chave.slice(-15), emitCnpj: FORN, emitNome: 'SUPERGASBRAS', vNF: p.vNF ?? 2296.67, tpNF: '1', cSitNFe: p.cSitNFe ?? '1', status: p.status ?? 'AGUARDANDO_MERCADORIA', temXmlCompleto: false, dataEmissao: new Date('2026-12-15T12:00:00Z') } })
const rejeicao = (chave: string, cStat = '650', tp = '210210', criadoEm = D16) => prisma.stockSefazEvent.create({ data: { companyId, chave, tpEvento: tp, status: 'ERRO', cStat, xMotivo: 'Rejeicao: cancelada ou denegada', tentativas: 1, criadoEm } })
const statusDe = async (chave: string) => (await prisma.stockNfe.findFirstOrThrow({ where: { companyId, chave } })).status

beforeEach(async () => {
  envios.length = 0
  respostaDaSefaz = { ok: false, cStat: '650', xMotivo: 'Rejeicao: Ciencia para NF-e cancelada ou denegada' }
  await prisma.company.deleteMany({ where: { cnpj: CNPJ_EMPRESA } })
  companyId = (await prisma.company.create({ data: { cnpj: CNPJ_EMPRESA, name: 'B CANCELADA OU NEGADA' } })).id
})
afterEach(async () => {
  for (const t of ['stockNfeArquivamento', 'stockSefazEventoRecebido', 'stockSefazEvent', 'stockNfeItem', 'stockNfe'] as const) {
    // @ts-expect-error dinâmico
    await prisma[t].deleteMany({ where: { companyId } })
  }
  await prisma.company.deleteMany({ where: { id: companyId } })
})

describe('B1 — cSitNFe lido pela NT: 1 autorizada · 2 denegada · 3 cancelada', () => {
  it('a régua: 3 → cancelada pelo fornecedor · 2 → cancelada ou negada · 1 → se recebe (2 lados)', () => {
    expect(reguaDoNaoSeRecebe({ cSitNFe: '3', cancelamentoEm: null, rejeicaoEm: null })).toEqual({ motivo: 'CANCELADA_PELO_FORNECEDOR', em: null, prova: 'CSIT_3' })
    expect(reguaDoNaoSeRecebe({ cSitNFe: '2', cancelamentoEm: null, rejeicaoEm: null })).toEqual({ motivo: 'CANCELADA_OU_NEGADA', em: null, prova: 'CSIT_2' })
    expect(reguaDoNaoSeRecebe({ cSitNFe: '1', cancelamentoEm: null, rejeicaoEm: null })).toBeNull()
  })

  it('o selo da linha: 3 acende "cancelada na SEFAZ", 2 acende "negada na SEFAZ", 1 não acende (fila de verdade)', async () => {
    await nota('43261219791896011560550010000000031000000003', { cSitNFe: '3' })
    await nota('43261219791896011560550010000000021000000002', { cSitNFe: '2' })
    await nota('43261219791896011560550010000000011000000001', { cSitNFe: '1' })
    const fila = (await listRecebimentos(companyId, prisma, new Date('2026-12-23T12:00:00Z'))).fila
    const selo = (fim: string) => seloDaSefaz(fila.find((n) => n.chave.includes(fim))!)
    expect([selo('000000003'), selo('000000002'), selo('000000001')]).toEqual(['cancelada na SEFAZ', 'negada na SEFAZ', null])
  })

  it('o report: a nota 3 conta em canceladas, a 2 em denegadas, e nenhuma das duas soma no valor das novas; a 1 soma', async () => {
    await nota('43261219791896011560550010000000031000000003', { cSitNFe: '3', vNF: 100 })
    await nota('43261219791896011560550010000000021000000002', { cSitNFe: '2', vNF: 200 })
    await nota('43261219791896011560550010000000011000000001', { cSitNFe: '1', vNF: 400 })
    const r = await buildSefazReport(companyId, prisma)
    expect([r.canceladas, r.denegadas, r.valorTotalNovas]).toEqual([1, 1, 400])
  })
})

describe('B2/B3 — uma régua só: 110111 · cSitNFe 3 · cSitNFe 2 · Ciência/Desconhecimento com 650/651', () => {
  it('a régua acende com 650 (Ciência) e 651 (Desconhecimento), com o dia da 1ª rejeição; 596, 573 e 135 não acendem', async () => {
    await nota(CHAVE)
    await rejeicao(CHAVE, '650', '210210', new Date('2026-12-17T10:00:00Z'))
    await rejeicao(CHAVE, '651', '210220', D16)
    expect(await naoSeRecebe(prisma, companyId, { chave: CHAVE, cSitNFe: '1' })).toEqual({ motivo: 'CANCELADA_OU_NEGADA', em: D16, prova: 'REJEICAO_650_651' })
    await nota(OUTRA)
    await rejeicao(OUTRA, '596', '210200'); await rejeicao(OUTRA, '573'); await rejeicao(OUTRA, '135')
    expect(await naoSeRecebe(prisma, companyId, { chave: OUTRA, cSitNFe: '1' })).toBeNull()
  })

  it('nota NA FILA com 650: o gesto recusa ("Nota cancelada ou negada · 16/12 — não se recebe.") e a porta arquiva (motivo novo, origem do A4, sem usuário, sem manifestação)', async () => {
    const n = await nota(CHAVE)
    await rejeicao(CHAVE)
    await expect(exigirNotaNaFila(prisma, companyId, n.id)).rejects.toThrow('Nota cancelada ou negada · 16/12 — não se recebe.')
    const eventosAntes = await prisma.stockSefazEvent.count({ where: { companyId } })
    expect(await arquivarSeCancelada(prisma, companyId, CHAVE)).toBe('ARQUIVADA')
    expect(await statusDe(CHAVE)).toBe('ARQUIVADA')
    const arq = await prisma.stockNfeArquivamento.findFirstOrThrow({ where: { companyId, nfeId: n.id } })
    expect([arq.motivo, arq.origem, arq.arquivadaPorId]).toEqual(['CANCELADA_OU_NEGADA', 'CANCELAMENTO_SEFAZ', null])
    expect(await prisma.stockSefazEvent.count({ where: { companyId } })).toBe(eventosAntes)
    // nas arquivadas: "cancelada ou negada · 16/12"
    const a = (await listRecebimentos(companyId, prisma, new Date('2026-12-23T12:00:00Z'))).arquivadas.find((x) => x.chave === CHAVE)!
    expect(`${ROTULO_ARQUIVO[a.motivo as 'CANCELADA_OU_NEGADA']} · ${ddmmBR(a.canceladaEm!)}`).toBe('cancelada ou negada · 16/12')
    expect(await arquivarSeCancelada(prisma, companyId, CHAVE)).toBe('FORA_DA_FILA')
  })

  it('cSitNFe 3 sem evento: arquiva com o motivo do A4 e sem data; cSitNFe 2: motivo novo, sem data', async () => {
    await nota(CHAVE, { cSitNFe: '3' })
    await nota(OUTRA, { cSitNFe: '2' })
    expect(await arquivarSeCancelada(prisma, companyId, CHAVE)).toBe('ARQUIVADA')
    expect(await arquivarSeCancelada(prisma, companyId, OUTRA)).toBe('ARQUIVADA')
    const arqs = await listRecebimentos(companyId, prisma, new Date('2026-12-23T12:00:00Z'))
    expect(arqs.arquivadas.map((a) => [a.chave, a.motivo, a.canceladaEm]).sort()).toEqual([[CHAVE, 'CANCELADA_PELO_FORNECEDOR', null], [OUTRA, 'CANCELADA_OU_NEGADA', null]].sort())
  })

  it('o lado são: nota RECEBIDA com 650 não muda; nota na fila sem prova segue na fila e o gesto passa', async () => {
    await nota(CHAVE, { status: 'CONFIRMADA' })
    await rejeicao(CHAVE)
    expect(await arquivarSeCancelada(prisma, companyId, CHAVE)).toBe('FORA_DA_FILA')
    expect(await statusDe(CHAVE)).toBe('CONFIRMADA')
    const n = await nota(OUTRA)
    await expect(exigirNotaNaFila(prisma, companyId, n.id)).resolves.toMatchObject({ id: n.id })
    expect(await arquivarSeCancelada(prisma, companyId, OUTRA)).toBe('SEM_CANCELAMENTO')
    expect(await prisma.stockNfeArquivamento.count({ where: { companyId } })).toBe(0)
  })
})

describe('B5 — 650 e 651 são resposta definitiva: o robô não reenvia e o E15 cala', () => {
  it('a chave com 650 NÃO recebe outra Ciência (mesmo abaixo do teto de tentativas); a sem rejeição recebe', async () => {
    await nota(CHAVE); await rejeicao(CHAVE)
    await nota(OUTRA)
    respostaDaSefaz = { ok: true, cStat: '135', xMotivo: 'Evento registrado' }
    await garantirCienciaPendentes({ companyId, db: prisma })
    expect(envios).toEqual([OUTRA])
  })

  it('a Ciência que VOLTA 650 agora: o robô arquiva a nota na hora, pela porta, e não insiste na rodada seguinte', async () => {
    await nota(CHAVE)
    await garantirCienciaPendentes({ companyId, db: prisma })
    expect(envios).toEqual([CHAVE])
    expect(await statusDe(CHAVE)).toBe('ARQUIVADA')
    expect((await prisma.stockNfeArquivamento.findFirstOrThrow({ where: { companyId } })).motivo).toBe('CANCELADA_OU_NEGADA')
    await garantirCienciaPendentes({ companyId, db: prisma })
    expect(envios).toEqual([CHAVE])
  })

  it('o E15 cala nos 650/651 e segue acusando o 596', async () => {
    const velho = new Date(Date.now() - 3 * 86_400_000)
    await rejeicao(CHAVE, '650', '210210', velho)
    await rejeicao(CHAVE, '651', '210220', velho)
    await rejeicao(OUTRA, '596', '210200', velho)
    const e15 = (await checkStockInvariants(prisma)).filter((f) => f.invariante === 'E15' && f.companyId === companyId).map((f) => f.detalhe)
    expect(e15).toHaveLength(1)
    expect(e15[0]).toContain(OUTRA)
  })
})

describe('PINO DA LEI — emenda 23/12', () => {
  it('os textos da emenda são os da tela', () => {
    const lei = readFileSync(join(process.cwd(), 'docs/recebimentos-referencia-v3.html'), 'utf8')
    expect(lei.match(/pill-cancelada-ou-negada: "([^"]+)"/)?.[1]).toBe(`${ROTULO_ARQUIVO.CANCELADA_OU_NEGADA} · DD/MM`)
    expect(lei.match(/selo-negada: "([^"]+)"/)?.[1]).toBe('negada na SEFAZ')
    expect(lei.match(/recusa-cancelada-ou-negada: "([^"]+)"/)?.[1]).toBe('Nota cancelada ou negada · DD/MM — não se recebe.')
  })
})
