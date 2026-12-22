// ⭐⭐ SPRINT "O ROBÔ QUE NÃO PARA CALADO" (22/12/2026) — PARTE A: a recusa de sequência deixa de ser eterna.
// Caso real (perícia de 22/12): de 16/12 21:00 a 22/12 o robô pediu com 16804 e tomou 63 × 656 "Deve ser utilizado
// o ultNSU nas solicitacoes subsequentes" — e o código nunca adotou o número que a SEFAZ devolvia (16882).
// NT 2014.002 v1.40 §3.11.4.1: dois 656 no distNSU, pelo xMotivo — TEMPO ("Deve ser aguardado 1 hora") e SEQUÊNCIA
// ("Deve ser utilizado o ultNSU"); desde a v1.14 o 656 do distNSU traz o ultNSU. §3.11.3: NSU faltante se busca
// PONTUALMENTE (consNSU), nunca re-pedindo pelo distNSU.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { prisma } from '@/lib/db'
import { downloadSefaz, type SefazPager } from '../download'
import type { SefazDoc, SefazResponse } from '../parse-response'
import { SefazHttpError } from '../client'

const CNPJ = '88123456000919'
let companyId = ''
const AGORA = new Date('2026-12-22T07:00:05Z')
const MAIS_61 = new Date(AGORA.getTime() + 61 * 60_000)
const pad = (n: number) => String(n).padStart(15, '0')
const SEQ = 'Rejeicao: Consumo Indevido (Deve ser utilizado o ultNSU nas solicitacoes subsequentes. Tente apos 1 hora)'
const TEMPO = 'Rejeicao: Consumo Indevido (Deve ser aguardado 1 hora para efetuar nova solicitacao caso nao existam mais documentos a serem pesquisados. Tente apos 1 hora)'
const doc = (nsu: number, tipo: SefazDoc['tipo'] = 'resumo'): SefazDoc => ({
  nsu: pad(nsu), schema: 'resNFe_v1.01.xsd', tipo,
  chave: `4326${String(nsu).padStart(40, '0')}`, emitCnpj: '11222333000181', emitNome: 'F', vNF: 10, dataEmissao: '2026-12-17T09:00:00-03:00', xml: '<resNFe/>',
})
const r656 = (xMotivo: string, ultNSU: string): SefazResponse => ({ cStat: '656', xMotivo, ultNSU, maxNSU: '000000000000000', docs: [] })
const estado = () => prisma.stockSefazState.findUniqueOrThrow({ where: { companyId } })
const pulados = () => prisma.stockSefazNsuPulado.findMany({ where: { companyId }, orderBy: { nsu: 'asc' } })

beforeEach(async () => {
  await prisma.company.deleteMany({ where: { cnpj: CNPJ } })
  companyId = (await prisma.company.create({ data: { cnpj: CNPJ, name: 'ROBO-A' } })).id
  await prisma.stockSefazState.create({ data: { companyId, dataCorte: new Date('2026-08-20T03:00:00Z'), ultNSU: pad(16804), maxNSU: pad(16804), blockedUntil: new Date('2026-12-22T06:01:06Z') } })
})
afterEach(async () => {
  for (const t of ['stockSefazLog', 'stockSefazState', 'stockSefazNsuPulado', 'stockSefazEventoRecebido', 'stockNfeItem', 'stockNfe'] as const) {
    // @ts-expect-error dinâmico
    await prisma[t].deleteMany({ where: { companyId } })
  }
  await prisma.company.deleteMany({ where: { id: companyId } })
})

describe('A1 — 656 de SEQUÊNCIA: adota o ultNSU devolvido e lista os pulados', () => {
  it('16804 → 656 "use o ultNSU" devolvendo 16882: cursor 16882, 78 pulados A_BUSCAR, espera 61 min, maxNSU intacto, 1 pedido só', async () => {
    const pedidos: string[] = []
    const r = await downloadSefaz({ companyId, now: AGORA, pager: async (u) => { pedidos.push(u); return r656(SEQ, pad(16882)) } })
    expect(pedidos).toEqual([pad(16804)]) // não repete na mesma rodada
    expect(r.blocked).toBe(true)
    const st = await estado()
    expect(st.ultNSU).toBe(pad(16882))
    expect(st.maxNSU).toBe(pad(16804)) // o maxNSU zerado do 656 não sobrescreve nada
    expect(st.blockedUntil).toEqual(MAIS_61)
    const p = await pulados()
    expect(p).toHaveLength(78)
    expect(p[0].nsu).toBe(pad(16805))
    expect(p[77].nsu).toBe(pad(16882))
    expect(new Set(p.map((x) => `${x.estado}/${x.origem}`))).toEqual(new Set(['A_BUSCAR/SEQUENCIA_656']))
    const salto = await prisma.stockSefazLog.findFirstOrThrow({ where: { companyId, cStat: 'SALTO' } })
    expect([salto.nsuInicial, salto.nsuFinal]).toEqual([pad(16804), pad(16882)])
  })

  it('a rodada seguinte (depois dos 61 min) pede com o número ADOTADO — nunca com o antigo', async () => {
    const pedidos: string[] = []
    await downloadSefaz({ companyId, now: AGORA, pager: async (u) => { pedidos.push(u); return r656(SEQ, pad(16882)) } })
    await downloadSefaz({ companyId, now: new Date(AGORA.getTime() + 120 * 60_000), pager: async (u) => { pedidos.push(u); return { cStat: '137', xMotivo: 'Nenhum documento localizado', ultNSU: u, maxNSU: u, docs: [] } } })
    expect(pedidos).toEqual([pad(16804), pad(16882)])
  })

  it('656 de sequência repetido com o MESMO número não duplica pulado (idempotente)', async () => {
    await downloadSefaz({ companyId, now: AGORA, pager: async () => r656(SEQ, pad(16810)) })
    await prisma.stockSefazState.update({ where: { companyId }, data: { ultNSU: pad(16804), blockedUntil: null } })
    await downloadSefaz({ companyId, now: AGORA, pager: async () => r656(SEQ, pad(16810)) })
    expect(await pulados()).toHaveLength(6)
  })
})

describe('A1 — os outros 656 ficam como hoje', () => {
  it('656 de TEMPO ("aguardado 1 hora"): cursor intacto, nenhum pulado, espera 61 min', async () => {
    await downloadSefaz({ companyId, now: AGORA, pager: async () => r656(TEMPO, pad(16882)) })
    const st = await estado()
    expect(st.ultNSU).toBe(pad(16804))
    expect(st.blockedUntil).toEqual(MAIS_61)
    expect(await pulados()).toHaveLength(0)
  })

  it('656 de sequência com número MENOR, IGUAL ou inválido: não mexe em nada (fica pro alarme)', async () => {
    for (const devolvido of [pad(16800), pad(16804), '', 'abc', '0000000000000000000']) {
      await prisma.stockSefazState.update({ where: { companyId }, data: { ultNSU: pad(16804), blockedUntil: null } })
      await downloadSefaz({ companyId, now: AGORA, pager: async () => r656(SEQ, devolvido) })
      expect((await estado()).ultNSU).toBe(pad(16804))
    }
    expect(await pulados()).toHaveLength(0)
    expect(await prisma.stockSefazLog.count({ where: { companyId, cStat: 'SALTO' } })).toBe(0)
  })
})

describe('A2 — timeout e erro de rede passam a deixar rastro', () => {
  it('timeout: linha no log com o NSU pedido, o tipo e a duração; cursor intacto; o erro sobe pro cron', async () => {
    const pager: SefazPager = async () => { throw new SefazHttpError('Timeout (30000ms) falando com a SEFAZ.', undefined, 'TIMEOUT') }
    await expect(downloadSefaz({ companyId, now: AGORA, pager })).rejects.toThrow(/Timeout/)
    const l = await prisma.stockSefazLog.findFirstOrThrow({ where: { companyId } })
    expect(l.cStat).toBe('TIMEOUT')
    expect(l.nsuInicial).toBe(pad(16804))
    expect(l.tempoMs).toBeGreaterThanOrEqual(0)
    expect(l.xMotivo).toContain('Timeout')
    expect((await estado()).ultNSU).toBe(pad(16804))
  })

  it('erro de rede (conexão): linha REDE', async () => {
    await expect(downloadSefaz({ companyId, now: AGORA, pager: async () => { throw new SefazHttpError('Falha na conexão com a SEFAZ: ECONNRESET', undefined, 'REDE') } })).rejects.toThrow()
    expect((await prisma.stockSefazLog.findFirstOrThrow({ where: { companyId } })).cStat).toBe('REDE')
  })
})

describe('A3 — LACUNA: nunca mais re-pede NSU antigo pelo distNSU', () => {
  it('página 138 com 16805 ilegível e 16807 ausente: pulados {16805, 16807}, cursor segue até 16808, próxima rodada pede de 16808', async () => {
    const pedidos: string[] = []
    const r = await downloadSefaz({ companyId, now: AGORA, pager: async (u) => { pedidos.push(u); return { cStat: '138', xMotivo: 'Documento(s) localizado(s)', ultNSU: pad(16808), maxNSU: pad(16808), docs: [doc(16805, 'desconhecido'), doc(16806), doc(16808)] } } })
    expect(r.cStat).toBe('138')
    expect((await estado()).ultNSU).toBe(pad(16808))
    expect((await pulados()).map((p) => `${p.nsu}/${p.origem}`)).toEqual([`${pad(16805)}/LACUNA`, `${pad(16807)}/LACUNA`])
    expect(await prisma.stockNfe.count({ where: { companyId } })).toBe(2)
    await downloadSefaz({ companyId, now: new Date(AGORA.getTime() + 120 * 60_000), pager: async (u) => { pedidos.push(u); return { cStat: '137', xMotivo: 'vazio', ultNSU: u, maxNSU: u, docs: [] } } })
    expect(pedidos).toEqual([pad(16804), pad(16808)])
  })

  it('resposta que não é 137/138 (ex.: 589, 108) nunca mexe no cursor — nem pra trás', async () => {
    for (const cStat of ['589', '108', '215']) {
      await prisma.stockSefazState.update({ where: { companyId }, data: { blockedUntil: null } })
      await downloadSefaz({ companyId, now: AGORA, pager: async () => ({ cStat, xMotivo: 'x', ultNSU: '000000000000000', maxNSU: '000000000000000', docs: [] }) })
      expect((await estado()).ultNSU).toBe(pad(16804))
    }
  })

  it('137 com ultNSU menor que o cursor: o cursor nunca anda pra trás', async () => {
    await downloadSefaz({ companyId, now: AGORA, pager: async () => ({ cStat: '137', xMotivo: 'vazio', ultNSU: pad(16000), maxNSU: pad(16000), docs: [] }) })
    expect((await estado()).ultNSU).toBe(pad(16804))
  })
})
