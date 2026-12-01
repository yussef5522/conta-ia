// Sprint A-effected — testes do reconcileTransactions + undoReconciliation.
//
// Cobre:
//   - CLASSIC: PAYABLE → EFFECTED + link (preserva comportamento Sprint 4.0.2)
//   - ORPHAN: EFFECTED + sem link → cria link + backfill cooperativo OFX
//   - Validações: valor exato, janela 5d, direção, multi-tenant
//   - Undo CLASSIC restaura lifecycle/dates
//   - Undo ORPHAN restaura categoryId/supplierId do OFX via audit metadata

import { describe, it, expect, beforeEach, vi } from 'vitest'

const findUniqueMock = vi.fn()
const updateMock = vi.fn()
const findFirstMock = vi.fn()

vi.mock('@/lib/db', () => ({
  prisma: {
    transaction: {
      findUnique: (...args: unknown[]) => findUniqueMock(...args),
      update: (...args: unknown[]) => updateMock(...args),
    },
    auditLog: { findFirst: (...args: unknown[]) => findFirstMock(...args) },
    $transaction: async (fn: (trx: unknown) => unknown) =>
      fn({
        transaction: {
          update: (...args: unknown[]) => updateMock(...args),
          // ⭐ R88 (30/11) — o undo procura o filho de juros/multa deste casar (aqui: nenhum)
          findMany: async () => [],
        },
      }),
  },
}))

const logAuditMock = vi.fn()
vi.mock('@/lib/audit', () => ({ logAudit: (...args: unknown[]) => logAuditMock(...args) }))

import {
  reconcileTransactions,
  undoReconciliation,
  ReconciliationError,
} from '@/lib/conciliacao/reconcile'

const utc = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d))

const FAKE_COMPANY = 'cmp-cacula'
const FAKE_BANK = 'ba-banrisul'

const fakeCtxPermissionMock = vi.fn()
const fakeCtx = {
  company: { id: FAKE_COMPANY },
  requirePermission: fakeCtxPermissionMock,
} as unknown as Parameters<typeof reconcileTransactions>[1]

const baseOFX: {
  id: string
  lifecycle: string
  reconciledWithId: string | null
  bankAccountId: string
  bankAccount: { companyId: string }
  reconciledFrom: { id: string }[]
  description: string
  amount: number
  type: string
  date: Date
  categoryId: string | null
  supplierId: string | null
} = {
  id: 'ofx-nestle',
  lifecycle: 'EFFECTED',
  reconciledWithId: null,
  bankAccountId: FAKE_BANK,
  bankAccount: { companyId: FAKE_COMPANY },
  reconciledFrom: [], // Sprint A-effected Fase 2-fix — OFX limpa (sem reverso)
  description: 'NESTLE BRASIL LTDA - Pagamento',
  amount: 105.86,
  type: 'DEBIT',
  date: utc(2026, 5, 3),
  categoryId: null,
  supplierId: null,
}

const baseCandidatePayable: {
  id: string
  lifecycle: string
  reconciledWithId: string | null
  bankAccountId: string | null
  bankAccount: { companyId: string } | null
  supplier: { companyId: string } | null
  customer: { companyId: string } | null
  category: { companyId: string } | null
  description: string
  amount: number
  type: string
  date: Date
  dueDate: Date | null
  paymentDate: Date | null
  status: string
  origin: string
  categoryId: string | null
  supplierId: string | null
} = {
  id: 'pay-nestle',
  lifecycle: 'PAYABLE',
  reconciledWithId: null,
  bankAccountId: null,
  bankAccount: null,
  supplier: { companyId: FAKE_COMPANY },
  customer: null,
  category: null,
  description: 'Nestle Brasil Ltda',
  amount: 105.86,
  type: 'DEBIT',
  date: utc(2026, 5, 3),
  dueDate: utc(2026, 5, 3),
  paymentDate: null,
  status: 'PENDING',
  origin: 'IMPORT_EXCEL',
  categoryId: 'cat-alimentacao',
  supplierId: 'sup-nestle',
}

const baseCandidateOrphan = {
  ...baseCandidatePayable,
  id: 'orphan-nestle',
  lifecycle: 'EFFECTED',
  paymentDate: utc(2026, 5, 3),
  status: 'RECONCILED', // estado inconsistente histórico
}

function mockBothFinds(ofx: typeof baseOFX, candidate: typeof baseCandidatePayable) {
  findUniqueMock.mockReset()
  findUniqueMock.mockResolvedValueOnce(ofx)
  findUniqueMock.mockResolvedValueOnce(candidate)
}

beforeEach(() => {
  findUniqueMock.mockReset()
  updateMock.mockReset()
  findFirstMock.mockReset()
  logAuditMock.mockReset()
  fakeCtxPermissionMock.mockReset()
  updateMock.mockImplementation(({ data, where }: { data: Record<string, unknown>; where: { id: string } }) =>
    Promise.resolve({ id: where.id, ...data }),
  )
})

// ============================================================================
// CLASSIC MODE — Sprint 4.0.2 (regressão)
// ============================================================================
describe('reconcileTransactions — CLASSIC (PAYABLE → EFFECTED)', () => {
  it('PAYABLE pendente vira EFFECTED + link + paymentDate=OFX.date', async () => {
    mockBothFinds(baseOFX, baseCandidatePayable)

    await reconcileTransactions(
      { ofxTransactionId: 'ofx-nestle', candidateId: 'pay-nestle' },
      fakeCtx,
    )

    // Update no candidato com lifecycle=EFFECTED, paymentDate=OFX.date, link
    const candidateCall = updateMock.mock.calls.find(
      (c) => c[0].where.id === 'pay-nestle',
    )
    expect(candidateCall![0].data).toMatchObject({
      lifecycle: 'EFFECTED',
      paymentDate: baseOFX.date,
      date: baseOFX.date,
      bankAccountId: FAKE_BANK,
      reconciledWithId: 'ofx-nestle',
      status: 'RECONCILED',
    })

    // Audit com mode=CLASSIC
    expect(logAuditMock).toHaveBeenCalled()
    const auditEntry = logAuditMock.mock.calls[0][1]
    expect(auditEntry.metadata.mode).toBe('CLASSIC')
  })
})

// ============================================================================
// ORPHAN MODE — Sprint A-effected (NOVO)
// ============================================================================
describe('reconcileTransactions — ORPHAN (EFFECTED órfão → link + cooperativo)', () => {
  it('EFFECTED órfão Excel: cria SÓ link + status=RECONCILED', async () => {
    mockBothFinds(baseOFX, baseCandidateOrphan)

    await reconcileTransactions(
      { ofxTransactionId: 'ofx-nestle', candidateId: 'orphan-nestle' },
      fakeCtx,
    )

    const candidateCall = updateMock.mock.calls.find(
      (c) => c[0].where.id === 'orphan-nestle',
    )
    expect(candidateCall![0].data).toMatchObject({
      reconciledWithId: 'ofx-nestle',
      status: 'RECONCILED',
    })
    // Crítico: NÃO toca em lifecycle, paymentDate, date, bankAccountId
    expect(candidateCall![0].data).not.toHaveProperty('lifecycle')
    expect(candidateCall![0].data).not.toHaveProperty('paymentDate')
    expect(candidateCall![0].data).not.toHaveProperty('date')
    expect(candidateCall![0].data).not.toHaveProperty('bankAccountId')
  })

  it('OFX sem categoryId/supplierId → BACKFILL cooperativo da Excel + sobe status (Sprint Escada-Status)', async () => {
    mockBothFinds(baseOFX, baseCandidateOrphan) // OFX null cat/sup; Excel com ambos

    await reconcileTransactions(
      { ofxTransactionId: 'ofx-nestle', candidateId: 'orphan-nestle' },
      fakeCtx,
    )

    const ofxCall = updateMock.mock.calls.find((c) => c[0].where.id === 'ofx-nestle')
    expect(ofxCall).toBeDefined()
    // Sprint Escada-Status (28/06/2026): quando categoryId é backfilled,
    // status sobe pra RECONCILED na mesma operação. Sem isso, OFX ficava
    // PENDING com categoria (estado invertido) — 43 das 57 tx Cacula.
    expect(ofxCall![0].data).toEqual({
      categoryId: 'cat-alimentacao',
      supplierId: 'sup-nestle',
      status: 'RECONCILED',
    })
  })

  it('OFX JÁ TEM categoryId → NÃO sobrescreve + NÃO sobe status (só supplierId, escada permanece)', async () => {
    const ofxComCategoria = { ...baseOFX, categoryId: 'cat-existente' }
    mockBothFinds(ofxComCategoria, baseCandidateOrphan)

    await reconcileTransactions(
      { ofxTransactionId: 'ofx-nestle', candidateId: 'orphan-nestle' },
      fakeCtx,
    )

    const ofxCall = updateMock.mock.calls.find((c) => c[0].where.id === 'ofx-nestle')
    // Só backfilla supplier (categoria já existe no OFX). Status só sobe
    // quando ofxBackfill inclui categoryId — só supplierId mantém status atual.
    if (ofxCall) {
      expect(ofxCall[0].data).not.toHaveProperty('categoryId')
      expect(ofxCall[0].data).not.toHaveProperty('status')
      expect(ofxCall[0].data).toEqual({ supplierId: 'sup-nestle' })
    }
  })

  it('OFX JÁ TEM ambos → SEM update no OFX (zero side-effect)', async () => {
    const ofxCompleto = { ...baseOFX, categoryId: 'cat-x', supplierId: 'sup-x' }
    mockBothFinds(ofxCompleto, baseCandidateOrphan)

    await reconcileTransactions(
      { ofxTransactionId: 'ofx-nestle', candidateId: 'orphan-nestle' },
      fakeCtx,
    )

    const ofxCall = updateMock.mock.calls.find((c) => c[0].where.id === 'ofx-nestle')
    expect(ofxCall).toBeUndefined() // Nenhum update no OFX
  })

  it('audit metadata salva ofxBefore + ofxBackfilled + candidateStatusBefore (pra undo)', async () => {
    mockBothFinds(baseOFX, baseCandidateOrphan)

    await reconcileTransactions(
      { ofxTransactionId: 'ofx-nestle', candidateId: 'orphan-nestle' },
      fakeCtx,
    )

    const auditEntry = logAuditMock.mock.calls[0][1]
    expect(auditEntry.metadata).toMatchObject({
      mode: 'EFFECTED_ORPHAN',
      ofxTransactionId: 'ofx-nestle',
      ofxBefore: { categoryId: null, supplierId: null },
      ofxBackfilled: { categoryId: 'cat-alimentacao', supplierId: 'sup-nestle' },
      candidateStatusBefore: 'RECONCILED',
    })
  })

  it('rejeita ORPHAN com origin=OFX (nunca OFX-vs-OFX)', async () => {
    const ofxAsOrphan = { ...baseCandidateOrphan, origin: 'OFX' }
    mockBothFinds(baseOFX, ofxAsOrphan)

    await expect(
      reconcileTransactions(
        { ofxTransactionId: 'ofx-nestle', candidateId: 'orphan-nestle' },
        fakeCtx,
      ),
    ).rejects.toThrow(ReconciliationError)
  })

  it('rejeita ORPHAN com direção divergente (OFX DEBIT vs Excel CREDIT)', async () => {
    const orphanCREDIT = { ...baseCandidateOrphan, type: 'CREDIT' }
    mockBothFinds(baseOFX, orphanCREDIT) // OFX DEBIT vs candidato CREDIT

    await expect(
      reconcileTransactions(
        { ofxTransactionId: 'ofx-nestle', candidateId: 'orphan-nestle' },
        fakeCtx,
      ),
    ).rejects.toThrow(/Direção divergente/)
  })
})

// ============================================================================
// Pré-validações cumulativas (Sprint A-effected)
// ============================================================================
describe('reconcileTransactions — pré-validações de defesa em profundidade', () => {
  it('rejeita valor divergente ≥ R$ 0,01', async () => {
    const orphanDiff = { ...baseCandidateOrphan, amount: 110 } // diff 4,14
    mockBothFinds(baseOFX, orphanDiff)

    await expect(
      reconcileTransactions(
        { ofxTransactionId: 'ofx-nestle', candidateId: 'orphan-nestle' },
        fakeCtx,
      ),
    ).rejects.toThrow(/Valor divergente/)
  })

  it('aceita valor com diff < R$ 0,01 (arredondamento)', async () => {
    const orphanQuaseExato = { ...baseCandidateOrphan, amount: 105.865 }
    mockBothFinds(baseOFX, orphanQuaseExato)

    await expect(
      reconcileTransactions(
        { ofxTransactionId: 'ofx-nestle', candidateId: 'orphan-nestle' },
        fakeCtx,
      ),
    ).resolves.toBeDefined()
  })

  it('rejeita datas > 5 dias', async () => {
    const orphanLonge = { ...baseCandidateOrphan, paymentDate: utc(2026, 5, 15) } // 12 dias depois
    mockBothFinds(baseOFX, orphanLonge)

    await expect(
      reconcileTransactions(
        { ofxTransactionId: 'ofx-nestle', candidateId: 'orphan-nestle' },
        fakeCtx,
      ),
    ).rejects.toThrow(/Datas distantes/)
  })

  it('aceita ±5 dias exatos', async () => {
    const orphanLimite = { ...baseCandidateOrphan, paymentDate: utc(2026, 5, 8) } // +5d
    mockBothFinds(baseOFX, orphanLimite)
    await expect(
      reconcileTransactions(
        { ofxTransactionId: 'ofx-nestle', candidateId: 'orphan-nestle' },
        fakeCtx,
      ),
    ).resolves.toBeDefined()
  })

  it('force=true pula as pré-validações (uso interno em backfill)', async () => {
    const orphanLonge = { ...baseCandidateOrphan, paymentDate: utc(2026, 6, 1) } // +29d
    mockBothFinds(baseOFX, orphanLonge)
    await expect(
      reconcileTransactions(
        { ofxTransactionId: 'ofx-nestle', candidateId: 'orphan-nestle', force: true },
        fakeCtx,
      ),
    ).resolves.toBeDefined()
  })
})

// ============================================================================
// Multi-tenant
// ============================================================================
describe('reconcileTransactions — multi-tenant guard', () => {
  it('rejeita OFX e candidato de empresas diferentes', async () => {
    const ofxOutraEmpresa = {
      ...baseOFX,
      bankAccount: { companyId: 'cmp-OUTRA' },
    }
    mockBothFinds(ofxOutraEmpresa, baseCandidateOrphan)

    await expect(
      reconcileTransactions(
        { ofxTransactionId: 'ofx-nestle', candidateId: 'orphan-nestle' },
        fakeCtx,
      ),
    ).rejects.toThrow(/empresas diferentes/)
  })
})

// ============================================================================
// Sprint A-effected Fase 2-fix — reverse link (caso Lamana)
// ============================================================================
describe('reconcileTransactions — rejeita OFX já com Excel apontando (reverso)', () => {
  it('OFX com reconciledFrom não-vazio → erro "link reverso"', async () => {
    // Cenário Lamana: OFX já está conciliada com Excel #1. Excel #2 tenta
    // conciliar a mesma OFX. Deve falhar com mensagem explícita ANTES da
    // UNIQUE constraint do banco.
    const ofxOcupada = {
      ...baseOFX,
      reconciledFrom: [{ id: 'excel-ja-pareada' }],
    }
    mockBothFinds(ofxOcupada, baseCandidateOrphan)

    await expect(
      reconcileTransactions(
        { ofxTransactionId: 'ofx-nestle', candidateId: 'orphan-nestle' },
        fakeCtx,
      ),
    ).rejects.toThrow(/link reverso/)
  })
})

// ============================================================================
// UNDO — restaura estado anterior
// ============================================================================
describe('undoReconciliation — CLASSIC undo', () => {
  it('restaura lifecycle PAYABLE + paymentDate=null + sem link', async () => {
    findUniqueMock.mockResolvedValueOnce({
      ...baseCandidatePayable,
      lifecycle: 'EFFECTED', // estado conciliado
      reconciledWithId: 'ofx-nestle',
      paymentDate: utc(2026, 5, 3),
      bankAccountId: FAKE_BANK,
      bankAccount: { companyId: FAKE_COMPANY },
    })
    findFirstMock.mockResolvedValue({
      fieldsChanged: JSON.stringify({
        lifecycle: { before: 'PAYABLE', after: 'EFFECTED' },
      }),
      metadata: JSON.stringify({ mode: 'CLASSIC' }),
    })

    await undoReconciliation('pay-nestle', fakeCtx)

    const restore = updateMock.mock.calls.find((c) => c[0].where.id === 'pay-nestle')
    expect(restore![0].data).toMatchObject({
      lifecycle: 'PAYABLE',
      paymentDate: null,
      bankAccountId: null,
      reconciledWithId: null,
      status: 'PENDING',
    })
  })
})

describe('undoReconciliation — ORPHAN undo (Sprint A-effected)', () => {
  it('limpa link + restaura status + restaura OFX cat/sup do audit', async () => {
    findUniqueMock.mockResolvedValueOnce({
      ...baseCandidateOrphan,
      reconciledWithId: 'ofx-nestle',
      bankAccount: null,
      supplier: { companyId: FAKE_COMPANY },
      customer: null,
      category: null,
    })
    findFirstMock.mockResolvedValue({
      fieldsChanged: JSON.stringify({
        reconciledWithId: { before: null, after: 'ofx-nestle' },
        status: { before: 'RECONCILED', after: 'RECONCILED' },
      }),
      metadata: JSON.stringify({
        mode: 'EFFECTED_ORPHAN',
        ofxTransactionId: 'ofx-nestle',
        ofxBefore: { categoryId: null, supplierId: null },
        ofxBackfilled: { categoryId: 'cat-alimentacao', supplierId: 'sup-nestle' },
        candidateStatusBefore: 'PENDING',
      }),
    })

    await undoReconciliation('orphan-nestle', fakeCtx)

    // Excel: limpa link + status volta pra PENDING
    // Sprint A-effected Fase B.3: também limpa reconcileGroupId (no caso single
    // já era null, mas o update propaga pra garantir consistência pós-N:1).
    const excelCall = updateMock.mock.calls.find((c) => c[0].where.id === 'orphan-nestle')
    expect(excelCall![0].data).toEqual({
      reconciledWithId: null,
      reconcileGroupId: null,
      status: 'PENDING',
    })
    // OFX: restaura categoryId/supplierId pro NULL anterior
    // ⭐ R115 (01/12) — e o STATUS volta junto (antes a linha ficava RECONCILED pra sempre). Este
    // audit é do formato ANTIGO (sem `ofxBefore.status`): deriva da categoria devolvida (null → PENDING).
    const ofxCall = updateMock.mock.calls.find((c) => c[0].where.id === 'ofx-nestle')
    expect(ofxCall![0].data).toEqual({
      categoryId: null,
      status: 'PENDING',
      supplierId: null,
    })
  })

  it('ORPHAN undo SEM backfill prévio → NÃO mexe no OFX', async () => {
    findUniqueMock.mockResolvedValueOnce({
      ...baseCandidateOrphan,
      reconciledWithId: 'ofx-nestle',
      bankAccount: null,
      supplier: { companyId: FAKE_COMPANY },
      customer: null,
      category: null,
    })
    findFirstMock.mockResolvedValue({
      fieldsChanged: JSON.stringify({}),
      metadata: JSON.stringify({
        mode: 'EFFECTED_ORPHAN',
        ofxTransactionId: 'ofx-nestle',
        ofxBefore: { categoryId: 'x', supplierId: 'y' },
        ofxBackfilled: {}, // vazio
        candidateStatusBefore: 'RECONCILED',
      }),
    })

    await undoReconciliation('orphan-nestle', fakeCtx)

    const ofxCall = updateMock.mock.calls.find((c) => c[0].where.id === 'ofx-nestle')
    expect(ofxCall).toBeUndefined()
  })

  it('rejeita undo se não há audit log', async () => {
    findUniqueMock.mockResolvedValueOnce({
      ...baseCandidateOrphan,
      reconciledWithId: 'ofx-x',
      bankAccount: null,
      supplier: { companyId: FAKE_COMPANY },
      customer: null,
      category: null,
    })
    findFirstMock.mockResolvedValue(null)

    await expect(undoReconciliation('orphan-nestle', fakeCtx)).rejects.toThrow(
      /audit log da conciliação não encontrado/,
    )
  })

  it('rejeita undo se tx não está conciliada', async () => {
    findUniqueMock.mockResolvedValueOnce({
      ...baseCandidateOrphan,
      reconciledWithId: null,
      bankAccount: null,
      supplier: { companyId: FAKE_COMPANY },
      customer: null,
      category: null,
    })

    await expect(undoReconciliation('orphan-nestle', fakeCtx)).rejects.toThrow(
      /não está conciliada/,
    )
  })
})

// ────────────────────────────────────────────────────────────────
// ⭐⭐ O CASO CANCIAN (07/09/2026) — a costura que só existia como script.
//
// Duas travas reais impediam o gesto pela tela, e as duas estão medidas em prod:
//   1. a conta a pagar nasce da conferência de NF-e → `origin: 'ESTOQUE_NF'`, e o
//      modo ÓRFÃO só aceitava IMPORT_EXCEL/MANUAL;
//   2. o boleto era R$ 230,81 e o banco debitou R$ 232,81 → R$ 2,00 de juros, e a
//      trava de valor exige diferença < R$ 0,01.
//
// ⛔ A saída NÃO é afrouxar a trava: é exigir que o dono confirme O NÚMERO EXATO.
// ────────────────────────────────────────────────────────────────

const cancianOFX = {
  ...baseOFX,
  id: 'ofx-cancian',
  description: 'CARLOS CANCIAN CIA LTDA - Pagamento',
  amount: 232.81,
  date: utc(2026, 7, 31),
}
const cancianExPayable = {
  ...baseCandidateOrphan,
  id: 'exp-cancian',
  description: 'CARLOS CANCIAN E CIA LTDA — NF 834771 (parcela 001)',
  amount: 230.81,
  origin: 'ESTOQUE_NF',
  date: utc(2026, 7, 29),
  dueDate: utc(2026, 7, 29),
  paymentDate: utc(2026, 7, 29),
  notes: 'Gerada pelo estoque na conferência da NF-e 4326089...',
}

describe('o caso Cancian — ex-payable de NF-e com juros de boleto', () => {
  it('⛔ REPONDO A TRAVA 1: ESTOQUE_NF fora das origens órfãs → recusa', async () => {
    mockBothFinds(cancianOFX, { ...cancianExPayable, origin: 'ESTOQUE_XYZ' })
    await expect(
      reconcileTransactions(
        { ofxTransactionId: 'ofx-cancian', candidateId: 'exp-cancian', diferencaAceita: 2 },
        fakeCtx,
      ),
    ).rejects.toThrow(ReconciliationError)
  })

  it('⛔ REPONDO A TRAVA 2: sem confirmar a diferença, os R$ 2,00 barram a costura', async () => {
    mockBothFinds(cancianOFX, cancianExPayable)
    await expect(
      reconcileTransactions(
        { ofxTransactionId: 'ofx-cancian', candidateId: 'exp-cancian' },
        fakeCtx,
      ),
    ).rejects.toThrow(/diferença de R\$ 2\.00/)
  })

  it('⛔⛔ CONFIRMAR O NÚMERO ERRADO NÃO PASSA — não é um force disfarçado', async () => {
    mockBothFinds(cancianOFX, cancianExPayable)
    await expect(
      reconcileTransactions(
        { ofxTransactionId: 'ofx-cancian', candidateId: 'exp-cancian', diferencaAceita: 50 },
        fakeCtx,
      ),
    ).rejects.toThrow(ReconciliationError)
  })

  it('⭐ confirmando os R$ 2,00 exatos, a ex-payable liquida VINCULADA', async () => {
    mockBothFinds(cancianOFX, cancianExPayable)
    await reconcileTransactions(
      { ofxTransactionId: 'ofx-cancian', candidateId: 'exp-cancian', diferencaAceita: 2 },
      fakeCtx,
    )
    const call = updateMock.mock.calls.find(
      (c) => (c[0] as { where: { id: string } }).where.id === 'exp-cancian',
    ) as [{ data: Record<string, unknown> }] | undefined
    expect(call).toBeDefined()
    const data = call![0].data
    expect(data.reconciledWithId).toBe('ofx-cancian')
    expect(data.status).toBe('RECONCILED')
    // ⚠️ ÓRFÃO NÃO MEXE NA VERDADE CONTÁBIL da conta: nada de lifecycle/valor/data
    expect(data.lifecycle).toBeUndefined()
    expect(data.amount).toBeUndefined()
    expect(data.paymentDate).toBeUndefined()
    // ⭐ e o rastro da diferença fica escrito NA CONTA, preservando a nota antiga
    expect(String(data.notes)).toContain('Gerada pelo estoque')
    expect(String(data.notes)).toContain('juros/tarifa de boleto')
    expect(String(data.notes)).toContain('2.00')
  })

  it('⚠️ diferença ZERO não escreve rastro de juros (não inventa o que não houve)', async () => {
    mockBothFinds(cancianOFX, { ...cancianExPayable, amount: 232.81 })
    await reconcileTransactions(
      { ofxTransactionId: 'ofx-cancian', candidateId: 'exp-cancian', diferencaAceita: 0 },
      fakeCtx,
    )
    const call = updateMock.mock.calls.find(
      (c) => (c[0] as { where: { id: string } }).where.id === 'exp-cancian',
    ) as [{ data: Record<string, unknown> }] | undefined
    expect(call![0].data.notes).toBeUndefined()
  })
})
