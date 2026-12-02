// ⭐⭐ A ÚNICA PORTA QUE FAZ UMA LINHA DO EXTRATO QUITAR UMA FATURA (15/09/2026).
//
// ⛔ Ela nasceu EXTRAÍDA da rota `/cartoes/[cardId]/casar-pagamento`, que era o único
// caminho — e por isso o gesto do balcão não tinha como reusá-la sem copiar. **Copiar seria
// a segunda porta de gravação do mesmo fato**, exatamente o que o `vincularPagamentoDeParcela`
// (11/09) existe pra impedir do lado do empréstimo.
//
// ⚠️ A rota continua viva como CASCA FINA sobre esta função (REGRA 4: uma lógica, N chamadores).

import type { PrismaClient, Prisma } from '@prisma/client'
import { formatBRL } from '@/lib/format/money'
import { lancarDiferencaFinanceira, apagarDiferencaFinanceira } from '@/lib/conciliacao/diferenca-financeira'
import type { MotivoDaDiferenca } from '@/lib/conciliacao/regua-da-diferenca'
import { resolvePaidInvoiceMonth } from './resolve-paid-month'
import { contaDaFatura, excessoDoPagamento, datasDoCiclo, type EstadoCiclo } from './ciclo'
import { faturaNetTotal } from './fatura-net-total'
import { descarimbarSemVinculo } from '@/lib/conciliacao/carimbar-vinculo'

/**
 * ⭐⭐⭐ R48 (24/11/2026) — UMA PORTA DE CONCILIAÇÃO, e agora ela é a ÚNICA de verdade.
 *
 * ⛔ O dossiê de 23/11 achou o caminho duplo: a pergunta do topo do import ("Algum destes é o
 * pagamento desta fatura?") gravava pelo `confirm`, com um `update` próprio **sem
 * `paidInvoiceMonth`** — o pagamento saía do DRE e a fatura **nunca virava Paga**. O import de
 * OFX (`aplicar-marcacao`) tinha o terceiro `update` igual. Os três agora chamam ESTA função.
 *
 * ⭐ E ela grava o ANTES (`cardPaymentPrevCategoryId` + `cardPaymentPrevFlag`) — é o que faz o
 * desfazer devolver tudo, categoria inclusa. Re-casar uma linha já casada NÃO sobrescreve o antes.
 */
type Db = PrismaClient | Prisma.TransactionClient

export class CasarPagamentoError extends Error {}

export interface CasarPagamentoResultado {
  transactionId: string
  paidInvoiceMonth: string | null
  previousCategoryId: string | null
  deltaDespesaRemovidoDoDRE: number
  /** ⭐ 24/11 — a diferença a maior declarada neste gesto (0 = coube na fatura) */
  acrescimoDeclarado: number
  /** R48 — o que a fatura ficou depois do gesto (Paga/Parcial NA HORA) */
  fatura: { id: string | null; total: number; pago: number; estado: EstadoCiclo; falta: number; acrescimo: number }
}

/** R46/R48 — o estado da fatura (cartão, competência) lido do vínculo — a MESMA conta da tela */
export async function estadoDaFatura(db: Db, cardId: string, mes: string): Promise<CasarPagamentoResultado['fatura']> {
  const [registro, linhas, pagamentos] = await Promise.all([
    db.faturaCartaoPJ.findUnique({ where: { cardId_mes: { cardId, mes } }, select: { id: true, quitacao: true, totalDeclarado: true, acrescimo: true } }),
    db.transaction.findMany({ where: { businessCreditCardId: cardId, invoiceMonth: mes, isCardPayment: false }, select: { type: true, amount: true } }),
    db.transaction.findMany({ where: { businessCreditCardId: cardId, isCardPayment: true, paidInvoiceMonth: mes }, select: { amount: true } }),
  ])
  // ⭐ R53 — a fatura de QUITAÇÃO não tem linhas: o total é o semeado. Mesma porta, zero caminho especial.
  const quitacao = registro?.quitacao === true && linhas.length === 0
  const total = quitacao ? (registro?.totalDeclarado ?? 0) : faturaNetTotal(linhas).net
  const c = contaDaFatura(total, registro?.acrescimo, pagamentos.map((p) => p.amount), linhas.length > 0 || quitacao)
  return { id: registro?.id ?? null, total, pago: c.pago, estado: c.estado, falta: c.falta, acrescimo: registro?.acrescimo ?? 0 }
}

export async function casarPagamentoDeCartao(
  input: {
    companyId: string; cardId: string; txId: string; invoiceMonth?: string | null
    /**
     * ⭐⭐ 24/11 — A DIFERENÇA A MAIOR DECLARADA: o pagamento passou do que falta na fatura (multa,
     * juros, tarifa). O dono diz o QUE são os R$ a mais — o valor EXATO que a tela mostrou.
     * ⛔ Sem a declaração a porta RECUSA (antes passava calado e a fatura virava "Paga").
     */
    diferencaAMaior?: { valor: number; motivo: string; livre?: string | null; chave?: MotivoDaDiferenca | null } | null
  },
  db: Db,
): Promise<CasarPagamentoResultado> {
  const card = await db.businessCreditCard.findFirst({ where: { id: input.cardId, companyId: input.companyId }, select: { id: true, closingDay: true, dueDay: true } })
  if (!card) throw new CasarPagamentoError('Cartão não encontrado.')

  const tx = await db.transaction.findFirst({
    where: { id: input.txId, bankAccount: { companyId: input.companyId } },
    select: { id: true, type: true, amount: true, date: true, bankAccountId: true, categoryId: true, isCardPayment: true, businessCreditCardId: true, paidInvoiceMonth: true, notes: true },
  })
  if (!tx) throw new CasarPagamentoError('Transação não encontrada.')
  // ⛔ o sentido manda: crédito não paga fatura. A mesma lei do balcão, na FONTE.
  if (tx.type === 'CREDIT') throw new CasarPagamentoError('Só uma SAÍDA pode ser pagamento de cartão.')

  /**
   * ⚠️ A competência que o pagamento quita sai da fn ÚNICA (`resolvePaidInvoiceMonth`), a
   * MESMA que o import usa — e ela casa por **VALOR**, nunca por "a mais recente".
   *
   * ⛔⛔⛔ **COMPETÊNCIA IRRESOLVÍVEL RECUSA ENSINANDO (20/10/2026).** Até hoje o resolvedor
   * terminava num `sort().pop()` silencioso e esta linha gravava **o que viesse** — foi assim
   * que o pagamento de R$ 12.696,23 (banner da prévia do import, que casa ANTES de a fatura
   * existir) foi pra **2026-09** e deixou setembro com DOIS pagamentos e outubro ABERTA.
   *
   * ⛔ E a recusa é obrigatória por um motivo estrutural, não de gosto: `faturaVinculada` olha
   * **só o `businessCreditCardId`** (régua de 20/09 — *"a flag diz 'parece', o vínculo diz
   * 'é'"*). Gravar cartão com `paidInvoiceMonth` NULO manda a linha pro ARQUIVO com selo de
   * "fatura paga" e **deixa a fatura OPEN pra sempre** — o bug do Carter, pior que o mês
   * errado, porque nem o K2 do juiz acusa.
   *
   * ⭐ Quem passa `input.invoiceMonth` (a tela, o banner da prévia, a conciliação) **manda**:
   * ali o dono — ou o PDF que ele acabou de subir — já disse a competência.
   */
  const paidInvoiceMonth = input.invoiceMonth ?? await resolvePaidInvoiceMonth(db, input.cardId, tx.amount)
  if (!paidInvoiceMonth) {
    throw new CasarPagamentoError(
      `Não achei fatura de ${formatBRL(tx.amount)} neste cartão — confirme o import da fatura primeiro, ` +
      `ou escolha a competência na mão. Marcar o pagamento sem dizer QUAL fatura ele quita deixaria ` +
      `a fatura aberta pra sempre.`,
    )
  }

  // ⭐⭐ A DIFERENÇA A MAIOR — medida contra o que FALTAVA antes deste pagamento (a mesma conta da tela)
  const jaNestaFatura = tx.businessCreditCardId === input.cardId && tx.paidInvoiceMonth === paidInvoiceMonth
  const antes = jaNestaFatura ? null : await estadoDaFatura(db, input.cardId, paidInvoiceMonth)
  const excesso = antes && antes.total > 0 ? excessoDoPagamento(tx.amount, antes.falta) : 0
  if (excesso > 0) {
    const d = input.diferencaAMaior
    if (!d || !d.motivo?.trim()) {
      throw new CasarPagamentoError(
        `O pagamento de ${formatBRL(tx.amount)} passa ${formatBRL(excesso)} do que falta na fatura ${paidInvoiceMonth} (${formatBRL(antes!.falta)}). ` +
        `Diga o que são os ${formatBRL(excesso)} a mais (multa, juros de atraso, tarifa) — fica no histórico da conta e na fatura.`,
      )
    }
    if (Math.abs(d.valor - excesso) > 0.01) {
      throw new CasarPagamentoError(`A diferença declarada (${formatBRL(d.valor)}) não é a desta fatura (${formatBRL(excesso)}) — recarregue a tela.`)
    }
  }
  const textoDoAcrescimo = excesso > 0 ? `${formatBRL(excesso)} a mais na fatura ${paidInvoiceMonth}: ${input.diferencaAMaior!.motivo.trim()}` : null

  const updated = await db.transaction.update({
    where: { id: tx.id },
    data: {
      isCardPayment: true,
      businessCreditCardId: input.cardId,
      paidInvoiceMonth,
      // ⚠️ zera a categoria: pagamento de fatura NÃO é despesa (a despesa é a compra, no
      // mês em que ela foi feita) — contá-lo seria a mesma saída duas vezes no DRE.
      categoryId: null,
      // ⭐ R48 — o ANTES, só na 1ª vez (re-casar não apaga o que o desfazer precisa devolver)
      ...(tx.businessCreditCardId == null
        ? { cardPaymentPrevCategoryId: tx.categoryId, cardPaymentPrevFlag: tx.isCardPayment }
        : {}),
      // ⭐ o histórico DA CONTA (a linha do banco) diz o que são os R$ a mais
      ...(textoDoAcrescimo ? { notes: [tx.notes, `[FATURA] ${textoDoAcrescimo}`].filter(Boolean).join('\n') } : {}),
    },
    select: { id: true, paidInvoiceMonth: true },
  })
  if (excesso > 0) {
    // ⭐ e o registro DA FATURA guarda a diferença (ela passa a cobrar total + acréscimo → PAGA)
    const reg = await db.faturaCartaoPJ.findUnique({ where: { cardId_mes: { cardId: input.cardId, mes: paidInvoiceMonth } }, select: { id: true, acrescimo: true, acrescimoMotivo: true } })
    const motivo = [reg?.acrescimoMotivo, textoDoAcrescimo].filter(Boolean).join(' · ')
    const acrescimo = Math.round(((reg?.acrescimo ?? 0) + excesso) * 100) / 100
    if (reg) await db.faturaCartaoPJ.update({ where: { id: reg.id }, data: { acrescimo, acrescimoMotivo: motivo } })
    else {
      const d = datasDoCiclo(paidInvoiceMonth, card.closingDay, card.dueDay)
      await db.faturaCartaoPJ.create({ data: { companyId: input.companyId, cardId: input.cardId, mes: paidInvoiceMonth, origem: 'BACKFILL', fechamento: new Date(d.fechamento + 'T12:00:00Z'), vencimento: new Date(d.vencimento + 'T12:00:00Z'), acrescimo, acrescimoMotivo: motivo } })
    }
  }
  /**
   * ⭐⭐ R88 (30/11) — o MESMO destino da conta a pagar: juros/multa declarados na fatura viram
   * DESPESA FINANCEIRA (filho da linha, fora do saldo e do fluxo; dentro do DRE). Antes eram só texto.
   */
  if (excesso > 0 && input.diferencaAMaior?.chave) {
    await lancarDiferencaFinanceira(db as never, {
      companyId: input.companyId, linha: { id: tx.id, bankAccountId: tx.bankAccountId, date: tx.date, amount: tx.amount },
      donoId: `cartao-${tx.id}`, descricaoDoDono: `fatura ${paidInvoiceMonth} do cartão`, valor: excesso, motivo: input.diferencaAMaior.chave,
    })
  }
  // ⭐ o pino `casar()` da lei generalizado a N pagamentos (`pagoDaFatura` = min(Σ, total)):
  // a fatura sai do gesto já Paga/Parcial — lida do MESMO vínculo que a tela lê
  const f = await estadoDaFatura(db, input.cardId, paidInvoiceMonth)
  return {
    transactionId: updated.id,
    paidInvoiceMonth: updated.paidInvoiceMonth,
    previousCategoryId: tx.categoryId,
    /**
     * ⚠️ **SÓ É DELTA SE HAVIA O QUE REMOVER** (achado em 20/09): este campo devolvia
     * `tx.amount` SEMPRE — e a tela leu *"R$ 8.626,98 removidos do DRE"* numa linha que
     * **nunca teve categoria** (nada saiu de lugar nenhum). *Número que afirma um efeito
     * que não houve é a família do "número sem régua em tela de dinheiro".*
     *
     * ⚠️ Ressalva honesta: categoria de grupo não-DRE (transferência) ainda contaria aqui
     * — o que a régua garante é que **sem categoria o delta é ZERO**.
     */
    deltaDespesaRemovidoDoDRE: tx.categoryId ? tx.amount : 0,
    acrescimoDeclarado: excesso,
    fatura: f,
  }
}

export class DesfazerCasamentoError extends Error {}

/**
 * ⭐⭐⭐ R48 — DESFAZER DEVOLVE TUDO, categoria inclusa (24/11/2026).
 *
 * ⛔ Antes: o DELETE zerava só cartão + competência — `isCardPayment` ficava `true` e a categoria
 * que o casamento tirou **não voltava** (só o AuditLog lembrava dela).
 * ⭐ Agora volta o que a porta gravou como ANTES. Casamento anterior à porta (antes NULO): a
 * categoria vem do rastro do gesto (`previousCategoryId` no AuditLog, desde 20/10) e a marca fica
 * como o DELETE antigo deixava (aguardando casar) — ⚠️ honesto: sem rastro, nada se inventa.
 */
export async function desfazerCasamentoDeCartao(
  input: { companyId: string; cardId: string; txId: string },
  db: Db,
): Promise<{ transactionId: string; paidInvoiceMonthAnterior: string | null; categoriaDevolvida: string | null; origemDoAntes: 'porta' | 'rastro' | 'sem-rastro'; fatura: CasarPagamentoResultado['fatura'] | null }> {
  const tx = await db.transaction.findFirst({
    where: { id: input.txId, bankAccount: { companyId: input.companyId }, businessCreditCardId: input.cardId },
    select: { id: true, paidInvoiceMonth: true, cardPaymentPrevCategoryId: true, cardPaymentPrevFlag: true, notes: true },
  })
  if (!tx) throw new DesfazerCasamentoError('Transação não encontrada ou não casada com este cartão.')
  let categoria: string | null = null
  let flag = true
  let origem: 'porta' | 'rastro' | 'sem-rastro' = 'sem-rastro'
  if (tx.cardPaymentPrevFlag != null) {
    categoria = tx.cardPaymentPrevCategoryId
    flag = tx.cardPaymentPrevFlag
    origem = 'porta'
  } else {
    const ultimo = await db.auditLog.findFirst({
      where: { companyId: input.companyId, entityType: 'Transaction', entityId: tx.id, metadata: { contains: 'casar-pagamento-de-cartao' } },
      orderBy: { timestamp: 'desc' },
      select: { metadata: true },
    })
    try {
      const m = ultimo?.metadata ? JSON.parse(ultimo.metadata) : null
      if (m && m.gesto === 'casar-pagamento-de-cartao') { categoria = m.previousCategoryId ?? null; origem = 'rastro' }
    } catch { /* rastro ilegível = sem rastro */ }
  }
  // ⚠️ a categoria devolvida só volta se ainda existe na empresa (senão a linha fica sem — e a tela diz)
  if (categoria) {
    const ok = await db.category.findFirst({ where: { id: categoria, companyId: input.companyId }, select: { id: true } })
    if (!ok) categoria = null
  }
  // ⭐ R88 — o filho de juros/multa da fatura sai junto
  await apagarDiferencaFinanceira(db as never, `cartao-${tx.id}`, input.companyId)
  /**
   * ⭐⭐ v7 R115/R116 (01/12) — O ACRÉSCIMO DA FATURA VOLTA TAMBÉM. O casar a maior gravou DUAS marcas:
   * `FaturaCartaoPJ.acrescimo` (a fatura passou a cobrar total + acréscimo) e a nota `[FATURA] R$ X a
   * mais na fatura AAAA-MM: motivo` na linha. ⛔ O desfazer devolvia vínculo e categoria e DEIXAVA as
   * duas — a fatura seguia cobrando o acréscimo de um pagamento que não existia mais. A nota é o
   * registro do que ESTA linha somou: é ela que diz quanto sai (o acréscimo de outras linhas fica).
   */
  const notas = (tx.notes ?? '').split('\n')
  const minhas = tx.paidInvoiceMonth ? notas.filter((n) => n.startsWith('[FATURA] ') && n.includes(` a mais na fatura ${tx.paidInvoiceMonth}: `)) : []
  const somaDasMinhas = Math.round(minhas.reduce((s, n) => {
    const m = /R\$\s*([\d.]+,\d{2})/.exec(n)
    return s + (m ? Number(m[1].replace(/\./g, '').replace(',', '.')) : 0)
  }, 0) * 100) / 100
  if (somaDasMinhas > 0 && tx.paidInvoiceMonth) {
    const reg = await db.faturaCartaoPJ.findUnique({ where: { cardId_mes: { cardId: input.cardId, mes: tx.paidInvoiceMonth } }, select: { id: true, acrescimo: true, acrescimoMotivo: true } })
    if (reg) {
      const textos = new Set(minhas.map((n) => n.slice('[FATURA] '.length)))
      const resto = (reg.acrescimoMotivo ?? '').split(' · ').filter((t) => t && !textos.has(t)).join(' · ')
      const acrescimo = Math.round(Math.max(0, (reg.acrescimo ?? 0) - somaDasMinhas) * 100) / 100
      await db.faturaCartaoPJ.update({ where: { id: reg.id }, data: { acrescimo: acrescimo > 0 ? acrescimo : null, acrescimoMotivo: resto || null } })
    }
  }
  await db.transaction.update({
    where: { id: tx.id },
    data: {
      ...(minhas.length ? { notes: notas.filter((n) => !minhas.includes(n)).join('\n') || null } : {}),
      businessCreditCardId: null,
      paidInvoiceMonth: null,
      isCardPayment: flag,
      categoryId: categoria,
      cardPaymentPrevCategoryId: null,
      cardPaymentPrevFlag: null,
    },
  })
  // ⭐ v7 R115 — o carimbo sai com o vínculo (a escada devolve o status pela categoria devolvida)
  await descarimbarSemVinculo(db, [tx.id])
  return {
    transactionId: tx.id,
    paidInvoiceMonthAnterior: tx.paidInvoiceMonth,
    categoriaDevolvida: categoria,
    origemDoAntes: origem,
    fatura: tx.paidInvoiceMonth ? await estadoDaFatura(db, input.cardId, tx.paidInvoiceMonth) : null,
  }
}
