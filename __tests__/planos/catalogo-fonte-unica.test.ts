// ⭐⭐ R105 — O CATÁLOGO É DADO, FONTE ÚNICA, COM GRANDFATHERING (Sprint Admin 1, 02/12/2026).
//
// Lei: docs/admin-referencia-v5.html (pinos P4 · P5 · P6). Banco de teste real.
//   1. a escada do seed É a da lei (o guard ABRE o arquivo-lei e compara por VALOR)
//   2. o seed é idempotente
//   3. vigência: a versão vigente é a de maior validFrom <= agora
//   4. grandfathering: quem tem contrato paga o GUARDADO; contrato novo paga o catálogo
//   5. os DOIS caminhos de ativação (webhook + polling Pix) gravam o contrato pela mesma decisão
//   6. nenhum preço de plano cravado fora do seed (varredura do repo)

import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { readFileSync } from 'node:fs'
import { execSync } from 'node:child_process'
import path from 'node:path'
import vm from 'node:vm'
import bcrypt from 'bcryptjs'
import { NextRequest } from 'next/server'
import { prisma } from '@/lib/db'
import {
  ESCADA_APROVADA, MESES_PAGOS_NO_ANO, VIGENCIA_DA_ESCADA_V1, semearCatalogoDePlanos,
} from '@/prisma/seeds/catalogo-planos'
import { lerCatalogoVigente, planoVigente } from '@/lib/planos/catalogo'
import { precoParaCobrar, contratoNaAtivacao } from '@/lib/planos/contrato'
import { raiaExclusiva } from '@/lib/testing/raia-exclusiva'

// ⛔ ESTABILIZAR (10/12) — o catálogo é GLOBAL por desenho e este arquivo mede/escreve nele (`count()` sem filtro): roda SOZINHO na raia
raiaExclusiva('catalogo-de-planos')

const RAIZ = path.resolve(__dirname, '..', '..')
const P = `cat-${Date.now()}-${process.pid}`
const FUTURO_V2 = new Date('2031-01-01T03:00:00.000Z') // versão de teste: longe de "agora" (suíte em paralelo)
const DEPOIS_DA_V2 = new Date('2031-06-01T12:00:00.000Z')
const criadosCatalogo: string[] = []
const criadosUsers: string[] = []

beforeAll(async () => { await semearCatalogoDePlanos(prisma) })
afterAll(async () => {
  await prisma.planoCatalogo.deleteMany({ where: { id: { in: criadosCatalogo } } }).catch(() => {})
  await prisma.webhookEvent.deleteMany({ where: { asaasEventId: { startsWith: `evt_${P}` } } }).catch(() => {})
  await prisma.subscription.deleteMany({ where: { userId: { in: criadosUsers } } }).catch(() => {})
  await prisma.user.deleteMany({ where: { id: { in: criadosUsers } } }).catch(() => {})
})

// ───────────────────────────────────────────────────────────────────────────────────────────────
describe('1 · a escada do seed É a da lei (arquivo-lei aberto, comparação por valor)', () => {
  const html = readFileSync(path.join(RAIZ, 'docs/admin-referencia-v5.html'), 'utf8')
  const ini = html.indexOf('const CATALOGO = {')
  const fim = html.indexOf(']};', ini) + 3
  const lei = vm.runInNewContext(`(${html.slice(ini + 'const CATALOGO = '.length, fim - 1)})`) as {
    descontoAnualMeses: number
    planos: Array<{ id: string; nome: string; mensal: number; empresas: number | null; ia: boolean }>
  }

  test('a lei foi lida (4 planos) — sem isto o resto seria verde no vazio', () => {
    expect(ini).toBeGreaterThan(0)
    expect(lei.planos).toHaveLength(4)
  })
  test('P4: mensal, empresas e IA batem plano a plano, na mesma ordem', () => {
    expect(ESCADA_APROVADA.map((p) => [p.codigo, p.nome, p.precoMensal, p.limiteEmpresas, p.temIA]))
      .toEqual(lei.planos.map((p) => [p.id, p.nome, p.mensal, p.empresas, p.ia]))
  })
  test('P5: anual = mensal × (12 − meses grátis da lei)', () => {
    expect(MESES_PAGOS_NO_ANO).toBe(12 - lei.descontoAnualMeses)
  })
})

// ───────────────────────────────────────────────────────────────────────────────────────────────
describe('2 · seed no banco', () => {
  test('a escada vigente hoje: 49·99·199·399 / 490·990·1990·3990 / 1·3·10·∞ / IA não·não·sim·sim', async () => {
    const cat = await lerCatalogoVigente(prisma)
    expect(cat.map((p) => [p.codigo, p.precoMensal, p.precoAnual, p.limiteEmpresas, p.temIA])).toEqual([
      ['inicio', 49, 490, 1, false],
      ['controle', 99, 990, 3, false],
      ['inteligencia', 199, 1990, 10, true],
      ['performance', 399, 3990, null, true],
    ])
  })
  test('idempotente: rodar de novo não cria nada', async () => {
    const antes = await prisma.planoCatalogo.count()
    const r = await semearCatalogoDePlanos(prisma)
    expect(r.criados).toEqual([])
    expect(r.jaExistiam).toHaveLength(4)
    expect(await prisma.planoCatalogo.count()).toBe(antes)
  })
})

// ───────────────────────────────────────────────────────────────────────────────────────────────
describe('3 · vigência', () => {
  beforeAll(async () => {
    const v2 = await prisma.planoCatalogo.create({
      data: { codigo: 'controle', nome: 'Controle', precoMensal: 109, precoAnual: 1090, limiteEmpresas: 3, temIA: false, validFrom: FUTURO_V2 },
    })
    criadosCatalogo.push(v2.id)
  })
  test('antes da v1 → catálogo sem o plano (ausência, nunca preço default)', async () => {
    const antes = new Date(VIGENCIA_DA_ESCADA_V1.getTime() - 1)
    expect(await planoVigente('controle', prisma, antes)).toBeNull()
  })
  test('hoje → v1 (99); depois da v2 → v2 (109)', async () => {
    expect((await planoVigente('controle', prisma))!.precoMensal).toBe(99)
    expect((await planoVigente('controle', prisma, DEPOIS_DA_V2))!.precoMensal).toBe(109)
  })
})

// ───────────────────────────────────────────────────────────────────────────────────────────────
describe('4 · grandfathering (P6: mudança nunca retroativa)', () => {
  test('quem tem contrato no mesmo plano+ciclo paga o GUARDADO mesmo com o catálogo mudado', async () => {
    const v2 = (await planoVigente('controle', prisma, DEPOIS_DA_V2))!
    const sub = { planId: 'controle', precoContratado: 99, cicloContratado: 'MONTHLY' }
    expect(precoParaCobrar(sub, v2, 'MONTHLY')).toMatchObject({ valor: 99, origem: 'CONTRATO_GUARDADO' })
  })
  test('contrato NOVO (outro ciclo / outro plano / sem contrato) paga o catálogo vigente', async () => {
    const v2 = (await planoVigente('controle', prisma, DEPOIS_DA_V2))!
    expect(precoParaCobrar({ planId: 'controle', precoContratado: 99, cicloContratado: 'MONTHLY' }, v2, 'YEARLY').valor).toBe(1090)
    expect(precoParaCobrar({ planId: 'inicio', precoContratado: 49, cicloContratado: 'MONTHLY' }, v2, 'MONTHLY').valor).toBe(109)
    expect(precoParaCobrar(null, v2, 'MONTHLY')).toMatchObject({ valor: 109, origem: 'CATALOGO_VIGENTE', versaoId: v2.versaoId })
  })
  test('contratoNaAtivacao: sem valor cobrado → não inventa preço; renovação → não reescreve', () => {
    const agora = new Date()
    const semContrato = { planId: 'controle', precoContratado: null, cicloContratado: null }
    expect(contratoNaAtivacao(semContrato, { planId: 'controle', ciclo: 'MONTHLY' }, undefined, [], agora)).toBeNull()
    expect(contratoNaAtivacao(semContrato, { planId: 'controle', ciclo: 'MONTHLY' }, 0, [], agora)).toBeNull()
    const comContrato = { planId: 'controle', precoContratado: 99, cicloContratado: 'MONTHLY' }
    expect(contratoNaAtivacao(comContrato, { planId: 'controle', ciclo: 'MONTHLY' }, 109, [], agora)).toBeNull()
  })
})

// ───────────────────────────────────────────────────────────────────────────────────────────────
describe('5 · a ativação pelo webhook grava o contrato no registro', () => {
  const TOKEN = `tok-${P}`
  let POST: (r: NextRequest) => Promise<Response>
  beforeAll(async () => {
    process.env.ASAAS_WEBHOOK_TOKEN = TOKEN
    POST = (await import('@/app/api/webhooks/asaas/route')).POST
  })
  const evento = (sufixo: string, userId: string, plan: string, ciclo: string, value: number) =>
    new NextRequest('http://localhost/api/webhooks/asaas', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'asaas-access-token': TOKEN },
      body: JSON.stringify({
        id: `evt_${P}_${sufixo}`,
        event: 'PAYMENT_CONFIRMED',
        payment: { id: `pay_${P}_${sufixo}`, customer: 'cus_x', subscription: null, value, billingType: 'PIX', status: 'CONFIRMED', externalReference: `user:${userId}|plan:${plan}|ciclo:${ciclo}` },
      }),
    })

  test('1ª ativação guarda o COBRADO + versão; renovação mantém; troca de plano regrava', async () => {
    const u = await prisma.user.create({ data: { name: 'T', email: `${P}-wh@dev.local`, password: await bcrypt.hash('x', 4) } })
    criadosUsers.push(u.id)
    await prisma.subscription.create({ data: { userId: u.id, planId: 'inteligencia', status: 'TRIAL' } })
    const v1 = (await planoVigente('inteligencia', prisma))!

    expect((await POST(evento('a', u.id, 'inteligencia', 'MONTHLY', 199))).status).toBe(200)
    let sub = await prisma.subscription.findUniqueOrThrow({ where: { userId: u.id } })
    expect([sub.status, sub.planId, Number(sub.precoContratado), sub.cicloContratado, sub.planoCatalogoId])
      .toEqual(['ACTIVE', 'inteligencia', 199, 'MONTHLY', v1.versaoId])

    // renovação do MESMO contrato com outro valor (catálogo mudou, por ex.) → o guardado NÃO muda
    await POST(evento('b', u.id, 'inteligencia', 'MONTHLY', 249))
    sub = await prisma.subscription.findUniqueOrThrow({ where: { userId: u.id } })
    expect(Number(sub.precoContratado)).toBe(199)

    // troca de plano → contrato novo; valor fora do catálogo (cupom) → versão null declarada
    await POST(evento('c', u.id, 'controle', 'MONTHLY', 79.9))
    sub = await prisma.subscription.findUniqueOrThrow({ where: { userId: u.id } })
    expect([sub.planId, Number(sub.precoContratado), sub.planoCatalogoId]).toEqual(['controle', 79.9, null])
  })
})

// ───────────────────────────────────────────────────────────────────────────────────────────────
describe('6 · nenhum preço de plano cravado fora do seed (varredura do repo)', () => {
  // Os números que JÁ foram preço de plano nesta casa (escada antiga 29,99/89,99/149,99/349,99, a do
  // CLAUDE.md 149/399/999) e os da escada aprovada (mensal + anual), lidos do PRÓPRIO seed.
  const daEscada = ESCADA_APROVADA.flatMap((p) => [p.precoMensal, p.precoMensal * MESES_PAGOS_NO_ANO])
  const NUMEROS = [...new Set([...daEscada, 29.99, 89.99, 149.99, 349.99, 999])]
  // início de palavra: "MANUAL" não é "anual"; "precoMensal" é "preco"
  const CONTEXTO_DE_PRECO = /\b(pre[çc]o|price|mensal|anual|plano|ciclo|yearly|monthly)|R\$|\/m[eê]s|\/ano/i
  // ⚠️ exceção NOMEADA, por linha exata: é preço de CONCORRENTE na copy, não plano nosso.
  const EXCECOES = new Set([
    'components/landing/comparativo.tsx::<span className="text-gradient-violet">R$ 49/mês</span>{\' \'}',
    // exemplo de cálculo TRIBUTÁRIO (INSS 11% × R$ 9k), não preço de plano
    "lib/tax/knowledge/09-fator-r.ts::observacao: 'Custo adicional INSS 11% × R$ 9k = R$ 990/mês; economia Fator R = R$ 30k × 9,5% = R$ 2.850/mês. Vale a pena',",
  ])
  const SEED = 'prisma/seeds/catalogo-planos.ts'

  function achados(arquivo: string, conteudo: string): string[] {
    const out: string[] = []
    conteudo.split('\n').forEach((linha, i) => {
      const t = linha.trim()
      if (t.startsWith('//') || t.startsWith('*') || t.startsWith('/*')) return // comentário não cobra ninguém
      if (!CONTEXTO_DE_PRECO.test(linha)) return
      if (EXCECOES.has(`${arquivo}::${t}`)) return
      for (const n of NUMEROS) {
        const lit = String(n).replace('.', '[.,]')
        if (new RegExp(`(?<![\\w.,#-])${lit}(?!\\w|[.,]\\d)`).test(linha)) out.push(`${arquivo}:${i + 1} (${n})`)
      }
    })
    return out
  }

  test('código de produção (app, lib, components, proxy, scripts, prisma) — zero', () => {
    const arquivos = execSync('git ls-files --cached --others --exclude-standard app lib components scripts prisma proxy.ts', { cwd: RAIZ, encoding: 'utf8' })
      .split('\n').filter((f) => /\.(ts|tsx)$/.test(f) && !/__tests__|\.test\.|\.spec\./.test(f) && f !== SEED)
    const todos: string[] = []
    for (const f of arquivos) {
      try { todos.push(...achados(f, readFileSync(path.join(RAIZ, f), 'utf8'))) } catch { /* apagado no working tree */ }
    }
    expect(arquivos.length).toBeGreaterThan(100) // a varredura viu o repo (não verde no vazio)
    expect(todos).toEqual([])
  })

  test('o detector MORDE: a constante antiga e a escada nova cravadas são pegas', () => {
    expect(achados('lib/planos/config.ts', '    precoMensal: 29.99,')).toHaveLength(1)
    expect(achados('app/x.tsx', "const valor = ciclo === 'YEARLY' ? 1990 : 199")).toHaveLength(2)
    expect(achados('components/x.tsx', '<span>R$ 399/mês</span>')).toHaveLength(1)
    // número igual sem contexto de preço não é preço (ex.: um índice)
    expect(achados('lib/x.ts', 'const limite = 99')).toEqual([])
  })
})
