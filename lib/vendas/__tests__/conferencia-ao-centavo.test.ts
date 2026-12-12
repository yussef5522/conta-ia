/**
 * ⭐⭐⭐ R167 — A CONFERÊNCIA AO CENTAVO (lei `docs/vendas-referencia-v2.html`, 12/12/2026). Prova 5 do sprint.
 *
 * Os 3 estados da lei, em fixture, com os números REAIS do dossiê (09/12, Caçula):
 *   ✓ R$ 0,00 (com taxa cadastrada, o lote fecha) · "entrou a menos" EXATO · âmbar com MOTIVO e porta.
 * E a casa das taxas: nunca inventa (sem cadastro = bruto, declarado) e grava COM RASTRO.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { PrismaClient } from '@prisma/client'
import type { AuthContext } from '@/lib/auth/rbac'
import { conferirAoCentavo, diaDeChegada, type EntradaDaConferencia } from '../conferencia-ao-centavo'
import { gravarTaxasDoContrato, lerTaxasDoContrato, taxasVigentesEm } from '../taxas-do-contrato'

const EMP = 'emp-conf'
const tx = (id: string, dia: string, conta: string, valor: number) => ({ id, dia, conta, valor })
// ⭐ o perfil REAL da Caçula em prod (medido 12/12): banrisul cartão D+1 · Sicredi pix D+1 sem sáb/dom · Stone pix D+0 · cofre D+1
const REGRAS = [
  { meio: 'CARTAO', contaId: 'banrisul', conta: 'banrisul', diasUteisAtraso: 1, recebeSabDom: false },
  { meio: 'PIX', contaId: 'stone', conta: 'stone', diasUteisAtraso: 0, recebeSabDom: true },
  { meio: 'PIX', contaId: 'sicredi', conta: 'Sicredi', diasUteisAtraso: 1, recebeSabDom: false },
  { meio: 'DINHEIRO', contaId: 'cofre', conta: 'caixa loja/cofre', diasUteisAtraso: 1, recebeSabDom: true },
]
const base = (over: Partial<EntradaDaConferencia> = {}): EntradaDaConferencia => ({
  companyId: EMP,
  pdvPorDia: new Map([['2026-12-09', { CARTAO: 5980.63, PIX: 4877.07, DINHEIRO: 1756.42 }]]),
  linhas: [],
  taxas: [],
  cartaoPorTipo: new Map(),
  regras: REGRAS,
  extratoAtePorConta: new Map([['banrisul', '2026-12-10'], ['stone', '2026-12-10'], ['sicredi', '2026-12-09'], ['cofre', '2026-12-10']]),
  hoje: '2026-12-11',
  ...over,
})
const doMeio = (ls: ReturnType<typeof conferirAoCentavo>, meio: string) => ls.find((l) => l.meio === meio)!

describe('R167 ③ — os 3 estados, com os números reais de 09/12 (P7 da lei)', () => {
  const r = conferirAoCentavo(base({
    linhas: [
      { ini: '2026-12-09', fim: '2026-12-09', meio: 'CARTAO', valor: 6527.88, txs: [tx('a', '2026-12-10', 'banrisul', 3212.46), tx('b', '2026-12-10', 'banrisul', 3315.42)] },
      { ini: '2026-12-09', fim: '2026-12-09', meio: 'PIX', valor: 212.89, txs: [tx('c', '2026-12-09', 'stone', 212.89)] },
      { ini: '2026-12-09', fim: '2026-12-09', meio: 'DINHEIRO', valor: 1370, txs: [tx('d', '2026-12-10', 'caixa loja/cofre', 1370)] },
    ],
  }))
  it('pix 4.877,07 − 4.664,18 = 212,89 → âmbar "extrato Sicredi … falta · importar →" (o Sicredi só vai até 09/12)', () => {
    const p = doMeio(r, 'PIX')
    expect(p).toMatchObject({ vendeu: 4877.07, esperado: 4877.07, caiu: 212.89, dif: -4664.18, estado: 'AMBAR', bruto: true })
    expect(p.motivo).toBe('extrato Sicredi de 10/12 falta')
    expect(p.porta).toEqual({ rotulo: 'importar →', href: `/empresas/${EMP}/contas/sicredi` })
  })
  it('dinheiro 1.756,42 − 386,42 = 1.370,00 → âmbar "no caixa · registrar depósito →" (0 % é fato)', () => {
    const d = doMeio(r, 'DINHEIRO')
    expect(d).toMatchObject({ vendeu: 1756.42, taxaPct: 0, bruto: false, esperado: 1756.42, caiu: 1370, dif: -386.42, estado: 'AMBAR', motivo: 'no caixa' })
    expect(d.porta?.rotulo).toBe('registrar depósito →')
  })
  it('cartão 5.980,63 + 547,25 = 6.527,88 → âmbar: entrou a MAIS no lote (nunca vermelho, nunca "bateu")', () => {
    const c = doMeio(r, 'CARTAO')
    expect(c).toMatchObject({ vendeu: 5980.63, caiu: 6527.88, dif: 547.25, estado: 'AMBAR' })
    expect(c.txs.map((t) => t.id)).toEqual(['a', 'b'])
  })
})

describe('R167 — com taxa cadastrada a conferência fecha AO CENTAVO; a menos é EXATO', () => {
  const taxas = [{ vigenteDe: '2026-12-01', pixPct: 0.99, debitoPct: 1.5, creditoPct: 1.5 }]
  // cartão 5.980,63 × (1 − 1,5%) = 5.980,63 − 89,71 = 5.890,92
  it('✓ R$ 0,00: o banco pagou exatamente o esperado', () => {
    const r = conferirAoCentavo(base({ taxas, linhas: [{ ini: '2026-12-09', fim: '2026-12-09', meio: 'CARTAO', valor: 5890.92, txs: [tx('a', '2026-12-10', 'banrisul', 5890.92)] }] }))
    expect(doMeio(r, 'CARTAO')).toMatchObject({ esperado: 5890.92, caiu: 5890.92, dif: 0, estado: 'OK', motivo: null, taxaPct: 1.5, bruto: false })
  })
  it('⛔ entrou a menos: a diferença EXATA e as transações do lote pra abrir', () => {
    const r = conferirAoCentavo(base({ taxas, linhas: [{ ini: '2026-12-09', fim: '2026-12-09', meio: 'CARTAO', valor: 5850.92, txs: [tx('a', '2026-12-10', 'banrisul', 5850.92)] }] }))
    expect(doMeio(r, 'CARTAO')).toMatchObject({ dif: -40, estado: 'A_MENOS', motivo: null, txs: [{ id: 'a' }] })
  })
  it('sem taxa: confere no BRUTO e DIZ que a diferença inclui as taxas (nunca inventa 0 %)', () => {
    const r = conferirAoCentavo(base({ linhas: [{ ini: '2026-12-09', fim: '2026-12-09', meio: 'CARTAO', valor: 5890.92, txs: [tx('a', '2026-12-10', 'banrisul', 5890.92)] }] }))
    expect(doMeio(r, 'CARTAO')).toMatchObject({ taxaPct: null, bruto: true, esperado: 5980.63, dif: -89.71, estado: 'A_MENOS', motivo: 'inclui as taxas (sem taxa cadastrada)' })
  })
  it('débito ≠ crédito: pondera pela separação DECLARADA pela Suit; sem separação → bruto, com motivo', () => {
    const t2 = [{ vigenteDe: '2026-12-01', pixPct: null, debitoPct: 1, creditoPct: 3 }]
    const com = conferirAoCentavo(base({ taxas: t2, cartaoPorTipo: new Map([['2026-12-09', { creditoCent: 100, debitoCent: 300 }]]), linhas: [] }))
    expect(doMeio(com, 'CARTAO').taxaPct).toBe(1.5) // (100×3 + 300×1)/400
    const sem = conferirAoCentavo(base({ taxas: t2, linhas: [{ ini: '2026-12-09', fim: '2026-12-09', meio: 'CARTAO', valor: 5000, txs: [] }] }))
    expect(doMeio(sem, 'CARTAO')).toMatchObject({ bruto: true, estado: 'AMBAR', motivo: 'o PDV não separou débito × crédito — conferido no bruto' })
  })
})

describe('R167 ② — o LOTE é o do banco: o dia Stone + o bloco Sicredi do fds são UM lote (os 6 pares do dossiê)', () => {
  it('sex 13/11 (Stone 90,02) + bloco 13→15/11 (Sicredi 31.957,44): os 3 dias do PDV contra os dois créditos juntos', () => {
    const r = conferirAoCentavo(base({
      pdvPorDia: new Map([['2026-11-13', { PIX: 10000 }], ['2026-11-14', { PIX: 12000 }], ['2026-11-15', { PIX: 10047.46 }]]),
      extratoAtePorConta: new Map([['stone', '2026-11-30'], ['sicredi', '2026-11-30']]),
      linhas: [
        { ini: '2026-11-13', fim: '2026-11-13', meio: 'PIX', valor: 90.02, txs: [tx('s', '2026-11-13', 'stone', 90.02)] },
        { ini: '2026-11-13', fim: '2026-11-15', meio: 'PIX', valor: 31957.44, txs: [tx('t', '2026-11-16', 'Sicredi', 31957.44)] },
      ],
    }))
    const p = r.filter((l) => l.meio === 'PIX')
    expect(p).toHaveLength(1)
    expect(p[0]).toMatchObject({ ini: '2026-11-13', fim: '2026-11-15', vendeu: 32047.46, caiu: 32047.46, dif: 0, estado: 'OK' })
  })
  it('a chegada pelo prazo: cartão D+1 da sexta cai na segunda; pix do sábado (sem sáb/dom) cai na segunda', () => {
    const f = new Set<string>()
    expect(diaDeChegada('2026-12-04', { diasUteisAtraso: 1, recebeSabDom: false }, f)).toBe('2026-12-07')
    expect(diaDeChegada('2026-12-05', { diasUteisAtraso: 0, recebeSabDom: false }, f)).toBe('2026-12-07')
    expect(diaDeChegada('2026-12-05', { diasUteisAtraso: 0, recebeSabDom: true }, f)).toBe('2026-12-05')
  })
})

describe('R167 ① — a casa das taxas: vigência + RASTRO (banco)', () => {
  const db = new PrismaClient()
  let companyId = ''
  let ctx: AuthContext
  beforeAll(async () => {
    companyId = (await db.company.create({ data: { name: 'vendas2-taxas', cnpj: `${Date.now()}`.slice(-14).padStart(14, '4') } })).id
    const u = await db.user.create({ data: { email: `taxas-${Date.now()}@teste.local`, name: 'Dono Taxas', password: 'x' } })
    ctx = { user: { id: u.id, name: u.name, email: u.email }, company: { id: companyId }, role: null, permissions: ['*'], hasPermission: () => true, requirePermission: () => {} }
  })
  afterAll(async () => {
    await db.auditLog.deleteMany({ where: { companyId } })
    await db.taxasDoContrato.deleteMany({ where: { companyId } })
    await db.company.delete({ where: { id: companyId } }).catch(() => {})
    await db.user.deleteMany({ where: { id: ctx.user.id } })
    await db.$disconnect()
  })
  it('grava, edita a mesma vigência e abre versão nova — cada passo com antes/depois no audit_log', async () => {
    await gravarTaxasDoContrato(db, ctx, companyId, { vigenteDe: '2026-12-01', pixPct: null, debitoPct: 1.5, creditoPct: 3.2 })
    await gravarTaxasDoContrato(db, ctx, companyId, { vigenteDe: '2026-12-01', pixPct: 0.99, debitoPct: 1.5, creditoPct: 3.2 })
    await gravarTaxasDoContrato(db, ctx, companyId, { vigenteDe: '2027-01-01', pixPct: 0.8, debitoPct: 1.4, creditoPct: 3 })
    const v = await lerTaxasDoContrato(db, companyId)
    expect(v.map((x) => [x.vigenteDe, x.pixPct])).toEqual([['2026-12-01', 0.99], ['2027-01-01', 0.8]])
    expect(taxasVigentesEm(v, '2026-12-31')?.pixPct).toBe(0.99)
    expect(taxasVigentesEm(v, '2026-11-30')).toBeNull()
    const logs = await db.auditLog.findMany({ where: { companyId, entityType: 'TaxasDoContrato' }, orderBy: { timestamp: 'asc' } })
    expect(logs.map((l) => l.action)).toEqual(['CREATE', 'UPDATE', 'CREATE'])
    expect(logs[1].userName).toBe('Dono Taxas')
    expect(JSON.parse(logs[1].metadata!)).toMatchObject({ antes: { pixPct: null }, depois: { pixPct: 0.99 } })
  })
  it('⛔ taxa fora da faixa (negativa, ≥ 100%) é recusada antes de gravar', async () => {
    await expect(gravarTaxasDoContrato(db, ctx, companyId, { vigenteDe: '2026-12-02', pixPct: -1, debitoPct: null, creditoPct: null })).rejects.toThrow()
    await expect(gravarTaxasDoContrato(db, ctx, companyId, { vigenteDe: '2026-12-02', pixPct: 100, debitoPct: null, creditoPct: null })).rejects.toThrow()
  })
})
