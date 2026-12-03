/**
 * ⭐⭐ R70 + R71 — A FILA VIVA DO A-CLASSIFICAR (28/11/2026, lei `docs/fluxo-referencia.html`).
 *
 * A faixa amarela vira fila de trabalho: cada lançamento sem categoria do mês chega com PALPITE
 * pronto quando há base pra ele, e 1 clique confirma. ⛔ NUNCA marca sozinha — esta função só LÊ.
 *
 * A ordem das bases do palpite (a primeira que responde ganha):
 *   1. R70 — DESTINO DESCONHECIDO: saída pra PRÓPRIA empresa (CNPJ/nome da casa na descrição) sem
 *      entrada igual em outra conta cadastrada → "que conta é essa?". Espelho: entrada com cara de
 *      transferência sem saída igual → "de onde veio?". Nunca se resolve sozinho.
 *   2. REGRA APRENDIDA banco + descrição (`CONTA_DESCRICAO`, nasce quando o dono confirma aqui).
 *   3. CONTRATO: "AMORTIZACAO/LIQUIDACAO CONTRATO-<nº>" → a parcela em aberto daquele contrato,
 *      pela porta única (`vincularPagamentoDeParcela`, N:1).
 *   4. HISTÓRIA da mesma conta: a mesma descrição já classificada pelo dono → a categoria dele.
 *   5. NF DE FORNECEDOR: a categoria que as compras desse fornecedor já levaram; sem isso, a
 *      natureza dos itens das NOTAS dele (embalagem → Embalagens; matéria-prima → MP Alimentos…).
 *   6. APLICAÇÃO (capitalização/consórcio) → a categoria de investimento: não é despesa.
 *   7. FINANCEIRA conhecida → pergunta ("o dono diz o que é").
 * E a DIFERENÇA de cada par de renovação de limite (R67) entra aqui sem palpite: o dono dá o destino.
 */
import type { Prisma, PrismaClient } from '@prisma/client'
import type { ParDeRenovacao } from './renovacao'
import {
  CHIPS_DA_RENOVACAO, CHIPS_DO_DESTINO, chipsDoPalpite, r2,
  type ChipDaFila, type ItemDaFila,
} from './regua-da-tela'

type Db = PrismaClient | Prisma.TransactionClient

/** o tipoMatch da regra que o dono semeia ao confirmar um palpite nesta fila */
export const TIPO_CONTA_DESCRICAO = 'CONTA_DESCRICAO'

/** a descrição sem número, acento nem pontuação: "BOX PAPER EMBALAGENS LTDA - Pagamento" → "box paper embalagens ltda pagamento" */
export function chaveDaDescricao(raw: string): string {
  return raw.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[0-9]+/g, ' ').replace(/[^a-z ]+/g, ' ').replace(/\s+/g, ' ').trim()
}
export const padraoContaDescricao = (bankAccountId: string, descricao: string) => `${bankAccountId}|${chaveDaDescricao(descricao)}`

const so = (s: string) => s.toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim()
const digitos = (s: string) => s.replace(/\D+/g, '')
const ddmm = (d: Date) => `${d.toISOString().slice(8, 10)}/${d.toISOString().slice(5, 7)}`
const UM_DIA = 86_400_000

/** o fornecedor no começo da linha do banco: "BOX PAPER EMBALAGENS LTDA - Pagamento" → "BOX PAPER" */
function prefixoDoFornecedor(descricao: string): string | null {
  const cabeca = so(descricao.split(/\s+[-—]\s+/)[0] ?? '')
  const palavras = cabeca.split(' ').filter((p) => p.length >= 3 && !/^(PIX|TED|DOC|PAGAMENTO|PAGTO|PAG|TRANSFERENCIA|BOLETO)$/.test(p))
  return palavras.length >= 2 ? `${palavras[0]} ${palavras[1]}` : null
}

const RE_CONTRATO = /(AMORTIZACAO|LIQUIDACAO)\s+CONTRATO[\s-]*([A-Z]?\d{6,})/i
const RE_APLICACAO = /CAPITALIZACAO|CONSORCIO/i
const RE_FINANCEIRA = /\bCRED(ITO)?\b.*\bS\s*\.?\s*A\b|FINANCIAM|FINANCEIRA/i
const RE_CARA_DE_TRANSFERENCIA = /TRANSF/i

/** o nome sem espaço, acento nem pontuação — e sem o sufixo societário no fim */
const compacto = (s: string) => s.toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Z0-9]+/g, '')
const SUFIXO_SOCIETARIO = /(LTDA|EIRELI|EPP|ME|SA)$/

/**
 * ⭐⭐ R120 · TRAVA DE OURO (03/12) — o texto do banco cita A PRÓPRIA EMPRESA? (porta única: a cara
 * de destino da R70 e o palpite de transferência da mesa leem ESTA função).
 *
 * ⛔ O defeito que a curou: a régua velha comparava o nome COM espaços — "PROFIT ITAQUI LTDA" nunca
 * achava "PIX RECEBIDO - PRO FIT ITAQUI LTDA" (o banco escreve "PRO FIT"). As 42 entradas vivas da
 * profit que eram ela mesma pagando ficavam com cara de receita. Agora: CNPJ nos dígitos, OU o nome
 * compacto (sem espaço e sem LTDA/ME/…, ≥ 8 letras) dentro do texto compacto.
 */
export function pagadorEhAPropriaEmpresa(texto: string, empresa: { cnpj: string | null; name: string }): boolean {
  const cnpj = digitos(empresa.cnpj ?? '')
  if (cnpj.length === 14 && digitos(texto).includes(cnpj)) return true
  const nomeSo = so(empresa.name)
  if (nomeSo.length >= 5 && so(texto).includes(nomeSo)) return true
  const nome = compacto(empresa.name).replace(SUFIXO_SOCIETARIO, '')
  return nome.length >= 8 && compacto(texto).includes(nome)
}

/**
 * ⭐ R70 — a CARA de destino desconhecido (a parte que só olha a linha). Exportada em 29/11 pra
 * a mesa da conciliação usar a MESMA régua da fila do fluxo (porta única). A outra metade — "e
 * não tem contraparte" — cada leitor responde com o par que ele enxerga.
 */
export function caraDeDestino(descricao: string, type: string, empresa: { cnpj: string | null; name: string }): boolean {
  const daCasa = pagadorEhAPropriaEmpresa(descricao, empresa)
  if (type === 'DEBIT') return daCasa
  if (type === 'CREDIT') return RE_CARA_DE_TRANSFERENCIA.test(descricao) || daCasa
  return false
}

/** a natureza do item de estoque → a categoria de compra (palpite, nunca decisão) */
const CATEGORIA_DA_NATUREZA: Array<[string, RegExp]> = [
  ['EMBALAGEM', /^embalage/i],
  ['MATERIA_PRIMA', /^mat[ée]ria-prima - alimentos$/i],
  ['REVENDA', /^mat[ée]ria-prima - bebidas$/i],
  ['LIMPEZA', /limpeza/i],
]

export interface LinhaDaFila {
  id: string
  bankAccountId: string
  contaNome: string
  type: string
  amount: number
  date: Date
  descricao: string
}

export interface CategoriaDaCasa { id: string; name: string; type: string; dreGroup: string | null }

export interface EntradaDaFila {
  companyId: string
  empresa: { cnpj: string; name: string }
  /** as linhas A CLASSIFICAR do mês (já no recorte da conta escolhida) */
  linhas: LinhaDaFila[]
  /** os pares de renovação do mês (já no recorte da conta escolhida) */
  renovacoes: ParDeRenovacao[]
  categorias: CategoriaDaCasa[]
  /** os ids das categorias mais usadas no mês, por sentido — as alternativas dos chips */
  maisUsadas: { SAIDA: string[]; ENTRADA: string[] }
  periodo: { de: Date; ate: Date }
  /** bankAccountId → nome (a renovação não está nas linhas: ela saiu do fluxo) */
  nomeDaConta: Record<string, string>
}

interface Palpite { tipo: ItemDaFila['tipo']; texto: string; chip?: ChipDaFila; grupo: string }

export async function montarFila(db: Db, e: EntradaDaFila): Promise<ItemDaFila[]> {
  const { companyId, linhas } = e
  const catPorId = new Map(e.categorias.map((c) => [c.id, c]))
  const chipDaCategoria = (id: string): ChipDaFila | null => {
    const c = catPorId.get(id)
    return c ? { rotulo: c.name, acao: { kind: 'CATEGORIA', categoryId: c.id } } : null
  }
  const porRegex = (re: RegExp) => e.categorias.find((c) => re.test(c.name))
  const janela = { gte: new Date(e.periodo.de.getTime() - UM_DIA), lte: new Date(e.periodo.ate.getTime() + UM_DIA) }

  const [decididas, regras, contrapartes, historico, loans] = await Promise.all([
    db.fluxoRenovacaoDestino.findMany({ where: { companyId }, select: { creditoId: true, debitoId: true } }),
    db.aiLearningRule.findMany({ where: { companyId, tipoMatch: TIPO_CONTA_DESCRICAO, isActive: true }, select: { padrao: true, categoryId: true } }),
    // a contraparte de uma transferência própria pode estar em QUALQUER conta da casa, de qualquer tipo
    db.transaction.findMany({
      where: { bankAccount: { companyId }, lifecycle: 'EFFECTED', date: janela },
      select: { id: true, bankAccountId: true, type: true, amount: true, date: true },
    }),
    // o que o dono já classificou (180 dias): a base da história e do fornecedor
    db.transaction.findMany({
      where: { bankAccount: { companyId }, categoryId: { not: null }, date: { gte: new Date(e.periodo.ate.getTime() - 180 * UM_DIA) } },
      select: { bankAccountId: true, description: true, categoryId: true },
      take: 50_000,
    }),
    db.loan.findMany({
      where: { companyId, contractNumber: { not: null } },
      select: { id: true, lender: true, contractNumber: true, installments: { where: { status: { not: 'PAID' } }, select: { number: true, dueDate: true, payment: true }, orderBy: { number: 'asc' } } },
    }),
  ])

  const regraPorPadrao = new Map(regras.filter((r) => r.categoryId).map((r) => [r.padrao, r.categoryId!]))
  const contar = (m: Map<string, Map<string, number>>, k: string, cat: string) => {
    const x = m.get(k) ?? new Map<string, number>(); x.set(cat, (x.get(cat) ?? 0) + 1); m.set(k, x)
  }
  const histConta = new Map<string, Map<string, number>>()
  const histForn = new Map<string, Map<string, number>>()
  for (const h of historico) {
    if (!h.categoryId || !h.bankAccountId) continue
    contar(histConta, padraoContaDescricao(h.bankAccountId, h.description), h.categoryId)
    const pf = prefixoDoFornecedor(h.description)
    if (pf) contar(histForn, pf, h.categoryId)
  }
  const topo = (m: Map<string, number> | undefined) => (m ? [...m].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null : null)

  // a natureza dos itens das notas de cada fornecedor (só se precisar)
  const naturezaDoFornecedor = async (prefixo: string): Promise<string | null> => {
    const notas = await db.stockNfe.findMany({
      where: { companyId, dataEmissao: { gte: new Date(e.periodo.ate.getTime() - 180 * UM_DIA) } },
      select: { chave: true, emitNome: true },
    })
    const chaves = notas.filter((n) => so(n.emitNome ?? '').startsWith(prefixo)).map((n) => n.chave)
    if (!chaves.length) return null
    const movs = await db.stockMovement.findMany({
      where: { companyId, tipo: 'ENTRADA_NF', nfeChave: { in: chaves } },
      select: { custoTotal: true, itemId: true },
    })
    const cats = new Map((await db.stockItem.findMany({
      where: { companyId, id: { in: [...new Set(movs.map((m) => m.itemId))] } }, select: { id: true, categoria: true },
    })).map((i) => [i.id, i.categoria ?? '']))
    const peso = new Map<string, number>()
    for (const m of movs) { const k = cats.get(m.itemId) ?? ''; peso.set(k, (peso.get(k) ?? 0) + Math.abs(m.custoTotal ?? 0)) }
    const natureza = [...peso].sort((a, b) => b[1] - a[1])[0]?.[0]
    const re = CATEGORIA_DA_NATUREZA.find(([n]) => n === natureza)?.[1]
    return re ? porRegex(re)?.id ?? null : null
  }

  const temContraparte = (l: LinhaDaFila) => contrapartes.some((c) =>
    c.id !== l.id && c.bankAccountId !== l.bankAccountId && c.type !== l.type
    && Math.abs(Math.abs(c.amount) - Math.abs(l.amount)) < 0.011
    && Math.abs(c.date.getTime() - l.date.getTime()) <= UM_DIA * 1.01)

  async function palpiteDe(l: LinhaDaFila): Promise<Palpite> {
    const d = l.descricao
    // 1. R70
    if (l.type === 'DEBIT' && caraDeDestino(d, 'DEBIT', e.empresa) && !temContraparte(l)) {
      return { tipo: 'destino', texto: 'QUE CONTA É ESSA? — sem entrada em conta cadastrada', grupo: 'destino:saida' }
    }
    if (l.type === 'CREDIT' && caraDeDestino(d, 'CREDIT', e.empresa) && !temContraparte(l)) {
      return { tipo: 'destino', texto: 'entrada órfã — de onde veio?', grupo: `destino:entrada:${l.id}` }
    }
    // 2. regra aprendida banco + descrição
    const regra = regraPorPadrao.get(padraoContaDescricao(l.bankAccountId, d))
    const chipRegra = regra ? chipDaCategoria(regra) : null
    if (chipRegra) return { tipo: 'ok', texto: `${chipRegra.rotulo} · regra aprendida`, chip: chipRegra, grupo: `cat:${regra}:${l.bankAccountId}:${chaveDaDescricao(d)}` }
    // 3. contrato → parcela pela porta única
    const mc = RE_CONTRATO.exec(d)
    if (mc) {
      const codigo = digitos(mc[2])
      const loan = loans.find((x) => digitos(x.contractNumber ?? '').startsWith(codigo))
      const parcela = loan?.installments.slice().sort((a, b) => Math.abs(a.dueDate.getTime() - l.date.getTime()) - Math.abs(b.dueDate.getTime() - l.date.getTime()))[0]
      if (loan && parcela) {
        return {
          tipo: 'ok', texto: `parcela ${parcela.number} · ${loan.lender} ${loan.contractNumber} · porta única`,
          chip: { rotulo: `parcela ${parcela.number} · ${loan.lender}`, acao: { kind: 'PARCELA', loanId: loan.id, numero: parcela.number } },
          grupo: `parcela:${loan.id}:${parcela.number}`,
        }
      }
    }
    // 4. história da mesma conta
    const hist = topo(histConta.get(padraoContaDescricao(l.bankAccountId, d)))
    const chipHist = hist ? chipDaCategoria(hist) : null
    if (chipHist) return { tipo: 'ok', texto: chipHist.rotulo, chip: chipHist, grupo: `cat:${hist}:${l.bankAccountId}:${chaveDaDescricao(d)}` }
    // 5. NF de fornecedor
    const pf = prefixoDoFornecedor(d)
    if (pf && l.type === 'DEBIT') {
      const cat = topo(histForn.get(pf)) ?? (await naturezaDoFornecedor(pf))
      const chip = cat ? chipDaCategoria(cat) : null
      if (chip) return { tipo: 'ok', texto: chip.rotulo, chip, grupo: `cat:${cat}:${l.bankAccountId}:${chaveDaDescricao(d)}` }
    }
    // 6. aplicação
    if (RE_APLICACAO.test(d)) {
      const inv = e.categorias.find((c) => c.dreGroup === 'INVESTIMENTOS' && /^investimentos?$/i.test(c.name)) ?? e.categorias.find((c) => c.dreGroup === 'INVESTIMENTOS')
      if (inv) return { tipo: 'ok', texto: `${inv.name} — aplicação, não é despesa`, chip: chipDaCategoria(inv.id)!, grupo: `cat:${inv.id}:${l.bankAccountId}:${chaveDaDescricao(d)}` }
    }
    // 7. financeira
    if (RE_FINANCEIRA.test(d)) return { tipo: 'pergunta', texto: 'financeira — o dono diz o que é', grupo: `perg:${l.id}` }
    return { tipo: 'pergunta', texto: 'sem palpite — escolha a categoria', grupo: `perg:${l.id}` }
  }

  // agrupa as linhas que pedem a MESMA resposta (os 2 PIX pra própria casa, as 3 linhas do contrato…)
  const grupos = new Map<string, { p: Palpite; ls: LinhaDaFila[] }>()
  for (const l of linhas) {
    const p = await palpiteDe(l)
    const g = grupos.get(p.grupo) ?? { p, ls: [] }
    g.ls.push(l)
    grupos.set(p.grupo, g)
  }

  // as mais usadas do mês primeiro; se faltarem, as outras da casa do MESMO lado (P18: sempre 3)
  const alternativas = (sentido: 'SAIDA' | 'ENTRADA') => {
    const doLado = e.categorias.filter((c) => (sentido === 'ENTRADA' ? c.type === 'INCOME' : c.type === 'EXPENSE')).map((c) => c.id)
    return [...new Set([...e.maisUsadas[sentido], ...doLado])].map(chipDaCategoria).filter((c): c is ChipDaFila => !!c)
  }

  const itens: ItemDaFila[] = []
  for (const [chave, { p, ls }] of grupos) {
    ls.sort((a, b) => a.date.getTime() - b.date.getTime())
    const primeiro = ls[0], ultimo = ls[ls.length - 1]
    const data = ddmm(primeiro.date) === ddmm(ultimo.date) ? ddmm(primeiro.date) : `${ddmm(primeiro.date).slice(0, 2)}–${ddmm(ultimo.date)}`
    const contas = [...new Set(ls.map((x) => x.contaNome.trim()))]
    const descs = [...new Set(ls.map((x) => x.descricao.replace(/\s+/g, ' ').trim()))]
    const sentido = primeiro.type === 'CREDIT' ? 'ENTRADA' : 'SAIDA'
    const chips = p.tipo === 'destino' ? CHIPS_DO_DESTINO
      : p.tipo === 'ok' && p.chip ? chipsDoPalpite(p.chip, alternativas(sentido))
      : [...alternativas(sentido).slice(0, 3), { rotulo: 'buscar categoria…', acao: null, abre: 'BUSCA' } as ChipDaFila]
    itens.push({
      chave, tipo: p.tipo, data, conta: contas.join(' + '),
      descricao: `${descs[0]}${ls.length > 1 ? ` (${ls.length}×)` : ''}`,
      valor: r2(ls.reduce((s, x) => s + Math.abs(x.amount), 0)),
      sentido, txIds: ls.map((x) => x.id), palpite: p.texto, chips,
    })
  }

  // R67 — a diferença de cada renovação ainda sem resposta
  const jaDecidido = new Set(decididas.map((x) => `${x.creditoId}|${x.debitoId}`))
  const daRenovacao: ItemDaFila[] = e.renovacoes
    .filter((r) => !jaDecidido.has(`${r.creditoId}|${r.debitoId}`) && Math.abs(r.diferenca) >= 0.01)
    .map((r) => ({
      chave: `renovacao:${r.creditoId}:${r.debitoId}`, tipo: 'renovacao', data: `${r.dia.slice(8, 10)}/${r.dia.slice(5, 7)}`,
      conta: (e.nomeDaConta[r.bankAccountId] ?? '').trim(),
      descricao: 'variação da renovação · Conta Única', valor: Math.abs(r.diferenca),
      sentido: r.diferenca >= 0 ? 'ENTRADA' : 'SAIDA', txIds: [], palpite: 'o dono dá o destino',
      chips: CHIPS_DA_RENOVACAO, par: { creditoId: r.creditoId, debitoId: r.debitoId },
    }))

  const peso = (i: ItemDaFila) => (i.tipo === 'renovacao' ? 0 : i.tipo === 'destino' ? 1 : 2)
  return [...daRenovacao, ...itens].sort((a, b) => peso(a) - peso(b) || b.valor - a.valor)
}
