// ⭐⭐⭐ R243 + R246 ① — A HISTÓRIA DA NOTA TEM UM DONO (lei docs/recebimentos-referencia-v4.html · v4 parte 4, 25/12/2026).
//
// NOTA → RECEBIMENTO → ESTOQUE → CONTA A PAGAR → BANCO. O recibo (o trilho de 5 estações) e a aba RECEBIDAS (os 3
// pontos estoque · conta · banco) leem ESTA função — a mesma pergunta não ganha um segundo leitor (PORTA ÚNICA).
//
// ⚡ B3 — EM LOTE: a lista inteira custa um número FIXO de consultas (no máximo 6), nunca uma por nota. O recibo chama
//    com uma nota só; a aba, com o mês inteiro. Guard: `__tests__/recebimentos/v4-p4-historia.integration.test.ts`.
//
// ⛔ R243 ③ — "fechou até o banco" SÓ quando TODAS as parcelas estão conciliadas: conta apagada, conta paga sem linha
//    do extrato (marcada na mão) ou parcela aberta = não fechou. Sem parcela (cortesia, à vista) também não: não há
//    banco pra fechar — a estação diz isso, não finge verde.
// ⛔ R243 ② — estação sem fato diz o que FALTA ("sem entrada no estoque" · "conta apagada" · "sem conta" · "a pagar").
//    "Conta apagada" = a amarra do estoque aponta pra uma conta que não existe mais (o DELETE do Contas a Pagar).
// Só LÊ.
import type { PrismaClient, Prisma } from '@prisma/client'

type Db = PrismaClient | Prisma.TransactionClient

export type RefDaHistoria =
  | { tipo: 'NFE'; nfeId: string; conferenceId: string }
  | { tipo: 'MANUAL'; entradaId: string }

export const chaveDaRef = (r: RefDaHistoria) => (r.tipo === 'NFE' ? r.nfeId : r.entradaId)

export interface Historia {
  estoque: {
    estado: 'ENTROU' | 'SEM_ENTRADA'
    /** Σ custoTotal das entradas VIVAS (a estornada sai, a relançada entra) */
    valor: number
    /** quantos itens diferentes entraram */
    itens: number
    /** quando entrou 1 item só: o número grande da estação (quantidade na unidade de controle) */
    unico: { itemId: string; quantidade: number; custoUnitario: number } | null
  }
  conta: {
    /** CRIADA · APAGADA (ao menos 1 amarra aponta pra conta que sumiu) · CORTESIA · A_VISTA (entrada manual sem parcela) · SEM_CONTA */
    estado: 'CRIADA' | 'APAGADA' | 'CORTESIA' | 'A_VISTA' | 'SEM_CONTA'
    parcelas: number
    apagadas: number
    /** Σ das parcelas que viraram conta (valor da amarra) */
    valor: number
    /** os vencimentos (YYYY-MM-DD) e os valores de cada parcela, na mesma ordem */
    vencimentos: string[]
    valores: number[]
    /** as contas que ainda estão abertas (pra porta "abrir a conta") */
    abertas: string[]
  }
  banco: {
    /** FECHOU = todas conciliadas · PARCIAL · A_PAGAR (nenhuma conciliada) · SEM_PARCELA (cortesia, à vista, sem conta) */
    estado: 'FECHOU' | 'PARCIAL' | 'A_PAGAR' | 'SEM_PARCELA'
    conciliadas: number
    de: number
    /** contas marcadas pagas na mão, sem linha do extrato (não fecham) */
    semLinha: number
    /** Σ das parcelas conciliadas (o valor da conta, sem juros) */
    valorConciliado: number
    /** o que saiu do banco por estas parcelas (linha inteira quando ela é só desta nota; a parcela quando a linha é dividida) */
    valor: number
    /** o que a linha teve a mais que a parcela (juros/tarifa); negativo = desconto */
    juros: number
    contas: string[]
    dias: string[]
  }
  fechouAteBanco: boolean
}

const r2 = (n: number) => Math.round((n + 1e-9) * 100) / 100
const dia = (d: Date) => d.toISOString().slice(0, 10)

/** a história de cada nota/entrada da lista, em lote (chave: nfeId ou entradaId) */
export async function historiasDasNotas(db: Db, companyId: string, refs: readonly RefDaHistoria[]): Promise<Map<string, Historia>> {
  const out = new Map<string, Historia>()
  if (refs.length === 0) return out
  const nfes = refs.filter((r): r is Extract<RefDaHistoria, { tipo: 'NFE' }> => r.tipo === 'NFE')
  const manuais = refs.filter((r): r is Extract<RefDaHistoria, { tipo: 'MANUAL' }> => r.tipo === 'MANUAL')
  const receiptIds = [...nfes.map((r) => r.conferenceId), ...manuais.map((r) => r.entradaId)]

  // ① movimentos · ② amarras · ③ cortesias — juntos
  const [movs, links, cortesias] = await Promise.all([
    db.stockMovement.findMany({
      where: { companyId, receiptId: { in: receiptIds }, tipo: { in: ['ENTRADA_NF', 'ENTRADA_MANUAL', 'ESTORNO'] } },
      select: { id: true, tipo: true, estornoDeId: true, receiptId: true, itemId: true, quantidade: true, custoUnitario: true, custoTotal: true },
    }),
    db.stockPayableLink.findMany({
      where: {
        companyId,
        OR: [
          ...(nfes.length ? [{ origem: 'NFE', refId: { in: nfes.map((r) => r.nfeId) } }] : []),
          ...(manuais.length ? [{ origem: 'ENTRADA_MANUAL', refId: { in: manuais.map((r) => r.entradaId) } }] : []),
        ],
      },
      select: { refId: true, origem: true, transactionId: true, valor: true, dVenc: true },
    }),
    nfes.length ? db.stockNfeCortesia.findMany({ where: { companyId, nfeId: { in: nfes.map((r) => r.nfeId) } }, select: { nfeId: true } }) : Promise.resolve([]),
  ])

  // ④ as contas das amarras · ⑤ as linhas do extrato que as pagaram · ⑥ quem mais divide cada linha
  const txIds = [...new Set(links.map((l) => l.transactionId))]
  const txs = txIds.length
    ? await db.transaction.findMany({ where: { id: { in: txIds } }, select: { id: true, amount: true, paymentDate: true, lifecycle: true, reconciledWithId: true } })
    : []
  const lineIds = [...new Set(txs.map((t) => t.reconciledWithId).filter((x): x is string => !!x))]
  const [linhas, irmas] = lineIds.length
    ? await Promise.all([
      db.transaction.findMany({ where: { id: { in: lineIds } }, select: { id: true, amount: true, date: true, bankAccount: { select: { name: true } } } }),
      db.transaction.findMany({ where: { reconciledWithId: { in: lineIds } }, select: { id: true, reconciledWithId: true } }),
    ])
    : [[], []]

  const txPorId = new Map(txs.map((t) => [t.id, t]))
  const linhaPorId = new Map(linhas.map((l) => [l.id, l]))
  const quemPagaALinha = new Map<string, Set<string>>()
  for (const i of irmas) { const s = quemPagaALinha.get(i.reconciledWithId!) ?? new Set(); s.add(i.id); quemPagaALinha.set(i.reconciledWithId!, s) }
  const comCortesia = new Set(cortesias.map((c) => c.nfeId))
  const estornadas = new Set(movs.filter((m) => m.tipo === 'ESTORNO' && m.estornoDeId).map((m) => m.estornoDeId!))

  for (const ref of refs) {
    const chave = chaveDaRef(ref)
    const receipt = ref.tipo === 'NFE' ? ref.conferenceId : ref.entradaId
    const entradaTipo = ref.tipo === 'NFE' ? 'ENTRADA_NF' : 'ENTRADA_MANUAL'

    // ESTOQUE — as entradas vivas deste recebimento
    const vivas = movs.filter((m) => m.receiptId === receipt && m.tipo === entradaTipo && !estornadas.has(m.id))
    const porItem = new Map<string, { quantidade: number; custoUnitario: number }>()
    for (const m of vivas) {
      const a = porItem.get(m.itemId)
      porItem.set(m.itemId, { quantidade: (a?.quantidade ?? 0) + m.quantidade, custoUnitario: m.custoUnitario })
    }
    const unicoItem = porItem.size === 1 ? [...porItem][0] : null
    const estoque: Historia['estoque'] = {
      estado: vivas.length ? 'ENTROU' : 'SEM_ENTRADA',
      valor: r2(vivas.reduce((s, m) => s + m.custoTotal, 0)),
      itens: porItem.size,
      unico: unicoItem ? { itemId: unicoItem[0], quantidade: unicoItem[1].quantidade, custoUnitario: unicoItem[1].custoUnitario } : null,
    }

    // CONTA A PAGAR — as amarras desta nota/entrada
    const meus = links.filter((l) => l.refId === chave && l.origem === (ref.tipo === 'NFE' ? 'NFE' : 'ENTRADA_MANUAL'))
      .sort((a, b) => a.dVenc.getTime() - b.dVenc.getTime())
    const vivos = meus.filter((l) => txPorId.has(l.transactionId))
    const apagadas = meus.length - vivos.length
    const estadoConta: Historia['conta']['estado'] = meus.length === 0
      ? (ref.tipo === 'NFE' ? (comCortesia.has(ref.nfeId) ? 'CORTESIA' : 'SEM_CONTA') : 'A_VISTA')
      : apagadas > 0 ? 'APAGADA' : 'CRIADA'
    const conta: Historia['conta'] = {
      estado: estadoConta,
      parcelas: meus.length,
      apagadas,
      valor: r2(meus.reduce((s, l) => s + l.valor, 0)),
      vencimentos: meus.map((l) => dia(l.dVenc)),
      valores: meus.map((l) => r2(l.valor)),
      abertas: vivos.map((l) => txPorId.get(l.transactionId)!).filter((t) => !t.reconciledWithId && !t.paymentDate && t.lifecycle !== 'EFFECTED').map((t) => t.id),
    }

    // BANCO — as linhas do extrato que pagaram
    const meusTx = new Set(vivos.map((l) => l.transactionId))
    let conciliadas = 0, semLinha = 0, valor = 0, juros = 0, valorConciliado = 0
    const contas = new Set<string>(), dias = new Set<string>(), linhasContadas = new Set<string>()
    for (const l of vivos) {
      const t = txPorId.get(l.transactionId)!
      const linha = t.reconciledWithId ? linhaPorId.get(t.reconciledWithId) : undefined
      if (!linha) { if (t.paymentDate || t.lifecycle === 'EFFECTED') semLinha++; continue }
      conciliadas++
      valorConciliado += Math.abs(t.amount)
      if (linha.bankAccount?.name) contas.add(linha.bankAccount.name)
      dias.add(dia(linha.date))
      // a linha é SÓ desta nota (1:1, ou N:1 só com parcelas dela) → entra inteira, uma vez, e a diferença é juros;
      // dividida com contas de fora → entra só a parcela (a linha não é desta nota inteira)
      const pagadores = quemPagaALinha.get(linha.id) ?? new Set([t.id])
      const soDestaNota = [...pagadores].every((id) => meusTx.has(id))
      if (soDestaNota) {
        if (!linhasContadas.has(linha.id)) {
          linhasContadas.add(linha.id)
          const parcelasNaLinha = vivos.filter((x) => pagadores.has(x.transactionId)).reduce((s, x) => s + Math.abs(txPorId.get(x.transactionId)!.amount), 0)
          valor += Math.abs(linha.amount)
          juros += Math.abs(linha.amount) - parcelasNaLinha
        }
      } else valor += Math.abs(t.amount)
    }
    const de = vivos.length
    const fechou = meus.length > 0 && apagadas === 0 && conciliadas === de
    const banco: Historia['banco'] = {
      estado: meus.length === 0 ? 'SEM_PARCELA' : fechou ? 'FECHOU' : conciliadas > 0 ? 'PARCIAL' : 'A_PAGAR',
      conciliadas, de, semLinha, valorConciliado: r2(valorConciliado), valor: r2(valor), juros: r2(juros), contas: [...contas], dias: [...dias].sort(),
    }
    out.set(chave, { estoque, conta, banco, fechouAteBanco: fechou })
  }
  return out
}

/** ⭐ R246 ① — os 3 pontos da aba recebidas, tirados da MESMA história do recibo. PURO. */
export interface PontoDaHistoria { k: 'estoque' | 'conta' | 'banco'; ok: boolean; falta: boolean; texto: string }
export function pontosDaHistoria(h: Historia): PontoDaHistoria[] {
  const est: PontoDaHistoria = h.estoque.estado === 'ENTROU'
    ? { k: 'estoque', ok: true, falta: false, texto: 'estoque' }
    : { k: 'estoque', ok: false, falta: true, texto: 'sem estoque' }
  // sem parcela (cortesia · à vista · sem conta): 1 ponto só no lugar de conta + banco, dizendo o quê
  if (h.conta.estado === 'CORTESIA') return [est, { k: 'conta', ok: false, falta: false, texto: 'cortesia' }]
  if (h.conta.estado === 'A_VISTA') return [est, { k: 'conta', ok: false, falta: false, texto: 'sem parcela' }]
  if (h.conta.estado === 'SEM_CONTA') return [est, { k: 'conta', ok: false, falta: true, texto: 'sem conta' }]
  const conta: PontoDaHistoria = h.conta.estado === 'APAGADA'
    ? { k: 'conta', ok: false, falta: true, texto: 'conta apagada' }
    : { k: 'conta', ok: true, falta: false, texto: 'conta' }
  const banco: PontoDaHistoria = h.fechouAteBanco
    ? { k: 'banco', ok: true, falta: false, texto: 'banco' }
    : { k: 'banco', ok: false, falta: false, texto: h.banco.conciliadas > 0 ? `banco ${h.banco.conciliadas}/${h.banco.de}` : 'banco' }
  return [est, conta, banco]
}
