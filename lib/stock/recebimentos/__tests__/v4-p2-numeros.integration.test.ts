// ⭐⭐ RECEBIMENTOS v4 · PARTE 2 — OS NÚMEROS DO SERVIDOR (lei docs/recebimentos-referencia-v4.html, 24/12/2026).
//
// A1 o mês é o do BRASIL · A2 chegou × recebida por dia fecha com a aba ao centavo, dia sem download pela régua do
// robô, dia futuro não existe · A4 as parcelas que valem (XML ou ajustadas) · A5 a caminho = resumo + Ciência aceita +
// sem itens (o resumo sem Ciência aceita segue em ITEM NOVO).
// ⛔ relógio INJETADO e no passado (SUÍTE ESTÁVEL); teardown escopado à empresa do arquivo.
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { prisma } from '@/lib/db'
import { listRecebimentos } from '@/lib/stock/sefaz/recebimentos'
import { estadoDaLinha, gruposDaFila } from '@/lib/stock/recebimentos/fila-da-tela'
import { numerosDosCartoes } from '@/lib/stock/recebimentos/numeros-dos-cartoes'

const CNPJ = '24122026000102'
let companyId = ''
let seq = 0
const chave = () => `43261288728027000147550010000${String(900000 + ++seq).padStart(15, '0')}`.slice(0, 44)

async function recebida(confirmadoEm: string, vNF: number, criadoEm?: string) {
  const c = chave()
  const nfe = await prisma.stockNfe.create({ data: { companyId, chave: c, nsu: String(seq), status: 'CONFIRMADA', temXmlCompleto: true, emitNome: 'FORN', vNF, ...(criadoEm ? { criadoEm: new Date(criadoEm) } : {}) } })
  await prisma.stockReceiptConference.create({ data: { companyId, nfeId: nfe.id, chave: c, status: 'CONFIRMADA', confirmadoEm: new Date(confirmadoEm) } })
  return nfe
}
async function naFila(o: { vNF: number; temXml: boolean; itens: number; evento?: { tp: string; status: string; cStat: string | null }; criadoEm?: string; emissao?: string }) {
  const c = chave()
  const nfe = await prisma.stockNfe.create({ data: { companyId, chave: c, nsu: String(seq), status: 'AGUARDANDO_MERCADORIA', temXmlCompleto: o.temXml, emitNome: 'FORN FILA', emitCnpj: '11222333000181', vNF: o.vNF, dataEmissao: new Date(o.emissao ?? '2026-12-20T15:00:00Z'), ...(o.criadoEm ? { criadoEm: new Date(o.criadoEm) } : {}) } })
  for (let i = 0; i < o.itens; i++) await prisma.stockNfeItem.create({ data: { companyId, nfeId: nfe.id, chave: c, nItem: i + 1, cProd: `P${i}`, xProd: `PRODUTO ${i}`, qCom: 1, uCom: 'UN', vUnCom: 1, vProd: 1 } })
  if (o.evento) await prisma.stockSefazEvent.create({ data: { companyId, chave: c, tpEvento: o.evento.tp, status: o.evento.status, cStat: o.evento.cStat } })
  return nfe
}

beforeAll(async () => {
  await prisma.company.deleteMany({ where: { cnpj: CNPJ } })
  companyId = (await prisma.company.create({ data: { cnpj: CNPJ, name: 'EMPRESA V4 P2' } })).id
})
afterAll(async () => {
  for (const t of ['stockSefazLog', 'stockSefazEvent', 'stockParcelaCombinada', 'stockNfeDup', 'stockNfeItem', 'stockReceiptConference', 'stockEntradaManual', 'stockNfe'] as const) {
    // @ts-expect-error dinâmico
    await prisma[t].deleteMany({ where: { companyId } })
  }
  await prisma.company.deleteMany({ where: { id: companyId } })
})

describe('A1 — o mês das recebidas é o do BRASIL', () => {
  it('recebida em 31/12 às 21:30 (BRT) conta em DEZEMBRO; à 00:10 de 01/01 (BRT) conta em JANEIRO', async () => {
    // ⛔ relógio fixo e no PASSADO (sem-data-fixa-no-futuro): a virada 2025 → 2026
    const dez = await recebida('2026-01-01T00:30:00Z', 10) // 31/12/2025 21:30 BRT
    const jan = await recebida('2026-01-01T03:10:00Z', 20) // 01/01/2026 00:10 BRT
    const agora = new Date('2026-01-05T12:00:00Z')
    const d = await listRecebimentos(companyId, prisma, agora, '2025-12')
    const j = await listRecebimentos(companyId, prisma, agora, '2026-01')
    expect(d.recebidas.map((r) => r.nfeId)).toContain(dez.id)
    expect(d.recebidas.map((r) => r.nfeId)).not.toContain(jan.id)
    expect(j.recebidas.map((r) => r.nfeId)).toContain(jan.id)
    expect(j.recebidas.map((r) => r.nfeId)).not.toContain(dez.id)
  })
})

describe('A2 — CHEGOU × RECEBIDA por dia', () => {
  it('a soma dos dias fecha com as recebidas NF-e do mês ao centavo; dia sem resposta útil = sem download; dia futuro não existe', async () => {
    // novembro/2026: 3 recebidas (uma às 22h BRT do dia 10 = 01h UTC do dia 11) e 2 chegadas
    await recebida('2026-11-05T15:00:00Z', 100.1)
    await recebida('2026-11-11T01:00:00Z', 200.2) // 10/11 22:00 BRT
    await recebida('2026-11-20T15:00:00Z', 0.03)
    await naFila({ vNF: 55.55, temXml: true, itens: 1, criadoEm: '2026-11-10T13:00:00Z' })
    await naFila({ vNF: 44.45, temXml: true, itens: 1, criadoEm: '2026-11-11T02:59:00Z' }) // 10/11 23:59 BRT
    // o robô teve resposta útil só nos dias 10 e 20
    for (const em of ['2026-11-10T12:00:00Z', '2026-11-20T23:00:00Z'])
      await prisma.stockSefazLog.create({ data: { companyId, nsuInicial: '1', nsuFinal: '2', cStat: '138', xMotivo: 'Documento localizado', criadoEm: new Date(em) } })
    // e um 656 no dia 15 — consulta sem resposta útil não conta como download
    await prisma.stockSefazLog.create({ data: { companyId, nsuInicial: '1', nsuFinal: '1', cStat: '656', xMotivo: 'Consumo indevido', criadoEm: new Date('2026-11-15T12:00:00Z') } })

    const r = await listRecebimentos(companyId, prisma, new Date('2026-12-02T12:00:00Z'), '2026-11')
    expect(r.porDia).toHaveLength(30)
    const recebidasNfe = r.recebidas.filter((x) => x.tipo === 'NFE')
    const cent = (n: number) => Math.round(n * 100)
    expect(r.porDia.reduce((t, d) => t + d.recebidas, 0)).toBe(recebidasNfe.length)
    expect(r.porDia.reduce((t, d) => t + cent(d.recebida), 0)).toBe(recebidasNfe.reduce((t, x) => t + cent(x.vNF ?? 0), 0))
    const dia = (d: string) => r.porDia.find((x) => x.dia === d)!
    expect(dia('2026-11-10')).toMatchObject({ recebidas: 1, recebida: 200.2, chegaram: 2, chegou: 100, semDownload: false })
    expect(dia('2026-11-11')).toMatchObject({ recebidas: 0, chegaram: 0 })
    expect(dia('2026-11-15').semDownload).toBe(true)
    expect(dia('2026-11-20').semDownload).toBe(false)

    // o mês corrente para em HOJE (dia do Brasil): 02/12 às 01h UTC ainda é 01/12 em São Paulo
    const dez = await listRecebimentos(companyId, prisma, new Date('2026-12-02T01:00:00Z'), '2026-12')
    expect(dez.porDia.map((d) => d.dia)).toEqual(['2026-12-01'])
    expect(dez.hoje).toBe('2026-12-01')
    // mês no futuro: nenhum dia
    expect((await listRecebimentos(companyId, prisma, new Date('2026-12-02T12:00:00Z'), '2027-02')).porDia).toEqual([])
  })
})

describe('A5 — A CAMINHO: resumo + Ciência aceita + sem itens', () => {
  it('só a nota com as três vira A CAMINHO; o resumo sem Ciência aceita fica em ITEM NOVO; o herói soma as três', async () => {
    const cam = await naFila({ vNF: 300, temXml: false, itens: 0, evento: { tp: '210210', status: 'ENVIADO', cStat: '135' } })
    const cam573 = await naFila({ vNF: 7, temXml: false, itens: 0, evento: { tp: '210210', status: 'ENVIADO', cStat: '573' } })
    const semCiencia = await naFila({ vNF: 11, temXml: false, itens: 0 })
    const cienciaComErro = await naFila({ vNF: 13, temXml: false, itens: 0, evento: { tp: '210210', status: 'ERRO', cStat: '999' } })
    const completa = await naFila({ vNF: 17, temXml: true, itens: 0, evento: { tp: '210210', status: 'ENVIADO', cStat: '135' } })

    const r = await listRecebimentos(companyId, prisma, new Date('2026-12-22T12:00:00Z'), '2026-12')
    const est = (id: string) => estadoDaLinha(r.fila.find((n) => n.id === id)!)
    expect(est(cam.id)).toBe('A_CAMINHO')
    expect(est(cam573.id)).toBe('A_CAMINHO') // a régua do robô: 573 fica ENVIADO (a Ciência já existe na SEFAZ)
    expect(est(semCiencia.id)).toBe('ITEM_NOVO')
    expect(est(cienciaComErro.id)).toBe('ITEM_NOVO')
    expect(est(completa.id)).toBe('ITEM_NOVO') // o XML completo veio: não está mais "a caminho"

    // A6 — o cartão, a aba e o grupo são a MESMA função
    const g = gruposDaFila(r.fila)
    const cartoes = numerosDosCartoes({ fila: r.fila, arquivadas: r.arquivadas, recebidas: r.recebidas })
    expect(cartoes.caminho).toEqual({ valor: g.caminho.v, notas: g.caminho.n })
    expect(cartoes.compras.valor).toBe(Math.round((g.prontas.v + g.novo.v + g.caminho.v) * 100) / 100)
    expect(cartoes.compras.notas).toBe(g.prontas.n + g.novo.n + g.caminho.n)
  })
})

describe('A4 — as parcelas que valem (XML ou ajustadas)', () => {
  it('sem ajuste valem as do XML; com ajuste ativo, as ajustadas', async () => {
    const xml = await naFila({ vNF: 90, temXml: true, itens: 1 })
    await prisma.stockNfeDup.createMany({ data: [
      { companyId, nfeId: xml.id, nDup: '001', vDup: 40, dVenc: new Date('2026-12-28T00:00:00Z') },
      { companyId, nfeId: xml.id, nDup: '002', vDup: 50, dVenc: new Date('2027-01-04T00:00:00Z') },
    ] })
    const aj = await naFila({ vNF: 60, temXml: true, itens: 1 })
    await prisma.stockNfeDup.create({ data: { companyId, nfeId: aj.id, nDup: '001', vDup: 60, dVenc: new Date('2027-01-02T00:00:00Z') } })
    await prisma.stockParcelaCombinada.create({ data: { companyId, origemDoc: 'NFE', refId: aj.id, numero: 'R01', valor: 60, dVenc: new Date('2026-12-21T00:00:00Z'), origem: 'RENEGOCIADO', ativo: true } })

    const r = await listRecebimentos(companyId, prisma, new Date('2026-12-22T12:00:00Z'), '2026-12')
    expect(r.fila.find((n) => n.id === xml.id)!.parcelas).toEqual([{ dVenc: '2026-12-28', valor: 40 }, { dVenc: '2027-01-04', valor: 50 }])
    expect(r.fila.find((n) => n.id === aj.id)!.parcelas).toEqual([{ dVenc: '2026-12-21', valor: 60 }])
  })
})
