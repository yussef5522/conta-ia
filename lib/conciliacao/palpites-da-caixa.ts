// ⭐⭐ OS PALPITES DA CAIXA — a camada de IO que só CHAMA quem já existe (16/09/2026).
//
// ⛔⛔ **ZERO RÉGUA DE MATCH AQUI.** Este arquivo busca o que os motores precisam, chama
// os motores, e traduz a saída deles pro `CandidatoBruto` que a régua pura ordena:
//
//   PGTO_CARTAO ......... `resolvePaidInvoiceMonth` — a competência que o VALOR quita
//   PARCELA_EMPRESTIMO .. `sugerirVinculoEmprestimo` — contrato + parcela
//   CASAR_PAGAR ......... `sugerirVinculos` — a régua dos degraus (FECHA/OFERECE/PERGUNTA)
//
// ⚠️ **FAIL-SOFT POR CONSTRUÇÃO:** palpite é bônus. Se um matcher estourar, a linha
// aparece **sem** palpite e com os chips de sempre — nunca derruba a caixa. A caixa sem
// palpite é a tela de ontem, que funciona.

import type { PrismaClient } from '@prisma/client'
import { prisma as defaultPrisma } from '@/lib/db'
import { sentidoDaLinha } from './caixa-de-entrada'
import { escolherPalpite, type CandidatoBruto, type PalpiteDaLinha } from './palpite-da-linha'
import { sugerirVinculos } from './sugestao-de-vinculo'
import { fornecedoresDaEmpresa, paresRecusados, padroesDeProcessadora } from './fila-de-conciliacao'
import { sugerirVinculoEmprestimo, type ParcelaLite } from '@/lib/loans/sugerir-vinculo'
/**
 * ⛔ **`mesQueBateOValor`, NÃO `resolvePaidInvoiceMonth`** — a diferença é de contrato e
 * foi medida em prod no 1º uso: aquele tem FALLBACK pra a fatura mais recente (correto
 * quando o dono já escolheu o cartão) e devolvia `2026-08` pros QUATRO cartões da Caçula
 * com um valor que não bate nenhum. Palpite com fallback é palpite inventado.
 */
import { mesQueBateOValor } from '@/lib/credit-card-pj/fatura-net-total'
import { vencimentoDaCompetencia } from '@/lib/credit-card-pj/faturas-pra-quitar'

/**
 * ⭐ o vencimento da competência — `null` quando o cartão não tem `dueDay` conhecido.
 * ⛔ Sem `dueDay` a linha NÃO inventa uma data: o retrato mostra só o valor, como antes.
 */
const vencimentoDaFatura = (mes: string, c: { dueDay?: number | null }): string | null =>
  c.dueDay ? vencimentoDaCompetencia(mes, c.dueDay) : null

/** ⚠️ dia/mês curto, em UTC — a data é de CALENDÁRIO (o fuso a puxaria pro dia anterior) */
const diaCurto = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`
import { sugerirAporte } from '@/lib/investimentos/sugerir-aporte'
import type { LinhaCrua } from './leitura-da-caixa'
import { regrasDaCaixa, palpiteDaRegra, palpiteDaPropriaEmpresa } from './regras-na-caixa'
import { sweepDaLinha, CDB_TARGET_CATEGORY, bancoDaConta } from '@/lib/cdb/detect'
import { bolsosDaEmpresa } from '@/lib/cdb/bolso'
import { palpiteDoCdb } from './cdb-na-caixa'
import { BOTAO_DA_PROPRIA_EMPRESA } from './propria-empresa'
import { transferenciasDaCasa } from './espelho-da-casa'
import { lerCarteira, type FaturaResumo } from '@/lib/credit-card-pj/carteira'
import { linhaCitaOEmissor, INICIO_DO_MODULO } from '@/lib/credit-card-pj/ciclo'
import { diaDoBrasil } from '@/lib/margem/dia'
import { sugereJurosCheque, padraoDaDescricao, categoriaDosJurosDeCheque } from '@/lib/loans/cheque-especial'
import { CONTRATO_VISIVEL } from '@/lib/loans/ficha'
import { WHERE_PAGA_CASAVEL } from '@/lib/contas-pagar/pagar'

const brl = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const dia = (d: Date) => d.toISOString().slice(0, 10).split('-').reverse().join('/')

/**
 * ⭐⭐ O PALPITE DE CADA LINHA DA CAIXA.
 *
 * ⚠️ **Só as linhas que ESTÃO na caixa** entram — palpitar sobre o arquivo seria trabalho
 * (e consulta) pra quem já está resolvido.
 */
export async function palpitesDaCaixa(
  empresaId: string,
  linhas: readonly LinhaCrua[],
  db: PrismaClient = defaultPrisma,
): Promise<Map<string, PalpiteDaLinha>> {
  const fora = new Map<string, PalpiteDaLinha>()
  if (linhas.length === 0) return fora

  const debitos = linhas.filter((l) => l.type === 'DEBIT')

  // ── o que cada motor precisa, buscado UMA vez ─────────────────────────────
  const [cartoes, loans, fornecedores, recusados, padroes, chequeRegras, chequeCategoria, contasDaEmpresa] = await Promise.all([
    /**
     * ⚠️ `dueDay` entrou em 25/09 — sem ele o retrato da fatura não tem como dizer o
     * vencimento, e é a MESMA doença que o comentário abaixo documenta (o `status` que
     * faltava e matava todo palpite de empréstimo): **o motor decide com um campo que a
     * consulta não trouxe, e não dá erro — dá silêncio.** Aqui o `tsc` cobrou.
     */
    db.businessCreditCard.findMany({ where: { companyId: empresaId, isActive: true }, select: { id: true, name: true, dueDay: true, bankName: true } }),
    /**
     * ⛔⛔⛔ **O `status` FALTAVA NESTE SELECT — e isso matava TODO palpite de empréstimo**
     * (achado em prod, 19/09). `detectLoanPayment` começa com
     * `loans.filter(l => l.status === 'ACTIVE' || l.status === 'LATE')`: com o campo
     * **undefined**, a lista ficava **vazia**, nenhum contrato casava, e a caixa nunca
     * mostrou um palpite de parcela — nem pra `LIQUIDACAO DE PARCELA-C41022570`, que a lib
     * resolve sozinha (medido: contrato `C41022570-0`, parcela 14).
     *
     * ⚠️⚠️ **É a doença do SELECT INCOMPLETO, a mesma do PIX de 7.000 (17/08)**: o motor
     * decide com um campo que a consulta não trouxe, e **não dá erro** — dá silêncio. O que
     * deixou passar foi o `as never` no call-site (removido abaixo): sem o cast, o
     * TypeScript teria acusado o campo faltando.
     */
    db.loan.findMany({
      // ⭐ R60 (25/11) — contrato excluído com história some da caixa de entrada também
      where: { companyId: empresaId, status: { not: 'PAID' }, ...CONTRATO_VISIVEL },
      select: { id: true, contractNumber: true, lender: true, bankAccountId: true, status: true },
    }),
    fornecedoresDaEmpresa(db, empresaId),
    paresRecusados(db, empresaId),
    padroesDeProcessadora(db, empresaId),
    // ⭐ R65 (25/11) — juros de cheque especial: as regras aprendidas, a categoria-alvo e o nome das contas
    debitos.length ? db.chequeEspecialRegra.findMany({ where: { companyId: empresaId }, select: { bankAccountId: true, padrao: true } }) : Promise.resolve([]),
    debitos.length ? categoriaDosJurosDeCheque(db, empresaId) : Promise.resolve(null),
    debitos.length ? db.bankAccount.findMany({ where: { companyId: empresaId }, select: { id: true, name: true } }) : Promise.resolve([]),
  ])
  const chavesCheque = new Set(chequeRegras.map((r) => `${r.bankAccountId}|${r.padrao}`))
  const nomeDaConta = new Map(contasDaEmpresa.map((c) => [c.id, c.name.trim()]))

  /**
   * ⭐ O NET DE CADA FATURA, buscado UMA vez pros N cartões.
   * ⚠️ A versão anterior consultava por LINHA × CARTÃO — 400 linhas × 4 cartões = 1.600
   * consultas numa rota que a tela abre a cada visita. É a regressão de 9,6 s de 10/09
   * esperando pra acontecer.
   */
  /**
   * ⛔⛔ 24/11 — AS FATURAS SAEM DA CARTEIRA, não das linhas: a conta pelas linhas não via a fatura
   * de QUITAÇÃO (semeada, sem linhas) — o PIX do Mercado Pago não tinha fatura nenhuma pra bater.
   * ⭐ `lerCarteira` em lote (consultas constantes): o total de cada fatura e o que FALTA nela.
   */
  const netPorMes = new Map<string, Map<string, number>>()
  const abertasPorCartao = new Map<string, FaturaResumo[]>()
  if (cartoes.length > 0) {
    const cart = await lerCarteira(empresaId, diaDoBrasil(new Date()), db)
    for (const k of cart.cartoes) {
      netPorMes.set(k.id, new Map(k.faturas.map((f) => [f.mes, f.total])))
      // as que ainda devem (desde o marco), a vencida mais antiga primeiro
      abertasPorCartao.set(k.id, k.faturas.filter((f) => f.estado !== 'paga' && f.mes >= INICIO_DO_MODULO).sort((a, b) => a.vencimento.localeCompare(b.vencimento)))
    }
  }

  const parcelasPorLoan: Record<string, ParcelaLite[]> = {}
  if (loans.length > 0) {
    const parcelas = await db.loanInstallment.findMany({
      // ⭐ 24/11 — as PAGAS recentes também: a sobra do evento do mês é encargo DELAS (`parcelaDoEvento`)
      where: { loanId: { in: loans.map((l) => l.id) }, OR: [{ status: { not: 'PAID' } }, { dueDate: { gte: new Date(Date.now() - 120 * 86_400_000) } }] },
      select: { loanId: true, number: true, dueDate: true, payment: true, paidTotal: true, status: true, interest: true, loan: { select: { interestRateMonthly: true } }, payments: { select: { transaction: { select: { date: true } } } } },
    })
    for (const { loan: l, payments: pg, ...p } of parcelas) (parcelasPorLoan[p.loanId] ??= []).push({ ...p, rateMonthly: l.interestRateMonthly, diasPagos: pg.map((x) => x.transaction.date) })
  }

  /**
   * ⭐ AS CONTAS A PAGAR EM ABERTO — o universo do `sugerirVinculos`.
   * ⚠️ A janela sai das próprias linhas (±45d), como na fila: buscar o histórico inteiro
   * pra palpitar sobre 400 linhas seria a regressão de 9,6 s de 10/09.
   */
  /**
   * ⭐ 25/09 — os contratos de INVESTIMENTO, buscados UMA vez (como cartões e contratos).
   * ⚠️ Só os ATIVOS: palpitar num contrato encerrado ofereceria um gesto que o servidor
   * recusa — a tela não pode oferecer o que o servidor nega.
   */
  const investimentos = await db.investmentContract.findMany({
    where: { companyId: empresaId, ativo: true },
    select: { id: true, nome: true, tipo: true, valorParcela: true, diaDoMes: true, bankAccountId: true },
  })

  /** ⭐ R80 — as regras aprendidas, lidas UMA vez (a mesma porta do import: `predictCategory`) */
  const regras = await regrasDaCaixa(db, empresaId).catch(() => null)
  /** ⭐ R120 · TRAVA DE OURO — quem é a casa (o pagador que nunca é receita) */
  const aCasa = await db.company.findUnique({ where: { id: empresaId }, select: { cnpj: true, name: true } }).catch(() => null)
  // ⭐⭐⭐ R131 ① — as entradas com nome da casa E perna espelho (uma consulta pra caixa inteira)
  const casaComEspelho = await transferenciasDaCasa(db, empresaId,
    linhas.filter((l) => l.type === 'CREDIT').map((l) => ({ id: l.id, type: l.type, bankAccountId: l.bankAccountId, amount: l.amount, date: l.date, description: l.description, counterpartyName: l.counterpartyName })),
    aCasa).catch(() => new Set<string>())
  /**
   * ⭐⭐ R125 (v11) — o CDB automático: as categorias de TRANSFERÊNCIA que já existem (por nome, só
   * ativas), o banco de cada conta e o saldo do bolso (o sub da linha). Lido UMA vez.
   */
  const temSweep = linhas.some((l) => !!sweepDaLinha(l.description, l.type))
  const catsDoCdb = temSweep
    ? new Map((await db.category.findMany({ where: { companyId: empresaId, isActive: true, name: { in: [CDB_TARGET_CATEGORY.APLICACAO, CDB_TARGET_CATEGORY.RESGATE] } }, select: { id: true, name: true } }))
      .map((c) => [c.name === CDB_TARGET_CATEGORY.RESGATE ? 'RESGATE' : 'APLICACAO', c] as const))
    : new Map<string, { id: string; name: string }>()
  const bancoDe = temSweep
    ? new Map((await db.bankAccount.findMany({ where: { companyId: empresaId }, select: { id: true, name: true, bankName: true } })).map((c) => [c.id, bancoDaConta(c)]))
    : new Map<string, string>()
  const bolsos = temSweep ? await bolsosDaEmpresa(db, empresaId).catch(() => new Map()) : new Map()

  const datas = linhas.map((l) => l.date.getTime())
  const janela = 45 * 86_400_000
  const contas = await db.transaction.findMany({
    where: {
      // ⭐ R90 (30/11) — a paga "aguardando extrato" é candidata como a aberta (o reconcile ORPHAN casa)
      AND: [
        { OR: [{ lifecycle: 'PAYABLE', status: 'PENDING' }, WHERE_PAGA_CASAVEL] },
        { OR: [{ supplier: { companyId: empresaId } }, { bankAccount: { companyId: empresaId } }, { category: { companyId: empresaId } }] },
      ],
      dueDate: { gte: new Date(Math.min(...datas) - janela), lte: new Date(Math.max(...datas) + janela) },
    },
    select: {
      id: true, description: true, amount: true, dueDate: true, date: true, supplierId: true,
      supplier: { select: { razaoSocial: true, nomeFantasia: true } },
    },
    take: 500,
  })

  for (const l of linhas) {
    const candidatos: CandidatoBruto[] = []
    const sentido = sentidoDaLinha(l.type)
    const descricao = l.description ?? ''

    // ── 1. FATURA DE CARTÃO (só débito) ────────────────────────────────────
    if (l.type === 'DEBIT' && cartoes.length > 0) {
      for (const c of cartoes) {
        /**
         * ⭐⭐ 24/11 — O NOME DO EMISSOR DECIDE. "PIX - MERCADO PAGO INSTITUICAO DE PAGAMENTO LTDA"
         * cita o emissor do cartão Mercado Pago: com fatura dele em aberto, o palpite é o PAGAMENTO
         * DESSA FATURA — com a diferença NOMEADA —, nunca a conta a pagar que só chegou perto no
         * valor (era o salário da debora, R$ 18 de diferença: um clique de virar erro contábil).
         */
        const citada = linhaCitaOEmissor(descricao, c.bankName) || linhaCitaOEmissor(descricao, c.name)
        const devendo = abertasPorCartao.get(c.id) ?? []
        if (citada && devendo.length > 0) {
          const f = devendo[0]!
          const venc = f.vencimento
          candidatos.push({
            acao: 'PGTO_CARTAO',
            familia: '💳 PAGAMENTO DE FATURA',
            titulo: `Fatura do cartão ${c.name}`,
            detalhe: `fatura ${f.mes}${f.quitacao ? ' (quitação)' : ''} · falta ${brl(f.falta)} · vence ${diaCurto(venc)} · o nome do emissor está na linha`,
            diferenca: Math.round((l.amount - f.falta) * 100) / 100,
            confianca: 'ALTA',
            porNome: true,
            alvo: { cardId: c.id, invoiceMonth: f.mes },
          })
          continue
        }
        try {
          const mes = mesQueBateOValor(netPorMes.get(c.id) ?? new Map(), l.amount)
          if (!mes) continue
          candidatos.push({
            acao: 'PGTO_CARTAO',
            familia: '💳 PAGAMENTO DE FATURA',
            titulo: `Fatura do cartão ${c.name}`,
            /**
             * ⚠️ a competência aparece NOMEADA — foi a régua de 17/08 (casa por VALOR, nunca
             * "a mais recente").
             *
             * ⭐⭐ 25/09 — **E O VENCIMENTO VAI JUNTO** (o *"nomeado, não feito"* de 23/09).
             * O retrato da conta a pagar mostra valor E vencimento desde 23/09 — *"eu confiro
             * valor e data ANTES de confirmar, não depois"* —, e o da fatura mostrava só o
             * valor. Mesma honestidade, mesma linha.
             */
            detalhe: `fatura ${mes} · ${brl(l.amount)}${vencimentoDaFatura(mes, c) ? ` · vence ${diaCurto(vencimentoDaFatura(mes, c)!)}` : ''}`,
            diferenca: 0, // ⭐ o `resolvePaidInvoiceMonth` só devolve o mês cujo NET BATE
            confianca: 'ALTA',
            alvo: { cardId: c.id, invoiceMonth: mes },
          })
        } catch { /* fail-soft: sem palpite de cartão nesta linha */ }
      }
    }

    // ── 2. PARCELA DE EMPRÉSTIMO (só débito) ───────────────────────────────
    if (l.type === 'DEBIT' && loans.length > 0) {
      try {
        /**
         * ⛔ **SEM `as never`, de propósito.** Era o cast que escondia o `status` faltando
         * no select — o TypeScript tinha como pegar e foi calado. `dueDay` é sinal
         * auxiliar de ranking e não existe em `Loan`; vai `null` explícito, que é o que
         * ele significa aqui (a identificação vem do NÚMERO do contrato na descrição).
         */
        /**
         * ⭐⭐ 01/10 — a CONTA vai junto nas duas pontas, e ela era o campo descartado.
         *
         * ⛔ O `bankAccountId` já estava no `select` dos contratos e **morria neste `map`**.
         * Medido: a linha `DEBITO PRESTA SIEMP` do banco caixa voltava com os **10**
         * contratos da empresa (Banrisul e Sicredi inclusos) → `ESCOLHER`, zero palpite.
         */
        const s = sugerirVinculoEmprestimo(
          { description: descricao, type: l.type, date: l.date, amount: l.amount, bankAccountId: l.bankAccountId },
          loans.map((x) => ({ id: x.id, contractNumber: x.contractNumber, lender: x.lender, status: x.status, dueDay: null, bankAccountId: x.bankAccountId })),
          parcelasPorLoan,
        )
        if (s && s.kind === 'SUGERIDO') {
          candidatos.push({
            acao: 'PARCELA_EMPRESTIMO',
            familia: '🏦 PARCELA DE EMPRÉSTIMO',
            titulo: `Contrato ${s.contractNumber} — parcela ${s.installmentNumber}`,
            detalhe: `${s.lender} · ${s.parcial ? `parcial: faltam ${brl(s.faltaDepois)}` : brl(l.amount)}`,
            diferenca: 0,
            // ⚠️ parcial é palpite legítimo, mas não é "fecha" — desce um degrau de confiança
            confianca: s.parcial ? 'MEDIA' : 'ALTA',
            alvo: { loanId: s.loanId, installmentNumber: s.installmentNumber },
          })
        }
      } catch { /* fail-soft */ }
    }

    // ── 2b. APORTE EM INVESTIMENTO (só débito) ─────────────────────────────
    /**
     * ⭐⭐ 25/09 — o espelho do empréstimo. ⛔ O palpite exige **valor EXATO + sinal de
     * NOME**, e empate devolve `null`: a Caçula tem DOIS títulos de capitalização de
     * R$ 297,84 debitados no mesmo dia, e escolher um seria chute.
     */
    if (l.type === 'DEBIT' && investimentos.length > 0) {
      try {
        const s = sugerirAporte(
          { descricao, valor: l.amount, data: l.date, bankAccountId: l.bankAccountId ?? null },
          investimentos,
        )
        if (s) {
          candidatos.push({
            acao: 'APORTE_INVESTIMENTO',
            familia: '📈 APORTE EM INVESTIMENTO',
            titulo: s.nome,
            detalhe: `${s.porQue} · parcela de ${s.competencia}`,
            diferenca: 0,
            confianca: s.confianca,
            alvo: { contractId: s.contractId, competencia: s.competencia },
            alvoNome: s.nome,
          })
        }
      } catch { /* fail-soft: sem palpite de aporte nesta linha */ }
    }

    // ── 2c. JUROS DE CHEQUE ESPECIAL (só débito) — R65 ─────────────────────
    /**
     * ⭐⭐ R65 (25/11/2026): descrição conhecida de juros de limite (o código do banco) OU regra
     * aprendida da conta → palpite pronto. ⛔ É PALPITE: o dono confirma; confirmado uma vez, o
     * resolver grava a regra (`aprenderCheque`). Nunca marca sozinho.
     */
    if (l.type === 'DEBIT' && chequeCategoria && l.bankAccountId) {
      const aprendida = chavesCheque.has(`${l.bankAccountId}|${padraoDaDescricao(descricao)}`)
      if (aprendida || sugereJurosCheque(descricao)) {
        candidatos.push({
          acao: 'CATEGORIA',
          familia: '💳 JUROS DE CHEQUE ESPECIAL',
          titulo: `juros de cheque especial · ${nomeDaConta.get(l.bankAccountId) ?? 'conta'}`,
          detalhe: `${chequeCategoria.name} · ${brl(l.amount)}${aprendida ? ' · regra aprendida' : ''}`,
          diferenca: 0,
          confianca: aprendida ? 'ALTA' : 'MEDIA',
          alvo: { categoryId: chequeCategoria.id, aprenderCheque: true },
        })
      }
    }

    // ── 3. CONTA A PAGAR (só débito) ───────────────────────────────────────
    if (l.type === 'DEBIT' && contas.length > 0) {
      try {
        const sugs = sugerirVinculos({
          extrato: { id: l.id, descricao, valor: l.amount, data: l.date, fornecedorId: null, tipo: l.type },
          contas: contas.map((c) => ({
            id: c.id, descricao: c.description ?? '', valor: c.amount,
            data: c.dueDate ?? c.date, fornecedorId: c.supplierId, tipo: 'DEBIT',
          })) as never,
          fornecedores, recusados, padroes,
        } as never)
        const top = sugs[0]
        if (top) {
          const conta = contas.find((c) => c.id === top.contaId)
          const nome = conta?.supplier?.nomeFantasia ?? conta?.supplier?.razaoSocial ?? conta?.description ?? 'conta'
          candidatos.push({
            acao: 'CASAR_PAGAR',
            familia: '🧾 CASAR COM CONTA A PAGAR',
            titulo: nome,
            /** ⛔ o `porQue` é OBRIGATÓRIO na tela — sugestão sem motivo não existe (07/09) */
            detalhe: top.porQue,
            diferenca: top.diferenca,
            // ⚠️ o `GrauDeConfianca` da sugestão é MINÚSCULO ('alta'|'media'|'baixa') e o do
            // palpite é MAIÚSCULO — comparar sem traduzir seria o no-op silencioso que a
            // lista de qualificadores do estoque já pagou (14/09). O TS pegou; fica escrito.
            confianca: top.confianca === 'alta' ? 'ALTA' : top.confianca === 'media' ? 'MEDIA' : 'BAIXA',
            alvo: { contaId: top.contaId },
            alvoNome: conta?.description ?? nome,
            /**
             * ⭐⭐ O RETRATO DA CONTA (23/09) — *"eu confiro valor e data ANTES de
             * confirmar, não depois"*. Sai da MESMA `conta` que o matcher escolheu: uma
             * segunda leitura poderia mostrar um valor e conciliar outro.
             */
            alvoDetalhe: conta ? {
              descricao: conta.description ?? nome,
              valor: Math.abs(conta.amount),
              // ⚠️ o VENCIMENTO, nunca a emissão — é a data que o dono confere
              vencimento: (conta.dueDate ?? conta.date)?.toISOString().slice(0, 10) ?? null,
              fornecedor: conta.supplier?.nomeFantasia ?? conta.supplier?.razaoSocial ?? null,
            } : undefined,
          })
        }
      } catch { /* fail-soft */ }
    }

    // ── 4. REGRA APRENDIDA (R80) — SÓ quando nenhum motor provado falou ─────
    /**
     * ⭐ R80 (29/11): as 22 regras existiam e a caixa as ignorava. ⛔ Ela entra POR ÚLTIMO e só
     * na linha sem candidato — a ordem do palpite (lei: "o que fica do motor") não muda, e a
     * regra nunca vence um casamento por nome/valor. É PALPITE: o dono confirma.
     */
    /**
     * ⛔⛔ R120 · TRAVA DE OURO (03/12): a entrada cujo pagador é A PRÓPRIA EMPRESA é dinheiro dela
     * mesma mudando de conta — o palpite é TRANSFERÊNCIA (aguardando o par), e a regra NUNCA a vê
     * (nenhuma regra transforma a casa pagando a si mesma em receita). Vem ANTES da regra.
     */
    /**
     * ⛔⛔ R125 · O SWEEP NUNCA É VENDA (v11): a linha que o detector DECLARADO marca como aplicação/resgate
     * automático tem UM palpite — o do bolso. Ele toma o lugar de qualquer outro candidato (um casamento por
     * valor com conta a receber seria venda de novo), e a regra NUNCA a vê. Categoria do bolso inativa/
     * ausente = sem palpite (o dono responde pelo menu, que tem a seção de transferências — R126).
     */
    const sweep = sweepDaLinha(descricao, l.type)
    // ⭐⭐⭐ R131 ① — o NOME sugere, o DINHEIRO decide: só é a casa pagando a si mesma com a perna espelho
    const daCasa = !sweep && l.type === 'CREDIT' && casaComEspelho.has(l.id)
    if (sweep) {
      candidatos.length = 0
      const cat = catsDoCdb.get(sweep.natureza)
      const banco = (l.bankAccountId && bancoDe.get(l.bankAccountId)) || 'banco'
      if (cat) candidatos.push(palpiteDoCdb(sweep.natureza, cat, banco, bolsos.get(banco)?.saldo ?? null))
    } else if (candidatos.length === 0 && daCasa) {
      // ⚠️ já marcada "aguardando o par" segue na caixa (R70): não re-oferece (o lote regravaria) — e a regra NUNCA a vê
      if (!l.pendingTransfer) candidatos.push(palpiteDaPropriaEmpresa(aCasa!.name))
    } else if (candidatos.length === 0 && regras) {
      const c = palpiteDaRegra(regras, { description: descricao, type: l.type, bankAccountId: l.bankAccountId, counterpartyName: l.counterpartyName })
      if (c) candidatos.push(c)
    }

    const p0 = escolherPalpite(candidatos, sentido, l.amount)
    // o botão diz o EFEITO: marcar como minha (aguarda o par) — nunca "casa a transferência" que não existe
    const p = p0 && p0.alvo.propriaEmpresa === true ? { ...p0, botao: BOTAO_DA_PROPRIA_EMPRESA } : p0
    if (p) fora.set(l.id, p)
  }

  void debitos
  return fora
}
