// ⭐⭐ R103 (01/12/2026) — O CONTRATO MANDA. Lei: docs/emprestimos-referencia.html (TELA 4, P20/P21).
//
// ⛔ O DEFEITO QUE CRIOU ISTO: a renovação Banrisul 002100071128048 (PRICE pós · TR) entrou por PDF
// com as 24 parcelas do banco na extração — e a tela JOGOU FORA o cronograma e recalculou um PRICE
// fixo (30.383,81) que não existe no contrato. Contrato novo (0 pagas) caía no modo NOVO, que só
// sabe gerar fórmula.
//
// ⭐ A REGRA: quando o PDF traz o cronograma, ele é gravado PARCELA A PARCELA (nº · vencimento ·
// valor) — o valor da parcela é VERBATIM, nunca recalculado. O que o documento não traz (a divisão
// juros × capital de cada parcela) é DERIVADO por uma taxa só: a efetiva que faz o valor presente
// das parcelas do contrato fechar no LIBERADO, contando os dias de verdade (1ª parcela com 59 dias).
//
// ⭐ IOF FINANCIADO = CUSTO DO CONTRATO (1.4): a base da amortização é o LIBERADO (o dinheiro que
// entrou), não o financiado. Assim o IOF financiado vira juros diluídos nas parcelas — entra no
// custo do dinheiro como os juros, pela porta de sempre, e NUNCA como despesa do mês. Nenhum leitor
// do custo lê `Loan.iof` (medido: só o cadastro/ficha o exibem), então não dobra. A taxa efetiva
// resultante é a do CET (TIR sobre o liberado) MAIS a correção que o banco estimou nas parcelas —
// medido no Banrisul 71128048: 1,88% a.m. = CET 1,73% × TR estimada ~0,15% a.m.
//
// Função PURA — quem grava é a rota (fonte única de sempre: `loan.create` com as parcelas).

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100
const DIA_MS = 86_400_000

export interface ParcelaDoContrato {
  number: number
  /** YYYY-MM-DD */
  dueDate: string
  payment: number
}

export interface LinhaDoCronograma {
  number: number
  dueDate: Date
  openingBalance: number
  interest: number
  amortization: number
  correcao: number
  payment: number
  closingBalance: number
  isEstimate: boolean
}

export interface CronogramaDoContrato {
  rows: LinhaDoCronograma[]
  /** taxa efetiva mensal (dias/30) que fecha o VP das parcelas no liberado */
  taxaEfetivaMensal: number
  somaParcelas: number
  /** Σ parcelas − liberado: tudo que o contrato custa (juros + IOF + correção estimada) */
  custoTotal: number
}

export class CronogramaDoContratoError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'CronogramaDoContratoError'
  }
}

function dataUTC(iso: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso)
  if (!m) throw new CronogramaDoContratoError(`vencimento inválido: ${iso}`)
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], 12))
}

function dias(de: Date, ate: Date): number {
  return Math.round((ate.getTime() - de.getTime()) / DIA_MS)
}

/** A sequência do contrato é íntegra? (nº contínuo a partir de 1, datas crescentes, valores > 0) */
export function problemasDaSequencia(parcelas: readonly ParcelaDoContrato[], liberacao: string): string[] {
  const p: string[] = []
  if (parcelas.length === 0) return ['o contrato não trouxe parcelas']
  const lib = dataUTC(liberacao)
  parcelas.forEach((x, i) => {
    if (x.number !== i + 1) p.push(`a parcela ${i + 1} veio numerada como ${x.number}`)
    if (!(x.payment > 0)) p.push(`a parcela ${x.number} não tem valor`)
    const d = dataUTC(x.dueDate)
    const anterior = i === 0 ? lib : dataUTC(parcelas[i - 1].dueDate)
    if (d.getTime() <= anterior.getTime()) {
      p.push(i === 0 ? 'a 1ª parcela vence antes da liberação' : `a parcela ${x.number} vence antes da anterior`)
    }
  })
  return p
}

export function montarCronogramaDoContrato(input: {
  /** valor LIBERADO (base da amortização — ver o topo: o IOF vira custo diluído) */
  liberado: number
  /** YYYY-MM-DD */
  dataLiberacao: string
  parcelas: readonly ParcelaDoContrato[]
  /** pós-fixado: cada parcela é a ESTIMATIVA do banco (S22) — o exato vem no extrato */
  posFixado: boolean
}): CronogramaDoContrato {
  const { liberado, dataLiberacao, parcelas, posFixado } = input
  const probs = problemasDaSequencia(parcelas, dataLiberacao)
  if (probs.length) throw new CronogramaDoContratoError(probs.join('; '))
  const somaParcelas = r2(parcelas.reduce((s, x) => s + x.payment, 0))
  if (!(liberado > 0) || somaParcelas < liberado) {
    throw new CronogramaDoContratoError('as parcelas do contrato somam menos que o liberado')
  }

  const lib = dataUTC(dataLiberacao)
  const t = parcelas.map((x) => dias(lib, dataUTC(x.dueDate)) / 30)
  const vp = (r: number) => parcelas.reduce((s, x, k) => s + x.payment / Math.pow(1 + r, t[k]), 0)

  // bisseção: VP é estritamente decrescente em r; VP(0) = Σ ≥ liberado
  let lo = 0
  let hi = 1
  for (let k = 0; k < 200; k++) {
    const mid = (lo + hi) / 2
    if (vp(mid) > liberado) lo = mid
    else hi = mid
  }
  const taxa = (lo + hi) / 2

  const rows: LinhaDoCronograma[] = []
  let saldo = r2(liberado)
  parcelas.forEach((x, k) => {
    const opening = saldo
    const payment = r2(x.payment) // ⛔ VERBATIM — o valor do contrato nunca é recalculado
    const ultima = k === parcelas.length - 1
    const periodo = k === 0 ? t[0] : t[k] - t[k - 1]
    // a última quita o saldo: o resíduo de arredondamento (centavos) cai no juros dela
    const amortization = ultima ? opening : r2(payment - r2(opening * (Math.pow(1 + taxa, periodo) - 1)))
    const interest = r2(payment - amortization)
    const closing = r2(opening - amortization)
    rows.push({
      number: x.number,
      dueDate: dataUTC(x.dueDate),
      openingBalance: opening,
      interest,
      amortization: r2(amortization),
      correcao: 0,
      payment,
      closingBalance: closing,
      isEstimate: posFixado,
    })
    saldo = closing
  })

  return { rows, taxaEfetivaMensal: taxa, somaParcelas, custoTotal: r2(somaParcelas - liberado) }
}

/**
 * ⭐ AS SOMAS PROVADAS que a CONFERÊNCIA mostra (TELA 4, P20). `null` = o PDF não trouxe o dado
 * (ausência ≠ zero — a prova não aparece, nunca aparece como ✓ inventado).
 */
export interface ProvasDoContrato {
  somaParcelas: number
  /** financiado = liberado + IOF (+ tarifas) ao centavo? null quando o PDF não trouxe o financiado */
  financiadoFecha: boolean | null
  financiadoCalculado: number | null
  /** liquidação = soma − desconto de antecipação? null sem os dois números */
  liquidacaoFecha: boolean | null
}

export function provasDoContrato(c: {
  parcelas: readonly ParcelaDoContrato[]
  liberado: number | null
  iof: number | null
  tarifas: number | null
  financiado: number | null
  descontoQuitacao: number | null
  valorLiquidacao: number | null
}): ProvasDoContrato {
  const somaParcelas = r2(c.parcelas.reduce((s, x) => s + x.payment, 0))
  const financiadoCalculado =
    c.liberado != null ? r2(c.liberado + (c.iof ?? 0) + (c.tarifas ?? 0)) : null
  const financiadoFecha =
    c.financiado != null && financiadoCalculado != null
      ? Math.abs(financiadoCalculado - c.financiado) < 0.005
      : null
  const liquidacaoFecha =
    c.descontoQuitacao != null && c.valorLiquidacao != null
      ? Math.abs(r2(somaParcelas - c.descontoQuitacao) - c.valorLiquidacao) < 0.005
      : null
  return { somaParcelas, financiadoFecha, financiadoCalculado, liquidacaoFecha }
}
