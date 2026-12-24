// RECEBIMENTOS v4 · parte 1 (23/12/2026) — B1 + B2: R238 ② e ③.
//   B1 — nota cancelada ou negada NÃO oferece "desarquivar" e a rota recusa (a régua única de nao-se-recebe.ts,
//        qualquer motivo de arquivo: a nota arquivada como "não é minha" que depois volta 650 também não volta).
//   B2 — nota JÁ recebida nesse estado ganha o selo nas recebidas e no recibo. Só o selo: nada se grava.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { prisma } from '@/lib/db'
import { arquivarSeCancelada } from '../cancelada'
import { arquivarNaTransacao, desarquivarNota } from '../arquivar'
import { listRecebimentos } from '../../sefaz/recebimentos'
import { buildRecibo } from '../../recibo'
import { LinhaArquivada, LinhaRecebida } from '@/components/recebimentos/fila-v3'
import type { NotaArquivada, NotaRecebida } from '@/components/recebimentos/tipos'

const CNPJ_EMPRESA = '88123456004641' // ⚠️ exclusivo deste arquivo
const FORN = '19791896011561'
const CH_A = '43261219791896011561550010000108711000000011'
const CH_B = '43261219791896011561550010000108721000000012'
const D16 = new Date('2026-12-16T13:10:00Z')
const AGORA = new Date('2026-12-23T12:00:00Z')
let companyId = ''

const nota = (chave: string, p: { status?: string; cSitNFe?: string } = {}) => prisma.stockNfe.create({ data: { companyId, chave, nsu: chave.slice(-15), emitCnpj: FORN, emitNome: 'CIA DA FRUTA TESTE', vNF: 516, tpNF: '1', cSitNFe: p.cSitNFe ?? '1', status: p.status ?? 'AGUARDANDO_MERCADORIA', temXmlCompleto: false, dataEmissao: new Date('2026-12-15T12:00:00Z') } })
const rejeicao = (chave: string) => prisma.stockSefazEvent.create({ data: { companyId, chave, tpEvento: '210210', status: 'ERRO', cStat: '650', xMotivo: 'Rejeicao: cancelada ou denegada', tentativas: 1, criadoEm: D16 } })
const arquivarComo = (nfeId: string, motivo: 'NAO_E_MINHA') => prisma.$transaction((tx) => arquivarNaTransacao(tx, { companyId, nfeId, motivo }))
const statusDe = async (chave: string) => (await prisma.stockNfe.findFirstOrThrow({ where: { companyId, chave } })).status
const html = (a: NotaArquivada) => renderToStaticMarkup(createElement(LinhaArquivada, { a, onDesarquivar: () => {} }))

beforeEach(async () => {
  await prisma.company.deleteMany({ where: { cnpj: CNPJ_EMPRESA } })
  companyId = (await prisma.company.create({ data: { cnpj: CNPJ_EMPRESA, name: 'V4 P1 CANCELADA NAO VOLTA' } })).id
})
afterEach(async () => {
  for (const t of ['stockReceiptConference', 'stockNfeArquivamento', 'stockSefazEventoRecebido', 'stockSefazEvent', 'stockNfeItem', 'stockNfe'] as const) {
    // @ts-expect-error dinâmico
    await prisma[t].deleteMany({ where: { companyId } })
  }
  await prisma.company.deleteMany({ where: { id: companyId } })
})

describe('B1 — R238 ②: cancelada ou negada não oferece desarquivar, e a rota recusa', () => {
  it('arquivada pela régua (650): sem botão, e a porta recusa com 409 — a nota segue arquivada', async () => {
    const n = await nota(CH_A)
    await rejeicao(CH_A)
    expect(await arquivarSeCancelada(prisma, companyId, CH_A)).toBe('ARQUIVADA')
    const a = (await listRecebimentos(companyId, prisma, AGORA)).arquivadas.find((x) => x.chave === CH_A)!
    expect(a.podeDesarquivar).toBe(false)
    expect(html(a as NotaArquivada)).not.toContain('desarquivar')
    await expect(desarquivarNota({ companyId, nfeId: n.id }, prisma)).rejects.toMatchObject({
      http: 409, message: 'Nota cancelada ou negada · 16/12 — não se recebe. Não volta pra fila — nada foi alterado.',
    })
    expect(await statusDe(CH_A)).toBe('ARQUIVADA')
    expect(await prisma.stockNfeArquivamento.count({ where: { companyId, ativa: n.id } })).toBe(1)
  })

  it('cSitNFe 3 (cancelada, sem evento): recusa com a frase do fornecedor', async () => {
    const n = await nota(CH_A, { cSitNFe: '3' })
    expect(await arquivarSeCancelada(prisma, companyId, CH_A)).toBe('ARQUIVADA')
    await expect(desarquivarNota({ companyId, nfeId: n.id }, prisma)).rejects.toThrow('Nota cancelada pelo fornecedor — não se recebe. Não volta pra fila — nada foi alterado.')
    expect(await statusDe(CH_A)).toBe('ARQUIVADA')
  })

  it('arquivada como "não é minha" e DEPOIS a SEFAZ diz 650: a régua vale pra qualquer motivo — sem botão, a porta recusa', async () => {
    const n = await nota(CH_A)
    await arquivarComo(n.id, 'NAO_E_MINHA')
    await rejeicao(CH_A)
    const a = (await listRecebimentos(companyId, prisma, AGORA)).arquivadas.find((x) => x.chave === CH_A)!
    expect([a.motivo, a.podeDesarquivar, a.canceladaEm]).toEqual(['NAO_E_MINHA', false, null])
    await expect(desarquivarNota({ companyId, nfeId: n.id }, prisma)).rejects.toMatchObject({ http: 409 })
    expect(await statusDe(CH_A)).toBe('ARQUIVADA')
  })

  it('o lado são: "não é minha" sem prova — o botão existe e o desarquivar devolve à fila', async () => {
    const n = await nota(CH_B)
    await arquivarComo(n.id, 'NAO_E_MINHA')
    const a = (await listRecebimentos(companyId, prisma, AGORA)).arquivadas.find((x) => x.chave === CH_B)!
    expect(a.podeDesarquivar).toBe(true)
    expect(html(a as NotaArquivada)).toContain(`data-desarquivar="${n.id}"`)
    await expect(desarquivarNota({ companyId, nfeId: n.id }, prisma)).resolves.toMatchObject({ voltaram: [n.id] })
    expect(await statusDe(CH_B)).toBe('AGUARDANDO_MERCADORIA')
  })
})

describe('B2 — R238 ③: nota JÁ recebida que não se recebe ganha o selo (recebidas e recibo); nada se grava', () => {
  it('recebida com 650: selo "cancelada ou negada · 16/12" na aba e no recibo; status, conferência e eventos intactos', async () => {
    const n = await nota(CH_A, { status: 'CONFIRMADA' })
    const conf = await prisma.stockReceiptConference.create({ data: { companyId, nfeId: n.id, chave: CH_A, status: 'CONFIRMADA', confirmadoEm: new Date('2026-12-17T15:00:00Z') } })
    await rejeicao(CH_A)
    const antes = await Promise.all([prisma.stockSefazEvent.count({ where: { companyId } }), prisma.stockNfeArquivamento.count({ where: { companyId } })])

    const r = (await listRecebimentos(companyId, prisma, AGORA)).recebidas.find((x) => x.chave === CH_A)!
    expect(r.naoSeRecebe).toEqual({ motivo: 'CANCELADA_OU_NEGADA', em: D16.toISOString() })
    const linha = renderToStaticMarkup(createElement(LinhaRecebida, { r: r as NotaRecebida, empresaId: companyId }))
    expect(linha).toContain('data-selo-nao-se-recebe="CANCELADA_OU_NEGADA"')
    expect(linha).toContain('cancelada ou negada · 16/12')

    const recibo = (await buildRecibo(companyId, conf.id, prisma))!
    expect(recibo.naoSeRecebe).toEqual({ motivo: 'CANCELADA_OU_NEGADA', em: D16.toISOString() })

    expect(await statusDe(CH_A)).toBe('CONFIRMADA')
    expect((await prisma.stockReceiptConference.findUniqueOrThrow({ where: { id: conf.id } })).status).toBe('CONFIRMADA')
    expect(await Promise.all([prisma.stockSefazEvent.count({ where: { companyId } }), prisma.stockNfeArquivamento.count({ where: { companyId } })])).toEqual(antes)
  })

  it('o lado são: recebida sem prova — sem selo (a pílula "recebida" segue), recibo null', async () => {
    const n = await nota(CH_B, { status: 'CONFIRMADA' })
    const conf = await prisma.stockReceiptConference.create({ data: { companyId, nfeId: n.id, chave: CH_B, status: 'CONFIRMADA', confirmadoEm: new Date('2026-12-17T15:00:00Z') } })
    const r = (await listRecebimentos(companyId, prisma, AGORA)).recebidas.find((x) => x.chave === CH_B)!
    expect(r.naoSeRecebe).toBeNull()
    const linha = renderToStaticMarkup(createElement(LinhaRecebida, { r: r as NotaRecebida, empresaId: companyId }))
    expect(linha).not.toContain('data-selo-nao-se-recebe')
    expect(linha).toContain('recebida')
    expect((await buildRecibo(companyId, conf.id, prisma))!.naoSeRecebe).toBeNull()
  })
})
