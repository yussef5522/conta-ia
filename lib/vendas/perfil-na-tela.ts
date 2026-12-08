/**
 * ⭐⭐⭐ R145 — O PERFIL GANHA PORTA NA TELA (lei `docs/vendas-referencia-v1.html`).
 *
 * Até 08/12 o perfil de recebimento só nascia por script (`seed-vendas-perfil-cacula.ts`). Agora
 * a tela de Vendas lista, cria e edita as regras (conta · meio · D+N · sáb/dom · vigência), com:
 *   - VIGÊNCIA EXPLÍCITA: regra nova não nasce sem `vigenteDe` (nada de "desde sempre" implícito);
 *   - RECOMPUTE DECLARADO: salvar exige a declaração da PRÉVIA ("re-calcula N dias de DD/MM a
 *     DD/MM") — e o servidor RECALCULA a prévia e recusa se ela mudou (nunca silencioso);
 *   - RASTRO: `audit_log` com quem · quando · de→para (o `logAudit` da casa).
 * A prévia usa `computeExpectedVendas` com as regras SIMULADAS — a mesma função que grava.
 */
import type { PrismaClient } from '@prisma/client'
import type { NextRequest } from 'next/server'
import { z } from 'zod'
import { computeExpectedVendas } from './recompute-vendas'
import { recomputeVendasSafe } from './recompute-hook'
import type { VendaDiariaComputada } from './compute-vendas-diarias'
import { MEIOS } from './meio'
import { logAudit, diffFields } from '@/lib/audit'
import type { AuthContext } from '@/lib/auth/rbac'

const DIA = /^\d{4}-\d{2}-\d{2}$/
const dt = (s: string) => new Date(`${s}T00:00:00.000Z`)
const iso = (d: Date) => d.toISOString().slice(0, 10)
const ddmm = (s: string) => `${s.slice(8, 10)}/${s.slice(5, 7)}`

export const regraSchema = z.object({
  /** ausente = criar */
  regraId: z.string().min(1).optional(),
  bankAccountId: z.string().min(1),
  meio: z.enum(MEIOS as unknown as [string, ...string[]]),
  diasUteisAtraso: z.number().int().min(0).max(30),
  recebeSabDom: z.boolean(),
  /** ⛔ obrigatória — a vigência é EXPLÍCITA (R145) */
  vigenteDe: z.string().regex(DIA, 'vigência: informe a data de início (AAAA-MM-DD)'),
  vigenteAte: z.string().regex(DIA).nullable().optional(),
})
export type MudancaDeRegra = z.infer<typeof regraSchema>

export interface DeclaracaoDoRecompute {
  dias: number
  de: string | null
  ate: string | null
  frase: string
}

export class PreviaMudouError extends Error {
  readonly code = 'PREVIA_MUDOU'
  constructor(readonly previa: DeclaracaoDoRecompute) {
    super(`O recálculo mudou desde a prévia: agora ${previa.frase}. Confira e salve de novo.`)
    this.name = 'PreviaMudouError'
  }
}

type RegraDb = Awaited<ReturnType<PrismaClient['regraRecebimento']['findMany']>>[number]

function aplicarMudanca(regras: RegraDb[], m: MudancaDeRegra): Array<Omit<RegraDb, 'id' | 'perfilId' | 'companyId' | 'createdAt' | 'updatedAt'>> {
  const nova = {
    bankAccountId: m.bankAccountId, meio: m.meio, diasUteisAtraso: m.diasUteisAtraso, recebeSabDom: m.recebeSabDom,
    vigenteDe: dt(m.vigenteDe), vigenteAte: m.vigenteAte ? dt(m.vigenteAte) : null,
    origemHint: null as string | null, confirmadoPeloDono: true,
  }
  const base = regras.map((r) => ({
    bankAccountId: r.bankAccountId, meio: r.meio, diasUteisAtraso: r.diasUteisAtraso, recebeSabDom: r.recebeSabDom,
    vigenteDe: r.vigenteDe, vigenteAte: r.vigenteAte, origemHint: r.origemHint, confirmadoPeloDono: r.confirmadoPeloDono, _id: r.id,
  }))
  const out = m.regraId
    ? base.map((r) => (r._id === m.regraId ? { ...nova, origemHint: r.origemHint, _id: r._id } : r))
    : [...base, { ...nova, _id: '(nova)' }]
  return out.map(({ _id, ...r }) => { void _id; return r })
}

const chave = (v: VendaDiariaComputada) => `${iso(v.dataCompetencia)}|${iso(v.dataCompetenciaFim)}|${v.meio}|${v.tipo}`

/** os DIAS de venda cujo número muda entre as duas computações (cada linha cobre inicio..fim) */
function diasQueMudam(antes: VendaDiariaComputada[], depois: VendaDiariaComputada[]): string[] {
  const mapa = (xs: VendaDiariaComputada[]) => new Map(xs.map((v) => [chave(v), v]))
  const a = mapa(antes), b = mapa(depois)
  const dias = new Set<string>()
  const cobrir = (v: VendaDiariaComputada) => {
    for (let d = v.dataCompetencia; d <= v.dataCompetenciaFim; d = new Date(d.getTime() + 86_400_000)) dias.add(iso(d))
  }
  for (const [k, v] of a) { const w = b.get(k); if (!w || Math.abs(w.valorLiquido - v.valorLiquido) >= 0.005) cobrir(v) }
  for (const [k, v] of b) { const w = a.get(k); if (!w || Math.abs(w.valorLiquido - v.valorLiquido) >= 0.005) cobrir(v) }
  return [...dias].sort()
}

export function declarar(dias: string[]): DeclaracaoDoRecompute {
  if (dias.length === 0) return { dias: 0, de: null, ate: null, frase: 'nenhum dia de venda muda' }
  const de = dias[0], ate = dias[dias.length - 1]
  return { dias: dias.length, de, ate, frase: `re-calcula ${dias.length} dia${dias.length > 1 ? 's' : ''} de ${ddmm(de)} a ${ddmm(ate)}` }
}

async function exigirContaDaEmpresa(db: PrismaClient, companyId: string, m: MudancaDeRegra) {
  const conta = await db.bankAccount.findFirst({ where: { id: m.bankAccountId, companyId }, select: { id: true } })
  if (!conta) throw Object.assign(new Error('conta não encontrada nesta empresa'), { status: 404 })
  if (m.regraId) {
    const r = await db.regraRecebimento.findFirst({ where: { id: m.regraId, companyId }, select: { id: true } })
    if (!r) throw Object.assign(new Error('regra não encontrada nesta empresa'), { status: 404 })
  }
  if (m.vigenteAte && m.vigenteAte < m.vigenteDe) throw Object.assign(new Error('a vigência termina antes de começar'), { status: 400 })
}

/** PRÉVIA — o que salvar faria, declarado. Só leitura. */
export async function previaDaRegra(db: PrismaClient, companyId: string, m: MudancaDeRegra): Promise<DeclaracaoDoRecompute> {
  await exigirContaDaEmpresa(db, companyId, m)
  const regras = await db.regraRecebimento.findMany({ where: { companyId } })
  const simuladas = aplicarMudanca(regras, m)
  const inicio = (rs: { vigenteDe: Date }[]) => new Date(Math.min(...rs.map((r) => r.vigenteDe.getTime())))
  const antes = regras.length ? await computeExpectedVendas(db, companyId, inicio(regras)) : []
  const depois = await computeExpectedVendas(db, companyId, inicio(simuladas), simuladas)
  return declarar(diasQueMudam(antes, depois))
}

/**
 * SALVAR — exige a declaração aceita (a mesma frase da prévia, recalculada aqui). Grava a regra +
 * o rastro numa transação; o recompute roda DEPOIS, pela porta de sempre (fail-soft).
 */
export async function salvarRegra(
  db: PrismaClient,
  ctx: AuthContext,
  companyId: string,
  m: MudancaDeRegra,
  declaracaoAceita: string,
  request?: NextRequest,
): Promise<{ regraId: string; declaracao: DeclaracaoDoRecompute }> {
  const previa = await previaDaRegra(db, companyId, m)
  if (previa.frase !== declaracaoAceita) throw new PreviaMudouError(previa)

  const regraId = await db.$transaction(async (tx) => {
    const perfil = await tx.perfilRecebimento.upsert({ where: { companyId }, create: { companyId }, update: {} })
    const dados = {
      bankAccountId: m.bankAccountId, meio: m.meio, diasUteisAtraso: m.diasUteisAtraso, recebeSabDom: m.recebeSabDom,
      vigenteDe: dt(m.vigenteDe), vigenteAte: m.vigenteAte ? dt(m.vigenteAte) : null, confirmadoPeloDono: true,
    }
    const snap = (r: { bankAccountId: string; meio: string; diasUteisAtraso: number; recebeSabDom: boolean; vigenteDe: Date; vigenteAte: Date | null }) => ({
      bankAccountId: r.bankAccountId, meio: r.meio, diasUteisAtraso: r.diasUteisAtraso, recebeSabDom: r.recebeSabDom,
      vigenteDe: iso(r.vigenteDe), vigenteAte: r.vigenteAte ? iso(r.vigenteAte) : null,
    })
    if (m.regraId) {
      const antes = await tx.regraRecebimento.findUniqueOrThrow({ where: { id: m.regraId } })
      const depois = await tx.regraRecebimento.update({ where: { id: m.regraId }, data: dados })
      await logAudit(ctx, {
        action: 'UPDATE', entityType: 'RegraRecebimento', entityId: depois.id,
        fieldsChanged: diffFields(snap(antes), snap(depois), ['bankAccountId', 'meio', 'diasUteisAtraso', 'recebeSabDom', 'vigenteDe', 'vigenteAte']),
        metadata: { recompute: previa.frase }, request,
      }, tx)
      return depois.id
    }
    const nova = await tx.regraRecebimento.create({ data: { ...dados, perfilId: perfil.id, companyId } })
    await logAudit(ctx, {
      action: 'CREATE', entityType: 'RegraRecebimento', entityId: nova.id,
      fieldsChanged: diffFields({}, snap(nova), ['bankAccountId', 'meio', 'diasUteisAtraso', 'recebeSabDom', 'vigenteDe', 'vigenteAte']),
      metadata: { recompute: previa.frase }, request,
    }, tx)
    return nova.id
  })

  await recomputeVendasSafe(db, companyId, 'perfil-na-tela')
  return { regraId, declaracao: previa }
}
