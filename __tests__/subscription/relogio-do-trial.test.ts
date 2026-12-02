// ⭐⭐ R111 — O RELÓGIO DA ASSINATURA ANDA SOZINHO (Sprint Admin 1, 02/12/2026; lei P14).
// Banco de teste real + o proxy de verdade.
//
//   1. cron: TRIAL vencido → EXPIRED + rastro; GRANTED, ACTIVE (pagante), TRIAL futuro e TRIAL sem
//      data NUNCA expiram; 2ª rodada não faz nada (idempotente)
//   2. proxy: o bloqueio vem do BANCO (estado da EMPRESA), não do JWT de 24h — vence logado → bloqueia;
//      ganha cortesia logado → solta. Sem re-login.
//   3. banco fora → `null` (o proxy cai no flag do JWT, nunca decide no escuro)
//   4. cortesia manual: empresa por ID, motivo obrigatório, simula antes, grava com rastro

import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest'
import { NextRequest } from 'next/server'
import type { PrismaClient } from '@prisma/client'
import { prisma } from '@/lib/db'
import { signToken, COOKIE_NAME } from '@/lib/auth'
import {
  expirarTrialsVencidos, assinaturaBloqueadaAgora, esquecerCacheDoRelogio, ACAO_TRIAL_EXPIRADO,
} from '@/lib/subscription/relogio'
import { darCortesiaGranted, ACAO_CORTESIA_GRANTED } from '@/lib/subscription/cortesia'
import { proxy } from '@/proxy'

const P = `rel-${Date.now()}-${process.pid}`
const ONTEM = new Date(Date.now() - 86_400_000)
const AMANHA = new Date(Date.now() + 86_400_000)
const users: string[] = []
const empresas: string[] = []
const subs: Record<string, string> = {}

async function donoComEmpresa(sufixo: string, sub: { status: string; trialEndsAt?: Date | null; currentPeriodEnd?: Date | null }) {
  const u = await prisma.user.create({ data: { name: `T ${sufixo}`, email: `${P}-${sufixo}@dev.local`, password: 'x-hash' } })
  users.push(u.id)
  const c = await prisma.company.create({ data: { name: `E ${P} ${sufixo}`, cnpj: `${Date.now()}${Math.floor(Math.random() * 1e4)}`.slice(-14) } })
  empresas.push(c.id)
  await prisma.userCompany.create({ data: { userId: u.id, companyId: c.id, role: 'OWNER' } })
  const s = await prisma.subscription.create({
    data: { userId: u.id, companyId: c.id, planId: 'inteligencia', status: sub.status, trialEndsAt: sub.trialEndsAt ?? null, currentPeriodEnd: sub.currentPeriodEnd ?? null },
  })
  subs[sufixo] = s.id
  return { userId: u.id, companyId: c.id, subId: s.id }
}

beforeAll(async () => {
  await donoComEmpresa('vencido', { status: 'TRIAL', trialEndsAt: ONTEM })
  await donoComEmpresa('futuro', { status: 'TRIAL', trialEndsAt: AMANHA })
  await donoComEmpresa('semData', { status: 'TRIAL', trialEndsAt: null })
  await donoComEmpresa('granted', { status: 'GRANTED', trialEndsAt: ONTEM }) // data velha esquecida: não importa
  await donoComEmpresa('pagante', { status: 'ACTIVE', currentPeriodEnd: ONTEM })
})
beforeEach(() => esquecerCacheDoRelogio())

afterAll(async () => {
  await prisma.gerenciadorAuditLog.deleteMany({ where: { entityId: { in: Object.values(subs) } } }).catch(() => {})
  await prisma.subscription.deleteMany({ where: { userId: { in: users } } }).catch(() => {})
  await prisma.userCompany.deleteMany({ where: { userId: { in: users } } }).catch(() => {})
  await prisma.user.deleteMany({ where: { id: { in: users } } }).catch(() => {})
  await prisma.company.deleteMany({ where: { id: { in: empresas } } }).catch(() => {})
})

const status = async (k: string) => (await prisma.subscription.findUniqueOrThrow({ where: { id: subs[k] } })).status

describe('1 · cron diário', () => {
  test('simular não grava', async () => {
    const r = await expirarTrialsVencidos(prisma, new Date(), { simular: true, somenteIds: Object.values(subs) })
    expect(r.map((x) => x.subscriptionId)).toEqual([subs.vencido])
    expect(await status('vencido')).toBe('TRIAL')
  })

  test('só o TRIAL vencido vira EXPIRED; GRANTED e pagante nunca; futuro e sem data ficam', async () => {
    const r = await expirarTrialsVencidos(prisma, new Date(), { somenteIds: Object.values(subs) })
    expect(r.map((x) => x.subscriptionId)).toEqual([subs.vencido])
    expect(await status('vencido')).toBe('EXPIRED')
    expect(await status('futuro')).toBe('TRIAL')
    expect(await status('semData')).toBe('TRIAL')
    expect(await status('granted')).toBe('GRANTED')
    expect(await status('pagante')).toBe('ACTIVE')
    const rastro = await prisma.gerenciadorAuditLog.findMany({ where: { action: ACAO_TRIAL_EXPIRADO, entityId: subs.vencido } })
    expect(rastro).toHaveLength(1)
    expect(JSON.parse(rastro[0].metadata!)).toMatchObject({ de: 'TRIAL', para: 'EXPIRED', origem: 'cron-trial' })
  })

  test('idempotente: 2ª rodada não acha nada e não duplica rastro', async () => {
    expect(await expirarTrialsVencidos(prisma, new Date(), { somenteIds: Object.values(subs) })).toEqual([])
    expect(await prisma.gerenciadorAuditLog.count({ where: { action: ACAO_TRIAL_EXPIRADO, entityId: subs.vencido } })).toBe(1)
  })
})

describe('2 · proxy bloqueia/solta pelo estado da EMPRESA, sem re-login', () => {
  let alvo: { userId: string; companyId: string; subId: string }
  beforeAll(async () => { alvo = await donoComEmpresa('aoVivo', { status: 'TRIAL', trialEndsAt: AMANHA }) })

  async function pedir(caminho: string, flagDoJwt: boolean) {
    const tk = await signToken({ sub: alvo.userId, email: 'x@dev.local', name: 'T', role: 'USER', subscriptionExpired: flagDoJwt } as never)
    const req = new NextRequest(new URL(caminho, 'http://localhost'), { headers: new Headers() })
    req.cookies.set(COOKIE_NAME, tk)
    return proxy(req)
  }

  test('trial em dia → passa', async () => {
    const res = await pedir('/api/transacoes', false)
    expect(res.status).toBe(200)
  })

  test('o trial VENCE com o JWT dizendo "em dia" → API 403 SUBSCRIPTION_EXPIRED e página → /assinar', async () => {
    await prisma.subscription.update({ where: { id: alvo.subId }, data: { trialEndsAt: ONTEM } })
    esquecerCacheDoRelogio()
    const api = await pedir('/api/transacoes', false)
    expect(api.status).toBe(403)
    expect((await api.json()).code).toBe('SUBSCRIPTION_EXPIRED')
    const pagina = await pedir('/dashboard', false)
    expect(new URL(pagina.headers.get('location')!).pathname).toBe('/assinar')
    // a lista do expirado continua aberta (dá pra assinar)
    expect((await pedir('/api/subscription/me', false)).status).toBe(200)
  })

  test('a CORTESIA chega com o JWT dizendo "expirado" → solta sem re-login', async () => {
    const r = await darCortesiaGranted({ companyId: alvo.companyId, motivo: 'teste de cortesia ao vivo', quem: 'teste' }, { confirmar: true })
    expect(r.tipo).toBe('FEITO')
    esquecerCacheDoRelogio()
    const res = await pedir('/api/transacoes', true)
    expect(res.status).toBe(200)
  })
})

describe('3 · banco fora → não sei (null), nunca decide no escuro', () => {
  test('assinaturaBloqueadaAgora devolve null quando a leitura falha', async () => {
    const quebrado = new Proxy({}, { get: () => () => { throw new Error('banco fora') } }) as unknown as PrismaClient
    expect(await assinaturaBloqueadaAgora('qualquer', quebrado, new Date(), { semCache: true })).toBeNull()
  })
})

describe('4 · cortesia manual (scripts/dar-cortesia.ts)', () => {
  test('empresa inexistente aborta; motivo curto recusa; simular não grava; confirmar grava com rastro', async () => {
    expect((await darCortesiaGranted({ companyId: 'nao-existe-' + P, motivo: 'motivo ok', quem: 't' }, { confirmar: true })).tipo).toBe('EMPRESA_NAO_EXISTE')
    const alvo = await donoComEmpresa('cortesia', { status: 'TRIAL', trialEndsAt: ONTEM })
    expect((await darCortesiaGranted({ companyId: alvo.companyId, motivo: 'x', quem: 't' }, { confirmar: true })).tipo).toBe('MOTIVO_OBRIGATORIO')
    const sim = await darCortesiaGranted({ companyId: alvo.companyId, motivo: 'cliente parceiro', quem: 't' }, { confirmar: false })
    expect(sim).toMatchObject({ tipo: 'SIMULADO', de: 'TRIAL', para: 'GRANTED' })
    expect(await status('cortesia')).toBe('TRIAL')
    const feito = await darCortesiaGranted({ companyId: alvo.companyId, motivo: 'cliente parceiro', quem: 't' }, { confirmar: true })
    expect(feito.tipo).toBe('FEITO')
    expect(await status('cortesia')).toBe('GRANTED')
    const rastro = await prisma.gerenciadorAuditLog.findFirstOrThrow({ where: { action: ACAO_CORTESIA_GRANTED, entityId: alvo.subId } })
    expect(JSON.parse(rastro.metadata!)).toMatchObject({ de: 'TRIAL', para: 'GRANTED', motivo: 'cliente parceiro', companyId: alvo.companyId })
    // GRANTED nunca expira pelo cron
    expect(await expirarTrialsVencidos(prisma, new Date(), { somenteIds: [alvo.subId] })).toEqual([])
  })
})
