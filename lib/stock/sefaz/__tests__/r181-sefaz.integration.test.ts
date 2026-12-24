// ⭐⭐⭐ R181 + as travas da linha de 5 min (lei docs/recebimentos-referencia-v3.html · decisão do dono 13/12)
// ① só produção fala com a SEFAZ · ② a régua dos 61 min (o soluço de 1 s) · ③ o cursor nunca pula
// documento · a linha de 5 min só manifesta, sem pendência não toca a rede, trava por evento, rejeição não
// volta sozinha, e o limite OFICIAL da troca (2 por tipo, 90 dias).
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { prisma } from '@/lib/db'
import { downloadSefaz, type SefazPager } from '../download'
import type { SefazDoc } from '../parse-response'
import { exigirProducaoParaSefaz, faltantesDaPagina, proximaConsultaPermitida, SefazForaDeProducaoError } from '../ambiente'
import { postSefazSoap } from '../client'
import { rodarLinhaDeManifestacoes } from '../linha-de-manifestacoes'
import { processarManifestacoes, bloqueioDaManifestacao, agendarManifestacao, type Enviador } from '../manifestacao'

const CNPJ = '88123456000757'
let companyId = ''
const T0 = new Date('2026-12-10T15:00:00Z')
const doc = (nsu: number, tipo: SefazDoc['tipo'] = 'resumo'): SefazDoc => ({
  nsu: String(nsu).padStart(15, '0'), schema: tipo === 'evento' ? 'resEvento_v1.01.xsd' : 'resNFe_v1.01.xsd', tipo,
  chave: `4326${String(nsu).padStart(40, '0')}`, emitCnpj: '11222333000181', emitNome: 'F', vNF: 10, dataEmissao: '2026-12-09T09:00:00-03:00', xml: '<resNFe/>',
})

beforeEach(async () => {
  await prisma.company.deleteMany({ where: { cnpj: CNPJ } })
  companyId = (await prisma.company.create({ data: { cnpj: CNPJ, name: 'R181' } })).id
  await prisma.stockSefazState.create({ data: { companyId, dataCorte: new Date('2026-12-01T00:00:00Z'), ultNSU: '000000000000100', maxNSU: '000000000000100' } })
})
afterEach(async () => {
  for (const t of ['stockSefazLog', 'stockSefazState', 'stockSefazNsuPulado', 'stockSefazEventoRecebido', 'stockSefazEvent', 'stockNfeArquivamento', 'stockNfeRecusa', 'stockNfeItem', 'stockNfe'] as const) {
    // @ts-expect-error dinâmico
    await prisma[t].deleteMany({ where: { companyId } })
  }
  await prisma.company.deleteMany({ where: { id: companyId } })
})

describe('R181 ① — só produção fala com a SEFAZ', () => {
  it('fora do host de produção a porta de rede recusa ANTES de abrir conexão; em produção passa', async () => {
    expect(() => exigirProducaoParaSefaz('macbook')).toThrow(SefazForaDeProducaoError)
    expect(() => exigirProducaoParaSefaz('contaia-prod')).not.toThrow()
    // a porta real, neste host (que não é o de prod): recusa sem tocar a rede
    expect(() => postSefazSoap({ url: 'https://exemplo.invalid/ws', action: 'x', envelope: '<x/>', key: 'k', cert: 'c' })).toThrow(SefazForaDeProducaoError)
  })
})

describe('R181 ② — a régua dos 61 min (o soluço de 1 s)', () => {
  // ⚠️ v4 parte 1 (C3, 23/12 — teste autorizado): depois de 137/138-no-fim a espera é 91 min (~95 reais); 656 segue 61
  it('137 e fim da fila (138 com ultNSU = maxNSU) → próxima só ≥ 91 min; 656 → ≥ 61 min; 138 com mais por vir → segue', () => {
    expect(proximaConsultaPermitida({ cStat: '137', ultNSU: '5', maxNSU: '5' }, T0)).toEqual(new Date(T0.getTime() + 91 * 60_000))
    expect(proximaConsultaPermitida({ cStat: '138', ultNSU: '5', maxNSU: '5' }, T0)).toEqual(new Date(T0.getTime() + 91 * 60_000))
    expect(proximaConsultaPermitida({ cStat: '656', ultNSU: '5', maxNSU: '9' }, T0)).toEqual(new Date(T0.getTime() + 61 * 60_000))
    expect(proximaConsultaPermitida({ cStat: '138', ultNSU: '5', maxNSU: '9' }, T0)).toBeNull()
  })

  it('depois de um 137, a rodada de 60 min DEPOIS não consulta (nem chama a SEFAZ); a de 120 min consulta', async () => {
    let chamadas = 0
    const pager: SefazPager = async () => { chamadas++; return { cStat: '137', xMotivo: 'vazio', ultNSU: '000000000000100', maxNSU: '000000000000100', docs: [] } }
    await downloadSefaz({ companyId, pager, now: T0 })
    const r60 = await downloadSefaz({ companyId, pager, now: new Date(T0.getTime() + 60 * 60_000 + 4_000) })
    expect(r60.cStat).toBe('BLOQUEADO')
    expect(chamadas).toBe(1)
    await downloadSefaz({ companyId, pager, now: new Date(T0.getTime() + 120 * 60_000) })
    expect(chamadas).toBe(2)
  })

  it('o 656 grava também o maxNSU da resposta (8.2: decidir com dado se o número "à frente" é de outro sistema)', async () => {
    const pager: SefazPager = async () => ({ cStat: '656', xMotivo: 'Rejeicao: Consumo Indevido', ultNSU: '000000000000101', maxNSU: '000000000000103', docs: [] })
    await downloadSefaz({ companyId, pager, now: T0 })
    const log = await prisma.stockSefazLog.findFirstOrThrow({ where: { companyId, cStat: '656' } })
    expect(log.xMotivo).toContain('maxNSU=000000000000103')
    expect((await prisma.stockSefazState.findUniqueOrThrow({ where: { companyId } })).ultNSU).toBe('000000000000100') // o nosso cursor fica
  })
})

// ⭐ R181 ③ EMENDADA (22/12/2026, sprint "o robô que não para calado"): o cursor não para mais na lacuna — re-pedir
// NSU antigo pelo distNSU é o 656 de SEQUÊNCIA (NT 2014.002 §3.11.4.1 ②). O não tratado vira PULADO "a buscar".
describe('R181 ③ (emenda 22/12) — documento não baixado nunca some calado, e o cursor nunca volta', () => {
  it('a régua pura: faltantes do intervalo; nunca além do ultNSU da resposta; 1ª carga começa no 1º documento; nunca pra trás', () => {
    expect(faltantesDaPagina('100', ['101', '102', '103'], '103')).toEqual({ ate: 103, faltantes: [] })
    expect(faltantesDaPagina('100', ['101', '103'], '103')).toEqual({ ate: 103, faltantes: [102] })
    expect(faltantesDaPagina('0', ['13358', '13359'], '13359')).toEqual({ ate: 13359, faltantes: [] })
    expect(faltantesDaPagina('0', ['50'], '2')).toEqual({ ate: 2, faltantes: [] }) // nunca além do ultNSU da resposta
    expect(faltantesDaPagina('100', [], '90')).toEqual({ ate: 100, faltantes: [] }) // nunca pra trás
  })

  it('documento de tipo DESCONHECIDO no meio da página: vira pulado A_BUSCAR, registra LACUNA, o cursor SEGUE e nada antigo é re-pedido', async () => {
    const pedidos: string[] = []
    const pager: SefazPager = async (ult) => {
      pedidos.push(ult)
      return { cStat: '138', xMotivo: 'ok', ultNSU: '000000000000103', maxNSU: '000000000000105', docs: [doc(101), doc(102, 'desconhecido'), doc(103)] }
    }
    await downloadSefaz({ companyId, pager: async (u) => (u === '000000000000100' ? pager(u) : (pedidos.push(u), { cStat: '137', xMotivo: 'vazio', ultNSU: u, maxNSU: u, docs: [] })), now: T0 })
    expect((await prisma.stockSefazState.findUniqueOrThrow({ where: { companyId } })).ultNSU).toBe('000000000000103')
    expect(await prisma.stockSefazLog.count({ where: { companyId, cStat: 'LACUNA' } })).toBe(1)
    expect((await prisma.stockSefazNsuPulado.findMany({ where: { companyId } })).map((p) => `${p.nsu}/${p.estado}`)).toEqual(['000000000000102/A_BUSCAR'])
    expect(pedidos).toEqual(['000000000000100', '000000000000103'])
  })
})

describe('a linha de 5 min — só manifesta, trava por evento, rejeição não volta sozinha', () => {
  const nota = async (status = 'ARQUIVADA', motivo = 'NAO_E_MINHA') => {
    const ch = `4326${Date.now()}${Math.floor(Math.random() * 1e6)}`.padEnd(44, '8').slice(0, 44)
    const n = await prisma.stockNfe.create({ data: { companyId, chave: ch, nsu: ch.slice(-15), status, temXmlCompleto: true } })
    if (status === 'ARQUIVADA') await prisma.stockNfeArquivamento.create({ data: { companyId, nfeId: n.id, chave: ch, motivo, statusAnterior: 'AGUARDANDO_MERCADORIA', ativa: n.id } })
    return { id: n.id, chave: ch }
  }
  const ok: Enviador = async (x) => { await prisma.stockSefazEvent.update({ where: { id: x.registroId }, data: { status: 'ENVIADO', cStat: '135', tentativas: { increment: 1 } } }); return { ok: true, cStat: '135' } }

  it('sem pendência: sai sem tocar a rede (nem a trava de produção é consultada) e sem chamar a distribuição', async () => {
    let enviou = false
    const r = await rodarLinhaDeManifestacoes({ db: prisma, agora: T0, enviar: async () => { enviou = true; return { ok: true, cStat: '135' } }, host: 'macbook' })
    expect(r).toEqual({ pendentes: 0, resultado: null })
    expect(enviou).toBe(false)
    expect(await prisma.stockSefazLog.count({ where: { companyId } })).toBe(0)
  })

  it('com pendência: fora de produção recusa; em produção envia — e NUNCA toca a distribuição (stock_sefaz_log e o cursor intactos)', async () => {
    const n = await nota()
    await prisma.stockSefazEvent.create({ data: { companyId, chave: n.chave, tpEvento: '210220', status: 'PENDENTE', tentativas: 0, proximoRetry: T0 } })
    await expect(rodarLinhaDeManifestacoes({ db: prisma, agora: T0, enviar: ok, host: 'macbook' })).rejects.toThrow(SefazForaDeProducaoError)
    const r = await rodarLinhaDeManifestacoes({ db: prisma, agora: T0, enviar: ok, host: 'contaia-prod' })
    expect(r.resultado).toMatchObject({ enviadas: 1 })
    expect(await prisma.stockSefazLog.count({ where: { companyId } })).toBe(0)
    expect((await prisma.stockSefazState.findUniqueOrThrow({ where: { companyId } })).lastRunAt).toBeNull()
  })

  it('TRAVA POR EVENTO: dois processadores ao mesmo tempo mandam o evento UMA vez só', async () => {
    const n = await nota()
    await prisma.stockSefazEvent.create({ data: { companyId, chave: n.chave, tpEvento: '210220', status: 'PENDENTE', tentativas: 0, proximoRetry: T0 } })
    let envios = 0
    const lento: Enviador = async (x) => { envios++; await new Promise((r) => setTimeout(r, 30)); return ok(x) }
    await Promise.all([
      processarManifestacoes({ agora: T0, enviar: lento, companyId, db: prisma }),
      processarManifestacoes({ agora: T0, enviar: lento, companyId, db: prisma }),
    ])
    expect(envios).toBe(1)
  })

  it('rejeição de REGRA da SEFAZ vira estado com o motivo e não volta sozinha; erro de REDE da Confirmação volta (até o teto)', async () => {
    const a = await nota()
    await prisma.stockSefazEvent.create({ data: { companyId, chave: a.chave, tpEvento: '210220', status: 'PENDENTE', tentativas: 0, proximoRetry: T0 } })
    const rejeita: Enviador = async (x) => { await prisma.stockSefazEvent.update({ where: { id: x.registroId }, data: { status: 'ERRO', cStat: '596', xMotivo: 'Rejeicao: Evento apresentado fora do prazo', tentativas: { increment: 1 } } }); return { ok: false, cStat: '596' } }
    expect(await processarManifestacoes({ agora: T0, enviar: rejeita, companyId, db: prisma })).toMatchObject({ rejeitadas: 1 })
    expect(await prisma.stockSefazEvent.findFirstOrThrow({ where: { companyId, chave: a.chave } })).toMatchObject({ status: 'ERRO', cStat: '596', xMotivo: expect.stringContaining('fora do prazo') })
    expect(await processarManifestacoes({ agora: new Date(T0.getTime() + 86_400_000), enviar: rejeita, companyId, db: prisma })).toMatchObject({ rejeitadas: 0 })

    const c = await nota('CONFIRMADA')
    await prisma.stockSefazEvent.create({ data: { companyId, chave: c.chave, tpEvento: '210200', status: 'ERRO', cStat: null, tentativas: 1, proximoRetry: T0 } })
    expect(await processarManifestacoes({ agora: T0, enviar: ok, companyId, db: prisma })).toMatchObject({ enviadas: 1 })
  })
})

describe('o limite OFICIAL da troca (NT 2020.001 v1.50: até 2 por tipo; Ajuste SINIEF 14/26: 90 dias)', () => {
  it('a régua pura', () => {
    expect(bloqueioDaManifestacao({ enviadosDoTipo: 1, prazo: { estado: 'NO_PRAZO', autorizadaEm: '2026-12-01', prazoFinal: '2027-03-01', diasRestantes: 80, chip: false } })).toBeNull()
    expect(bloqueioDaManifestacao({ enviadosDoTipo: 2, prazo: { estado: 'DESCONHECIDO' } })).toBe('LIMITE')
    expect(bloqueioDaManifestacao({ enviadosDoTipo: 0, prazo: { estado: 'VENCIDA', autorizadaEm: '2026-08-21', prazoFinal: '2026-11-19', diasVencida: 24 } })).toBe('PRAZO')
  })

  it('recusar de novo uma nota que já tem 2 Desconhecimentos registrados NÃO agenda o 3º (a SEFAZ rejeitaria)', async () => {
    const ch = `4326${Date.now()}`.padEnd(44, '6')
    await prisma.stockNfe.create({ data: { companyId, chave: ch, nsu: '1', status: 'ARQUIVADA' } })
    for (let i = 0; i < 2; i++) await prisma.stockSefazEvent.create({ data: { companyId, chave: ch, tpEvento: '210220', status: 'ENVIADO', cStat: '135' } })
    expect(await agendarManifestacao(prisma, { companyId, chave: ch, motivo: 'NAO_E_MINHA', agora: T0 })).toEqual({ bloqueio: 'LIMITE' })
  })

  it('nota com prazo vencido (autorizada em 21/08) NÃO agenda — a SEFAZ já a considera confirmada (§ 6º)', async () => {
    const ch = `4326${Date.now()}`.padEnd(44, '5')
    await prisma.stockNfe.create({ data: { companyId, chave: ch, nsu: '1', status: 'ARQUIVADA', docXml: '<protNFe><infProt><dhRecbto>2026-08-21T19:12:25-03:00</dhRecbto></infProt></protNFe>' } })
    expect(await agendarManifestacao(prisma, { companyId, chave: ch, motivo: 'NAO_E_MINHA', agora: T0 })).toEqual({ bloqueio: 'PRAZO' })
  })
})

describe('a tela diz a hora real da manifestação — e o que já saiu continua na SEFAZ', () => {
  it('agendada (sai às) → enviada (em) → rejeitada (motivo); desarquivar com evento JÁ enviado avisa que ele continua lá', async () => {
    const { manifestacoesPorChave } = await import('../saude')
    const { desarquivarNota } = await import('../../recebimentos/arquivar')
    const ch = `4326${Date.now()}`.padEnd(44, '4')
    const n = await prisma.stockNfe.create({ data: { companyId, chave: ch, nsu: '1', status: 'ARQUIVADA' } })
    await prisma.stockNfeArquivamento.create({ data: { companyId, nfeId: n.id, chave: ch, motivo: 'NAO_E_MINHA', statusAnterior: 'AGUARDANDO_MERCADORIA', ativa: n.id } })
    const ev = await prisma.stockSefazEvent.create({ data: { companyId, chave: ch, tpEvento: '210220', status: 'PENDENTE', tentativas: 0, proximoRetry: new Date('2026-12-10T15:10:00Z') } })
    expect((await manifestacoesPorChave(prisma, companyId, [ch])).get(ch)).toEqual({ estado: 'AGENDADA', tpEvento: '210220', saiEm: '2026-12-10T15:10:00.000Z' })
    await prisma.stockSefazEvent.update({ where: { id: ev.id }, data: { status: 'ENVIADO', cStat: '135' } })
    expect((await manifestacoesPorChave(prisma, companyId, [ch])).get(ch)).toMatchObject({ estado: 'ENVIADA', tpEvento: '210220' })
    const r = await desarquivarNota({ companyId, nfeId: n.id }, prisma)
    expect(r.continuamNaSefaz).toEqual([{ nfeId: n.id, tpEvento: '210220' }])
    await prisma.stockSefazEvent.update({ where: { id: ev.id }, data: { status: 'ERRO', cStat: '650', xMotivo: 'Rejeicao: NFe cancelada' } })
    expect((await manifestacoesPorChave(prisma, companyId, [ch])).get(ch)).toEqual({ estado: 'REJEITADA', tpEvento: '210220', cStat: '650', motivo: 'Rejeicao: NFe cancelada' })
  })
})
