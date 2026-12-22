// ⭐⭐ SPRINT "CONSERTO ÚNICO" (22/12/2026) — A4: NOTA CANCELADA NÃO SE RECEBE.
// O caso real: a …519309 (CNPJ 36.603.841/0001-30, R$ 512,20), cancelada pelo fornecedor em 20/12 08:22; o robô guardou
// o evento 110111 e a nota seguiu na fila, pronta pra virar estoque + conta a pagar.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { prisma } from '@/lib/db'
import { tratarDocSefaz } from '../../sefaz/tratar-doc'
import { arquivarSeCancelada } from '../cancelada'
import { exigirNotaNaFila, StatusDaNotaError } from '../guarda-status'
import { confirmarConferencia } from '../../confirmar-conferencia'
import { ROTULO_ARQUIVO, ddmmBR } from '@/components/recebimentos/tipos'
import type { SefazDoc } from '../../sefaz/parse-response'

const CNPJ_EMPRESA = '88123456000505'
const FORN = '36603841000130'
let companyId = ''
const CHAVE = '43261236603841000130550010000519309100000000'
const CORTE = new Date('2026-08-20T03:00:00Z')
const resEvento = (chave: string, tp = '110111') => `<resEvento xmlns="http://www.portalfiscal.inf.br/nfe" versao="1.01"><cOrgao>43</cOrgao><CNPJ>${FORN}</CNPJ><chNFe>${chave}</chNFe><dhEvento>2026-12-20T08:22:09-03:00</dhEvento><tpEvento>${tp}</tpEvento><nSeqEvento>1</nSeqEvento><xEvento>Cancelamento</xEvento><dhRecbto>2026-12-20T08:22:10-03:00</dhRecbto><nProt>143000000000001</nProt></resEvento>`
const evento = (tp = '110111'): SefazDoc => ({ nsu: '000000000016864', schema: 'resEvento_v1.01.xsd', tipo: 'evento', xml: resEvento(CHAVE, tp) })
const resumo: SefazDoc = { nsu: '000000000016850', schema: 'resNFe_v1.01.xsd', tipo: 'resumo', chave: CHAVE, emitCnpj: FORN, emitNome: 'FORNECEDOR', vNF: 512.2, dataEmissao: '2026-12-19T10:00:00-03:00', cSitNFe: '1', xml: '<resNFe/>' } as SefazDoc
const naFila = () => prisma.stockNfe.create({ data: { companyId, chave: CHAVE, nsu: '000000000016850', emitCnpj: FORN, emitNome: 'FORNECEDOR', vNF: 512.2, tpNF: '1', status: 'AGUARDANDO_MERCADORIA', temXmlCompleto: true, dataEmissao: new Date('2026-12-19T13:00:00Z') } })
const statusDaNota = async () => (await prisma.stockNfe.findFirstOrThrow({ where: { companyId, chave: CHAVE } })).status

beforeEach(async () => {
  await prisma.company.deleteMany({ where: { cnpj: CNPJ_EMPRESA } })
  companyId = (await prisma.company.create({ data: { cnpj: CNPJ_EMPRESA, name: 'A4 CANCELADA' } })).id
})
afterEach(async () => {
  for (const t of ['stockNfeArquivamento', 'stockSefazEventoRecebido', 'stockSefazEvent', 'stockNfeItem', 'stockNfe'] as const) {
    // @ts-expect-error dinâmico
    await prisma[t].deleteMany({ where: { companyId } })
  }
  await prisma.company.deleteMany({ where: { id: companyId } })
})

describe('A4 — nota cancelada pelo fornecedor não se recebe', () => {
  it('o CANCELAMENTO chega com a nota na fila: ela sai pra "arquivadas" (motivo e origem do cancelamento), sem manifestação', async () => {
    const n = await naFila()
    await tratarDocSefaz(prisma, companyId, evento(), CORTE)
    expect(await statusDaNota()).toBe('ARQUIVADA')
    const arq = await prisma.stockNfeArquivamento.findFirstOrThrow({ where: { companyId, nfeId: n.id } })
    expect([arq.motivo, arq.origem, arq.arquivadaPorId]).toEqual(['CANCELADA_PELO_FORNECEDOR', 'CANCELAMENTO_SEFAZ', null])
    expect(await prisma.stockSefazEvent.count({ where: { companyId } })).toBe(0)
  })

  it('a NOTA chega depois do cancelamento: não fica na fila', async () => {
    await tratarDocSefaz(prisma, companyId, evento(), CORTE)
    await tratarDocSefaz(prisma, companyId, resumo, CORTE)
    expect(await statusDaNota()).toBe('ARQUIVADA')
  })

  it('o confirmar recusa (409 com a data do cancelamento) — mesmo antes de arquivar, ou desarquivada', async () => {
    const n = await naFila()
    await prisma.stockSefazEventoRecebido.create({ data: { companyId, chave: CHAVE, tpEvento: '110111', nSeqEvento: 1, dhEvento: new Date('2026-12-20T11:22:09Z'), nsu: '000000000016864', xml: resEvento(CHAVE) } })
    await expect(exigirNotaNaFila(prisma, companyId, n.id)).rejects.toThrow(StatusDaNotaError)
    await expect(exigirNotaNaFila(prisma, companyId, n.id)).rejects.toThrow('Nota cancelada pelo fornecedor · 20/12')
    await expect(confirmarConferencia({ companyId, nfeId: n.id, userId: 'u', fornecedor: { cnpj: FORN, nome: 'F' }, itens: [], pagamento: { semDataDefinirDepois: true } } as never))
      .rejects.toThrow('Nota cancelada pelo fornecedor')
    expect(await statusDaNota()).toBe('AGUARDANDO_MERCADORIA')
    // o caminho nominal (o da …519309): a porta arquiva, e de novo é idempotente
    expect(await arquivarSeCancelada(prisma, companyId, CHAVE)).toBe('ARQUIVADA')
    expect(await arquivarSeCancelada(prisma, companyId, CHAVE)).toBe('FORA_DA_FILA')
  })

  it('o lado são (guard de 2 lados): evento que NÃO é cancelamento não arquiva; nota cancelada já RECEBIDA não é tocada', async () => {
    await naFila()
    await tratarDocSefaz(prisma, companyId, evento('610600'), CORTE)
    expect(await statusDaNota()).toBe('AGUARDANDO_MERCADORIA')
    await prisma.stockNfe.updateMany({ where: { companyId, chave: CHAVE }, data: { status: 'CONFIRMADA' } })
    await tratarDocSefaz(prisma, companyId, evento(), CORTE)
    expect(await statusDaNota()).toBe('CONFIRMADA')
    expect(await prisma.stockNfeArquivamento.count({ where: { companyId } })).toBe(0)
  })

  it('PINO DA LEI: o selo da aba arquivadas é o da emenda 22/12 ("cancelada pelo fornecedor · DD/MM", dia do Brasil)', () => {
    const lei = readFileSync(join(process.cwd(), 'docs/recebimentos-referencia-v3.html'), 'utf8')
    const pino = lei.match(/pill-cancelada: "([^"]+)"/)?.[1]
    expect(pino).toBe('cancelada pelo fornecedor · DD/MM')
    expect(`${ROTULO_ARQUIVO.CANCELADA_PELO_FORNECEDOR} · ${ddmmBR('2026-12-20T11:22:09.000Z')}`).toBe(pino!.replace('DD/MM', '20/12'))
    expect(ddmmBR('2026-12-21T02:30:00.000Z')).toBe('20/12') // 23:30 de 20/12 no Brasil
  })
})
