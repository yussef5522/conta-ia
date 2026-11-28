// FLUXO DE CAIXA — DINHEIRO VIVO (25/08). A pergunta de dono: entrou X, paguei Y, sobrou Z.
//
// ⚠️ NÃO É O DRE. O DRE é COMPETÊNCIA (quando o fato aconteceu); isto é CAIXA (quando o
// dinheiro entrou ou saiu da conta). As duas visões discordam de propósito e a diferença
// mais visível é o cartão:
//   · DRE     → a despesa é a COMPRA no cartão, no mês da compra.
//   · CAIXA   → a saída é o PAGAMENTO DA FATURA, no dia em que o banco debitou.
// Somar os dois contaria a mesma despesa duas vezes. Aqui vale o caixa, sempre.
//
// ⚠️ REGRA 4 — este é o ÚNICO lugar que decide o que é dinheiro entrando/saindo. O
// relatório `/relatorios/fluxo-caixa` (barras realizado × previsto) passou a chamar o
// MESMO `whereFluxoCaixa`: duas telas que somam o mesmo número com filtros diferentes
// divergem, e foi assim que a `/parear` dizia "nenhum par" com o banner mostrando 99%.

import type { Prisma, PrismaClient } from '@prisma/client'
import { prisma as prismaPadrao } from '@/lib/db'
import { renovacoesDoPeriodo, idsDosPares, type ParDeRenovacao } from './renovacao'

/** ⭐ Marco de fechamento do dado financeiro (CLAUDE.md: "AGOSTO/2026 É O MARCO DE
 *  REFERÊNCIA DA CAÇULA" — saldos conferidos, 0 buraco de período). Mês anterior a
 *  isto tem erro conhecido: aparece no gráfico, mas MARCADO. Nunca some. */
export const MARCO_FECHADO = '2026-08'

// Rótulos SINTÉTICOS: o banco não categoriza estas duas famílias, mas o sistema sabe o
// que elas são por ESTRUTURA (flag de fatura, vínculo de parcela). Jogá-las em
// "A CLASSIFICAR" seria esconder R$ 43 mil de agosto atrás de um rótulo de erro.
import { seloDoSistema } from '@/lib/conciliacao/selo-do-sistema'

export const CAT_FATURA = 'Fatura de cartão (paga)'
export const CAT_PARCELA = 'Parcela de empréstimo'
export const CAT_SEM = 'A CLASSIFICAR'

// ⭐ ENTRADAS QUE NÃO SÃO ENTRADA (26/08, regra do dono, vale pra sempre):
// "ENTROU = só o que realmente entrou DE VENDA (+ outras receitas reais). Dinheiro de
// empréstimo não é venda, não é receita — é DÍVIDA entrando."
// Elas aparecem numa linha PRÓPRIA, informativa, FORA da soma — mesmo tratamento das
// transferências internas: visível, excluído, explicado. Somar 100 mil de empréstimo no
// "entrou" de junho faria o mês parecer o melhor do ano por causa de uma dívida.
export const CAT_LIBERACAO = 'Liberação de empréstimo'
export const CAT_APORTE = 'Aporte de capital'
/** dreGroup do aporte de sócio — dinheiro que entra e NÃO é receita. */
export const DRE_APORTE = 'APORTES_CAPITAL'

export interface LinhaFluxo {
  id: string
  date: Date
  amount: number
  type: string
  categoriaNome: string | null
  isCardPayment: boolean
  /** vínculo com parcela de empréstimo por QUALQUER das 2 portas (1:1 ou N:1) */
  ehParcelaEmprestimo: boolean
  /**
   * ⭐⭐ 27/09 — OBRIGATÓRIOS de propósito (não opcionais): foi assim que o `tsc` achou os
   * call-sites do `temAporteVinculado` em 25/09, em vez de eu ir de grep. Campo de vínculo
   * que nasce opcional é o `select` incompleto esperando a vez (a doença do PIX de 7.000).
   */
  faturaVinculada: boolean
  temAporteVinculado: boolean
  /** esta tx É a liberação de um empréstimo (vínculo ESTRUTURAL, não categoria) */
  ehLiberacaoEmprestimo: boolean
  dreGroup: string | null
  contaNome: string
  descricao: string
}

export interface Lancamento {
  id: string
  data: string
  conta: string
  descricao: string
  valor: number
}

export interface GrupoCategoria {
  rotulo: string
  total: number
  n: number
  /** true quando o rótulo veio da estrutura, não de uma Category do banco */
  sintetico: boolean
  lancamentos: Lancamento[]
}

export interface ResultadoFluxo {
  entrou: number
  saiu: number
  resultado: number
  entradas: GrupoCategoria[]
  saidas: GrupoCategoria[]
  aClassificar: { n: number; entrada: number; saida: number }
  /** dinheiro que ENTROU na conta mas NÃO é receita — visível, fora da soma */
  informativas: GrupoCategoria[]
  /** soma das informativas (só pra tela dizer o tamanho do que ficou de fora) */
  totalInformativo: number
}

const round2 = (n: number) => Math.round((n + 1e-9) * 100) / 100
const iso = (d: Date) => d.toISOString().slice(0, 10)

/**
 * ⭐⭐ 05/11/2026 — O VÍNCULO COM O CONTRATO DE EMPRÉSTIMO. As três portas pelas quais uma
 * transação vira dinheiro de CAPITAL DE TERCEIROS: parcela 1:1, parcela N:1, liberação.
 * (O mesmo trio que o `SEM_DUPLA_CONTAGEM` dos Custos fixos já usa em prod.)
 */
export const VINCULO_COM_CONTRATO: Prisma.TransactionWhereInput = {
  OR: [
    { loanInstallmentPaid: { isNot: null } },
    { loanInstallmentPayments: { some: {} } },
    { loanDisbursement: { isNot: null } },
  ],
}

/**
 * ⭐⭐ 05/11/2026 — A CATEGORIA DE TRANSFERÊNCIA QUE É TRANSFERÊNCIA PRÓPRIA DE VERDADE.
 *
 * ⛔ O DEFEITO: o grupo `TRANSFERENCIA` tem "Entre Contas Próprias" e também
 * "Amortização de Mútuo (terceiros)". Excluir o grupo INTEIRO tratava R$ 40.000 entregues
 * em dinheiro ao Arafat como se o dono tivesse tirado do Sicredi e posto no cofre: o SAIU
 * de outubro mostrava 536.130,56 e o SOBROU, +12.443,43, quando o caixa real foi −27.556,57.
 *
 * ⭐ A RÉGUA: **o VÍNCULO com o contrato decide, não o nome da categoria.** Uma transação
 * do grupo TRANSFERENCIA que paga parcela ou é liberação de empréstimo é dinheiro que saiu
 * pra (ou veio de) TERCEIRO, então entra no universo do fluxo. A liberação continua fora
 * do ENTROU, porque `entradaInformativa` a manda pra faixa informativa (é dívida).
 * O grupo continua valendo pro resto: transferência própria segue fora.
 */
export const CATEGORIA_DE_TRANSFERENCIA_PROPRIA: Prisma.TransactionWhereInput = {
  AND: [{ category: { dreGroup: 'TRANSFERENCIA' } }, { NOT: VINCULO_COM_CONTRATO }],
}

/**
 * O que o aviso "transferências entre contas próprias" conta. Mora aqui, ao lado do where,
 * pra ser o COMPLEMENTO exato dele: antes a rota tinha uma 2ª cópia do filtro, e a cópia
 * somava a devolução do mútuo junto com as transferências reais.
 */
export function whereTransferenciaPropria(
  companyId: string,
  periodo: { de: Date; ate: Date },
): Prisma.TransactionWhereInput {
  if (!companyId) throw new Error('companyId é obrigatório (isolamento multi-tenant)')
  return {
    bankAccount: { companyId },
    lifecycle: 'EFFECTED',
    date: { gte: periodo.de, lte: periodo.ate },
    OR: [
      { type: 'TRANSFER' },
      { isInternalTransfer: true },
      { pendingTransfer: true },
      CATEGORIA_DE_TRANSFERENCIA_PROPRIA,
    ],
  }
}

/**
 * O WHERE do dinheiro vivo. Todas as regras de honestidade moram aqui — uma vez.
 *
 * ⚠️ `isCardPayment` é INCLUÍDO (é dinheiro saindo do banco) e a COMPRA no cartão é
 * EXCLUÍDA. Auditado em prod (25/08): toda tx com `businessCreditCardId` E conta
 * bancária é pagamento de fatura (7 de 7); a compra nasce com `bankAccountId` null.
 * O `OR` cobre o caso de uma compra ganhar conta por engano — não conta como saída.
 */
function whereFluxoBruto(
  companyId: string,
  periodo: { de: Date; ate: Date },
): Prisma.TransactionWhereInput {
  if (!companyId) throw new Error('companyId é obrigatório (isolamento multi-tenant)')
  if (periodo.de.getTime() > periodo.ate.getTime()) throw new Error('período invertido')

  return {
    bankAccount: { companyId },
    // 1) transferência entre contas PRÓPRIAS não é entrada nem saída — as 3 marcas
    //    que o sistema usa pra isso (o par TRANSFER, a categoria de transferência, o
    //    par entre CNPJs do grupo) + a tx marcada "aguardando par".
    //    ⚠️ A categoria de transferência COM vínculo de contrato NÃO é própria (05/11).
    //    Ver `CATEGORIA_DE_TRANSFERENCIA_PROPRIA`. Segue um `NOT` só no topo, na mesma
    //    forma de antes, pra não mudar quem compõe este where com `AND` ou spread.
    type: { not: 'TRANSFER' },
    isInternalTransfer: false,
    pendingTransfer: false,
    NOT: CATEGORIA_DE_TRANSFERENCIA_PROPRIA,
    // 2) só o que REALMENTE saiu/entrou: conta a pagar em aberto não é caixa.
    lifecycle: 'EFFECTED',
    // 3) anti-dupla-contagem: a PAYABLE conciliada com a OFX aponta pra ela; a OFX
    //    (o lado real) entra, a conciliada não.
    reconciledWithId: null,
    // 4) cartão: entra o PAGAMENTO da fatura, sai a COMPRA (competência, não caixa).
    OR: [{ businessCreditCardId: null }, { isCardPayment: true }],
    date: { gte: periodo.de, lte: periodo.ate },
  }
}

/**
 * ⭐⭐⭐ A PORTA DO DINHEIRO REAL (28/11/2026, R67). É `async` DE PROPÓSITO: a renovação de limite
 * é um PAR de linhas (uma não diz nada sem a outra), então não cabe num `where` puro — os ids das
 * duas pontas se acham primeiro (`renovacoesDoPeriodo`) e saem por `id notIn`. Toda leitura do
 * motor (tela, relatório, Custos Fixos, margem, juiz de vendas) passa por aqui; o `where` bruto
 * deixou de ser exportado, então um leitor novo não tem como esquecer a renovação (REGRA 5 —
 * o `tsc` acusa quem tentar usar a Promise como `where`).
 *
 * ⚠️ Sem par no período, devolve o `where` bruto IDÊNTICO ao de antes — nada muda pra quem não
 * renovou limite. Com par, compõe por `AND` (nunca espalha: o bruto tem um `NOT` no topo).
 */
export async function whereFluxoCaixa(
  companyId: string,
  periodo: { de: Date; ate: Date },
  db: PrismaClient | Prisma.TransactionClient = prismaPadrao,
): Promise<Prisma.TransactionWhereInput> {
  return (await lerDinheiroReal(companyId, periodo, db)).where
}

/** o `where` E os pares que ficaram fora — a tela declara os dois ("fora da conta" + a fila) */
export async function lerDinheiroReal(
  companyId: string,
  periodo: { de: Date; ate: Date },
  db: PrismaClient | Prisma.TransactionClient = prismaPadrao,
): Promise<{ where: Prisma.TransactionWhereInput; renovacoes: ParDeRenovacao[] }> {
  const bruto = whereFluxoBruto(companyId, periodo)
  const renovacoes = await renovacoesDoPeriodo(db, companyId, periodo)
  const ids = idsDosPares(renovacoes)
  return { where: ids.length ? { AND: [bruto, { id: { notIn: ids } }] } : bruto, renovacoes }
}

/** O `select` que o motor precisa. Fica junto do where pra não nascer um caller que
 *  esquece o vínculo de empréstimo e joga 4 parcelas em "A CLASSIFICAR". */
export const SELECT_FLUXO = {
  id: true,
  date: true,
  amount: true,
  type: true,
  description: true,
  isCardPayment: true,
  category: { select: { name: true, dreGroup: true } },
  bankAccount: { select: { name: true } },
  // ⚠️ MARCADOR ESTRUTURAL, não categoria: `Loan.disbursementTransactionId` é a
  // MESMA fonte que o DRE usa pra não tratar liberação como receita. Categoria é
  // decisão do dono e pode estar errada (a do C61021346 estava em "Aporte de
  // Capital"); o vínculo com o contrato não mente.
  loanDisbursement: { select: { id: true } },
  // ⚠️ AS DUAS PORTAS. Checar só `loanInstallmentPaid` foi o bug documentado no
  // CLAUDE.md (14/08): "linked" tem 1:1 E N:1, e na Cacula as 4 parcelas de agosto
  // estão TODAS pela porta N:1 — só a primeira porta acharia zero.
  loanInstallmentPaid: { select: { id: true } },
  loanInstallmentPayments: { select: { id: true }, take: 1 },
  /**
   * ⭐ 27/09 — **o VÍNCULO do cartão, não a flag.** Sem este campo o `faturaVinculada` seria
   * sempre `false` e TODO pagamento de fatura cairia em "A CLASSIFICAR" — a doença do select
   * incompleto (o motor decide com um campo que a consulta não trouxe, **em silêncio**).
   */
  businessCreditCardId: true,
  investmentContribution: { select: { id: true } },
} as const

/** Converte a linha crua do Prisma pro formato do motor. */
export function paraLinha(t: {
  id: string; date: Date; amount: number; type: string; description: string
  isCardPayment: boolean
  category: { name: string; dreGroup: string | null } | null
  bankAccount: { name: string } | null
  loanInstallmentPaid: { id: string } | null
  loanInstallmentPayments: { id: string }[]
  loanDisbursement?: { id: string } | null
  businessCreditCardId: string | null
  investmentContribution?: { id: string } | null
}): LinhaFluxo {
  return {
    id: t.id,
    date: t.date,
    amount: t.amount,
    type: t.type,
    categoriaNome: t.category?.name ?? null,
    isCardPayment: t.isCardPayment,
    ehParcelaEmprestimo: !!t.loanInstallmentPaid || t.loanInstallmentPayments.length > 0,
    faturaVinculada: !!t.businessCreditCardId,
    temAporteVinculado: !!t.investmentContribution,
    ehLiberacaoEmprestimo: !!t.loanDisbursement,
    dreGroup: t.category?.dreGroup ?? null,
    contaNome: t.bankAccount?.name?.trim() || '(sem conta)',
    descricao: t.description,
  }
}

/**
 * O rótulo da linha. A categoria do dono manda; os dois sintéticos entram só quando
 * ela não existe — categorizar é decisão do dono e o sistema não sobrescreve.
 */
export function rotularLinha(l: LinhaFluxo): { rotulo: string; sintetico: boolean } {
  if (l.categoriaNome) return { rotulo: l.categoriaNome, sintetico: false }
  /**
   * ⭐⭐ 27/09 — **DELEGA pro dono da pergunta** (`seloDoSistema`). Este `if` era a SEGUNDA
   * cópia da régua "o sistema já sabe o que é esta linha?", e enquanto ela existia o Fluxo
   * podia dizer *"Parcela de empréstimo"* com a tela de Transações dizendo *"Sem categoria"*
   * — que é literalmente o defeito que o dono relatou.
   *
   * ⛔⛔ **E A DELEGAÇÃO APERTA ESTE ANDAR, não afrouxa:** aqui era `if (l.isCardPayment)`
   * **sem exigir o vínculo** — a régua VELHA, que 20/09 já tinha corrigido na caixa (*a flag
   * diz "parece", o vínculo diz "é"*). Medido antes de trocar: **0 linhas** com a flag sem
   * vínculo na Caçula, então nenhum número se move hoje; o que muda é a divergência deixar
   * de ser possível amanhã.
   */
  const selo = seloDoSistema({
    isCardPayment: l.isCardPayment,
    faturaVinculada: l.faturaVinculada,
    temParcelaVinculada: l.ehParcelaEmprestimo,
    temAporteVinculado: l.temAporteVinculado,
    ehLiberacaoEmprestimo: l.ehLiberacaoEmprestimo,
    // ⚠️ transferência nem entra no universo (`whereFluxoCaixa` a exclui) — nunca é caso aqui
    ehTransferencia: false,
  })
  if (selo) return { rotulo: selo.rotulo, sintetico: true }
  return { rotulo: CAT_SEM, sintetico: true }
}

/**
 * Uma ENTRADA de dinheiro que NÃO é receita? Devolve o rótulo informativo; null = é
 * entrada de verdade e soma no ENTROU.
 *
 * ⚠️ ORDEM IMPORTA: o vínculo ESTRUTURAL com o contrato vem primeiro. A liberação do
 * C61021346 estava categorizada como "Aporte de Capital" — se a categoria mandasse, a
 * tela chamaria uma DÍVIDA de aporte de sócio. O vínculo com o Loan não mente.
 */
export function entradaInformativa(l: LinhaFluxo): string | null {
  if (l.type !== 'CREDIT') return null
  if (l.ehLiberacaoEmprestimo) return CAT_LIBERACAO
  if (l.dreGroup === DRE_APORTE) return CAT_APORTE
  return null
}

/**
 * Agrupa por categoria, dos dois lados, com os lançamentos que compõem cada linha.
 *
 * INVARIANTE (travado em teste): Σ entradas == entrou e Σ saídas == saiu — inclusive o
 * balde "A CLASSIFICAR". Se um rótulo sintético novo nascer e alguém esquecer de somá-lo,
 * o teste quebra ANTES de a tela mostrar um total que não fecha com as suas partes.
 */
export function agruparFluxo(linhas: LinhaFluxo[]): ResultadoFluxo {
  const ent = new Map<string, GrupoCategoria>()
  const sai = new Map<string, GrupoCategoria>()
  const info = new Map<string, GrupoCategoria>()
  let entrou = 0
  let saiu = 0
  let totalInformativo = 0
  const aClassificar = { n: 0, entrada: 0, saida: 0 }

  for (const l of linhas) {
    const credito = l.type === 'CREDIT'
    const debito = l.type === 'DEBIT'
    if (!credito && !debito) continue // TRANSFER já saiu no where; defesa em profundidade

    // ⭐ entrada que não é receita: sai da soma, NÃO some da tela.
    const rotuloInfo = entradaInformativa(l)
    if (rotuloInfo) {
      const g = info.get(rotuloInfo) ?? { rotulo: rotuloInfo, total: 0, n: 0, sintetico: true, lancamentos: [] }
      g.total = round2(g.total + l.amount)
      g.n++
      g.lancamentos.push({ id: l.id, data: iso(l.date), conta: l.contaNome, descricao: l.descricao, valor: round2(l.amount) })
      info.set(rotuloInfo, g)
      totalInformativo = round2(totalInformativo + l.amount)
      continue
    }

    const { rotulo, sintetico } = rotularLinha(l)
    const alvo = credito ? ent : sai
    const g = alvo.get(rotulo) ?? { rotulo, total: 0, n: 0, sintetico, lancamentos: [] }
    g.total = round2(g.total + l.amount)
    g.n++
    g.lancamentos.push({
      id: l.id, data: iso(l.date), conta: l.contaNome, descricao: l.descricao, valor: round2(l.amount),
    })
    alvo.set(rotulo, g)

    if (credito) entrou += l.amount
    else saiu += l.amount

    if (rotulo === CAT_SEM) {
      aClassificar.n++
      if (credito) aClassificar.entrada = round2(aClassificar.entrada + l.amount)
      else aClassificar.saida = round2(aClassificar.saida + l.amount)
    }
  }

  const ordenar = (m: Map<string, GrupoCategoria>) =>
    [...m.values()]
      .map((g) => ({ ...g, lancamentos: g.lancamentos.sort((a, b) => a.data.localeCompare(b.data)) }))
      .sort((a, b) => b.total - a.total)

  entrou = round2(entrou)
  saiu = round2(saiu)
  return {
    entrou, saiu, resultado: round2(entrou - saiu),
    entradas: ordenar(ent), saidas: ordenar(sai), aClassificar,
    informativas: ordenar(info), totalInformativo,
  }
}

export interface MesSerie {
  mes: string // YYYY-MM
  entrou: number
  saiu: number
  resultado: number
  /** false = não dá pra confiar no total do mês; `motivo` diz por quê */
  completo: boolean
  motivo: string | null
}

/**
 * Série mensal pro gráfico. Mês NUNCA aparece sem dizer se é confiável:
 *  · o mês corrente está EM ANDAMENTO (ainda vai entrar e sair dinheiro);
 *  · mês anterior ao marco de agosto/2026 tem erro conhecido de período.
 */
export function serieMensal(linhas: LinhaFluxo[], meses: string[], hoje: Date): MesSerie[] {
  const porMes = new Map<string, { e: number; s: number }>()
  for (const l of linhas) {
    // o gráfico usa a MESMA regra dos cards: liberação/aporte não é "entrou".
    // Sem isto, junho apareceria como o melhor mês do ano por causa de uma dívida.
    if (entradaInformativa(l)) continue
    const k = iso(l.date).slice(0, 7)
    const a = porMes.get(k) ?? { e: 0, s: 0 }
    if (l.type === 'CREDIT') a.e += l.amount
    else if (l.type === 'DEBIT') a.s += l.amount
    porMes.set(k, a)
  }
  const mesAtual = iso(hoje).slice(0, 7)
  return meses.map((m) => {
    const a = porMes.get(m) ?? { e: 0, s: 0 }
    const emAndamento = m === mesAtual
    const preMarco = m < MARCO_FECHADO
    return {
      mes: m,
      entrou: round2(a.e),
      saiu: round2(a.s),
      resultado: round2(a.e - a.s),
      completo: !emAndamento && !preMarco,
      motivo: emAndamento
        ? `em andamento (até ${iso(hoje).slice(8)}/${iso(hoje).slice(5, 7)})`
        : preMarco
          ? 'antes do marco de agosto/2026 — período com erro conhecido'
          : null,
    }
  })
}

/** Os N meses terminando no mês informado, do mais antigo pro mais novo. */
export function ultimosMeses(mes: string, n: number): string[] {
  const [a, m] = mes.split('-').map(Number)
  const out: string[] = []
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(a, m - 1 - i, 1))
    out.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`)
  }
  return out
}
