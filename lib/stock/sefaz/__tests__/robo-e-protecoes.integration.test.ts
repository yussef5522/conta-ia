// ⭐⭐ MUDANÇA DE PLANO DO DONO (22/12/2026) — as 2 proteções antes do deploy.
// (a) o lote dos pulados roda ISOLADO: erro/timeout/exceção dele fica registrado e o distNSU da mesma rodada roda;
//     só o 656 bloqueia a rodada.
// (b) o lote nunca mata o distNSU de fome: lote com 656 → a próxima rodada liberada é SÓ distNSU; depois o lote volta
//     com METADE do orçamento (mín. 3) e só volta a 15 depois de 2 lotes limpos; 3 lotes seguidos com 656 = SUSPENSO + S6.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { prisma } from '@/lib/db'
import { buscarPulados, registrarPulados, planoDoLote } from '../pulados'
import { downloadSefaz, type SefazPager } from '../download'
import { rodadaDoRobo } from '../rodada'
import { lerSaudeDoRobo } from '../alarme'
import { SefazHttpError } from '../client'
import type { SefazResponse } from '../parse-response'

const CNPJ = '88123456000272'
let companyId = ''
const T0 = new Date('2026-12-20T10:00:05Z')
const H = 3_600_000
const pad = (n: number) => String(n).padStart(15, '0')
const r137: SefazResponse = { cStat: '137', xMotivo: 'Nenhum documento localizado', ultNSU: pad(16882), maxNSU: pad(16882), docs: [] }
const r656: SefazResponse = { cStat: '656', xMotivo: 'Rejeicao: Consumo Indevido', ultNSU: '', maxNSU: '', docs: [] }
const semPausa = async () => {}
const em = (h: number) => new Date(T0.getTime() + h * H)
/** uma consulta do distNSU no log, no instante dado (o que a rodada "só distNSU" deixa) */
const distNoLog = (quando: Date) => prisma.stockSefazLog.create({ data: { companyId, criadoEm: quando, cStat: '137', xMotivo: 'Nenhum documento localizado', nsuInicial: pad(16882), nsuFinal: pad(16882) } })
const lote = (agora: Date, resp: SefazResponse) => buscarPulados({ companyId, agora, dormir: semPausa, consultar: async () => resp })
const liberar = () => prisma.stockSefazState.update({ where: { companyId }, data: { blockedUntil: null } })

beforeEach(async () => {
  await prisma.company.deleteMany({ where: { cnpj: CNPJ } })
  companyId = (await prisma.company.create({ data: { cnpj: CNPJ, name: 'ROBO-E' } })).id
  await prisma.stockSefazState.create({ data: { companyId, dataCorte: new Date('2026-08-20T03:00:00Z'), ultNSU: pad(16882), maxNSU: pad(16882) } })
  await registrarPulados(prisma, companyId, Array.from({ length: 78 }, (_, i) => 16805 + i), 'CARGA_MANUAL')
})
afterEach(async () => {
  for (const t of ['stockSefazLog', 'stockSefazState', 'stockSefazNsuPulado', 'stockSefazEventoRecebido', 'stockCertificate', 'stockNfeItem', 'stockNfe'] as const) {
    // @ts-expect-error dinâmico
    await prisma[t].deleteMany({ where: { companyId } })
  }
  await prisma.company.deleteMany({ where: { id: companyId } })
})

describe('(a) o lote roda ISOLADO — o distNSU da mesma rodada roda mesmo assim', () => {
  it('timeout no lote: fica registrado (linha TIMEOUT + marca LOTE_ERRO) e o distNSU consulta', async () => {
    const pedidosDist: string[] = []
    const pager: SefazPager = async (u) => { pedidosDist.push(u); return r137 }
    const rod = await rodadaDoRobo({
      db: prisma, companyId, agora: T0,
      lote: () => buscarPulados({ companyId, agora: T0, dormir: semPausa, consultar: async () => { throw new SefazHttpError('Timeout (30000ms) falando com a SEFAZ.', undefined, 'TIMEOUT') } }),
      download: () => downloadSefaz({ companyId, pager, now: T0 }),
    })
    expect('erro' in rod.lote ? 'exceção' : rod.lote.parouPor).toBe('ERRO')
    expect(pedidosDist).toEqual([pad(16882)])
    expect(await prisma.stockSefazLog.count({ where: { companyId, cStat: 'TIMEOUT' } })).toBe(1)
    expect(await prisma.stockSefazLog.count({ where: { companyId, cStat: 'LOTE_ERRO' } })).toBe(1)
  })

  it('EXCEÇÃO no lote (ex.: conexão/banco): registrada como LOTE_ERRO e o distNSU consulta', async () => {
    const pedidosDist: string[] = []
    const rod = await rodadaDoRobo({
      db: prisma, companyId, agora: T0,
      lote: async () => { throw new Error('certificado ilegível') },
      download: () => downloadSefaz({ companyId, pager: async (u) => { pedidosDist.push(u); return r137 }, now: T0 }),
    })
    expect(rod.lote).toEqual({ erro: 'Error: certificado ilegível' })
    expect(pedidosDist).toEqual([pad(16882)])
    const m = await prisma.stockSefazLog.findFirstOrThrow({ where: { companyId, cStat: 'LOTE_ERRO' } })
    expect(m.xMotivo).toContain('o distNSU seguiu')
  })

  it('SÓ o 656 do lote bloqueia a rodada: o distNSU vê o bloqueio e não consulta', async () => {
    let dist = 0
    const rod = await rodadaDoRobo({
      db: prisma, companyId, agora: T0,
      lote: () => lote(T0, r656),
      download: () => downloadSefaz({ companyId, pager: async () => { dist++; return r137 }, now: T0 }),
    })
    expect('erro' in rod.download ? '' : rod.download.cStat).toBe('BLOQUEADO')
    expect(dist).toBe(0)
  })
})

describe('(b) o lote nunca mata o distNSU de fome', () => {
  it('656 → próxima liberada SÓ distNSU → metade (7) → limpo → 7 → limpo → volta a 15', async () => {
    expect(await planoDoLote(prisma, companyId, em(0))).toEqual({ acao: 'RODA', orcamento: 15 })
    const r1 = await lote(em(0), r656)
    expect([r1.parouPor, r1.buscados]).toEqual(['656', 1])
    await liberar()

    let n = 0
    const r2 = await buscarPulados({ companyId, agora: em(2), dormir: semPausa, consultar: async () => { n++; return r137 } })
    expect([r2.parouPor, n]).toEqual(['SO_DISTNSU', 0]) // a rodada liberada é do distNSU
    await distNoLog(em(2))

    expect(await planoDoLote(prisma, companyId, em(3))).toEqual({ acao: 'RODA', orcamento: 7 })
    const r3 = await lote(em(4), r137)
    expect([r3.parouPor, r3.buscados, r3.orcamentoDoLote]).toEqual(['FIM', 7, 7])
    expect(await planoDoLote(prisma, companyId, em(5))).toEqual({ acao: 'RODA', orcamento: 7 }) // 1 limpo só
    const r4 = await lote(em(6), r137)
    expect(r4.buscados).toBe(7)
    expect(await planoDoLote(prisma, companyId, em(7))).toEqual({ acao: 'RODA', orcamento: 15 }) // 2 limpos: volta a 15
  })

  it('656 de novo no lote reduzido: metade da metade, nunca abaixo de 3 (15 → 7 → 3 → 3)', async () => {
    const ciclo = async (h: number) => { await lote(em(h), r656); await liberar(); await distNoLog(em(h + 1)) }
    await ciclo(0)
    expect(await planoDoLote(prisma, companyId, em(2))).toEqual({ acao: 'RODA', orcamento: 7 })
    await ciclo(2)
    expect(await planoDoLote(prisma, companyId, em(4))).toEqual({ acao: 'RODA', orcamento: 3 })
    await lote(em(4), r137) // 1 limpo
    expect(await planoDoLote(prisma, companyId, em(5))).toEqual({ acao: 'RODA', orcamento: 3 })
  })

  it('3 lotes seguidos com 656 = SUSPENSO: o lote não consulta mais e o juiz acusa S6', async () => {
    await prisma.stockCertificate.create({ data: { companyId, pfxCipher: 'x', senhaCipher: 'x', cnpj: CNPJ, validadeDe: em(-1000), validadeAte: em(5000), status: 'ATIVO' } })
    for (const h of [0, 2, 4]) { await lote(em(h), r656); await liberar(); await distNoLog(em(h + 1)) }
    expect(await planoDoLote(prisma, companyId, em(6))).toEqual({ acao: 'SUSPENSO' })
    let n = 0
    const r = await buscarPulados({ companyId, agora: em(6), dormir: semPausa, consultar: async () => { n++; return r137 } })
    expect([r.parouPor, n]).toEqual(['SUSPENSO', 0])
    const l = await lerSaudeDoRobo(prisma, companyId, em(6))
    expect(l.checks.map((c) => c.invariante)).toContain('S6')
    expect(l.linha).toContain('lote suspenso')
  })

  it('o lado são: lote com ERRO (sem 656) não reduz nem suspende', async () => {
    for (const h of [0, 2, 4]) {
      await buscarPulados({ companyId, agora: em(h), dormir: semPausa, consultar: async () => { throw new SefazHttpError('Timeout', undefined, 'TIMEOUT') } })
    }
    expect(await planoDoLote(prisma, companyId, em(5))).toEqual({ acao: 'RODA', orcamento: 15 })
  })
})
