/**
 * ⭐⭐ R167 — o CARREGADOR da conferência ao centavo: lê do banco o que o motor puro
 * (`conferencia-ao-centavo.ts`) precisa. Só leitura.
 *
 * - o PDV por dia e meio: os `dias` da porta de leitura (`lerDiasDeVenda`) cuja fonte é o PDV — o
 *   mesmo número da tela (nunca uma 2ª soma);
 * - o que caiu: as linhas EXTRATO_INFERIDO que cruzam o recorte, com as transações (os vínculos da dona);
 * - as taxas do contrato, a separação débito × crédito da Suit, as regras do perfil e o "extrato até" por conta.
 */
import type { PrismaClient } from '@prisma/client'
import type { DiaDeVenda } from './dia-a-dia'
import { whereCruzaOMes } from './janela-mes'
import { ORIGEM_EXTRATO, fonteDoMaterializado } from './venda-do-pdv'
import { meioDoPagamentoSuit } from './meio'
import { lerTaxasDoContrato, taxasVigentesEm, type VersaoDasTaxas } from './taxas-do-contrato'
import { conferirAoCentavo, type LoteConferido } from './conferencia-ao-centavo'

const DIA_MS = 86_400_000
const dt = (s: string) => new Date(`${s}T00:00:00.000Z`)
const dia = (d: Date) => d.toISOString().slice(0, 10)

export interface ConferenciaAoCentavo {
  lotes: LoteConferido[]
  /** a versão vigente HOJE (a que a casa das taxas mostra e edita); `null` = nada cadastrado */
  taxasDeHoje: VersaoDasTaxas | null
  historico: VersaoDasTaxas[]
}

export async function lerConferencia(db: PrismaClient, companyId: string, de: string, ate: string, dias: readonly DiaDeVenda[], hoje: string): Promise<ConferenciaAoCentavo> {
  const ateEx = new Date(dt(ate).getTime() + DIA_MS)
  const [linhas, taxas, regras, ultimos, pagamentos, materializados, contas] = await Promise.all([
    db.vendaDiaria.findMany({
      where: { companyId, origem: ORIGEM_EXTRATO, ...whereCruzaOMes(dt(de), ateEx) },
      select: { dataCompetencia: true, dataCompetenciaFim: true, meio: true, valorLiquido: true, origens: { select: { transactionId: true, valor: true } } },
    }),
    lerTaxasDoContrato(db, companyId),
    db.regraRecebimento.findMany({ where: { companyId, OR: [{ vigenteAte: null }, { vigenteAte: { gte: dt(de) } }] } }),
    db.transaction.groupBy({ by: ['bankAccountId'], where: { bankAccount: { companyId } }, _max: { date: true } }),
    db.suitPedidoPagamento.findMany({
      where: { companyId, pedido: { dia: { gte: de, lte: ate }, sumidoEm: null, status: { notIn: ['abandoned', 'cancelled'] } } },
      select: { tipo: true, lancamento: true, valorCent: true, pedido: { select: { dia: true } } },
    }),
    db.suitDiaMaterializado.findMany({ where: { companyId, dia: { gte: de, lte: ate } }, select: { dia: true, status: true } }),
    db.bankAccount.findMany({ where: { companyId }, select: { id: true, name: true } }),
  ])
  const nome = new Map(contas.map((c) => [c.id, c.name]))

  const ids = [...new Set(linhas.flatMap((l) => l.origens.map((o) => o.transactionId)))]
  const txs = ids.length ? await db.transaction.findMany({ where: { id: { in: ids }, bankAccount: { companyId } }, select: { id: true, date: true, bankAccountId: true } }) : []
  const txPor = new Map(txs.map((t) => [t.id, t]))

  // ⭐ a separação débito × crédito do CARTÃO, declarada pela própria Suit (`lancamento`) — só nos dias que ELA entregou
  const daApi = new Set(materializados.filter((m) => fonteDoMaterializado(m.status) === 'API').map((m) => m.dia))
  const cartaoPorTipo = new Map<string, { creditoCent: number; debitoCent: number }>()
  for (const p of pagamentos) {
    if (!daApi.has(p.pedido.dia) || meioDoPagamentoSuit(p.tipo) !== 'CARTAO') continue
    const a = cartaoPorTipo.get(p.pedido.dia) ?? { creditoCent: 0, debitoCent: 0 }
    if (/cr[eé]dito/i.test(p.lancamento ?? '')) a.creditoCent += Math.max(0, p.valorCent)
    else if (/d[eé]bito/i.test(p.lancamento ?? '')) a.debitoCent += Math.max(0, p.valorCent)
    cartaoPorTipo.set(p.pedido.dia, a)
  }

  const pdvPorDia = new Map<string, Record<string, number>>()
  for (const d of dias) if (d.fonte === 'PDV') pdvPorDia.set(d.dia, d.porMeio)

  const lotes = conferirAoCentavo({
    companyId,
    pdvPorDia,
    linhas: linhas.map((l) => ({
      ini: dia(l.dataCompetencia), fim: dia(l.dataCompetenciaFim), meio: l.meio, valor: l.valorLiquido,
      txs: l.origens.flatMap((o) => {
        const t = txPor.get(o.transactionId)
        return t ? [{ id: t.id, dia: dia(t.date), conta: nome.get(t.bankAccountId ?? '') ?? '(conta)', valor: o.valor }] : []
      }),
    })),
    taxas,
    cartaoPorTipo,
    regras: regras.map((r) => ({ meio: r.meio, contaId: r.bankAccountId, conta: nome.get(r.bankAccountId) ?? '(conta)', diasUteisAtraso: r.diasUteisAtraso, recebeSabDom: r.recebeSabDom })),
    extratoAtePorConta: new Map(ultimos.filter((u) => u.bankAccountId && u._max.date).map((u) => [u.bankAccountId!, dia(u._max.date!)])),
    hoje,
  })
  return { lotes, taxasDeHoje: taxasVigentesEm(taxas, hoje), historico: taxas }
}
