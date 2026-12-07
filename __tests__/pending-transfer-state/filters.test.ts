// Sprint Pending Transfer State (27/06/2026) — defensivos de filtros.
//
// pendingTransfer: false adicionado em:
//   - DRE engine (calculator.ts) + DRE SQL (dre/route.ts)
//   - transacoes (semCategoria)
//   (ofx-pendentes e bulk-dry-run também, até a faxina fase 1 de 07/12/2026 — rotas mortas)
//   - dashboard badges (2 queries)
//   - drill-down

import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { join } from 'path'
import { LINHA_DISPONIVEL_WHERE } from '@/lib/conciliacao/fila-de-conciliacao'

const root = (p: string) => join(__dirname, '..', '..', p)

describe('Sprint Pending Transfer — DRE engine puro pula pendingTransfer', () => {
  it('calculator.ts tem skip por tx.pendingTransfer', () => {
    const code = readFileSync(root('lib/dre/calculator.ts'), 'utf-8')
    expect(code).toMatch(/if\s*\(\s*tx\.pendingTransfer\s*\)\s*continue/)
  })
  it('types.ts inclui pendingTransfer opcional em TransactionForDRE', () => {
    const code = readFileSync(root('lib/dre/types.ts'), 'utf-8')
    expect(code).toMatch(/pendingTransfer\?:\s*boolean/)
  })
})

// Sprint Fundação Status (28/06/2026): filtro consolidado em
// NEEDS_REVIEW_WHERE_PRISMA pra endpoints de "pra revisar". Aceita literal
// OU spread da fonte única. DRE e drill-down não migraram (filtro literal).
function temFiltroPendingTransfer(code: string): boolean {
  const literal = /pendingTransfer/.test(code)
  const fonteUnica =
    /\.\.\.NEEDS_REVIEW_WHERE_PRISMA/.test(code) ||
    /Object\.assign\(where,\s*NEEDS_REVIEW_WHERE_PRISMA\)/.test(code)
  return literal || fonteUnica
}

describe('Sprint Pending Transfer — DRE SQL + filas filtram pendingTransfer', () => {
  const files = [
    'app/api/empresas/[id]/dre/route.ts',
    'app/api/transacoes/route.ts',
    // ⛔ faxina fase 1 (07/12/2026): /api/conciliacao/ofx-pendentes e /bulk-dry-run saíram — rotas mortas
    // (0 chamador vivo, 0 acesso no nginx 01–07/12). O filtro segue cobrado nos callers vivos desta lista.
    'app/api/empresas/[id]/relatorios/drill-down/transacoes/route.ts',
  ]
  for (const f of files) {
    it(`${f} exclui pendingTransfer`, () => {
      const code = readFileSync(root(f), 'utf-8')
      expect(temFiltroPendingTransfer(code)).toBe(true)
    })
  }
  // ⚠️⚠️ REESCRITO EM 07/09/2026 — este era GREP na rota `/api/dashboard/badges`
  // (REGRA 3) e ficou VERMELHO quando a contagem da Conciliação saiu de um `count`
  // inline pra `contarVinculosEsperandoDecisao` (fonte única com a tela). **O grep
  // não distingue "refatorei" de "quebrei".**
  //
  // ⭐ MAS ELE APONTOU BURACO DE VERDADE, e por isso não foi só reescrito: a 1ª
  // versão da fila nova oferecia QUALQUER linha OFX sem vínculo como pagamento —
  // inclusive dinheiro que já tem dono (fatura de cartão, parcela de empréstimo,
  // transferência entre contas próprias, linha ignorada). O guard agora afirma a
  // REGRA, não o texto: `LINHA_DISPONIVEL_WHERE` exclui pendingTransfer.
  it('dashboard/badges exclui pendingTransfer em AMBAS as 2 contagens', () => {
    // ⛔ dinheiro que já tem dono não pode ser oferecido como pagamento de boleto
    expect(LINHA_DISPONIVEL_WHERE).toMatchObject({ pendingTransfer: false })
    // ⚠️ e `categoryId` NÃO entra: ter categoria não quita conta nenhuma — era
    // exatamente esse filtro que fazia a tela velha esquecer a linha.
    expect('categoryId' in LINHA_DISPONIVEL_WHERE).toBe(false)
  })
})

// ⚠️ REESCRITO EM 29/08/2026 — estes 3 eram GREP na rota `/apply-marks` (REGRA 3) e
// ficaram VERMELHOS quando a lógica saiu de lá pra `lib/ofx-v3/aplicar-marcacao.ts` (as
// marcações passaram a rodar DENTRO da transação do import). O comportamento nunca mudou
// — só o arquivo. **Foi exatamente o falso vermelho que a REGRA 3 existe pra evitar:** o
// grep não distingue "refatorei" de "quebrei". Agora o teste EXECUTA a função.
describe('Sprint Pending Transfer — a marcação TRANSFER seta o estado pendente', () => {
  /** db duck-typed: captura o update em vez de ir ao banco (a suíte roda em node puro). */
  function dbFalso() {
    const updates: Array<{ where: unknown; data: Record<string, unknown> }> = []
    return {
      updates,
      db: { transaction: { update: async (args: never) => { updates.push(args as never); return {} } } },
    }
  }
  const alvo = (over: Record<string, unknown> = {}) => ({
    id: 'tx1', type: 'DEBIT', amount: 7000, description: 'PIX ENVIADO', date: new Date('2026-08-13'),
    categoryId: null, isCardPayment: false, businessCreditCardId: null, transferGroupId: null,
    status: 'PENDING', ignoredAt: null, cashCoded: false, ...over,
  })

  it('DEBIT → pendingTransfer=true, direção OUT, com o carimbo de quando', async () => {
    const { aplicarMarcacao } = await import('@/lib/ofx-v3/aplicar-marcacao')
    const { updates, db } = dbFalso()
    const r = await aplicarMarcacao(alvo() as never, 'TRANSFER' as never, {}, 'co1', 'u1', db as never)
    expect(r).toBe('applied')
    expect(updates).toHaveLength(1)
    expect(updates[0].data.pendingTransfer).toBe(true)
    expect(updates[0].data.pendingTransferDirection).toBe('OUT')
    expect(updates[0].data.pendingTransferSince).toBeInstanceOf(Date)
    // e sai do DRE/filas na hora: sem categoria, marcada como aguardando par
    expect(updates[0].data.categoryId).toBeNull()
  })

  it('CREDIT → direção IN (a direção vem do TYPE, não de adivinhação)', async () => {
    const { aplicarMarcacao } = await import('@/lib/ofx-v3/aplicar-marcacao')
    const { updates, db } = dbFalso()
    await aplicarMarcacao(alvo({ type: 'CREDIT' }) as never, 'TRANSFER' as never, {}, 'co1', 'u1', db as never)
    expect(updates[0].data.pendingTransferDirection).toBe('IN')
  })

  it('⚠️ tx JÁ pareada não é remarcada — pula sem tocar no banco', async () => {
    const { aplicarMarcacao } = await import('@/lib/ofx-v3/aplicar-marcacao')
    const { updates, db } = dbFalso()
    const r = await aplicarMarcacao(alvo({ transferGroupId: 'g1' }) as never, 'TRANSFER' as never, {}, 'co1', 'u1', db as never)
    expect(r).toBe('skipped')
    expect(updates).toHaveLength(0)
  })

  it('a rota /apply-marks continua existindo como casca fina (import legado / retry)', () => {
    const code = readFileSync(
      root('app/api/contas-bancarias/[id]/importar-ofx/apply-marks/route.ts'),
      'utf-8',
    )
    expect(code).toMatch(/aplicarMarcacao/)
  })
})

describe('Sprint Pending Transfer — scan-retroativo limpa pendingTransfer no auto-pair', () => {
  it('o auto-par (pareador de lei, R76) zera pendingTransfer/Direction/Since nos DOIS lados', () => {
    // ⭐ 29/11: o auto-par saiu do import OFX pro pareador de lei (OFX, PDF e manual)
    const code = readFileSync(root('lib/transfers/pareador-de-lei.ts'), 'utf-8')
    expect(code).toMatch(/where: \{ id: \{ in: \[p\.debitoId, p\.creditoId\] \} \},\s*data: \{ pendingTransfer: false, pendingTransferDirection: null, pendingTransferSince: null \}/)
  })
})

describe('Sprint Pending Transfer — endpoints novos existem', () => {
  it('GET /api/empresas/[id]/transferencias/aguardando-par', () => {
    const path = root('app/api/empresas/[id]/transferencias/aguardando-par/route.ts')
    const code = readFileSync(path, 'utf-8')
    expect(code).toMatch(/export\s+async\s+function\s+GET/)
    expect(code).toMatch(/pendingTransfer:\s*true/)
  })
  it('DELETE /api/transferencias/aguardando-par/[txId]', () => {
    const path = root('app/api/transferencias/aguardando-par/[txId]/route.ts')
    const code = readFileSync(path, 'utf-8')
    expect(code).toMatch(/export\s+async\s+function\s+DELETE/)
    expect(code).toMatch(/pendingTransfer:\s*false/)
  })
  it('POST /api/transferencias/aguardando-par/[txId]/pair', () => {
    const path = root('app/api/transferencias/aguardando-par/[txId]/pair/route.ts')
    const code = readFileSync(path, 'utf-8')
    expect(code).toMatch(/export\s+async\s+function\s+POST/)
    // Garante validações duras (mesma empresa + valor exato + sinais opostos)
    expect(code).toMatch(/CROSS_COMPANY/)
    expect(code).toMatch(/Sinais não são opostos/)
    expect(code).toMatch(/transferGroupId:\s*groupId/)
    expect(code).toMatch(/pendingTransfer:\s*false/)
  })
})
