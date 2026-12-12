/**
 * ⭐⭐⭐ R142 — UM NÚMERO SÓ (P-2 e P-3 da Vendas 1, 08/12/2026), executado contra o banco.
 *
 * P-2 · o dia coberto pelos DOIS (PDV e extrato): o vendido é o PDV, o extrato vira o recebido
 *       — e nada duplica (o vendido do mês NÃO é PDV + extrato).
 * P-3 · a margem ("Vendeu") = o cartão do período da tela de Vendas, ao centavo.
 *  +   · a venda à mão SOMA no vendido do dia; o bloco de fim de semana sem PDV entra uma vez.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { PrismaClient } from '@prisma/client'
import { lerTelaDeVendas } from '../tela-de-vendas'
import { lerMargem } from '@/lib/margem/leitura'

const db = new PrismaClient()
let companyId = ''
const R = { de: '2026-11-01', ate: '2026-11-30', mes: '2026-11', ehMesInteiro: true }
const HOJE = '2026-12-08'
const d = (s: string) => new Date(`${s}T00:00:00.000Z`)

beforeAll(async () => {
  companyId = (await db.company.create({ data: { name: 'um-numero-so', cnpj: `${Date.now()}`.slice(-14).padStart(14, '6') } })).id
  const linha = (dia: string, fim: string, meio: string, valor: number, origem: string, isBloco = false) =>
    db.vendaDiaria.create({ data: { companyId, dataCompetencia: d(dia), dataCompetenciaFim: d(fim), meio, tipo: 'VENDA', valorLiquido: valor, origem, status: origem === 'EXTRATO_INFERIDO' ? 'ESTIMADO' : 'CONFIRMADO', isBloco } })
  // 10/11 coberto pelos DOIS
  await linha('2026-11-10', '2026-11-10', 'PIX', 600, 'PDV')
  await linha('2026-11-10', '2026-11-10', 'CARTAO', 400, 'PDV')
  await linha('2026-11-10', '2026-11-10', 'PIX', 590, 'EXTRATO_INFERIDO')
  await linha('2026-11-10', '2026-11-10', 'CARTAO', 385.5, 'EXTRATO_INFERIDO')
  // 11/11 só o extrato
  await linha('2026-11-11', '2026-11-11', 'PIX', 300, 'EXTRATO_INFERIDO')
  // bloco 13–15/11 (sexta→domingo) só extrato
  await linha('2026-11-13', '2026-11-15', 'CARTAO', 2000, 'EXTRATO_INFERIDO', true)
  // 12/11 venda à mão
  await linha('2026-11-12', '2026-11-12', 'DINHEIRO', 50, 'MANUAL')
})
afterAll(async () => { await db.company.delete({ where: { id: companyId } }).catch(() => {}); await db.$disconnect() })

describe('P-2 — o dia dos dois lados', () => {
  it('⭐ vendido do 10/11 = PDV (1.000,00), com o meio do PDV — nunca PDV + extrato', async () => {
    const t = await lerTelaDeVendas(db, companyId, R, HOJE, new Date('2026-12-08T15:00:00Z'))
    const d10 = t.dias.find((x) => x.dia === '2026-11-10')!
    expect(d10.fonte).toBe('PDV')
    expect(d10.total).toBe(1000)
    expect(d10.porMeio).toEqual({ PIX: 600, CARTAO: 400 })
  })
  it('o vendido do mês: 1.000 (PDV) + 300 (extrato 11) + 50 (mão 12) + 2.000 (bloco 13–15) = 3.350,00', async () => {
    const t = await lerTelaDeVendas(db, companyId, R, HOJE, new Date('2026-12-08T15:00:00Z'))
    expect(t.vendido).toBe(3350)
    expect(t.meios.reduce((s, m) => s + m.valor, 0)).toBeCloseTo(3350, 2)
  })
  it('o RECEBIDO é só o extrato: 590 + 385,50 + 300 + 2.000 = 3.275,50 (a faixa), a caminho 74,50', async () => {
    const t = await lerTelaDeVendas(db, companyId, R, HOJE, new Date('2026-12-08T15:00:00Z'))
    expect(t.faixa.recebido).toBe(3275.5)
    expect(t.faixa.aCaminho).toBe(74.5)
  })
  /**
   * ⭐ ADAPTADO pela lei `docs/vendas-referencia-v2.html` R167 (12/12): o selo "difere N%" do dia morreu;
   * a conferência é por MEIO e por LOTE, ao centavo. Sem taxa cadastrada, no BRUTO — e a diferença diz
   * que inclui as taxas (R167 ④). PIX 600 → 590 (−10,00) · cartão 400 → 385,50 (−14,50).
   */
  it('a conferência ao centavo do 10/11, por meio: PIX −10,00 · cartão −14,50 (bruto, inclui as taxas)', async () => {
    const t = await lerTelaDeVendas(db, companyId, R, HOJE, new Date('2026-12-08T15:00:00Z'))
    const l = (meio: string) => t.conferencia.lotes.find((x) => x.meio === meio && x.dias.includes('2026-11-10'))!
    expect(l('PIX')).toMatchObject({ vendeu: 600, esperado: 600, caiu: 590, dif: -10, bruto: true, estado: 'A_MENOS', motivo: 'inclui as taxas (sem taxa cadastrada)' })
    expect(l('CARTAO')).toMatchObject({ vendeu: 400, caiu: 385.5, dif: -14.5, estado: 'A_MENOS' })
    expect(t.conferencia.taxasDeHoje).toBeNull()
  })
})

describe('P-3 — a margem lê o MESMO número', () => {
  it('⭐ lerMargem(datas do mês).vendidoDaVenda === tela.vendido, ao centavo', async () => {
    const t = await lerTelaDeVendas(db, companyId, R, HOJE, new Date('2026-12-08T15:00:00Z'))
    const m = await lerMargem(companyId, 'DATAS', new Date('2026-12-08T15:00:00Z'), { de: R.de, ate: R.ate }, db)
    expect(m.vendidoDaVenda).toBe(t.vendido)
  })
})

describe('⛔ alarme falso (medido em prod na Profit, 08/12): empresa SEM PDV nunca "pede import"', () => {
  it('o fixture não tem nenhum stock_venda_import → 0 dias pedindo import, nenhum ⚠', async () => {
    const t = await lerTelaDeVendas(db, companyId, R, HOJE, new Date('2026-12-08T15:00:00Z'))
    expect(t.temPdv).toBe(false)
    expect(t.cobertura.pedemImport).toBe(0)
    expect(t.dias.some((x) => x.pedeImport)).toBe(false)
  })
})

