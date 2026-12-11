// ⭐⭐ R141 — a parte PURA do cupom (Sprint Admin v3, 08/12/2026; lei docs/admin-referencia-v4.html v3).
// P-4 duração (1º ciclo · N meses · pra sempre) com relógio SIMULADO, a porta do benefício por plano, o status
// CALCULADO na leitura (P-5) e o contrato que guarda o CHEIO (o desconto nunca entra duas vezes).
import { describe, expect, test } from 'vitest'
import { efeitoDoCupom, ancoraDaDuracao, descontoAteAncorado, statusLido, rotuloDaDuracao } from '../efeito'
import { valorDaFatura, beneficiosDaAssinatura, valorDoCheckout, somarMeses, fimDoPeriodo } from '@/lib/cobranca/regua'
import { contratoNaAtivacao } from '@/lib/planos/contrato'
import { decideCouponValidity } from '../validate'
import { previaDoCupom } from '@/app/admin/sala-de-cupons/sala-cupons'

const cupom = (o: Partial<Parameters<typeof efeitoDoCupom>[0]> = {}) => ({
  code: 'BEMVINDO20', type: 'PERCENTAGE', value: 20, freeMonths: null, duracao: 'MESES', duracaoMeses: 3, planoCodigo: 'controle', ...o,
})
const INICIO = new Date('2091-03-10T15:00:00.000Z') // o 1º ciclo PAGO

/** a régua de verdade, ciclo a ciclo, com a duração ancorada no 1º pago */
function faturas(c: ReturnType<typeof cupom>, n: number, ciclo: 'MONTHLY' | 'YEARLY' = 'MONTHLY', preco = 99) {
  const e = efeitoDoCupom(c, { trialEndsAt: new Date('2091-03-01T00:00:00Z') })
  const descontoAte = e.descontoAncorar ? descontoAteAncorado(e.descontoAncorar, INICIO, ciclo) : null
  const sub = { descontoTipo: e.descontoTipo ?? null, descontoValor: e.descontoValor ?? null, descontoAte, mesesGratisAte: e.mesesGratisAte ?? null, descontoOrigem: e.descontoOrigem, descontoPlano: e.descontoPlano }
  const out: number[] = []
  let ini = INICIO
  for (let i = 0; i < n; i++) {
    out.push(valorDaFatura(preco, ciclo, beneficiosDaAssinatura(sub, 'controle'), ini).valor)
    ini = fimDoPeriodo(ini, ciclo)
  }
  return out
}

describe('P-4 · a duração do desconto (relógio simulado, ciclo a ciclo)', () => {
  test('1º ciclo desconta SÓ o 1º', () => {
    expect(faturas(cupom({ duracao: 'PRIMEIRO_CICLO', duracaoMeses: null }), 4)).toEqual([79.2, 99, 99, 99])
  })
  test('N meses (3) expira em 3: ciclos 1..3 descontam, o 4º volta ao cheio', () => {
    expect(faturas(cupom(), 5)).toEqual([79.2, 79.2, 79.2, 99, 99])
  })
  test('pra sempre não expira (24 ciclos)', () => {
    expect(new Set(faturas(cupom({ duracao: 'PRA_SEMPRE', duracaoMeses: null }), 24))).toEqual(new Set([79.2]))
  })
  test('1º ciclo no ANUAL: só a 1ª anuidade', () => {
    expect(faturas(cupom({ duracao: 'PRIMEIRO_CICLO', duracaoMeses: null }), 2, 'YEARLY', 990)).toEqual([792, 990])
  })
  test('âncora: PRA_SEMPRE não precisa; MESES:n e 1º ciclo viram data a partir do 1º pago', () => {
    expect(ancoraDaDuracao('PRA_SEMPRE', null)).toBeNull()
    expect(ancoraDaDuracao('MESES', 3)).toBe('MESES:3')
    expect(() => ancoraDaDuracao('MESES', null)).toThrow()
    expect(descontoAteAncorado('MESES:3', INICIO, 'MONTHLY').toISOString()).toBe(somarMeses(INICIO, 3).toISOString())
    expect(descontoAteAncorado('PRIMEIRO_CICLO', INICIO, 'MONTHLY').toISOString()).toBe(fimDoPeriodo(INICIO, 'MONTHLY').toISOString())
  })
})

describe('o efeito na assinatura = os campos que a régua JÁ lê + o carimbo', () => {
  test('% → PERCENT · R$ → FIXO · carimbo CUPOM:CÓDIGO · plano · duração pendente', () => {
    expect(efeitoDoCupom(cupom(), { trialEndsAt: null })).toEqual({
      descontoTipo: 'PERCENT', descontoValor: 20, descontoAte: null, descontoOrigem: 'CUPOM:BEMVINDO20', descontoPlano: 'controle', descontoAncorar: 'MESES:3',
    })
    expect(efeitoDoCupom(cupom({ type: 'FIXED_AMOUNT', value: 30, planoCodigo: null, duracao: 'PRA_SEMPRE', duracaoMeses: null }), { trialEndsAt: null }).descontoTipo).toBe('FIXO')
  })
  test('meses grátis → mesesGratisAte = o fim do trial já esticado pelo bônus (as faturas ali são CORTESIA)', () => {
    const fim = new Date('2091-05-01T00:00:00Z')
    const e = efeitoDoCupom(cupom({ type: 'FREE_MONTHS', value: 0, freeMonths: 2, duracao: 'PRA_SEMPRE', duracaoMeses: null }), { trialEndsAt: fim })
    expect(e.mesesGratisAte).toEqual(fim)
    expect(e.descontoTipo).toBeUndefined()
    const v = valorDaFatura(99, 'MONTHLY', beneficiosDaAssinatura({ descontoTipo: null, descontoValor: null, descontoAte: null, mesesGratisAte: fim, descontoOrigem: e.descontoOrigem, descontoPlano: null }, 'controle'), INICIO)
    expect(v).toMatchObject({ valor: 0, cortesia: true })
    expect(v.descricao).toContain('CUPOM:BEMVINDO20')
  })
  test('FUNDADOR100 (100% pra sempre, todos os planos) → toda fatura CORTESIA carimbada', () => {
    const e = efeitoDoCupom({ code: 'FUNDADOR100', type: 'PERCENTAGE', value: 100, freeMonths: null, duracao: 'PRA_SEMPRE', duracaoMeses: null, planoCodigo: null }, { trialEndsAt: null })
    const sub = { descontoTipo: e.descontoTipo!, descontoValor: e.descontoValor!, descontoAte: null, mesesGratisAte: null, descontoOrigem: e.descontoOrigem, descontoPlano: null }
    for (const plano of ['inicio', 'controle', 'inteligencia', 'performance']) {
      const v = valorDoCheckout(sub, plano, 'MONTHLY', 199, INICIO)
      expect(v).toMatchObject({ valor: 0, cortesia: true })
      expect(v.descricao).toBe('desconto 100% pra sempre · CUPOM:FUNDADOR100')
    }
  })
})

describe('a descrição nunca promete mais que a duração (achado vivo de 08/12: "pra sempre" num cupom de 3 meses)', () => {
  const pendente = { descontoTipo: 'PERCENT', descontoValor: 20, descontoAte: null, mesesGratisAte: null, descontoOrigem: 'CUPOM:BEMVINDO20', descontoPlano: 'controle' }
  test('MESES:3 pendente → o checkout já diz "até <início + 3 meses>"', () => {
    const v = valorDoCheckout({ ...pendente, descontoAncorar: 'MESES:3' }, 'controle', 'MONTHLY', 99, INICIO)
    expect(v.valor).toBe(79.2)
    expect(v.descricao).toBe('desconto 20% até 2091-06-10 · CUPOM:BEMVINDO20')
  })
  test('1º ciclo pendente → "até <fim do 1º ciclo>"; pra sempre segue "pra sempre"', () => {
    expect(valorDoCheckout({ ...pendente, descontoAncorar: 'PRIMEIRO_CICLO' }, 'controle', 'MONTHLY', 99, INICIO).descricao).toBe('desconto 20% até 2091-04-10 · CUPOM:BEMVINDO20')
    expect(valorDoCheckout({ ...pendente, descontoAncorar: null }, 'controle', 'MONTHLY', 99, INICIO).descricao).toBe('desconto 20% pra sempre · CUPOM:BEMVINDO20')
  })
})

describe('R141③ — cupom com PLANO só vale se o plano casar', () => {
  const sub = { descontoTipo: 'PERCENT', descontoValor: 20, descontoAte: null, mesesGratisAte: null, descontoOrigem: 'CUPOM:BEMVINDO20', descontoPlano: 'controle' }
  test('plano certo desconta; outro plano paga cheio', () => {
    expect(valorDoCheckout(sub, 'controle', 'MONTHLY', 99, INICIO).valor).toBe(79.2)
    expect(valorDoCheckout(sub, 'inteligencia', 'MONTHLY', 199, INICIO)).toMatchObject({ valor: 199, desconto: 0, descricao: null })
  })
  test('cortesia da FICHA (sem origem de cupom) vale em qualquer plano', () => {
    expect(valorDoCheckout({ ...sub, descontoOrigem: null }, 'inteligencia', 'MONTHLY', 199, INICIO).valor).toBe(159.2)
  })
})

describe('o contrato guarda o CHEIO (o desconto nunca entra duas vezes)', () => {
  const versoes = [{ versaoId: 'v-controle', precoMensal: 99, precoAnual: 990 }]
  const ben = { descontoTipo: 'PERCENT', descontoValor: 20, descontoAte: null, mesesGratisAte: null, origem: 'CUPOM:BEMVINDO20' }
  const sub = { planId: 'inteligencia', precoContratado: null, cicloContratado: null }
  test('pelo cheio DECLARADO no checkout (|cheio:99.00)', () => {
    expect(contratoNaAtivacao(sub, { planId: 'controle', ciclo: 'MONTHLY' }, 79.2, [], INICIO, ben, 99)).toMatchObject({ precoContratado: 99, planoCatalogoId: null })
  })
  test('sem o declarado: a versão cujo valor COM o benefício bate', () => {
    expect(contratoNaAtivacao(sub, { planId: 'controle', ciclo: 'MONTHLY' }, 79.2, versoes, INICIO, ben)).toMatchObject({ precoContratado: 99, planoCatalogoId: 'v-controle' })
  })
  test('e a régua em cima do contrato cobra 79,20 — não 63,36', () => {
    const c = contratoNaAtivacao(sub, { planId: 'controle', ciclo: 'MONTHLY' }, 79.2, versoes, INICIO, ben, 99)!
    expect(valorDaFatura(c.precoContratado, 'MONTHLY', ben, INICIO).valor).toBe(79.2)
  })
  test('sem benefício: igual a antes (o cobrado)', () => {
    expect(contratoNaAtivacao(sub, { planId: 'controle', ciclo: 'MONTHLY' }, 99, versoes, INICIO)).toMatchObject({ precoContratado: 99, planoCatalogoId: 'v-controle' })
  })
})

describe('P-5 · EXPIRADO de verdade: calculado na leitura', () => {
  const agora = new Date('2026-12-08T15:00:00Z')
  const base = { status: 'ACTIVE', validUntil: null as Date | null, maxUses: null as number | null, currentUses: 0 }
  test('vencido nunca-pausado → EXPIRED (o gravado diz ACTIVE)', () => {
    expect(statusLido({ ...base, validUntil: new Date('2026-12-01T00:00:00Z') }, agora)).toBe('EXPIRED')
  })
  test('esgotado → EXHAUSTED; limite alargado pelo editar → volta a ATIVO (o rótulo velho não manda)', () => {
    expect(statusLido({ ...base, maxUses: 3, currentUses: 3 }, agora)).toBe('EXHAUSTED')
    expect(statusLido({ ...base, status: 'EXHAUSTED', maxUses: 10, currentUses: 3 }, agora)).toBe('ACTIVE')
    expect(decideCouponValidity({ status: 'EXHAUSTED', validFrom: new Date(0), validUntil: null, maxUses: 10, currentUses: 3 }, agora)).toBeNull()
  })
  test('desativado é final; pausado segue pausado', () => {
    expect(statusLido({ ...base, status: 'DEACTIVATED', validUntil: new Date(0) }, agora)).toBe('DEACTIVATED')
    expect(statusLido({ ...base, status: 'PAUSED' }, agora)).toBe('PAUSED')
  })
})

describe('a prévia viva e o rótulo da duração (o que a sala mostra)', () => {
  test('BEMVINDO20 → 20% por 3 meses · só plano Controle · até 31/01/27', () => {
    const f = { code: 'BEMVINDO20', description: '', type: 'PERCENTAGE' as const, value: '20', freeMonths: '', duracao: 'MESES' as const, duracaoMeses: '3', planoCodigo: 'controle', validUntil: '2027-01-31', maxUses: '50', maxUsesPerUser: '1' }
    expect(previaDoCupom(f, (c) => (c === 'controle' ? 'Controle' : c))).toBe('BEMVINDO20 → 20% por 3 meses · só plano Controle · até 31/01/27')
  })
  test('rótulos: 1º ciclo · 3 meses · pra sempre · meses grátis', () => {
    expect(rotuloDaDuracao({ type: 'PERCENTAGE', duracao: 'PRIMEIRO_CICLO', duracaoMeses: null, freeMonths: null })).toBe('1º ciclo')
    expect(rotuloDaDuracao({ type: 'PERCENTAGE', duracao: 'MESES', duracaoMeses: 3, freeMonths: null })).toBe('3 meses')
    expect(rotuloDaDuracao({ type: 'PERCENTAGE', duracao: 'PRA_SEMPRE', duracaoMeses: null, freeMonths: null })).toBe('pra sempre')
    expect(rotuloDaDuracao({ type: 'FREE_MONTHS', duracao: 'PRA_SEMPRE', duracaoMeses: null, freeMonths: 2 })).toBe('2 meses')
  })
})
