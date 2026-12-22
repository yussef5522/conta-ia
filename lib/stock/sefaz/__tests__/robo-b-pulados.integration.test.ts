// ⭐⭐ SPRINT "O ROBÔ QUE NÃO PARA CALADO" (22/12/2026) — PARTE B (os pulados voltam um a um) + PARTE C (evento
// recebido não vai mais pro lixo). NT 2014.002 v1.40: consNSU = 1 documento por consulta, 137 = NSU não gerado
// (desconsiderar) · consChNFe + consNSU somam no limite de 20/h (656 "ultrapassou o limite de 20 consultas").
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { prisma } from '@/lib/db'
import { buscarPulados, registrarPulados, ORCAMENTO_PONTUAL_POR_HORA } from '../pulados'
import { buildDistDFeConsNSUEnvelope, buildDistDFeEnvelope } from '../envelope'
import { tratarDocSefaz } from '../tratar-doc'
import { downloadSefaz } from '../download'
import { buscarNfePorChave } from '../buscar-por-chave'
import { SefazHttpError } from '../client'
import type { SefazDoc, SefazResponse } from '../parse-response'

const CNPJ = '88123456000990'
let companyId = ''
const AGORA = new Date('2026-12-22T09:00:05Z')
const CORTE = new Date('2026-08-20T03:00:00Z')
const pad = (n: number) => String(n).padStart(15, '0')
const chaveDe = (n: number) => `4326${String(n).padStart(40, '0')}`
const resumo = (nsu: number): SefazDoc => ({ nsu: pad(nsu), schema: 'resNFe_v1.01.xsd', tipo: 'resumo', chave: chaveDe(nsu), emitCnpj: '11222333000181', emitNome: 'F', vNF: 10, dataEmissao: '2026-12-17T09:00:00-03:00', cSitNFe: '1', xml: '<resNFe/>' })
const resEvento = (nsu: number, chave: string, tp = '110111') => `<resEvento xmlns="http://www.portalfiscal.inf.br/nfe" versao="1.01"><cOrgao>43</cOrgao><CNPJ>11222333000181</CNPJ><chNFe>${chave}</chNFe><dhEvento>2026-12-17T10:00:00-03:00</dhEvento><tpEvento>${tp}</tpEvento><nSeqEvento>1</nSeqEvento><xEvento>Cancelamento</xEvento><dhRecbto>2026-12-17T10:00:01-03:00</dhRecbto><nProt>143000000000001</nProt></resEvento>`
const procEvento = (chave: string, tp = '110111') => `<procEventoNFe xmlns="http://www.portalfiscal.inf.br/nfe" versao="1.00"><evento versao="1.00"><infEvento Id="ID${tp}${chave}01"><cOrgao>43</cOrgao><tpAmb>1</tpAmb><CNPJ>11222333000181</CNPJ><chNFe>${chave}</chNFe><dhEvento>2026-12-17T10:00:00-03:00</dhEvento><tpEvento>${tp}</tpEvento><nSeqEvento>1</nSeqEvento><verEvento>1.00</verEvento><detEvento versao="1.00"><descEvento>Cancelamento</descEvento></detEvento></infEvento></evento><retEvento versao="1.00"><infEvento><cStat>135</cStat></infEvento></retEvento></procEventoNFe>`
const evento = (nsu: number, xml: string, schema = 'resEvento_v1.01.xsd'): SefazDoc => ({ nsu: pad(nsu), schema, tipo: 'evento', xml })
const r138 = (doc: SefazDoc): SefazResponse => ({ cStat: '138', xMotivo: 'Documento localizado', ultNSU: doc.nsu, maxNSU: pad(16882), docs: [doc] })
const r137: SefazResponse = { cStat: '137', xMotivo: 'Nenhum documento localizado', ultNSU: pad(16882), maxNSU: pad(16882), docs: [] }
const semPausa = async () => {}
const pulados = () => prisma.stockSefazNsuPulado.findMany({ where: { companyId }, orderBy: { nsu: 'asc' } })

beforeEach(async () => {
  await prisma.company.deleteMany({ where: { cnpj: CNPJ } })
  companyId = (await prisma.company.create({ data: { cnpj: CNPJ, name: 'ROBO-B', state: 'RS' } })).id
  await prisma.stockSefazState.create({ data: { companyId, dataCorte: CORTE, ultNSU: pad(16882), maxNSU: pad(16882), blockedUntil: new Date('2026-12-22T08:01:06Z') } })
})
afterEach(async () => {
  for (const t of ['stockSefazLog', 'stockSefazState', 'stockSefazNsuPulado', 'stockSefazEventoRecebido', 'stockSefazEvent', 'stockNfeArquivamento', 'stockNfeItem', 'stockNfe'] as const) {
    // @ts-expect-error dinâmico
    await prisma[t].deleteMany({ where: { companyId } })
  }
  await prisma.company.deleteMany({ where: { id: companyId } })
})

describe('B1 — o envelope do consNSU (distDFeInt_v1.01.xsd: consNSU/NSU, TNSU = 15 dígitos)', () => {
  it('um NSU, 15 dígitos, versão 1.01, sem distNSU; o distNSU segue byte a byte como antes (1.35)', () => {
    const x = buildDistDFeConsNSUEnvelope({ cnpj: '29.756.732/0001-98', cUFAutor: '43', nsu: '16805' })
    expect(x).toContain('<consNSU><NSU>000000000016805</NSU></consNSU>')
    expect(x).toContain('<distDFeInt versao="1.01" xmlns="http://www.portalfiscal.inf.br/nfe">')
    expect(x).toContain('<CNPJ>29756732000198</CNPJ>')
    expect(x).not.toContain('distNSU')
    expect(buildDistDFeEnvelope({ cnpj: '29756732000198', cUFAutor: '43', ultNSU: '16882' })).toBe(
      '<?xml version="1.0" encoding="UTF-8"?><soap12:Envelope xmlns:soap12="http://www.w3.org/2003/05/soap-envelope"><soap12:Body><nfeDistDFeInteresse xmlns="http://www.portalfiscal.inf.br/nfe/wsdl/NFeDistribuicaoDFe"><nfeDadosMsg><distDFeInt versao="1.35" xmlns="http://www.portalfiscal.inf.br/nfe"><tpAmb>1</tpAmb><cUFAutor>43</cUFAutor><CNPJ>29756732000198</CNPJ><distNSU><ultNSU>000000000016882</ultNSU></distNSU></distDFeInt></nfeDadosMsg></nfeDistDFeInteresse></soap12:Body></soap12:Envelope>',
    )
  })
})

describe('B2 — o buscador, uma resposta por caso', () => {
  it('138 resumo → RECUPERADO/resumo · 138 evento → RECUPERADO/evento · 137 → NAO_EXISTE · timeout → para, conta tentativa; mais antigos primeiro, 2 s entre uma e outra', async () => {
    await registrarPulados(prisma, companyId, [16805, 16806, 16807, 16808, 16809], 'CARGA_MANUAL')
    const pedidos: string[] = []
    const pausas: number[] = []
    const r = await buscarPulados({
      companyId, agora: AGORA, dormir: async (ms) => { pausas.push(ms) },
      consultar: async (nsu) => {
        pedidos.push(nsu)
        if (nsu === pad(16805)) return r138(resumo(16805))
        if (nsu === pad(16806)) return r138(evento(16806, resEvento(16806, chaveDe(16805))))
        if (nsu === pad(16807)) return r137
        throw new SefazHttpError('Timeout (30000ms) falando com a SEFAZ.', undefined, 'TIMEOUT')
      },
    })
    expect(pedidos).toEqual([pad(16805), pad(16806), pad(16807), pad(16808)]) // parou no erro: 16809 fica pra próxima
    expect(pausas).toEqual([2000, 2000, 2000])
    expect(r).toMatchObject({ buscados: 4, recuperados: 2, naoExiste: 1, falhas: 1, parouPor: 'ERRO', porTipo: { resumo: 1, evento: 1 } })
    expect((await pulados()).map((p) => `${p.nsu.slice(-5)} ${p.estado} ${p.tipoDoc ?? '-'} ${p.tentativas}`)).toEqual([
      '16805 RECUPERADO resumo 0', '16806 RECUPERADO evento 0', '16807 NAO_EXISTE - 0', '16808 A_BUSCAR - 1', '16809 A_BUSCAR - 0',
    ])
    expect(await prisma.stockNfe.count({ where: { companyId } })).toBe(1)
    expect(await prisma.stockSefazEventoRecebido.count({ where: { companyId } })).toBe(1)
    const logs = await prisma.stockSefazLog.findMany({ where: { companyId, cStat: { notIn: ['LOTE_OK', 'LOTE_656', 'LOTE_ERRO'] } }, orderBy: [{ nsuInicial: 'asc' }] })
    expect((await prisma.stockSefazLog.findMany({ where: { companyId, cStat: { startsWith: 'LOTE_' } } })).map((m) => `${m.cStat}/${m.nDocs}`)).toEqual(['LOTE_ERRO/15']) // a marca do lote (proteção b)
    expect(logs.map((l) => l.cStat)).toEqual(['138', '138', '137', 'TIMEOUT'])
    expect(logs.every((l) => l.xMotivo?.startsWith('consNSU '))).toBe(true)
  })

  it('656 → para na hora, bloqueia 61 min, não tenta o próximo e não mexe no pulado', async () => {
    await registrarPulados(prisma, companyId, [16805, 16806], 'CARGA_MANUAL')
    let n = 0
    const r = await buscarPulados({ companyId, agora: AGORA, dormir: semPausa, consultar: async () => { n++; return { cStat: '656', xMotivo: 'Rejeicao: Consumo Indevido', ultNSU: '', maxNSU: '', docs: [] } } })
    expect(n).toBe(1)
    expect(r.parouPor).toBe('656')
    expect((await prisma.stockSefazState.findUniqueOrThrow({ where: { companyId } })).blockedUntil).toEqual(new Date(AGORA.getTime() + 61 * 60_000))
    expect((await pulados()).map((p) => `${p.estado}/${p.tentativas}`)).toEqual(['A_BUSCAR/0', 'A_BUSCAR/0'])
  })

  it('com bloqueio em vigor (a "hora do meio") não consulta nada', async () => {
    await registrarPulados(prisma, companyId, [16805], 'CARGA_MANUAL')
    let n = 0
    const r = await buscarPulados({ companyId, agora: new Date('2026-12-22T08:00:05Z'), dormir: semPausa, consultar: async () => { n++; return r137 } })
    expect(n).toBe(0)
    expect(r.parouPor).toBe('BLOQUEIO')
  })

  it('5 falhas no mesmo NSU → FALHOU (sai da fila, entra no alarme); 138 ilegível → FALHOU na hora', async () => {
    await registrarPulados(prisma, companyId, [16805, 16806], 'CARGA_MANUAL')
    for (let i = 0; i < 5; i++) {
      await prisma.stockSefazLog.deleteMany({ where: { companyId } }) // isola o orçamento: cada volta = uma hora
      await buscarPulados({ companyId, agora: AGORA, dormir: semPausa, consultar: async () => ({ cStat: '108', xMotivo: 'Servico Paralisado Momentaneamente', ultNSU: '', maxNSU: '', docs: [] }) })
    }
    const p = await pulados()
    expect(`${p[0].estado}/${p[0].tentativas}`).toBe('FALHOU/5')
    await prisma.stockSefazLog.deleteMany({ where: { companyId } })
    await buscarPulados({ companyId, agora: AGORA, dormir: semPausa, consultar: async () => r138({ nsu: pad(16806), schema: 'x', tipo: 'desconhecido', xml: '' }) })
    expect((await pulados())[1].estado).toBe('FALHOU')
  })
})

describe('B2 — o ORÇAMENTO: 15 pontuais por hora corrida, consulta por chave CONTA junto', () => {
  it('com 1 consChNFe há 10 min, saem 14; a 16ª da hora não sai; o que tem mais de 1 h não conta', async () => {
    await registrarPulados(prisma, companyId, Array.from({ length: 20 }, (_, i) => 16805 + i), 'CARGA_MANUAL')
    await prisma.stockSefazLog.create({ data: { companyId, nsuInicial: '0', nsuFinal: '0', cStat: '138', xMotivo: 'consChNFe 12345678: Documento localizado', criadoEm: new Date(AGORA.getTime() - 10 * 60_000) } })
    await prisma.stockSefazLog.create({ data: { companyId, nsuInicial: '0', nsuFinal: '0', cStat: '138', xMotivo: 'consChNFe 87654321: Documento localizado', criadoEm: new Date(AGORA.getTime() - 61 * 60_000) } })
    let n = 0
    const consultar = async () => { n++; return r137 }
    const r1 = await buscarPulados({ companyId, agora: AGORA, dormir: semPausa, consultar })
    expect(n).toBe(ORCAMENTO_PONTUAL_POR_HORA - 1)
    expect(r1.buscados).toBe(14)
    const r2 = await buscarPulados({ companyId, agora: new Date(AGORA.getTime() + 60_000), dormir: semPausa, consultar })
    expect(n).toBe(14) // a 16ª da hora não sai
    expect(r2.parouPor).toBe('ORCAMENTO')
  })

  it('B4 — o botão "buscar pela chave" respeita o MESMO orçamento: com 15 pontuais na hora, recusa sem tocar a rede', async () => {
    for (let i = 0; i < 15; i++) await prisma.stockSefazLog.create({ data: { companyId, nsuInicial: pad(16805 + i), nsuFinal: '', cStat: '137', xMotivo: `consNSU ${pad(16805 + i)}: Nenhum documento localizado`, criadoEm: new Date(AGORA.getTime() - 5 * 60_000) } })
    await prisma.stockSefazState.update({ where: { companyId }, data: { blockedUntil: null } })
    const r = await buscarNfePorChave({ companyId, chave: chaveDe(99999), now: AGORA })
    expect(r.ok).toBe(false)
    expect(r.motivo).toMatch(/limite de 15 consultas/i)
    expect(await prisma.stockSefazLog.count({ where: { companyId } })).toBe(15) // nada saiu
  })
})

describe('B3 — gravar 2× o mesmo documento não duplica nota, evento nem Ciência', () => {
  it('mesma nota (mesma chave) 2× → 1 nota; o MESMO evento como resumo, completo e resumo de novo → 1 linha, completa', async () => {
    await tratarDocSefaz(prisma, companyId, resumo(16805), CORTE)
    await tratarDocSefaz(prisma, companyId, { ...resumo(16805), nsu: pad(16890) }, CORTE)
    expect(await prisma.stockNfe.count({ where: { companyId } })).toBe(1)
    const ch = chaveDe(16805)
    await tratarDocSefaz(prisma, companyId, evento(16806, resEvento(16806, ch)), CORTE)
    await tratarDocSefaz(prisma, companyId, evento(16807, procEvento(ch), 'procEventoNFe_v1.00.xsd'), CORTE)
    await tratarDocSefaz(prisma, companyId, evento(16806, resEvento(16806, ch)), CORTE)
    const ev = await prisma.stockSefazEventoRecebido.findMany({ where: { companyId } })
    expect(ev).toHaveLength(1)
    expect(ev[0]).toMatchObject({ completo: true, nsu: pad(16807), tpEvento: '110111', nSeqEvento: 1 })
    expect(await prisma.stockSefazEvent.count({ where: { companyId } })).toBe(0) // nenhuma Ciência nasce de gravar documento
  })
})

describe('C — evento recebido é GUARDADO (e só guardado)', () => {
  // ⭐ EMENDA A4 (22/12, conserto único — decisão 4 do dono): o cancelamento guardado TIRA da fila a nota que está nela
  // (pela porta única do arquivo); o conteúdo da nota (XML, situação) não muda.
  it('o download guarda o cancelamento (chave, tipo, sequência, data, NSU, conteúdo); a nota da fila vai pra "arquivadas" (A4) e nada mais muda nela', async () => {
    await tratarDocSefaz(prisma, companyId, resumo(16805), CORTE)
    const antes = await prisma.stockNfe.findFirstOrThrow({ where: { companyId } })
    await prisma.stockSefazState.update({ where: { companyId }, data: { blockedUntil: null } })
    await downloadSefaz({ companyId, now: AGORA, pager: async () => ({ cStat: '138', xMotivo: 'ok', ultNSU: pad(16883), maxNSU: pad(16883), docs: [evento(16883, resEvento(16883, chaveDe(16805)))] }) })
    const ev = await prisma.stockSefazEventoRecebido.findFirstOrThrow({ where: { companyId } })
    expect(ev).toMatchObject({ chave: chaveDe(16805), tpEvento: '110111', nSeqEvento: 1, nsu: pad(16883), completo: false })
    expect(ev.dhEvento?.toISOString()).toBe('2026-12-17T13:00:00.000Z')
    expect(ev.xml).toContain('<xEvento>Cancelamento</xEvento>')
    const depois = await prisma.stockNfe.findFirstOrThrow({ where: { companyId } })
    expect(antes.status).toBe('AGUARDANDO_MERCADORIA')
    expect([depois.status, depois.cSitNFe, depois.docXml]).toEqual(['ARQUIVADA', antes.cSitNFe, antes.docXml])
    expect((await prisma.stockNfeArquivamento.findFirstOrThrow({ where: { companyId } })).motivo).toBe('CANCELADA_PELO_FORNECEDOR')
    expect(await prisma.stockSefazNsuPulado.count({ where: { companyId } })).toBe(0)
  })
})
