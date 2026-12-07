// Sprint Find-And-Match-Strict (30/06/2026) — o helper estrito compartilhado.
// ⛔ Faxina fase 1 (07/12/2026): a rota /api/conciliacao/find-and-match morreu com a tela antiga
// (0 chamador vivo, 0 acesso no nginx 01–07/12). Os guards que liam a ROTA saíram; ficam os do
// HELPER (`strict-where.ts`) e do caller vivo (`find-candidates.ts`).

import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { join } from 'path'

const root = (p: string) => join(__dirname, '..', p)

describe('helper estrito — 6 cenários (estrutura via grep)', () => {
  const helperCode = readFileSync(
    root('lib/conciliacao/strict-where.ts'),
    'utf-8',
  )

  it('1+2. PAYABLE/RECEIVABLE pendente: filtro lifecycle = target', () => {
    expect(helperCode).toMatch(/targetLifecycle\s*=\s*ofx\.type\s*===\s*'DEBIT'\s*\?\s*'PAYABLE'\s*:\s*'RECEIVABLE'/)
  })

  it('3. PAYABLE paga NÃO aparece (paymentDate: null obrigatório)', () => {
    expect(helperCode).toMatch(/paymentDate:\s*null/)
  })

  it('4. PAYABLE outra conta NÃO aparece (sameAccountOrNull)', () => {
    expect(helperCode).toMatch(/sameAccountOrNull/)
    expect(helperCode).toMatch(/bankAccountId:\s*ofx\.bankAccountId/)
  })

  it('5+6. EFFECTED MANUAL caixa loja / Excel órfã NÃO aparece (helper estrito sem origin filter)', () => {
    expect(helperCode).not.toMatch(/lifecycle:\s*'EFFECTED'/)
    expect(helperCode).not.toMatch(/origin:\s*\{\s*in:\s*\[/)
  })
})

describe('Helper compartilhado — sem drift entre callers', () => {
  const findCandidatesCode = readFileSync(
    root('lib/conciliacao/find-candidates.ts'),
    'utf-8',
  )

  it('find-candidates importa o helper compartilhado', () => {
    expect(findCandidatesCode).toMatch(
      /import\s*\{\s*buildStrictReconciliationWhere\s*\}\s*from\s+['"]\.\/strict-where['"]/,
    )
  })

  it('find-candidates NÃO redefine o where inline (centralizou)', () => {
    // Não pode mais ter o trecho duplicado com OR de 4 relações + sameAccountOrNull
    // hardcoded — agora vem do helper.
    expect(findCandidatesCode).not.toMatch(/const\s+companyScope\s*=\s*\{\s*OR:\s*\[\s*\{\s*bankAccount/)
    expect(findCandidatesCode).not.toMatch(/const\s+sameAccountOrNull\s*=\s*\{\s*OR:/)
  })
})
