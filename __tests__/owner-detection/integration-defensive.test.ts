// Sprint Owner Detection (28/06/2026) — defensivos cross-arquivos.

import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { join } from 'path'

const root = (p: string) => join(__dirname, '..', '..', p)

describe('Sprint Owner Detection — OwnEntityRefs estendido', () => {
  it('interface tem ownerCpfs e ownerNames', () => {
    const code = readFileSync(root('lib/transfers/own-entity-signals.ts'), 'utf-8')
    expect(code).toMatch(/ownerCpfs:\s*string\[\]/)
    expect(code).toMatch(/ownerNames:\s*string\[\]/)
  })
  it('extractOwnSignals retorna hasOwnerCpf + hasOwnerName', () => {
    const code = readFileSync(root('lib/transfers/own-entity-signals.ts'), 'utf-8')
    expect(code).toMatch(/hasOwnerCpf:\s*boolean/)
    expect(code).toMatch(/hasOwnerName:\s*boolean/)
  })
  it('boost de CPF dono = 0.15 (FORTE igual CNPJ)', () => {
    const code = readFileSync(root('lib/transfers/own-entity-signals.ts'), 'utf-8')
    expect(code).toMatch(/OWNER_CPF_BOOST\s*=\s*0\.15/)
  })
  it('boost de nome dono = 0.10 (MEDIO igual nome empresa)', () => {
    const code = readFileSync(root('lib/transfers/own-entity-signals.ts'), 'utf-8')
    expect(code).toMatch(/OWNER_NAME_BOOST\s*=\s*0\.1/)
  })
})

describe('Sprint Owner Detection — loader centralizado', () => {
  it('lib/transfers/load-own-entity-refs.ts existe e exporta loadOwnEntityRefs', () => {
    const code = readFileSync(root('lib/transfers/load-own-entity-refs.ts'), 'utf-8')
    expect(code).toMatch(/export\s+async\s+function\s+loadOwnEntityRefs/)
    expect(code).toMatch(/sociosPF:\s*\{\s*select:\s*\{\s*nome:\s*true,\s*cpf:\s*true/)
  })
})

describe('Sprint Owner Detection — callers vivos usam o helper (DRY)', () => {
  // Motor único (FASE 4, 11/08): scan-retroativo/sozinhas/sugestoes eram
  // endpoints MORTOS → deletados na limpeza PARTE 1. As telas de par vivas
  // agora usam o motor único; aguardando-par/candidatas carregam refs direto,
  // parear-sugestoes/detect-active-transfers via detect-transfers-for-company.
  const callers = [
    'app/api/contas-bancarias/[id]/importar-ofx/route.ts',
    'app/api/empresas/[id]/transferencias/duplicatas/route.ts',
    'app/api/empresas/[id]/transferencias/aguardando-par/route.ts',
    // ⚠️ `candidatas/[id]` SAIU na faxina de 15/09: ela só servia o
    // `VincularTransferenciaModal` dos Pendentes (o legado 2×PENDING). A tela morreu, e a
    // capacidade está em `/parear`, com o motor único — pra onde a CAIXA deep-linka.
    'app/api/contas-bancarias/[id]/detectar-transferencias/route.ts',
    'lib/transfers/detect-transfers-for-company.ts',
  ]
  for (const f of callers) {
    it(`${f.split('/').slice(-2).join('/')} importa loadOwnEntityRefs`, () => {
      const code = readFileSync(root(f), 'utf-8')
      expect(code).toMatch(/loadOwnEntityRefs/)
    })
  }
})

/**
 * ⭐ 29/11/2026 — R76: "par = duas contas DA CASA". O auto-par PJ↔PF com categoria de equity que
 * morava no import OFX SAIU junto com o pareador próprio dele: conta PF não é conta da casa, e o
 * par de lei nunca a toca sozinho (a retirada segue pelo caminho dela, com o dono).
 */
describe('Sprint Owner Detection — o pareador de lei só casa contas DA CASA (PJ)', () => {
  const lib = readFileSync(root('lib/transfers/pareador-de-lei.ts'), 'utf-8')
  it('a "casa" é PJ, pela régua do accountKind (normalizeAccountKind)', () => {
    expect(lib).toMatch(/normalizeAccountKind\(c\.accountKind\) === 'PJ'/)
    expect(lib).toContain('accountKind: true')
  })
  it('par de lei exige as DUAS contas da casa', () => {
    expect(lib).toContain('if (!a.contaDaCasa || !b.contaDaCasa) return false')
  })
})
