// VENDAS FASE 1 item 3 (17/08) — recompute idempotente da VendaDiaria. Deriva de
// Transaction (fonte primária), NUNCA o contrário. Roda após cada import de extrato
// e após categorização que toque venda. Rodar 2× = 0 mudança de conteúdo (a função
// pura é determinística; aqui delete+insert só do EXTRATO_INFERIDO, AJUSTE_DONO
// intocado). ⭐ Competência < moduleInicio (12/08) é descartada pela função pura.

import type { PrismaClient, Prisma } from '@prisma/client'
import { computeVendasDiarias, type VendaTxInput, type VendaDiariaComputada, type VendaOrigem } from './compute-vendas-diarias'
import { feriadosNacionaisAnos } from './feriados-nacionais'
import type { Meio, RegraRecebimento } from './perfil-recebimento'
import { meioDaTransacao } from './meio'

type Db = PrismaClient | Prisma.TransactionClient

export interface RecomputeResult {
  vendasCriadas: number
  origensLinkadas: number
  valorTotal: number
}

const round2 = (n: number) => Math.round((n + 1e-9) * 100) / 100

/** READ-ONLY: carrega perfil + tx de venda e computa a VendaDiaria esperada, SEM
 *  persistir. Usado pelo recompute (antes de gravar) E pelos invariantes do juiz
 *  (V1/V4) — mesma função, impossível a checagem divergir do que grava (REGRA 5). */
export async function computeExpectedVendas(
  db: Db,
  companyId: string,
  moduleInicio: Date,
  /**
   * ⭐ R145 (08/12) — a PRÉVIA do perfil na tela: as regras SIMULADAS (como ficariam depois de
   * salvar), pela MESMA função que grava — a declaração "re-calcula N dias" nunca diverge do que
   * o recompute faz. Ausente = as regras gravadas.
   */
  regrasSimuladas?: Array<{ bankAccountId: string; meio: string; diasUteisAtraso: number; recebeSabDom: boolean; vigenteDe: Date; vigenteAte: Date | null; origemHint: string | null; confirmadoPeloDono: boolean }>,
): Promise<VendaDiariaComputada[]> {
  // 1. Perfil (regras) → meio por conta.
  const regrasDb = regrasSimuladas ?? await db.regraRecebimento.findMany({ where: { companyId } })
  const regras: RegraRecebimento[] = regrasDb.map((r) => ({
    bankAccountId: r.bankAccountId, meio: r.meio as Meio, diasUteisAtraso: r.diasUteisAtraso,
    recebeSabDom: r.recebeSabDom, vigenteDe: r.vigenteDe, vigenteAte: r.vigenteAte,
    origemHint: r.origemHint, confirmadoPeloDono: r.confirmadoPeloDono,
  }))
  const meioPorConta = new Map<string, Meio>()
  for (const r of regras) meioPorConta.set(r.bankAccountId, r.meio as Meio)
  const contasVenda = [...meioPorConta.keys()]
  if (contasVenda.length === 0) return []

  // 2. Categorias de venda (RECEITA_BRUTA) da empresa; estorno pelo NOME.
  const cats = await db.category.findMany({ where: { companyId, dreGroup: 'RECEITA_BRUTA' }, select: { id: true, name: true } })
  const catIds = cats.map((c) => c.id)
  const nomeDaCat = new Map(cats.map((c) => [c.id, c.name]))
  const estornoCatIds = new Set(cats.filter((c) => /estorno/i.test(c.name)).map((c) => c.id))

  // 3. Transactions de venda das contas com regra, a partir do início do módulo.
  const txs = await db.transaction.findMany({
    where: { bankAccountId: { in: contasVenda }, categoryId: { in: catIds }, date: { gte: meiaNoite(moduleInicio) } },
    select: { id: true, bankAccountId: true, date: true, amount: true, type: true, categoryId: true, createdAt: true },
    orderBy: [{ date: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
  })

  const inputs: VendaTxInput[] = txs.map((t) => {
    const isEstorno = (t.categoryId && estornoCatIds.has(t.categoryId)) || t.type !== 'CREDIT'
    const signed = t.type === 'CREDIT' ? t.amount : -t.amount
    const meioDaConta = meioPorConta.get(t.bankAccountId!)
    return {
      id: t.id,
      bankAccountId: t.bankAccountId!,
      // ⭐⭐ R144 — o meio é da VENDA: a categoria declarada ("Receita Pix") manda; a regra da
      //    conta é o último recurso. O PRAZO continua sendo o da regra da conta (`meioRegra`).
      meio: meioDaTransacao(t.categoryId ? nomeDaCat.get(t.categoryId) : null, meioDaConta),
      meioRegra: meioDaConta ?? 'OUTRO',
      date: t.date,
      valorLiquido: signed,
      tipo: isEstorno ? 'ESTORNO' : 'VENDA',
      createdAt: t.createdAt,
    }
  })

  // 4. Anos de feriados que a janela toca (competência pode voltar ao ano anterior).
  const anos = new Set<number>()
  for (const t of txs) { anos.add(t.date.getUTCFullYear()); anos.add(t.date.getUTCFullYear() - 1) }
  const feriados = feriadosNacionaisAnos([...anos])

  return computeVendasDiarias(inputs, regras, feriados, moduleInicio)
}

export async function recomputeVendas(
  db: Db,
  companyId: string,
  moduleInicio: Date,
): Promise<RecomputeResult> {
  const computadas = await computeExpectedVendas(db, companyId, moduleInicio)
  if (computadas.length === 0) {
    // Ainda assim limpa EXTRATO_INFERIDO velho (se a empresa tinha perfil e zerou).
    await db.vendaDiaria.deleteMany({ where: { companyId, origem: 'EXTRATO_INFERIDO', dataCompetenciaFim: { gte: meiaNoite(moduleInicio) } } })
    return { vendasCriadas: 0, origensLinkadas: 0, valorTotal: 0 }
  }

  // Persistência: apaga só EXTRATO_INFERIDO >= moduleInicio (AJUSTE_DONO intocado),
  //    insere as novas. Determinístico → idempotente.
  //
  // ⚠️⚠️ SOBREPOSIÇÃO, NÃO PERTENCIMENTO (26/08) — o bug mais caro desta série.
  // O filtro era `dataCompetencia >= inicio`. O BLOCO de fim de semana tem competência
  // na SEXTA, que pode cair ANTES do corte (o 31/07–02/08, quando a janela abriu em
  // 01/08). Resultado: o DELETE nunca alcançava o bloco, mas o CREATE abaixo o inseria
  // DE NOVO a cada recompute → **1 cópia por import**. Em prod chegou a 5 cópias e
  // inflou o mês de 43.106,03 pra 215.530,15 (5×), fazendo a tela de Vendas mostrar
  // 595 mil num mês de 380 mil. O recompute deixou de ser idempotente em silêncio.
  //
  // ⚠️ TERCEIRA CÓPIA DA MESMA DECISÃO: a regra "o bloco atravessa o corte" vive na
  // TELA (lib/vendas/janela-mes.ts), no JUIZ (vendas-invariants.ts) e AQUI. As duas
  // primeiras foram corrigidas em 25 e 26/08; esta — a que GRAVA — ficou pra trás.
  // Se aparecer um 4º lugar que filtre competência, ele usa `dataCompetenciaFim`.
  await db.vendaDiaria.deleteMany({
    where: { companyId, origem: 'EXTRATO_INFERIDO', dataCompetenciaFim: { gte: meiaNoite(moduleInicio) } },
  })

  let origensLinkadas = 0
  let valorTotal = 0
  for (const v of computadas) {
    await db.vendaDiaria.create({
      data: {
        companyId,
        dataCompetencia: v.dataCompetencia,
        dataCompetenciaFim: v.dataCompetenciaFim,
        meio: v.meio,
        tipo: v.tipo,
        valorLiquido: v.valorLiquido,
        origem: 'EXTRATO_INFERIDO',
        status: v.status,
        isBloco: v.isBloco,
        confirmadoPerfil: v.confirmado,
        origens: { create: v.origens.map((o: VendaOrigem) => ({ transactionId: o.transactionId, valor: o.valor })) },
      },
    })
    origensLinkadas += v.origens.length
    valorTotal = round2(valorTotal + v.valorLiquido)
  }

  return { vendasCriadas: computadas.length, origensLinkadas, valorTotal }
}

const meiaNoite = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()))
