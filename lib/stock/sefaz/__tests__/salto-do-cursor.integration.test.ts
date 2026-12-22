// MINI "DESTRAVAR AS NOTAS" (22/12/2026) — prova LOCAL de que o robô aceita o salto do cursor 16804 → 16807.
// Contexto (perícia de 22/12): desde o timeout de 16/12 23:00 a SEFAZ responde 656 "Deve ser utilizado o ultNSU nas
// solicitacoes subsequentes" a todo pedido com 16804; o primeiro 656 devolveu 16807. Decisão do dono: adotar 16807
// por UM UPDATE em stock_sefaz_state.ultNSU (os 16805–16807 ficam pra consulta por NSU específico, no sprint do robô).
// Este teste prova, com a SEFAZ falsa, que com o estado em 16807 (e o histórico do log ainda terminando em 16804)
// o robô: (i) grava os documentos que chegam de 16808 em diante, (ii) avança o cursor, (iii) NÃO registra LACUNA
// e NÃO volta a pedir NSU antigo — nem nesta rodada, nem na seguinte.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { prisma } from '@/lib/db'
import { downloadSefaz, type SefazPager } from '../download'
import type { SefazDoc, SefazResponse } from '../parse-response'

const CNPJ = '88123456000838'
let companyId = ''
// a rodada de 22/12 04:00 BRT (07:00Z); o bloqueio do último 656 venceu às 06:01Z
const AGORA = new Date('2026-12-22T07:00:05Z')
const pad = (n: number) => String(n).padStart(15, '0')
const doc = (nsu: number, tipo: SefazDoc['tipo'] = 'resumo'): SefazDoc => ({
  nsu: pad(nsu), schema: tipo === 'evento' ? 'resEvento_v1.01.xsd' : 'resNFe_v1.01.xsd', tipo,
  chave: `4326${String(nsu).padStart(40, '0')}`, emitCnpj: '11222333000181', emitNome: 'F', vNF: 10, dataEmissao: '2026-12-17T09:00:00-03:00',
  // evento de verdade (resEvento) — desde 22/12 o evento é GUARDADO e só conta como tratado se for legível
  xml: tipo === 'evento' ? `<resEvento><chNFe>4326${String(nsu).padStart(40, '0')}</chNFe><tpEvento>110111</tpEvento><nSeqEvento>1</nSeqEvento><dhEvento>2026-12-17T10:00:00-03:00</dhEvento></resEvento>` : '<resNFe/>',
})

beforeEach(async () => {
  await prisma.company.deleteMany({ where: { cnpj: CNPJ } })
  companyId = (await prisma.company.create({ data: { cnpj: CNPJ, name: 'SALTO-DO-CURSOR' } })).id
  // o estado DEPOIS do UPDATE autorizado: ultNSU 16807; o resto como está em prod (maxNSU 16804, bloqueio vencido)
  await prisma.stockSefazState.create({
    data: { companyId, dataCorte: new Date('2026-08-20T03:00:00Z'), ultNSU: pad(16807), maxNSU: pad(16804), lastRunAt: new Date('2026-12-22T05:00:06Z'), blockedUntil: new Date('2026-12-22T06:01:06Z') },
  })
  // o histórico: último 138 bom terminando em 16804 e o último 656 pedindo de 16804
  await prisma.stockSefazLog.create({ data: { companyId, nsuInicial: pad(16801), nsuFinal: pad(16804), nDocs: 3, cStat: '138', xMotivo: 'Documento(s) localizado(s)', criadoEm: new Date('2026-12-17T00:00:10Z') } })
  await prisma.stockSefazLog.create({ data: { companyId, nsuInicial: pad(16804), nsuFinal: pad(16882), nDocs: 0, cStat: '656', xMotivo: 'Rejeicao: Consumo Indevido (Deve ser utilizado o ultNSU nas solicitacoes subsequentes. Tente apos 1 hora)', criadoEm: new Date('2026-12-22T05:00:06Z') } })
})
afterEach(async () => {
  for (const t of ['stockSefazLog', 'stockSefazState', 'stockSefazNsuPulado', 'stockSefazEventoRecebido', 'stockNfeItem', 'stockNfe'] as const) {
    // @ts-expect-error dinâmico
    await prisma[t].deleteMany({ where: { companyId } })
  }
  await prisma.company.deleteMany({ where: { id: companyId } })
})

describe('salto do cursor 16804 → 16807 (decisão do dono, 22/12)', () => {
  it('138 com 16808–16810: grava, avança, sem LACUNA, nunca pede NSU < 16807; a rodada seguinte pede de 16810', async () => {
    const pedidos: string[] = []
    const resp: SefazResponse = { cStat: '138', xMotivo: 'Documento(s) localizado(s)', ultNSU: pad(16810), maxNSU: pad(16810), docs: [doc(16808), doc(16809, 'evento'), doc(16810)] }
    const pager: SefazPager = async (ult) => { pedidos.push(ult); return resp }

    const r = await downloadSefaz({ companyId, pager, now: AGORA })

    expect(pedidos).toEqual([pad(16807)]) // a 1ª pergunta é com o número novo
    expect(r.cStat).toBe('138')
    expect(r.totalDocs).toBe(3)
    expect(r.eventos).toBe(1)
    expect(r.novas).toBe(2) // (i) as 2 notas gravadas
    expect(await prisma.stockNfe.count({ where: { companyId } })).toBe(2)
    const st = await prisma.stockSefazState.findUniqueOrThrow({ where: { companyId } })
    expect(st.ultNSU).toBe(pad(16810)) // (ii) avançou
    expect(await prisma.stockSefazLog.count({ where: { companyId, cStat: 'LACUNA' } })).toBe(0) // (iii) sem LACUNA

    // a rodada seguinte que consulta (depois dos 61 min do fim da fila) pede de 16810 — nunca de 16804/16807
    await downloadSefaz({ companyId, pager: async (ult) => { pedidos.push(ult); return { cStat: '137', xMotivo: 'vazio', ultNSU: ult, maxNSU: ult, docs: [] } }, now: new Date(AGORA.getTime() + 120 * 60_000) })
    expect(pedidos).toEqual([pad(16807), pad(16810)])
    expect(pedidos.every((p) => Number(p) >= 16807)).toBe(true)
  })

  // PARTE 2 (22/12 04:00): a SEFAZ recusou 16807 igual e devolveu 16882 — decisão do dono: adotar 16882.
  const para16882 = () => prisma.stockSefazState.update({ where: { companyId }, data: { ultNSU: pad(16882) } })

  it('cursor em 16882 · resposta 137: aceita, sem LACUNA, cursor fica em 16882, a próxima pede de 16882', async () => {
    await para16882()
    const pedidos: string[] = []
    const vazio: SefazPager = async (ult) => { pedidos.push(ult); return { cStat: '137', xMotivo: 'Nenhum documento localizado', ultNSU: pad(16882), maxNSU: pad(16882), docs: [] } }
    const r = await downloadSefaz({ companyId, pager: vazio, now: AGORA })
    expect(r.cStat).toBe('137')
    expect((await prisma.stockSefazState.findUniqueOrThrow({ where: { companyId } })).ultNSU).toBe(pad(16882))
    await downloadSefaz({ companyId, pager: vazio, now: new Date(AGORA.getTime() + 120 * 60_000) })
    expect(pedidos).toEqual([pad(16882), pad(16882)])
    expect(await prisma.stockSefazLog.count({ where: { companyId, cStat: 'LACUNA' } })).toBe(0)
  })

  it('cursor em 16882 · resposta 138 com 16883–16885: grava, avança pra 16885, sem LACUNA, nunca pede < 16882', async () => {
    await para16882()
    const pedidos: string[] = []
    const r = await downloadSefaz({ companyId, now: AGORA, pager: async (ult) => { pedidos.push(ult); return { cStat: '138', xMotivo: 'Documento(s) localizado(s)', ultNSU: pad(16885), maxNSU: pad(16885), docs: [doc(16883), doc(16884, 'evento'), doc(16885)] } } })
    expect(r.novas).toBe(2)
    expect(r.eventos).toBe(1)
    expect((await prisma.stockSefazState.findUniqueOrThrow({ where: { companyId } })).ultNSU).toBe(pad(16885))
    await downloadSefaz({ companyId, now: new Date(AGORA.getTime() + 120 * 60_000), pager: async (ult) => { pedidos.push(ult); return { cStat: '137', xMotivo: 'vazio', ultNSU: ult, maxNSU: ult, docs: [] } } })
    expect(pedidos).toEqual([pad(16882), pad(16885)])
    expect(pedidos.every((p) => Number(p) >= 16882)).toBe(true)
    expect(await prisma.stockSefazLog.count({ where: { companyId, cStat: 'LACUNA' } })).toBe(0)
  })

  it('fila com mais por vir (maxNSU 16882): pagina pra frente na MESMA rodada, cada pedido = o ultNSU anterior', async () => {
    const pedidos: string[] = []
    const pager: SefazPager = async (ult) => {
      pedidos.push(ult)
      const ini = Number(ult) + 1
      const fim = Math.min(ini + 49, 16882)
      return { cStat: '138', xMotivo: 'Documento(s) localizado(s)', ultNSU: pad(fim), maxNSU: pad(16882), docs: Array.from({ length: fim - ini + 1 }, (_, i) => doc(ini + i)) }
    }
    const r = await downloadSefaz({ companyId, pager, now: AGORA })
    expect(pedidos).toEqual([pad(16807), pad(16857)])
    expect(r.totalDocs).toBe(16882 - 16807)
    expect((await prisma.stockSefazState.findUniqueOrThrow({ where: { companyId } })).ultNSU).toBe(pad(16882))
    expect(await prisma.stockSefazLog.count({ where: { companyId, cStat: 'LACUNA' } })).toBe(0)
  })
})
