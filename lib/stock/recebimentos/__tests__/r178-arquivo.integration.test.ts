// ⭐⭐⭐ R178 ②③④ + R187 ② (lei docs/recebimentos-referencia-v3.html) — o arquivo de verdade,
// o par que pergunta, a guarda 409 e a manifestação com carência. Fixtures com os VALORES medidos
// em prod no PASSO 0-B (13/12/2026); CNPJ/chave sintéticos.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { prisma } from '@/lib/db'
import { arquivarPar, arquivarDevolucaoDeCompraRecebida, desarquivarNota } from '../arquivar'
import { marcarNaoEPar, desfazerNaoEPar } from '../nao-e-par'
import { migrarEscondidas } from '../migrar-escondidas'
import { exigirNotaNaFila } from '../guarda-status'
import { recusarNota, reabrirNota } from '../../recusa-nota'
import { confirmarConferencia } from '../../confirmar-conferencia'
import { listRecebimentos } from '../../sefaz/recebimentos'
import { processarManifestacoes, CARENCIA_MS, TETO_TENTATIVAS, type Enviador } from '../../sefaz/manifestacao'
import { setDataCorte } from '../../sefaz/corte'

const CNPJ = '88123456000171'
let companyId = ''
let seq = 0
const chave = () => `4326${String(Date.now()).slice(-9)}${String(++seq).padStart(6, '0')}`.padEnd(44, '7').slice(0, 44)

async function nota(p: { forn: string; vNF: number; tpNF: '0' | '1'; cfop: string; refs?: string[]; status?: string; ch?: string }) {
  const ch = p.ch ?? chave()
  const docXml = `<nfeProc><NFe><infNFe>${(p.refs ?? []).map((r) => `<NFref><refNFe>${r}</refNFe></NFref>`).join('')}</infNFe></NFe></nfeProc>`
  const n = await prisma.stockNfe.create({
    data: {
      companyId, chave: ch, nsu: `${Date.now()}${seq}`.slice(-15), emitCnpj: p.forn.padEnd(14, '0'), emitNome: p.forn, vNF: p.vNF,
      tpNF: p.tpNF, status: p.status ?? 'AGUARDANDO_MERCADORIA', temXmlCompleto: true, docXml, dataEmissao: new Date('2026-12-04T12:00:00Z'),
    },
  })
  await prisma.stockNfeItem.create({ data: { companyId, nfeId: n.id, chave: ch, nItem: 1, xProd: 'ITEM', cfop: p.cfop, qCom: 1, vProd: p.vNF } })
  return n
}

const foto = async () => ({
  status: (await prisma.stockNfe.findMany({ where: { companyId }, orderBy: { chave: 'asc' }, select: { status: true } })).map((x) => x.status),
  arq: await prisma.stockNfeArquivamento.count({ where: { companyId } }),
  ev: await prisma.stockSefazEvent.count({ where: { companyId } }),
  mov: await prisma.stockMovement.count({ where: { companyId } }),
  conf: await prisma.stockReceiptConference.count({ where: { companyId } }),
})

beforeEach(async () => {
  await prisma.company.deleteMany({ where: { cnpj: CNPJ } })
  companyId = (await prisma.company.create({ data: { cnpj: CNPJ, name: 'R178 ARQUIVO' } })).id
})

afterEach(async () => {
  for (const t of ['stockNfeNaoEPar', 'stockNfeArquivamento', 'stockSefazEvent', 'stockNfeRecusa', 'stockSefazState', 'stockNfeItem', 'stockNfe'] as const) {
    // @ts-expect-error dinâmico
    await prisma[t].deleteMany({ where: { companyId } })
  }
  await prisma.company.deleteMany({ where: { id: companyId } })
})

describe('R187 ② — o par: arquivar é clique humano, valor igual nunca é prova', () => {
  it('SPAL 23,79 — par PROVADO (refNFe): "arquivar o par" tira as DUAS da fila, sem evento SEFAZ; desarquivar devolve as DUAS em 1 clique', async () => {
    const venda = await nota({ forn: 'SPAL', vNF: 23.79, tpNF: '1', cfop: '5949' })
    const dev = await nota({ forn: 'SPAL', vNF: 23.79, tpNF: '0', cfop: '1949', refs: [venda.chave] })
    const fila = (await listRecebimentos(companyId, prisma)).fila
    const linha = fila.find((f) => f.id === dev.id)!
    expect(linha.natureza).toMatchObject({ trilho: 'NAO_E_COMPRA', gesto: 'ARQUIVAR_PAR', par: { prova: 'PROVADO', outraChave: venda.chave } })

    const r = await arquivarPar({ companyId, nfeId: dev.id, parNfeId: venda.id }, prisma)
    expect(r).toEqual({ arquivadas: [dev.id, venda.id], prova: 'PROVADO' })
    const depois = await listRecebimentos(companyId, prisma)
    expect(depois.fila).toHaveLength(0)
    expect(depois.arquivadas.map((a) => a.motivo)).toEqual(['PAR_DEVOLUCAO', 'PAR_DEVOLUCAO'])
    expect(await prisma.stockSefazEvent.count({ where: { companyId } })).toBe(0)

    expect(await desarquivarNota({ companyId, nfeId: venda.id }, prisma)).toEqual({ voltaram: [venda.id, dev.id], continuamNaSefaz: [] })
    expect((await listRecebimentos(companyId, prisma)).fila).toHaveLength(2)
    expect(await prisma.stockNfeArquivamento.count({ where: { companyId, ativa: { not: null } } })).toBe(0)
  })

  it('Frigorífico 1.228,69 — par PROVÁVEL NÃO arquiva sozinho: sem a confirmação humana é 422 e nada muda; com ela, arquiva', async () => {
    const venda = await nota({ forn: 'FRIGSILVA', vNF: 1228.69, tpNF: '1', cfop: '5401' })
    const dev = await nota({ forn: 'FRIGSILVA', vNF: 1228.69, tpNF: '0', cfop: '1410' })
    const antes = await foto()
    await expect(arquivarPar({ companyId, nfeId: dev.id, parNfeId: venda.id }, prisma)).rejects.toMatchObject({ http: 422 })
    expect(await foto()).toEqual(antes)
    const r = await arquivarPar({ companyId, nfeId: dev.id, parNfeId: venda.id, confirmoQueEPar: true }, prisma)
    expect(r.prova).toBe('PROVAVEL')
    expect(await prisma.stockNfeArquivamento.findMany({ where: { companyId }, select: { parProva: true } })).toEqual([{ parProva: 'PROVAVEL' }, { parProva: 'PROVAVEL' }])
  })

  it('Oderich 6.296,01 — compra original JÁ RECEBIDA: "arquivar o par" segue 409; ⭐ R191 ④ o ⋯ "arquivar" tira SÓ a devolução (compra intocada, nada na SEFAZ) e desarquivar devolve em 1 clique', async () => {
    const orig = await nota({ forn: 'ODERICH', vNF: 6296.01, tpNF: '1', cfop: '5102', status: 'CONFIRMADA' })
    const dev = await nota({ forn: 'ODERICH', vNF: 6296.01, tpNF: '0', cfop: '1202', refs: [orig.chave] })
    const linha = (await listRecebimentos(companyId, prisma)).fila.find((f) => f.id === dev.id)!
    expect(linha.natureza).toMatchObject({ trilho: 'NAO_E_COMPRA', gesto: 'PROPOR_ESTORNO', par: { prova: 'PROVADO', outraStatus: 'CONFIRMADA' } })
    const antes = await foto()
    await expect(arquivarPar({ companyId, nfeId: dev.id, parNfeId: orig.id }, prisma)).rejects.toMatchObject({ http: 409 })
    expect(await foto()).toEqual(antes)
    // o gesto do ⋯: só a devolução sai; a compra fica como está; nenhum evento SEFAZ
    expect(await arquivarDevolucaoDeCompraRecebida({ companyId, nfeId: dev.id, userId: 'u-dono' }, prisma)).toEqual({ arquivadas: [dev.id] })
    expect((await prisma.stockNfe.findUniqueOrThrow({ where: { id: orig.id } })).status).toBe('CONFIRMADA')
    expect((await prisma.stockNfe.findUniqueOrThrow({ where: { id: dev.id } })).status).toBe('ARQUIVADA')
    expect(await prisma.stockNfeArquivamento.findFirst({ where: { companyId, ativa: dev.id } })).toMatchObject({ motivo: 'PAR_DEVOLUCAO', parNfeId: orig.id, arquivadaPorId: 'u-dono' })
    expect(await prisma.stockSefazEvent.count({ where: { companyId } })).toBe(antes.ev)
    expect((await listRecebimentos(companyId, prisma)).fila.some((f) => f.id === dev.id)).toBe(false)
    expect((await desarquivarNota({ companyId, nfeId: dev.id }, prisma)).voltaram).toEqual([dev.id])
    expect((await listRecebimentos(companyId, prisma)).fila.some((f) => f.id === dev.id)).toBe(true)
    expect((await prisma.stockNfe.findUniqueOrThrow({ where: { id: orig.id } })).status).toBe('CONFIRMADA')
  })

  it('o gesto da Oderich NÃO serve pra devolução cuja venda está na fila nem pra compra comum (422, nada muda)', async () => {
    const v = await nota({ forn: 'FRIGO3', vNF: 77.7, tpNF: '1', cfop: '5401' })
    const d = await nota({ forn: 'FRIGO3', vNF: 77.7, tpNF: '0', cfop: '1410' })
    const antes = await foto()
    await expect(arquivarDevolucaoDeCompraRecebida({ companyId, nfeId: d.id }, prisma)).rejects.toMatchObject({ http: 422 })
    await expect(arquivarDevolucaoDeCompraRecebida({ companyId, nfeId: v.id }, prisma)).rejects.toMatchObject({ http: 422 })
    expect(await foto()).toEqual(antes)
  })

  it('⭐ R191 ③ — "não é par" FICA GRAVADO: recarregar não traz a pergunta de volta; a venda volta pro trilho de compra, a devolução fica "devolução"; arquivar como par vira 422; desfazer devolve o par', async () => {
    const venda = await nota({ forn: 'FRIGO2', vNF: 1228.69, tpNF: '1', cfop: '5401' })
    const dev = await nota({ forn: 'FRIGO2', vNF: 1228.69, tpNF: '0', cfop: '1410' })
    const nat = async () => new Map((await listRecebimentos(companyId, prisma)).fila.map((f) => [f.id, f.natureza]))
    expect((await nat()).get(venda.id)).toMatchObject({ trilho: 'NAO_E_COMPRA', par: { prova: 'PROVAVEL' } })
    await marcarNaoEPar({ companyId, nfeId: venda.id, outraNfeId: dev.id, userId: 'u-dono' }, prisma)
    await marcarNaoEPar({ companyId, nfeId: dev.id, outraNfeId: venda.id }, prisma) // idempotente (o ⋯ das DUAS linhas)
    expect(await prisma.stockNfeNaoEPar.count({ where: { companyId, ativa: { not: null } } })).toBe(1)
    const depois = await nat() // o "recarregar": a tela pede a fila de novo
    expect(depois.get(venda.id)).toMatchObject({ trilho: 'COMPRA', par: null, parNegado: { outraId: dev.id } })
    expect(depois.get(dev.id)).toMatchObject({ trilho: 'NAO_E_COMPRA', par: null, parNegado: { outraId: venda.id } })
    await expect(arquivarPar({ companyId, nfeId: dev.id, parNfeId: venda.id, confirmoQueEPar: true }, prisma)).rejects.toMatchObject({ http: 422 })
    await desfazerNaoEPar({ companyId, nfeId: dev.id, outraNfeId: venda.id }, prisma)
    expect((await nat()).get(venda.id)).toMatchObject({ trilho: 'NAO_E_COMPRA', par: { prova: 'PROVAVEL' }, parNegado: null })
    await expect(desfazerNaoEPar({ companyId, nfeId: dev.id, outraNfeId: venda.id }, prisma)).rejects.toMatchObject({ http: 409 })
  })

  it('duas compras iguais (Divine 248,32 ×2) não são par: arquivar como par é 422', async () => {
    const a = await nota({ forn: 'DIVINE', vNF: 248.32, tpNF: '1', cfop: '5102' })
    const b = await nota({ forn: 'DIVINE', vNF: 248.32, tpNF: '1', cfop: '5102' })
    await expect(arquivarPar({ companyId, nfeId: a.id, parNfeId: b.id, confirmoQueEPar: true }, prisma)).rejects.toMatchObject({ http: 422 })
  })
})

describe('R178 ④ — a guarda de status: nota fora da fila = 409 e NADA muda', () => {
  it('confirmar nota ARQUIVADA é 409 e não grava conferência, movimento nem status', async () => {
    const n = await nota({ forn: 'X', vNF: 10, tpNF: '1', cfop: '5102', status: 'ARQUIVADA' })
    const antes = await foto()
    await expect(confirmarConferencia({ companyId, nfeId: n.id, userId: 'u', fornecedor: { cnpj: 'X'.padEnd(14, '0'), nome: 'X' }, itens: [] } as never))
      .rejects.toMatchObject({ http: 409, message: expect.stringMatching(/arquivada/) })
    expect(await foto()).toEqual(antes)
  })

  it('CONFIRMADA e HISTORICA também são 409 na porta; nota que não existe é 404', async () => {
    const c = await nota({ forn: 'X', vNF: 10, tpNF: '1', cfop: '5102', status: 'CONFIRMADA' })
    const h = await nota({ forn: 'X', vNF: 11, tpNF: '1', cfop: '5102', status: 'HISTORICA' })
    await expect(exigirNotaNaFila(prisma, companyId, c.id)).rejects.toMatchObject({ http: 409 })
    await expect(exigirNotaNaFila(prisma, companyId, h.id)).rejects.toMatchObject({ http: 409 })
    await expect(exigirNotaNaFila(prisma, companyId, 'nao-existe')).rejects.toMatchObject({ http: 404 })
  })

  it('a troca é condicional: arquivar uma nota que virou CONFIRMADA no meio do caminho é 409 e nada é gravado', async () => {
    const venda = await nota({ forn: 'SPAL', vNF: 5, tpNF: '1', cfop: '5949' })
    const dev = await nota({ forn: 'SPAL', vNF: 5, tpNF: '0', cfop: '1949', refs: [venda.chave] })
    await prisma.stockNfe.update({ where: { id: venda.id }, data: { status: 'CONFIRMADA' } })
    await expect(arquivarPar({ companyId, nfeId: dev.id, parNfeId: venda.id }, prisma)).rejects.toMatchObject({ http: 409 })
    expect(await prisma.stockNfeArquivamento.count({ where: { companyId } })).toBe(0)
  })

  it('mudar a data de corte nunca devolve nota RECEBIDA ou ARQUIVADA pra fila (o defeito que existia antes de 13/12)', async () => {
    await prisma.stockSefazState.create({ data: { companyId, dataCorte: new Date('2026-12-31T00:00:00Z') } })
    const c = await nota({ forn: 'X', vNF: 1, tpNF: '1', cfop: '5102', status: 'CONFIRMADA' })
    const a = await nota({ forn: 'X', vNF: 2, tpNF: '1', cfop: '5102', status: 'ARQUIVADA' })
    const f = await nota({ forn: 'X', vNF: 3, tpNF: '1', cfop: '5102', status: 'HISTORICA' })
    await setDataCorte(companyId, new Date('2026-01-01T00:00:00Z'), prisma)
    const st = async (id: string) => (await prisma.stockNfe.findUniqueOrThrow({ where: { id } })).status
    expect([await st(c.id), await st(a.id), await st(f.id)]).toEqual(['CONFIRMADA', 'ARQUIVADA', 'AGUARDANDO_MERCADORIA'])
  })
})

describe('R178 ③ — a manifestação da recusa NOVA: carência, desfazer, fila com teto', () => {
  const T0 = new Date('2026-12-10T15:00:00Z')
  const enviadas: Array<{ tpEvento: string; justificativa?: string }> = []
  const ok: Enviador = async (x) => {
    enviadas.push({ tpEvento: x.tpEvento, justificativa: x.justificativa })
    await prisma.stockSefazEvent.update({ where: { id: x.registroId }, data: { status: 'ENVIADO', cStat: '135', tentativas: { increment: 1 } } })
    return { ok: true, cStat: '135' }
  }
  beforeEach(() => { enviadas.length = 0 })

  it('NÃO É MINHA → 210220 só sai DEPOIS da carência; RECUSADA NA ENTREGA → 210240 com justificativa', async () => {
    const a = await nota({ forn: 'TVG', vNF: 15000, tpNF: '1', cfop: '5102' })
    const b = await nota({ forn: 'COOP', vNF: 3004.72, tpNF: '1', cfop: '5102' })
    await recusarNota({ companyId, nfeId: a.id, motivo: 'NAO_E_MINHA', agora: T0 }, prisma)
    await recusarNota({ companyId, nfeId: b.id, motivo: 'RECUSADA_NA_ENTREGA', agora: T0 }, prisma)
    expect(await processarManifestacoes({ agora: new Date(T0.getTime() + CARENCIA_MS - 1), enviar: ok, companyId, db: prisma })).toMatchObject({ enviadas: 0 })
    expect(enviadas).toEqual([])
    expect(await processarManifestacoes({ agora: new Date(T0.getTime() + CARENCIA_MS), enviar: ok, companyId, db: prisma })).toMatchObject({ enviadas: 2 })
    expect(enviadas).toEqual([
      { tpEvento: '210220', justificativa: undefined },
      { tpEvento: '210240', justificativa: 'Mercadoria recusada pelo destinatario no recebimento' },
    ])
  })

  it('"desfazer" na carência (reabrir) cancela o agendado e NADA sai pra SEFAZ', async () => {
    const a = await nota({ forn: 'TVG', vNF: 9049.51, tpNF: '1', cfop: '5102' })
    await recusarNota({ companyId, nfeId: a.id, motivo: 'NAO_E_MINHA', agora: T0 }, prisma)
    await reabrirNota(companyId, a.id, 'era minha', undefined, prisma)
    expect((await prisma.stockNfe.findUniqueOrThrow({ where: { id: a.id } })).status).toBe('AGUARDANDO_MERCADORIA')
    // o desfazer cancela NA HORA (não depende do processador passar depois)
    expect(await prisma.stockSefazEvent.findMany({ where: { companyId }, select: { status: true } })).toEqual([{ status: 'CANCELADO' }])
    await processarManifestacoes({ agora: new Date(T0.getTime() + 2 * CARENCIA_MS), enviar: ok, companyId, db: prisma })
    expect(enviadas).toEqual([])
    expect(await prisma.stockSefazEvent.findMany({ where: { companyId }, select: { status: true } })).toEqual([{ status: 'CANCELADO' }])
  })

  it('o processador RE-CONFERE no envio: nota que saiu do arquivo por fora (sem cancelar) não manifesta', async () => {
    const a = await nota({ forn: 'TVG', vNF: 2, tpNF: '1', cfop: '5102' })
    await recusarNota({ companyId, nfeId: a.id, motivo: 'NAO_E_MINHA', agora: T0 }, prisma)
    // o estado torto: alguém devolveu a nota à fila sem passar pela porta (o agendado ficou PENDENTE)
    await prisma.stockNfe.update({ where: { id: a.id }, data: { status: 'AGUARDANDO_MERCADORIA' } })
    await prisma.stockNfeArquivamento.updateMany({ where: { companyId }, data: { ativa: null, desfeitaEm: T0 } })
    expect(await processarManifestacoes({ agora: new Date(T0.getTime() + CARENCIA_MS), enviar: ok, companyId, db: prisma })).toMatchObject({ enviadas: 0, canceladas: 1 })
    expect(enviadas).toEqual([])
  })

  it('erro de rede reagenda com espera; no TETO vira ERRO e para de tentar (rejeição da SEFAZ não é reenviada)', async () => {
    const a = await nota({ forn: 'TVG', vNF: 1, tpNF: '1', cfop: '5102' })
    await recusarNota({ companyId, nfeId: a.id, motivo: 'NAO_E_MINHA', agora: T0 }, prisma)
    const falha: Enviador = async (x) => {
      await prisma.stockSefazEvent.update({ where: { id: x.registroId }, data: { tentativas: { increment: 1 }, status: 'ERRO' } })
      throw new Error('ECONNRESET')
    }
    let t = T0.getTime() + CARENCIA_MS
    for (let i = 1; i < TETO_TENTATIVAS; i++) {
      expect(await processarManifestacoes({ agora: new Date(t), enviar: falha, companyId, db: prisma })).toMatchObject({ reagendadas: 1 })
      const ev = await prisma.stockSefazEvent.findFirstOrThrow({ where: { companyId } })
      expect(ev.status).toBe('PENDENTE')
      expect(ev.proximoRetry!.getTime()).toBeGreaterThan(t)
      t = ev.proximoRetry!.getTime()
    }
    expect(await processarManifestacoes({ agora: new Date(t), enviar: falha, companyId, db: prisma })).toMatchObject({ esgotadas: 1 })
    expect(await prisma.stockSefazEvent.findFirstOrThrow({ where: { companyId } })).toMatchObject({ status: 'ERRO', tentativas: TETO_TENTATIVAS, proximoRetry: null })
    expect(await processarManifestacoes({ agora: new Date(t + 86_400_000), enviar: falha, companyId, db: prisma })).toMatchObject({ reagendadas: 0, esgotadas: 0 })
  })
})

describe('R178 ② — a migração AUTORIZADA das 34 escondidas (13/12): R$ 86.192,73 EXATO, zero evento SEFAZ', () => {
  // os 34 valores e motivos medidos em prod (PASSO 0-B) — 28 NÃO É MINHA + 6 RECUSADA NA ENTREGA
  const AS_34: Array<[number, 'NAO_E_MINHA' | 'RECUSADA_NA_ENTREGA']> = [[2000, 'RECUSADA_NA_ENTREGA'], [248.32, 'NAO_E_MINHA'], [1139.8, 'NAO_E_MINHA'], [3886.3, 'NAO_E_MINHA'], [3004.72, 'NAO_E_MINHA'], [0, 'NAO_E_MINHA'], [85.89, 'NAO_E_MINHA'], [246.99, 'RECUSADA_NA_ENTREGA'], [6.27, 'NAO_E_MINHA'], [103.45, 'NAO_E_MINHA'], [50.53, 'NAO_E_MINHA'], [154.3, 'NAO_E_MINHA'], [3004.72, 'RECUSADA_NA_ENTREGA'], [15.08, 'NAO_E_MINHA'], [77.12, 'NAO_E_MINHA'], [248.32, 'NAO_E_MINHA'], [296, 'RECUSADA_NA_ENTREGA'], [194.7, 'NAO_E_MINHA'], [20.88, 'NAO_E_MINHA'], [79.17, 'NAO_E_MINHA'], [31.96, 'RECUSADA_NA_ENTREGA'], [10900, 'NAO_E_MINHA'], [54.15, 'NAO_E_MINHA'], [843, 'NAO_E_MINHA'], [15000, 'NAO_E_MINHA'], [15000, 'NAO_E_MINHA'], [741.55, 'RECUSADA_NA_ENTREGA'], [405.08, 'NAO_E_MINHA'], [70.28, 'NAO_E_MINHA'], [3997.12, 'NAO_E_MINHA'], [167.52, 'NAO_E_MINHA'], [9049.51, 'NAO_E_MINHA'], [15000, 'NAO_E_MINHA'], [70, 'NAO_E_MINHA']]

  async function semear() {
    for (const [v, motivo] of AS_34) {
      const n = await nota({ forn: 'ESC', vNF: v, tpNF: '1', cfop: '5102' })
      // o estado LEGADO: recusa gravada, nota fingindo AGUARDANDO_MERCADORIA (antes da lei v3)
      await prisma.stockNfeRecusa.create({ data: { companyId, nfeId: n.id, chave: n.chave, motivo } })
    }
    await nota({ forn: 'FILA', vNF: 589, tpNF: '1', cfop: '6108' }) // uma da fila de verdade: não pode ser tocada
  }

  it('aplica: as 34 viram ARQUIVADA (28 + 6), a da fila fica, e stock_sefaz_event segue 0', async () => {
    await semear()
    const r = await migrarEscondidas(prisma, companyId, { n: 34, centavos: 8619273 }, true)
    expect(r.alvos).toHaveLength(34)
    expect(r.centavos).toBe(8619273)
    const st = await prisma.stockNfe.groupBy({ by: ['status'], where: { companyId }, _count: { _all: true } })
    expect(Object.fromEntries(st.map((x) => [x.status, x._count._all]))).toEqual({ ARQUIVADA: 34, AGUARDANDO_MERCADORIA: 1 })
    const porMotivo = await prisma.stockNfeArquivamento.groupBy({ by: ['motivo'], where: { companyId, origem: 'MIGRACAO_R178' }, _count: { _all: true } })
    expect(Object.fromEntries(porMotivo.map((x) => [x.motivo, x._count._all]))).toEqual({ NAO_E_MINHA: 28, RECUSADA_NA_ENTREGA: 6 })
    expect(await prisma.stockSefazEvent.count({ where: { companyId } })).toBe(0)
    expect((await listRecebimentos(companyId, prisma)).fila.map((f) => f.vNF)).toEqual([589])
  })

  it('o dossiê velho (33 / 86.122,73) ABORTA sem gravar nada — a trava é por contagem E valor', async () => {
    await semear()
    const antes = await foto()
    await expect(migrarEscondidas(prisma, companyId, { n: 33, centavos: 8612273 }, true)).rejects.toThrow(/^ABORTA: esperado 33 notas \/ 8612273 centavos, achado 34 \/ 8619273/)
    expect(await foto()).toEqual(antes)
  })

  it('reversível: desarquivar uma migrada devolve pra fila E reabre a recusa', async () => {
    await semear()
    await migrarEscondidas(prisma, companyId, { n: 34, centavos: 8619273 }, true)
    const umaArq = await prisma.stockNfeArquivamento.findFirstOrThrow({ where: { companyId, origem: 'MIGRACAO_R178' } })
    await desarquivarNota({ companyId, nfeId: umaArq.nfeId }, prisma)
    expect((await prisma.stockNfe.findUniqueOrThrow({ where: { id: umaArq.nfeId } })).status).toBe('AGUARDANDO_MERCADORIA')
    expect(await prisma.stockNfeRecusa.findFirstOrThrow({ where: { id: umaArq.recusaId! } })).toMatchObject({ reabertaEm: expect.any(Date) })
    expect(await prisma.stockSefazEvent.count({ where: { companyId } })).toBe(0)
  })

  describe('pinada pelas 34 CHAVES (decisão do dono, 13/12)', () => {
    const CORTE = new Date('2026-12-14T01:23:00Z') // 13/12 22:23 no Brasil
    const chavesDasEscondidas = async () => (await prisma.stockNfeRecusa.findMany({ where: { companyId }, orderBy: { criadoEm: 'asc' }, select: { chave: true } })).map((r) => r.chave)

    it('as 34 nominais migram; a reaberta NÃO migra e é reportada; a recusada DEPOIS do dossiê migra e é reportada', async () => {
      await semear()
      const nominais = await chavesDasEscondidas()
      // uma nominal voltou pra fila (a recusa foi reaberta na tela antiga)
      await prisma.stockNfeRecusa.updateMany({ where: { companyId, chave: nominais[0] }, data: { reabertaEm: new Date() } })
      // e uma nova recusada na tela antiga DEPOIS do dossiê
      const nova = await nota({ forn: 'NOVA', vNF: 12.34, tpNF: '1', cfop: '5102' })
      await prisma.stockNfeRecusa.create({ data: { companyId, nfeId: nova.id, chave: nova.chave, motivo: 'NAO_E_MINHA', criadoEm: new Date('2026-12-14T02:00:00Z') } })
      const r = await migrarEscondidas(prisma, companyId, { n: 34, centavos: 8619273, nominais, corteDoDossie: CORTE }, true)
      expect(r.naoMigraram).toEqual([{ chave: nominais[0], motivo: 'voltou pra fila (recusa reaberta)' }])
      expect(r.posDossie.map((a) => a.chave)).toEqual([nova.chave])
      expect(r.alvos).toHaveLength(34) // 33 nominais + 1 pós-dossiê
      expect(await prisma.stockNfe.count({ where: { companyId, status: 'ARQUIVADA' } })).toBe(34)
      expect(await prisma.stockSefazEvent.count({ where: { companyId } })).toBe(0)
    })

    it('escondida FORA da lista recusada ANTES do dossiê = diferença não autorizada → ABORTA sem gravar', async () => {
      await semear()
      const nominais = await chavesDasEscondidas()
      const intrusa = await nota({ forn: 'VELHA', vNF: 1, tpNF: '1', cfop: '5102' })
      await prisma.stockNfeRecusa.create({ data: { companyId, nfeId: intrusa.id, chave: intrusa.chave, motivo: 'NAO_E_MINHA', criadoEm: new Date('2026-12-01T12:00:00Z') } })
      const antes = await foto()
      await expect(migrarEscondidas(prisma, companyId, { n: 34, centavos: 8619273, nominais, corteDoDossie: CORTE }, true)).rejects.toThrow(/ANTES do dossiê/)
      expect(await foto()).toEqual(antes)
    })

    it('a lista cuja soma não é R$ 86.192,73 não é a do dono → ABORTA', async () => {
      await semear()
      const nominais = (await chavesDasEscondidas()).slice(0, 33)
      const outra = await nota({ forn: 'X', vNF: 5, tpNF: '1', cfop: '5102' })
      await expect(migrarEscondidas(prisma, companyId, { n: 34, centavos: 8619273, nominais: [...nominais, outra.chave], corteDoDossie: CORTE }, true)).rejects.toThrow(/somam/)
    })
  })
})
