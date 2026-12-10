/**
 * ⭐⭐⭐ R159 — O MEIO DA CONTA (10/12/2026, lei `docs/cap-referencia-v1-5.html`, emenda v1.5).
 *
 * O dono: *"na hora que as notas entram… o sistema SABE ou PERGUNTA como vamos pagar — boleto, pix,
 * dinheiro, cartão — pra depois eu VER o que é cada um e FILTRAR"*.
 *
 * ⛔ A PORTA ÚNICA do meio:
 *   · `MEIOS` — os 4. `null` = "sem meio" (estado PRÓPRIO, nunca default inventado — ausência ≠ zero).
 *   · `meioDaLinha` — o REALIZADO é DERIVADO NA LEITURA: paga em conta CASH = dinheiro ✓ (fato). Nada grava.
 *   · `whereDoMeio` — o filtro da mesa, na MESMA régua do `meioDaLinha` (paga no caixa conta como dinheiro).
 *   · `meioPelaRegra` — a conta NOVA de fornecedor com regra viva nasce com o meio dela + o RASTRO
 *     (`meioRegraId`). Declarado pelo usuário manda. Regra só existe depois do gesto do dono (R157).
 *   · `montarComoVamosPagar` — a faixa: sem meio + os 4, Σ ≡ total em aberto (zero é número, R152).
 */
import { z } from 'zod'
import type { Prisma, PrismaClient } from '@prisma/client'

export const MEIOS = ['boleto', 'pix', 'dinheiro', 'cartao'] as const
export type Meio = (typeof MEIOS)[number]
export const meioSchema = z.enum(MEIOS)
/** o filtro da mesa aceita os 4 + "sem" */
export const FILTROS_DE_MEIO = [...MEIOS, 'sem'] as const
export type FiltroDeMeio = (typeof FILTROS_DE_MEIO)[number]

export const ROTULO_DO_MEIO: Record<Meio, string> = { boleto: 'boleto', pix: 'pix', dinheiro: 'dinheiro', cartao: 'cartão' }
/** a classe/token de cor de cada meio (`--pm-*`): boleto índigo · pix teal · dinheiro verde · cartão violeta · sem âmbar */
export const TOM_DO_MEIO: Record<Meio | 'sem', string> = { boleto: 'bol', pix: 'pix', dinheiro: 'din', cartao: 'car', sem: 'sem' }

export const ehMeio = (x: unknown): x is Meio => typeof x === 'string' && (MEIOS as readonly string[]).includes(x)

type Db = PrismaClient | Prisma.TransactionClient

// ─────────────────────────── o REALIZADO (leitura) ───────────────────────────
export interface MeioNaLinha { meio: Meio | null; /** true = derivado do FATO (paga no caixa), não editável */ fato: boolean }

/** ⛔ R159④ — paga em conta CASH = DINHEIRO (fato); senão o planejado (ou null = sem meio) */
export function meioDaLinha(r: { meioPlanejado?: string | null; paymentDate?: Date | string | null; bankAccount?: { accountType?: string | null } | null }): MeioNaLinha {
  if (r.paymentDate && r.bankAccount?.accountType === 'CASH') return { meio: 'dinheiro', fato: true }
  return { meio: ehMeio(r.meioPlanejado) ? r.meioPlanejado : null, fato: false }
}

/** a MESMA régua do `meioDaLinha`, em where */
export const PAGA_NO_CAIXA: Prisma.TransactionWhereInput = { paymentDate: { not: null }, bankAccount: { is: { accountType: 'CASH' } } }
export function whereDoMeio(f: FiltroDeMeio): Prisma.TransactionWhereInput {
  if (f === 'dinheiro') return { OR: [{ meioPlanejado: 'dinheiro' }, PAGA_NO_CAIXA] }
  if (f === 'sem') return { AND: [{ meioPlanejado: null }, { NOT: PAGA_NO_CAIXA }] }
  return { AND: [{ meioPlanejado: f }, { NOT: PAGA_NO_CAIXA }] }
}

// ─────────────────────────── a REGRA (criação) ───────────────────────────
export interface MeioDeNascimento { meioPlanejado: Meio | null; meioRegraId: string | null }

/**
 * ⭐ R159② — a conta nova nasce com o meio DECLARADO; sem declaração e com fornecedor que tem regra viva COM
 * meio, nasce com o meio da regra + o rastro (`meioRegraId`). Sem base → null ("meio ⌄" na tela). Nunca inventa.
 */
export async function meioPelaRegra(db: Db, supplierId: string | null | undefined, declarado?: string | null): Promise<MeioDeNascimento> {
  if (ehMeio(declarado)) return { meioPlanejado: declarado, meioRegraId: null }
  if (!supplierId) return { meioPlanejado: null, meioRegraId: null }
  const r = await db.regraDoFornecedor.findUnique({ where: { ativa: supplierId }, select: { id: true, meio: true } })
  return r && ehMeio(r.meio) ? { meioPlanejado: r.meio, meioRegraId: r.id } : { meioPlanejado: null, meioRegraId: null }
}

// ─────────────────────────── a FAIXA (leitura) ───────────────────────────
export interface CaixaDoMeio { id: Meio | 'sem'; n: number; v: number }
export interface ComoVamosPagar {
  caixas: CaixaDoMeio[]
  total: { n: number; v: number }
  /** o fato: as pagas no caixa do mês = dinheiro ✓ */
  pagasNoCaixa: { mes: string; n: number; v: number }
}
const r2 = (n: number) => Math.round(n * 100) / 100

/** pura: sem meio PRIMEIRO, depois os 4 na ordem da lei. Σ caixas ≡ total, por construção. */
export function montarComoVamosPagar(abertas: ReadonlyArray<{ amount: number; meioPlanejado: string | null }>, pagasNoCaixa: ComoVamosPagar['pagasNoCaixa']): ComoVamosPagar {
  const caixas: CaixaDoMeio[] = (['sem', ...MEIOS] as const).map((id) => ({ id, n: 0, v: 0 }))
  const por = new Map(caixas.map((c) => [c.id, c]))
  for (const a of abertas) {
    const c = por.get(ehMeio(a.meioPlanejado) ? a.meioPlanejado : 'sem')!
    c.n++; c.v += a.amount
  }
  for (const c of caixas) c.v = r2(c.v)
  return { caixas, total: { n: caixas.reduce((s, c) => s + c.n, 0), v: r2(caixas.reduce((s, c) => s + c.v, 0)) }, pagasNoCaixa }
}
