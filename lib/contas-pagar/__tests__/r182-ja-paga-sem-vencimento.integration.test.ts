/**
 * ⭐⭐ R182 (12/12/2026) — CONTA JÁ PAGA NÃO PEDE VENCIMENTO.
 *
 * O defeito real (print do dono, 12/12 20:07, CRIAR CONTA A PAGAR): "JÁ PAGUEI ESTA CONTA" ligado + PAGA EM = 11/12/2026
 * e a tela travava em "faltou: vencimento" — a validação exigia um campo que esse modo não usa.
 * Causa: `faltasLocais` (porta-form) exigia `vencimento` sem olhar o modo, e o servidor (`contaAPagarCreateSchema`)
 * tinha `dueDate: z.coerce.date()` obrigatório e cego ao "já paguei".
 *
 * A lei: com "já paguei" + paga em → vencimento NÃO é obrigatório; vazio grava = PAGA EM; digitado é respeitado.
 * Sem "já paguei" → tudo como antes (vencimento obrigatório, chip certo). Categoria segue obrigatória (R177).
 * A régua: a validação só exige o campo que o modo atual USA — um dono só: `vencimentoDoModo`.
 *
 * O teste percorre o MESMO caminho da tela e da rota: estado da tela → `faltasLocais`/`montarCorpo` → JSON →
 * `contaAPagarCreateSchema.parse` → `criarPelaPorta` contra o banco; o erro do servidor → `handleApiError` → `faltasDoServidor`.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { prisma } from '@/lib/db'
import { criarPelaPorta, PortaError } from '../porta-rapida'
import { estadoInicial, faltasLocais, faltasDoServidor, montarCorpo, type EstadoDaPorta } from '../porta-form'
import { vencimentoDoModo } from '../porta-rapida-puro'
import { contaAPagarCreateSchema } from '@/lib/validations/contas-ap-ar'
import { handleApiError } from '@/lib/api/handle-error'

/** ⚠️ CNPJ e e-mail exclusivos deste arquivo (teardown escopado neles) */
const CNPJ = '61182000000182'
const EMAIL = 'r182-ja-paga@teste.local'

let companyId = ''
let ctx: never
const ids: Record<string, string> = {}

async function limpar() {
  const co = await prisma.company.findFirst({ where: { cnpj: CNPJ }, select: { id: true } })
  if (co) {
    const daEmpresa = { OR: [{ category: { companyId: co.id } }, { supplier: { companyId: co.id } }, { bankAccount: { companyId: co.id } }] }
    await prisma.auditLog.deleteMany({ where: { companyId: co.id } })
    await prisma.transaction.deleteMany({ where: daEmpresa })
    await prisma.recurringSchedule.deleteMany({ where: { companyId: co.id } })
    await prisma.category.deleteMany({ where: { companyId: co.id } })
    await prisma.supplier.deleteMany({ where: { companyId: co.id } })
    await prisma.bankAccount.deleteMany({ where: { companyId: co.id } })
    await prisma.company.delete({ where: { id: co.id } }).catch(() => {})
  }
  await prisma.user.deleteMany({ where: { email: EMAIL } })
}

beforeAll(async () => {
  await limpar()
  companyId = (await prisma.company.create({ data: { name: 'r182 ja paga', cnpj: CNPJ }, select: { id: true } })).id
  const user = await prisma.user.create({ data: { email: EMAIL, name: 'dono', password: 'x' }, select: { id: true } })
  ctx = { user: { id: user.id, name: 'dono', email: EMAIL }, company: { id: companyId }, role: { id: 'r', name: 'OWNER', isSystemDefault: true }, permissions: ['*'], requirePermission: () => {} } as never
  ids.limp = (await prisma.category.create({ data: { companyId, name: 'Limpeza', type: 'EXPENSE', dreGroup: 'DESPESAS_OPERACIONAIS' }, select: { id: true } })).id
  ids.stone = (await prisma.bankAccount.create({ data: { companyId, name: 'stone', bankName: 'stone', accountType: 'CHECKING' }, select: { id: true } })).id
})
afterAll(async () => { await limpar() })

/** o estado da TELA no print: já paguei ligado, paga em 11/12, vencimento vazio, categoria escolhida */
const doPrint = (): EstadoDaPorta => ({
  ...estadoInicial(companyId, '2026-12-12'),
  descricao: 'conta já paga', valor: '150,00', categoryId: ids.limp,
  jaPaguei: true, pagaEm: '2026-12-11', contaDeSaidaId: ids.stone, vencimento: '', prazo: null,
})

/** o caminho da ROTA (`app/api/contas-a-pagar/route.ts` POST): JSON → schema → porta */
async function postar(e: EstadoDaPorta) {
  const body = JSON.parse(JSON.stringify(montarCorpo(e)))
  const data = contaAPagarCreateSchema.parse(body)
  return criarPelaPorta(prisma, ctx, {
    companyId: data.companyId, description: data.description, amount: data.amount, dueDate: data.dueDate,
    supplierId: data.supplierId ?? null, categoryId: data.categoryId ?? null, meioPlanejado: data.meioPlanejado ?? null,
    contaPrevistaId: data.contaPrevistaId ?? null, notes: data.notes ?? null, numeroNota: data.numeroNota ?? null,
    jaPaguei: data.jaPaguei ?? null, modo: data.modo,
  })
}

/** o chip que a tela mostraria se o servidor recusasse: Zod → handleApiError → faltasDoServidor */
async function chipsDoServidor(e: EstadoDaPorta): Promise<string[]> {
  const body = JSON.parse(JSON.stringify(montarCorpo(e)))
  try { contaAPagarCreateSchema.parse(body); return [] } catch (err) {
    const res = handleApiError(err)
    const j = await res.json() as { campos?: Record<string, string>; erro?: string }
    return faltasDoServidor(j.campos, j.erro)
  }
}

describe('⭐ R182 — o dono da decisão (`vencimentoDoModo`)', () => {
  it('já paguei: vazio → paga em; digitado → digitado · sem já paguei: vazio → null (falta)', () => {
    expect(vencimentoDoModo('', '2026-12-11', true)).toBe('2026-12-11')
    expect(vencimentoDoModo('2026-12-20', '2026-12-11', true)).toBe('2026-12-20')
    expect(vencimentoDoModo('', '2026-12-11', false)).toBeNull()
    expect(vencimentoDoModo(null, null, true)).toBeNull()
  })
})

describe('⭐ R182 — "já paguei" + paga em, SEM vencimento → cria, vencimento = paga em, sem chip', () => {
  it('a tela não acusa "vencimento" e o corpo leva a paga em no lugar', () => {
    const e = doPrint()
    expect(faltasLocais(e)).toEqual([])
    expect(montarCorpo(e).dueDate).toBe('2026-12-11')
  })

  it('o servidor também não acusa (nem com o vencimento vazio/nulo chegando cru)', async () => {
    expect(await chipsDoServidor(doPrint())).toEqual([])
    for (const v of ['', null, undefined]) {
      const corpo = { ...montarCorpo(doPrint()), dueDate: v }
      expect(contaAPagarCreateSchema.parse(corpo).dueDate.toISOString().slice(0, 10)).toBe('2026-12-11')
    }
  })

  it('a conta NASCE no banco paga, com dueDate GRAVADO = 11/12 (nada de nulo)', async () => {
    const r = await postar(doPrint())
    const t = await prisma.transaction.findUniqueOrThrow({ where: { id: r.criadas[0]!.id } })
    expect([t.lifecycle, t.bankAccountId, t.categoryId]).toEqual(['EFFECTED', ids.stone, ids.limp])
    expect(t.dueDate?.toISOString().slice(0, 10)).toBe('2026-12-11')
    expect(t.paymentDate?.toISOString().slice(0, 10)).toBe('2026-12-11')
  })

  it('o legado (paymentDate + bankAccountId no topo) é o mesmo gesto: vencimento vazio vira a paga em', () => {
    const d = contaAPagarCreateSchema.parse({ companyId, description: 'x', amount: 10, categoryId: ids.limp, dueDate: '', paymentDate: '2026-12-11', bankAccountId: ids.stone })
    expect(d.dueDate.toISOString().slice(0, 10)).toBe('2026-12-11')
  })
})

describe('⭐ R182 — "já paguei" + vencimento DIGITADO → respeita o digitado', () => {
  it('cria com o vencimento digitado, não com a paga em', async () => {
    const e = { ...doPrint(), vencimento: '2026-12-05', prazo: 'outra' as const }
    expect(faltasLocais(e)).toEqual([])
    const r = await postar(e)
    const t = await prisma.transaction.findUniqueOrThrow({ where: { id: r.criadas[0]!.id } })
    expect(t.dueDate?.toISOString().slice(0, 10)).toBe('2026-12-05')
    expect(t.paymentDate?.toISOString().slice(0, 10)).toBe('2026-12-11')
  })
})

describe('⭐ R182 — SEM "já paguei", sem vencimento → recusa com "faltou: vencimento" (como sempre)', () => {
  it('a tela acusa e o servidor acusa com o MESMO nome; nada nasce', async () => {
    const e = { ...doPrint(), jaPaguei: false }
    expect(faltasLocais(e)).toEqual(['vencimento'])
    expect(await chipsDoServidor(e)).toEqual(['vencimento'])
    const antes = await prisma.transaction.count({ where: { category: { companyId } } })
    await expect(postar(e)).rejects.toThrow()
    expect(await prisma.transaction.count({ where: { category: { companyId } } })).toBe(antes)
  })

  it('"já paguei" ligado mas SEM paga em → o chip é "paga em", nunca "vencimento"', () => {
    expect(faltasLocais({ ...doPrint(), pagaEm: '' })).toEqual(['paga em'])
  })
})

describe('⭐ R182 × R177 — sem categoria continua RECUSANDO, mesmo já paga', () => {
  it('a tela acusa "categoria" e a porta recusa com o campo categoryId; nada nasce', async () => {
    const e = { ...doPrint(), categoryId: '' }
    expect(faltasLocais(e)).toEqual(['categoria'])
    const antes = await prisma.transaction.count({ where: { bankAccount: { companyId } } })
    const err = await postar(e).catch((x) => x)
    expect(err).toBeInstanceOf(PortaError)
    expect((err as PortaError).campo).toBe('categoryId')
    expect(await prisma.transaction.count({ where: { bankAccount: { companyId } } })).toBe(antes)
  })
})

describe('⭐ R182 — os modos vizinhos NÃO travam no mesmo erro (sem legislar novo comportamento)', () => {
  it('repete + já paguei, sem vencimento → não acusa "vencimento"; a série nasce no dia da paga em (fichado pro dono)', async () => {
    const e = { ...doPrint(), descricao: 'aluguel pago', modo: 'repete' as const }
    expect(faltasLocais(e)).not.toContain('vencimento')
    const r = await postar(e)
    const s = await prisma.recurringSchedule.findUniqueOrThrow({ where: { id: r.scheduleId! } })
    expect(s.dayOfMonth).toBe(11)
  })

  it('parcelada + já paguei → a recusa é a de SEMPRE (PARCELADA_PAGA, campo jaPaguei), nunca "vencimento"', async () => {
    const e = { ...doPrint(), modo: 'parcelada' as const, parcelas: '3' }
    expect(await chipsDoServidor(e)).toEqual([])
    const err = await postar(e).catch((x) => x)
    expect(err).toBeInstanceOf(PortaError)
    expect([(err as PortaError).code, (err as PortaError).campo]).toEqual(['PARCELADA_PAGA', 'jaPaguei'])
  })
})
