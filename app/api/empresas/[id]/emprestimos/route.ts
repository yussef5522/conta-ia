// Sprint Empréstimos UI (17/06/2026).
//
// GET  /api/empresas/[id]/emprestimos  — carteira + agregados
// POST /api/empresas/[id]/emprestimos  — cria Loan + generateSchedule

import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/db'
import { getAuthContext } from '@/lib/auth/rbac'
import { handleApiError } from '@/lib/api/handle-error'
import { CONTRATO_VISIVEL } from '@/lib/loans/ficha'
import { generateSchedule } from '@/lib/loans/amortization'
import { saldoDevedorAtual } from '@/lib/loans/saldo'
import { forecastProxima } from '@/lib/loans/forecast'
import { parcelaMensalTotal, type LinhaParcelaMensal } from '@/lib/loans/parcela-mensal-total'
import { computeVenceMes } from '@/lib/loans/vence-mes'
import { validateSchedule, InvalidLoanScheduleError } from '@/lib/loans/validate-schedule'
import { computeOutstandingBalance as compOut } from '@/lib/loans/auto-conciliacao'
import { estadoDaParcela } from '@/lib/loans/estado-da-parcela'
import { montarCronogramaDoContrato, CronogramaDoContratoError } from '@/lib/loans/cronograma-do-contrato'

interface Params {
  params: Promise<{ id: string }>
}

// ============================================================================
// GET — carteira + agregados
// ============================================================================
export async function GET(request: NextRequest, { params }: Params) {
  try {
    const { id: empresaId } = await params
    const ctx = await getAuthContext(request, empresaId)
    ctx.requirePermission('transaction.view')

    const loans = await prisma.loan.findMany({
      where: { companyId: empresaId, ...CONTRATO_VISIVEL },
      select: {
        id: true,
        lender: true,
        contractNumber: true,
        principal: true,
        interestRateMonthly: true,
        termMonths: true,
        amortizationSystem: true,
        carencia: true,
        // FIX saldo (04/08): campos pra saldoDevedorAtual (agenda válida → closing).
        rateType: true,
        // Fase 2 (15/08): badge POS + taxa com indexador (SELIC/CDI).
        indexer: true,
        indexerPercent: true,
        installmentsPaidBefore: true,
        scheduleSource: true,
        notes: true,
        firstDueDate: true,
        iof: true,
        status: true,
        createdAt: true,
        disbursementTransactionId: true,
        bankAccount: { select: { id: true, name: true, bankName: true } },
        installments: {
          select: {
            number: true,
            dueDate: true,
            openingBalance: true,
            amortization: true,
            interest: true,
            correcao: true,
            payment: true,
            closingBalance: true,
            status: true,
            // Fase 2 (15/08): previsão POS pela última CASADA (paidTotal real +
            // as duas portas de vínculo). Ver lib/loans/forecast.ts.
            paidTotal: true,
            reconciledTransactionId: true,
            _count: { select: { payments: true } },
            /**
             * ⭐⭐ 02/10 — os VALORES dos vínculos, não só a contagem. Sem eles a régua única
             * não tem como derivar o pago, e a lista voltaria a decidir pelo `status` gravado
             * — que é justamente o campo que mentiu na parcela 22.
             */
            payments: { select: { amount: true } },
            reconciledTransaction: { select: { amount: true } },
          },
          orderBy: { number: 'asc' },
        },
      },
      orderBy: { createdAt: 'desc' },
    })

    const now = new Date()
    const startOfMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))
    const endOfMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0, 23, 59, 59))

    let totalSaldoDevedor = 0
    let totalParcelaMes = 0
    let totalJurosMes = 0
    // ⭐ a régua da soma mora em `lib/loans/parcela-mensal-total.ts` (dono único, testável):
    // aqui só se COLETA a linha; quem decide o que entra é a função.
    const linhasParcelaMensal: LinhaParcelaMensal[] = []
    let proximoVencimento: { dueDate: string; loanId: string; lender: string } | null = null

    const carteira = loans.map((l) => {
      const totalPaid = l.installments.filter((i) => i.status === 'PAID').length
      // FIX saldo (04/08): agenda válida → closingBalance da última paga (verdade);
      // inválida → fórmula conservadora. Ver lib/loans/saldo.ts.
      const saldoDevedor = saldoDevedorAtual(l, l.installments)

      /**
       * ⭐⭐⭐ A PRÓXIMA É A PRIMEIRA QUE NÃO ESTÁ PAGA — pela RÉGUA ÚNICA (02/10/2026).
       *
       * ⛔⛔ Era `find(i => i.status === 'OPEN')`, e isso **pulava `PARTIAL`**: a parcela 22 do
       * C41033828 (status `PARTIAL` por causa do `paidTotal` sobrescrito) era **invisível pra
       * esta tela**, que então olhava a #23 de 25/10 e dizia **EM DIA** — enquanto a tela da
       * parcela dizia **ATRASADA**. Três telas, três respostas.
       *
       * ⭐ Agora a régua é a mesma das outras duas, e ela é honesta nos dois sentidos: parcela
       * parcial DE VERDADE passa a ser a próxima, dizendo o que falta.
       */
      const flexible = l.scheduleSource === 'FLEXIBLE'
      const veredito = (i: (typeof l.installments)[number]) =>
        estadoDaParcela(
          {
            dueDate: i.dueDate, payment: i.payment, interest: i.interest,
            status: i.status, paidTotal: i.paidTotal,
            pagamentos: i.payments.map((pg) => ({ amount: pg.amount })),
            valorDoVinculo11: i.reconciledTransaction?.amount ?? null,
          },
          { flexible, hoje: now, rateMonthly: l.interestRateMonthly },
        )
      const proximaOpen = l.installments.find((i) => veredito(i).estado !== 'PAGA')
      const vProxima = proximaOpen ? veredito(proximaOpen) : null

      // Fase 2 (15/08): previsão da próxima parcela — POS pela última CASADA
      // (valor real), PRE pela agenda (fato). Ver lib/loans/forecast.ts.
      const forecast = forecastProxima(
        { rateType: l.rateType },
        l.installments.map((i) => ({
          number: i.number,
          dueDate: i.dueDate,
          status: i.status,
          payment: i.payment,
          paidTotal: i.paidTotal,
          reconciledTransactionId: i.reconciledTransactionId,
          paymentsCount: i._count.payments,
        })),
      )

      // Mútuo FLEXIBLE (sem prazo fixo): NUNCA "Atrasada"/"Próxima" — a agenda é só
      // nominal, a devolução é conforme caixa. Só EM_DIA ou QUITADO.
      // ⚠️ `flexible` é declarado acima, junto do veredito — um nome só pra a mesma coisa.
      // Atrasada só DEPOIS do dia do vencimento — comparação por DIA (UTC), não
      // por instante (parcela vencendo HOJE não está atrasada; o débito cai ao
      // longo do dia). Hoje = "vence hoje"; ontem-pra-trás = "atrasada".
      const diaHoje = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
      const diaVenc = proximaOpen
        ? Date.UTC(
            proximaOpen.dueDate.getUTCFullYear(),
            proximaOpen.dueDate.getUTCMonth(),
            proximaOpen.dueDate.getUTCDate(),
          )
        : null
      // ⚠️ parcial NÃO é atrasada: já entrou dinheiro nela, e o selo dela diz o que falta
      const isAtrasada = !flexible && vProxima?.estado === 'ATRASADA' && diaVenc != null && diaVenc < diaHoje
      const isVenceHoje = !flexible && diaVenc != null && diaVenc === diaHoje
      const statusVisual: 'EM_DIA' | 'PROXIMA_VENCER' | 'VENCE_HOJE' | 'ATRASADA' | 'PARCIAL' | 'QUITADO' =
        l.status === 'PAID_OFF'
          ? 'QUITADO'
          // ⭐ parcial é estado PRÓPRIO: nem "em dia" (falta dinheiro) nem "atrasada"
          //   (já entrou parte). Colapsar num dos dois é a mentira que o dono pegou.
          : vProxima?.estado === 'PARCIAL'
            ? 'PARCIAL'
          : isAtrasada
            ? 'ATRASADA'
            : isVenceHoje
              ? 'VENCE_HOJE'
              : diaVenc != null && diaVenc - diaHoje < 7 * 86400000
                ? 'PROXIMA_VENCER'
                : 'EM_DIA'

      // Soma parcelas do mês. Mútuo FLEXIBLE NÃO é compromisso do mês (sem prazo
      // fixo) — não entra em "Vence este mês" nem "Parcela mensal total" (2.4).
      const parcelasMes = flexible ? [] : l.installments.filter(
        (i) =>
          i.dueDate.getTime() >= startOfMonth.getTime() &&
          i.dueDate.getTime() <= endOfMonth.getTime() &&
          i.status !== 'PAID',
      )
      const compromissoMes = parcelasMes.reduce((s, i) => s + i.payment, 0)
      const jurosMes = parcelasMes.reduce((s, i) => s + i.interest, 0)

      totalSaldoDevedor += saldoDevedor
      totalParcelaMes += compromissoMes
      totalJurosMes += jurosMes
      // Recorrência mensal ("próxima de cada contrato"): usa a PREVISÃO da
      // próxima (POS = última casada; PRE = nominal), não a amort nominal (2.4).
      linhasParcelaMensal.push({ status: l.status, flexible, forecastValor: forecast.valor ?? null })

      if (!flexible && proximaOpen) {
        if (
          !proximoVencimento ||
          proximaOpen.dueDate.getTime() < new Date(proximoVencimento.dueDate).getTime()
        ) {
          proximoVencimento = {
            dueDate: proximaOpen.dueDate.toISOString(),
            loanId: l.id,
            lender: l.lender,
          }
        }
      }

      return {
        id: l.id,
        lender: l.lender,
        contractNumber: l.contractNumber,
        principal: l.principal,
        amortizationSystem: l.amortizationSystem,
        // Fase 2 (15/08): badge honesto (POS varia) + taxa com indexador.
        rateType: l.rateType,
        indexer: l.indexer,
        indexerPercent: l.indexerPercent,
        termMonths: l.termMonths,
        carencia: l.carencia,
        interestRateMonthly: l.interestRateMonthly,
        status: l.status,
        statusVisual,
        flexible: l.scheduleSource === 'FLEXIBLE',
        notes: l.notes,
        bankAccount: l.bankAccount,
        saldoDevedor,
        totalPaid,
        // FLEXIBLE: sem parcela fixa nem vencimento (2.1).
        proximaParcelaDate: flexible ? null : (forecast.dueDate?.toISOString() ?? null),
        /**
         * ⭐ O NÚMERO da próxima em aberto (aditivo, 17/09) — o menu "parcela de
         * empréstimo" da caixa de entrada precisa mandar `loanId` **e**
         * `installmentNumber`, que é o que `vincularPagamentoDeParcela` exige. Sem ele o
         * chip pediria o contrato num toque e a parcela noutro; com ele o gesto é um só.
         */
        proximaParcelaNumero: flexible ? null : (proximaOpen?.number ?? null),
        /**
         * ⭐ v7 R116 (aditivo, 01/12) — QUANTO FALTA da próxima em aberto (o veredito de sempre,
         * `estadoDaParcela`). É contra ESTE número que a mesa diz "ao centavo ✓" e nomeia a porta
         * da parcela no rádio — nunca contra a previsão (`proximaParcelaValor`), que pode ser forecast.
         */
        proximaParcelaFalta: flexible ? null : (vProxima?.falta ?? null),
        // Fase 2: valor é PREVISÃO (POS, última casada) ou FATO (PRE/agenda);
        // null = "a apurar". A tela marca "~previsto" quando isForecast.
        proximaParcelaValor: flexible ? null : forecast.valor,
        proximaParcelaIsForecast: flexible ? false : forecast.isForecast,
        proximaParcelaBase:
          forecast.baseNumber != null && forecast.baseDate != null
            ? { number: forecast.baseNumber, date: forecast.baseDate.toISOString() }
            : null,
        // FLEXIBLE: progresso por VALOR (devolvido do saldo-base), não por parcela (2.2).
        devolvido: flexible ? Math.round((l.principal - saldoDevedor) * 100) / 100 : null,
        valorBase: flexible ? l.principal : null,
        progresso: flexible
          ? (l.principal > 0 ? Math.round(((l.principal - saldoDevedor) / l.principal) * 100) : 0)
          : (l.installments.length ? Math.round((totalPaid / l.installments.length) * 100) : 0),
        disbursementVinculada: !!l.disbursementTransactionId,
      }
    })

    // Fase 2 (15/08): card "Vence este mês" com PREVISÃO (não nominal) em 4
    // baldes — inclui "vencida, aguardando débito/import". Ver lib/loans/vence-mes.ts.
    const venceMes = computeVenceMes(
      loans.map((l) => ({
        rateType: l.rateType,
        flexible: l.scheduleSource === 'FLEXIBLE',
        installments: l.installments.map((i) => ({
          number: i.number,
          dueDate: i.dueDate,
          status: i.status,
          payment: i.payment,
          paidTotal: i.paidTotal,
          reconciledTransactionId: i.reconciledTransactionId,
          paymentsCount: i._count.payments,
        })),
      })),
      now,
    )

    return NextResponse.json({
      loans: carteira,
      agregados: {
        totalSaldoDevedor: Math.round(totalSaldoDevedor * 100) / 100,
        // "Vence este mês" (nominal legado — mantido) + venceMes (previsão, 4 baldes)
        compromissoMes: Math.round(totalParcelaMes * 100) / 100,
        venceMes: {
          previsto: venceMes.previsto,
          debitado: venceMes.debitado,
          vencida: venceMes.vencida,
          aVencer: venceMes.aVencer,
        },
        // "Próxima de cada contrato" — soma da previsão da próxima de cada loan ativo
        parcelaMensalTotal: parcelaMensalTotal(linhasParcelaMensal).total,
        jurosMes: Math.round(totalJurosMes * 100) / 100,
        proximoVencimento,
        contratosAtivos: carteira.filter((l) => l.status === 'ACTIVE').length,
      },
    })
  } catch (error) {
    return handleApiError(error)
  }
}

// ============================================================================
// POST — cria Loan + schedule
//
// 2 modos:
//   NOVO         → passivo = principal; generateSchedule gera todas as parcelas
//   EM_ANDAMENTO → passivo = outstandingBalanceInitial (saldo devedor ATUAL);
//                  generateMidLifeSchedule gera SÓ as parcelas futuras;
//                  parcelas já pagas viram installmentsPaidBefore (histórico).
// ============================================================================
// R103: TR (Banrisul pós-TR) e "outro" — antes TR virava null.
const INDEXADORES = ['CDI', 'SELIC', 'IPCA', 'TR', 'OUTRO'] as const
const ISO_DIA = /^\d{4}-\d{2}-\d{2}$/

// ⭐⭐ R103 — O CONTRATO MANDA: o cronograma lido do PDF é gravado PARCELA A PARCELA (verbatim).
// Nada de PRICE recalculado por cima. Ver lib/loans/cronograma-do-contrato.ts.
const createContratoSchema = z
  .object({
    modo: z.literal('CONTRATO'),
    bankAccountId: z.string().cuid(),
    lender: z.string().min(1).max(80),
    contractNumber: z.string().min(1).max(40).optional().nullable(),
    /** LIBERADO (sem IOF) — base da amortização; o IOF vira custo diluído */
    principal: z.coerce.number().positive(),
    iof: z.coerce.number().min(0).default(0),
    tarifas: z.coerce.number().min(0).default(0),
    financedAmount: z.coerce.number().positive().optional().nullable(),
    /** taxa PRÉ do contrato (informativa no pós-fixado) */
    interestRateMonthly: z.coerce.number().min(0).max(1),
    amortizationSystem: z.enum(['PRICE', 'SAC']),
    rateType: z.enum(['PRE', 'POS']),
    indexer: z.enum(INDEXADORES).optional().nullable(),
    indexerPercent: z.coerce.number().min(0).max(1000).optional().nullable(),
    disbursementDate: z.string().regex(ISO_DIA),
    parcelas: z
      .array(z.object({ number: z.number().int().min(1), dueDate: z.string().regex(ISO_DIA), payment: z.number().positive() }))
      .min(1)
      .max(480),
    cetMensal: z.coerce.number().min(0).max(1).optional().nullable(),
    liquidacaoReferencia: z.coerce.number().positive().optional().nullable(),
    liquidacaoReferenciaEm: z.string().regex(ISO_DIA).optional().nullable(),
    notes: z.string().max(2000).optional().nullable(),
  })
  .refine((d) => d.rateType === 'PRE' || !!d.indexer, {
    message: 'Contrato pós-fixado precisa do indexador (CDI, SELIC, IPCA, TR ou outro).',
    path: ['indexer'],
  })

const createNovoSchema = z.object({
  modo: z.literal('NOVO').optional().default('NOVO'),
  // ⭐ `null` = mútuo SEM TRÂNSITO por conta (pago direto ao fornecedor pelo mutuante).
  // Estado de primeira classe, não dado faltando — ver lib/loans/exige-conta.ts.
  bankAccountId: z.string().cuid().nullable(),
  lender: z.string().min(1).max(80),
  contractNumber: z.string().min(1).max(40).optional().nullable(),
  principal: z.coerce.number().positive(),
  interestRateMonthly: z.coerce.number().min(0).max(1),
  termMonths: z.coerce.number().int().min(1).max(480),
  amortizationSystem: z.enum(['PRICE', 'SAC']),
  firstDueDate: z.coerce.date(),
  iof: z.coerce.number().min(0).default(0),
  tarifas: z.coerce.number().min(0).default(0),
  disbursementDate: z.coerce.date(),
  rateType: z.enum(['PRE', 'POS']).optional().default('PRE'),
  indexer: z.enum(INDEXADORES).optional().nullable(),
  indexerPercent: z.coerce.number().min(0).max(1000).optional().nullable(),
  carencia: z.coerce.number().int().min(0).max(60).default(0),
})

const createMidLifeSchema = z.object({
  modo: z.literal('EM_ANDAMENTO'),
  bankAccountId: z.string().cuid(),
  lender: z.string().min(1).max(80),
  contractNumber: z.string().min(1).max(40).optional().nullable(),
  /** Saldo devedor ATUAL — esse é o passivo que entra. */
  outstandingBalanceInitial: z.coerce.number().positive(),
  /** Total de parcelas do contrato (informativo) */
  termMonths: z.coerce.number().int().min(1).max(480),
  /** Quantas parcelas já foram pagas ANTES da entrada (informativo) */
  installmentsPaidBefore: z.coerce.number().int().min(0).max(480),
  /** Taxa pré mensal (decimal) */
  interestRateMonthly: z.coerce.number().min(0).max(1),
  amortizationSystem: z.enum(['PRICE', 'SAC']),
  /** SAC: amortização constante extraída do contrato */
  amortizationConstant: z.coerce.number().positive().optional().nullable(),
  /** Pós-fixado quando indexer presente */
  rateType: z.enum(['PRE', 'POS']),
  indexer: z.enum(INDEXADORES).optional().nullable(),
  indexerPercent: z.coerce.number().min(0).max(1000).optional().nullable(),
  /** Estimativa mensal de correção pra pós-fixado (opcional, cliente decide) */
  estimatedCorrectionMonthly: z.coerce.number().min(0).max(0.5).optional().default(0),
  /** Data da PRÓXIMA parcela (a 1ª futura) */
  firstDueDate: z.coerce.date(),
  trackingStartDate: z.coerce.date(),
  // Em EM_ANDAMENTO disbursementDate é INFORMATIVA (passado). Quando ausente,
  // o handler usa firstDueDate como fallback (já que o save reusa pra
  // satisfazer FK do model).
  disbursementDate: z.coerce.date().optional(),
  iof: z.coerce.number().min(0).default(0),
  tarifas: z.coerce.number().min(0).default(0),
  carencia: z.coerce.number().int().min(0).max(60).default(0),
  /** Quantas parcelas FUTURAS gerar (= termMonths - installmentsPaidBefore) */
  futureCount: z.coerce.number().int().min(1).max(480),
  /** Sprint Fix-Previa: overrides de payment vindos do PDF (valor líquido
   *  da parcela, após desconto). Mapa { number: payment }. */
  paymentOverrides: z
    .array(z.object({ number: z.coerce.number().int().min(1), payment: z.coerce.number().positive() }))
    .max(480)
    .optional(),
  /** Sprint Fix-PRICE: parcela fixa do contrato PRICE (não recalcular PMT). */
  fixedPayment: z.coerce.number().positive().optional(),
})

const createSchema = z.union([createContratoSchema, createMidLifeSchema, createNovoSchema])

export async function POST(request: NextRequest, { params }: Params) {
  try {
    const { id: empresaId } = await params
    const ctx = await getAuthContext(request, empresaId)
    ctx.requirePermission('transaction.create')

    const body = await request.json()
    const data = createSchema.parse(body)

    // ⭐ SEM CONTA é válido (mútuo pago direto pelo mutuante). Com conta, ela tem que ser
    // DESTA empresa — ⚠️ e o `findUnique` com id null devolveria null, caindo no mesmo
    // "inválida": por isso a checagem só roda quando há id.
    if (data.bankAccountId) {
      const conta = await prisma.bankAccount.findUnique({
        where: { id: data.bankAccountId },
        select: { id: true, companyId: true },
      })
      if (!conta || conta.companyId !== empresaId) {
        return NextResponse.json({ erro: 'Conta bancária inválida' }, { status: 400 })
      }
    }

    // ====== Modo CONTRATO (R103 — o cronograma do PDF manda) ======
    if (data.modo === 'CONTRATO') {
      const d = data as z.infer<typeof createContratoSchema>
      // idempotência: o mesmo contrato não nasce duas vezes (duplo clique, reenvio)
      if (d.contractNumber) {
        const ja = await prisma.loan.findFirst({
          where: { companyId: empresaId, contractNumber: d.contractNumber.trim(), ...CONTRATO_VISIVEL },
          select: { id: true },
        })
        if (ja) {
          return NextResponse.json(
            { erro: `O contrato ${d.contractNumber} já está cadastrado.`, code: 'CONTRATO_JA_EXISTE', loanId: ja.id },
            { status: 409 },
          )
        }
      }
      const parcelas = [...d.parcelas].sort((a, b) => a.number - b.number)
      const cron = montarCronogramaDoContrato({
        liberado: d.principal,
        dataLiberacao: d.disbursementDate,
        parcelas,
        posFixado: d.rateType === 'POS',
      })
      const vC = validateSchedule({ rows: cron.rows, base: d.principal, ratePositive: true, isPostFixed: d.rateType === 'POS' })
      // ⛔ defesa em profundidade: o que vai pro banco é O VALOR DO CONTRATO, parcela a parcela
      const divergiu = cron.rows.some((r, i) => r.payment !== Math.round(parcelas[i].payment * 100) / 100)
      if (!vC.ok || divergiu) {
        return NextResponse.json(
          { erro: 'O cronograma do contrato não fecha — confira as parcelas lidas.', code: 'SCHEDULE_INVALID', detalhes: vC.errors },
          { status: 422 },
        )
      }
      const dia = (iso: string) => new Date(`${iso}T12:00:00Z`)
      const loan = await prisma.loan.create({
        data: {
          companyId: empresaId,
          bankAccountId: d.bankAccountId,
          lender: d.lender,
          contractNumber: d.contractNumber?.trim() ?? null,
          principal: d.principal,
          interestRateMonthly: d.interestRateMonthly,
          termMonths: parcelas.length,
          amortizationSystem: d.amortizationSystem,
          firstDueDate: cron.rows[0].dueDate,
          iof: d.iof,
          tarifas: d.tarifas,
          financedAmount: d.financedAmount ?? null,
          disbursementDate: dia(d.disbursementDate),
          rateType: d.rateType,
          indexer: d.indexer ?? null,
          indexerPercent: d.indexerPercent ?? null,
          // documento oficial do banco = verdade, não recalcular (mesma semântica do importar agenda)
          scheduleSource: 'IMPORTED',
          cetMensal: d.cetMensal ?? null,
          liquidacaoReferencia: d.liquidacaoReferencia ?? null,
          liquidacaoReferenciaEm: d.liquidacaoReferenciaEm ? dia(d.liquidacaoReferenciaEm) : null,
          notes: d.notes ?? null,
          installments: {
            create: cron.rows.map((r) => ({
              number: r.number,
              dueDate: r.dueDate,
              openingBalance: r.openingBalance,
              interest: r.interest,
              amortization: r.amortization,
              correcao: r.correcao,
              payment: r.payment,
              closingBalance: r.closingBalance,
              isEstimate: r.isEstimate,
            })),
          },
        },
        include: { installments: { orderBy: { number: 'asc' } } },
      })
      return NextResponse.json({ loan, taxaEfetivaMensal: cron.taxaEfetivaMensal }, { status: 201 })
    }

    // ====== Modo NOVO (padrão) ======
    if (data.modo === 'NOVO' || data.modo === undefined) {
      const d = data as z.infer<typeof createNovoSchema>
      const schedule = generateSchedule({
        principal: d.principal,
        rateMonthly: d.interestRateMonthly,
        termMonths: d.termMonths,
        system: d.amortizationSystem,
        firstDueDate: d.firstDueDate,
      })

      // GUARD (03/08/2026): agenda tem que fechar antes de gravar. O DRE divide
      // juros × principal por aqui — agenda inconsistente = DRE errado com cara
      // de certo. Ver lib/loans/validate-schedule.ts.
      const vNovo = validateSchedule({
        rows: schedule,
        base: d.principal,
        ratePositive: d.interestRateMonthly > 0,
        isPostFixed: d.rateType === 'POS',
      })
      if (!vNovo.ok) {
        return NextResponse.json(
          { erro: 'A agenda gerada não fecha — revise principal, taxa ou prazo.', code: 'SCHEDULE_INVALID', detalhes: vNovo.errors },
          { status: 422 },
        )
      }

      const loan = await prisma.loan.create({
        data: {
          companyId: empresaId,
          bankAccountId: d.bankAccountId,
          lender: d.lender,
          contractNumber: d.contractNumber ?? null,
          principal: d.principal,
          interestRateMonthly: d.interestRateMonthly,
          termMonths: d.termMonths,
          amortizationSystem: d.amortizationSystem,
          firstDueDate: d.firstDueDate,
          iof: d.iof,
          tarifas: d.tarifas,
          disbursementDate: d.disbursementDate,
          rateType: d.rateType,
          indexer: d.indexer ?? null,
          indexerPercent: d.indexerPercent ?? null,
          carencia: d.carencia,
          installments: {
            create: schedule.map((r) => ({
              number: r.number,
              dueDate: r.dueDate,
              openingBalance: r.openingBalance,
              interest: r.interest,
              amortization: r.amortization,
              payment: r.payment,
              closingBalance: r.closingBalance,
            })),
          },
        },
        include: { installments: { orderBy: { number: 'asc' } } },
      })
      return NextResponse.json({ loan }, { status: 201 })
    }

    // ====== Modo EM_ANDAMENTO ======
    const d = data as z.infer<typeof createMidLifeSchema>
    const { generateMidLifeSchedule } = await import('@/lib/loans/mid-life-schedule')
    const startNumber = d.installmentsPaidBefore + 1
    const overridesMap = d.paymentOverrides
      ? new Map(d.paymentOverrides.map((o) => [o.number, o.payment]))
      : undefined
    const schedule = generateMidLifeSchedule({
      outstandingBalance: d.outstandingBalanceInitial,
      rateMonthly: d.interestRateMonthly,
      futureCount: d.futureCount,
      startNumber,
      firstDueDate: d.firstDueDate,
      system: d.amortizationSystem,
      amortizationConstant: d.amortizationConstant ?? undefined,
      isPostFixed: d.rateType === 'POS',
      estimatedCorrectionMonthly: d.estimatedCorrectionMonthly ?? 0,
      paymentOverrides: overridesMap,
      fixedPayment: d.fixedPayment,
    })

    // GUARD (03/08/2026): mesma trava do modo NOVO. Aqui a base é o SALDO
    // DEVEDOR inicial (não o principal original). Para pós-fixado a agenda é
    // estimativa, mas ainda tem que fechar (Σamort=saldo, final=0, identidade).
    const vMid = validateSchedule({
      rows: schedule,
      base: d.outstandingBalanceInitial,
      ratePositive: d.interestRateMonthly > 0,
      isPostFixed: d.rateType === 'POS',
    })
    if (!vMid.ok) {
      return NextResponse.json(
        { erro: 'A agenda gerada não fecha — revise saldo devedor, parcela, taxa ou prazo.', code: 'SCHEDULE_INVALID', detalhes: vMid.errors },
        { status: 422 },
      )
    }

    const loan = await prisma.loan.create({
      data: {
        companyId: empresaId,
        bankAccountId: d.bankAccountId,
        lender: d.lender,
        contractNumber: d.contractNumber ?? null,
        // Princípio crítico: passivo = SALDO ATUAL, não principal original.
        // Mantemos principal como o saldo devedor inicial pra coerência com o
        // engine de saldo devedor existente (= principal - SUM(amort)).
        principal: d.outstandingBalanceInitial,
        outstandingBalanceInitial: d.outstandingBalanceInitial,
        interestRateMonthly: d.interestRateMonthly,
        termMonths: d.termMonths,
        amortizationSystem: d.amortizationSystem,
        amortizationConstant: d.amortizationConstant ?? null,
        firstDueDate: d.firstDueDate,
        iof: d.iof,
        tarifas: d.tarifas,
        // EM_ANDAMENTO: disbursementDate é informativa; quando omitida,
        // fallback pra firstDueDate (Loan.disbursementDate é NOT NULL).
        disbursementDate: d.disbursementDate ?? d.firstDueDate,
        rateType: d.rateType,
        indexer: d.indexer ?? null,
        indexerPercent: d.indexerPercent ?? null,
        carencia: d.carencia,
        installmentsPaidBefore: d.installmentsPaidBefore,
        trackingStartDate: d.trackingStartDate,
        installments: {
          create: schedule.map((r) => ({
            number: r.number,
            dueDate: r.dueDate,
            openingBalance: r.openingBalance,
            interest: r.interest,
            amortization: r.amortization,
            correcao: r.correcao,
            payment: r.payment,
            closingBalance: r.closingBalance,
            isEstimate: r.isEstimate,
          })),
        },
      },
      include: { installments: { orderBy: { number: 'asc' } } },
    })
    return NextResponse.json({ loan }, { status: 201 })
  } catch (error) {
    if (error instanceof CronogramaDoContratoError) {
      return NextResponse.json(
        { erro: `O cronograma do contrato não fecha: ${error.message}.`, code: 'SCHEDULE_INVALID' },
        { status: 422 },
      )
    }
    // Gerador lança quando a parcela informada não resolve taxa efetiva que
    // feche a agenda (parcela × prazo < saldo) — erro de cadastro, não 500.
    if (error instanceof InvalidLoanScheduleError) {
      return NextResponse.json(
        { erro: 'A agenda gerada não fecha — revise parcela, prazo, taxa ou saldo devedor.', code: 'SCHEDULE_INVALID', detalhes: error.errors },
        { status: 422 },
      )
    }
    return handleApiError(error)
  }
}

// Exporta helper pra detalhe usar
export async function computeOutstandingBalance(prismaArg: typeof prisma, loanId: string) {
  return compOut(prismaArg, loanId)
}
