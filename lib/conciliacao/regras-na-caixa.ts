/**
 * ⭐⭐ R80 — AS REGRAS APRENDIDAS VIVAS NA CAIXA (29/11/2026, lei `docs/conciliacao-referencia.html`).
 *
 * **O buraco (raio-X de 29/11):** a Caçula tem 22 regras (2.575 aplicações) e a caixa de
 * conciliação **não lia nenhuma** — só o import usava. Regra que existe e não sugere é regra
 * que o dono não vê nem corrige.
 *
 * ⭐ O casamento é o MESMO do import (`loadActiveRules` → `buildRuleIndex` → `predictCategory`,
 * que já recusa sinal contraditório), mais a regra banco+descrição (`CONTA_DESCRICAO`, nascida
 * na fila do fluxo). ⛔ REGRA SUGERE, NUNCA GRAVA SOZINHA: daqui sai só CANDIDATO de palpite.
 *
 * ⭐⭐ R120 (03/12, lei v9) — APRENDE COM UM GESTO. A régua velha ("confirmou 2× igual → vira
 * regra?") nunca disparou na profit: ela só tinha 2 recebimentos conciliados na vida. Agora a regra
 * nasce do gesto do dono (`aprenderDoGesto`), pelo PAGADOR quando o banco o declara em campo próprio
 * e pela chave da descrição quando não — ⛔ NUNCA pelo valor (mensalidade varia: nenhum dos top 10
 * repete valor). ⛔ Pagador = a própria empresa nunca ensina receita (TRAVA DE OURO).
 */
import type { PrismaClient } from '@prisma/client'
import { loadActiveRules } from '@/lib/ai-categorizer/apply'
import { buildRuleIndex, predictCategory, casarContraparte, type RuleIndex } from '@/lib/ai-categorizer/predict'
import { counterpartyRulePattern, CONTRAPARTE_TIPO_MATCH } from '@/lib/counterparty/rules'
import { isCategoryLearnable } from '@/lib/ai-categorizer/is-learnable'
import { TIPO_CONTA_DESCRICAO, padraoContaDescricao, chaveDaDescricao } from '@/lib/fluxo-caixa/fila'
import { ehTransferenciaDaCasaPorId } from './espelho-da-casa'
import { sweepComVenda } from '@/lib/cdb/detect'
import { categoriaResolveSozinha } from './categoria-nao-quita'
import type { CandidatoBruto } from './palpite-da-linha'
import { GRUPO_DA_PROPRIA_EMPRESA, SELO_DA_PROPRIA_EMPRESA } from './propria-empresa'
import { TIPO_FAMILIA, ETIQUETA_DA_FAMILIA, familiaDaLinha, padraoDaFamilia, nomeDaFamilia } from './familia'

export interface RegrasDaCaixa {
  index: RuleIndex
  contaDescricao: Map<string, { id: string; categoryId: string; vezes: number }>
  categorias: Map<string, { name: string; dreGroup: string | null; type: string }>
  vezesPorRegra: Map<string, { padrao: string; vezes: number }>
  /** ⭐ R123 — as FAMÍLIAS ativas (conta|direção|operação → categoria) */
  familias?: Map<string, { id: string; categoryId: string; vezes: number }>
}

export async function regrasDaCaixa(db: PrismaClient, companyId: string): Promise<RegrasDaCaixa> {
  const [snap, cd, cats, fam] = await Promise.all([
    loadActiveRules(companyId),
    db.aiLearningRule.findMany({
      where: { companyId, tipoMatch: TIPO_CONTA_DESCRICAO, isActive: true, categoryId: { not: null } },
      select: { id: true, padrao: true, categoryId: true, vezesAplicada: true },
    }),
    db.category.findMany({ where: { companyId }, select: { id: true, name: true, dreGroup: true, type: true } }),
    db.aiLearningRule.findMany({
      where: { companyId, tipoMatch: TIPO_FAMILIA, isActive: true, categoryId: { not: null } },
      select: { id: true, padrao: true, categoryId: true, vezesAplicada: true },
    }),
  ])
  return {
    index: buildRuleIndex(companyId, snap),
    contaDescricao: new Map(cd.map((r) => [r.padrao, { id: r.id, categoryId: r.categoryId!, vezes: r.vezesAplicada }])),
    categorias: new Map(cats.map((c) => [c.id, { name: c.name, dreGroup: c.dreGroup, type: c.type }])),
    vezesPorRegra: new Map(snap.map((r) => [r.id, { padrao: r.padrao, vezes: r.vezesAplicada }])),
    familias: new Map(fam.map((r) => [r.padrao, { id: r.id, categoryId: r.categoryId!, vezes: r.vezesAplicada }])),
  }
}

/** ⭐ o nome que o dono reconhece no grupo da prévia (R122): a chave da regra, sem o id da conta */
function rotuloDoPadrao(padrao: string): string {
  const semConta = padrao.includes('|') ? padrao.slice(padrao.indexOf('|') + 1) : padrao
  return semConta.toUpperCase()
}

/** ⭐ o candidato que a regra oferece (ou nada) — sempre PALPITE, o dono confirma */
export function palpiteDaRegra(
  r: RegrasDaCaixa,
  l: { description: string | null; type: string; bankAccountId: string | null; counterpartyName?: string | null },
): CandidatoBruto | null {
  const desc = l.description ?? ''
  if (!desc.trim() && !l.counterpartyName?.trim()) return null
  let categoryId: string | null = null
  let regraId = ''
  let frase = ''
  let rotulo = ''
  let confianca = 0
  // ⭐ R121 — o pagador declarado vem PRIMEIRO: é o campo mais específico que o banco entrega
  const cp = casarContraparte({ counterpartyName: l.counterpartyName, type: l.type }, r.index)
  const cd = !cp && l.bankAccountId && desc.trim() ? r.contaDescricao.get(padraoContaDescricao(l.bankAccountId, desc)) : undefined
  if (cp?.categoryId) {
    const v = r.vezesPorRegra.get(cp.ruleId)
    categoryId = cp.categoryId; regraId = cp.ruleId; confianca = cp.confidence
    rotulo = (v?.padrao ?? l.counterpartyName ?? '').toUpperCase()
    frase = `tua regra do pagador · aplicada ${v?.vezes ?? 0}×`
  } else if (cd) {
    categoryId = cd.categoryId; regraId = cd.id; confianca = 1
    rotulo = rotuloDoPadrao(padraoContaDescricao(l.bankAccountId!, desc))
    frase = `tua regra desta conta · aplicada ${cd.vezes}×`
  } else {
    const p = desc.trim() ? predictCategory({ description: desc, type: l.type }, r.index) : null
    if (!p?.categoryId) return palpiteDaFamilia(r, l)
    categoryId = p.categoryId; regraId = p.ruleId; confianca = p.confidence
    const v = r.vezesPorRegra.get(p.ruleId)
    rotulo = (v?.padrao ?? '?').toUpperCase()
    frase = `regra aprendida «${v?.padrao ?? '?'}» · aplicada ${v?.vezes ?? 0}×`
  }
  const cat = categoryId ? r.categorias.get(categoryId) : undefined
  if (!categoryId || !cat) return null
  // ⛔ a categoria tem que valer pro sentido da linha (entrada não vira despesa por regra)
  if (l.type === 'CREDIT' && cat.type === 'EXPENSE') return null
  if (l.type === 'DEBIT' && cat.type === 'INCOME') return null
  const venda = l.type === 'CREDIT' && cat.dreGroup === 'RECEITA_BRUTA'
  return {
    acao: venda ? 'RECEBIMENTO_VENDA' : 'CATEGORIA',
    familia: '⚙︎ REGRA APRENDIDA',
    titulo: cat.name,
    detalhe: frase,
    diferenca: 0,
    // ⚠️ ALTA só quando a regra é firme E a categoria encerra a linha sozinha — senão a linha
    // continuaria na caixa depois do OK (mercadoria pede a nota), e o lote a "confirmaria" de novo
    confianca: confianca >= 0.9 && categoriaResolveSozinha(cat.dreGroup) ? 'ALTA' : 'MEDIA',
    // ⚠️ `regraId`/`regraRotulo` só servem à tela (o grupo da prévia); o `corpoDoGesto` não os manda
    alvo: { categoryId, regraId, regraRotulo: rotulo },
  }
}


/**
 * ⛔⛔ R120 · TRAVA DE OURO — o palpite da entrada em que a casa paga a si mesma: TRANSFERÊNCIA,
 * gravada pela MESMA porta do "é transferência minha" da linha (`/fluxo-caixa/fila`
 * TRANSFERENCIA_MINHA → aguardando o par). Nunca receita.
 */
export function palpiteDaPropriaEmpresa(nomeDaEmpresa: string): CandidatoBruto {
  return {
    acao: 'TRANSFERENCIA_RECEBIDA',
    familia: '⇄ TRANSFERÊNCIA MINHA',
    titulo: 'Transferência minha — aguardando o par',
    detalhe: SELO_DA_PROPRIA_EMPRESA,
    diferenca: 0,
    confianca: 'ALTA',
    alvo: { propriaEmpresa: true, regraId: GRUPO_DA_PROPRIA_EMPRESA, regraRotulo: nomeDaEmpresa.toUpperCase() },
  }
}

/**
 * ⭐⭐ R123 — o palpite da FAMÍLIA: só quando NENHUMA regra mais específica falou (o pagador vence a
 * família). ⛔⛔ SEMPRE 'MEDIA' — família nunca é "pronto" e nunca confirma sozinha: ela só alimenta a
 * PRÉVIA do lote (R122), onde o dono carimba (`alvo.familia` + `familiaNoLote`, ver `prontos.ts`).
 */
export function palpiteDaFamilia(
  r: RegrasDaCaixa,
  l: { description: string | null; type: string; bankAccountId: string | null; counterpartyName?: string | null },
): CandidatoBruto | null {
  if (!r.familias?.size || !l.bankAccountId) return null
  const sentido = l.type === 'CREDIT' ? 'ENTRADA' : 'SAIDA'
  const f = familiaDaLinha({ descricao: l.description, pagador: l.counterpartyName }, sentido)
  if (!f) return null
  const fam = r.familias.get(padraoDaFamilia(l.bankAccountId, sentido, f.prefixo))
  const cat = fam ? r.categorias.get(fam.categoryId) : undefined
  if (!fam || !cat) return null
  if (l.type === 'CREDIT' && cat.type === 'EXPENSE') return null
  if (l.type === 'DEBIT' && cat.type === 'INCOME') return null
  return {
    acao: l.type === 'CREDIT' && cat.dreGroup === 'RECEITA_BRUTA' ? 'RECEBIMENTO_VENDA' : 'CATEGORIA',
    familia: ETIQUETA_DA_FAMILIA,
    titulo: cat.name,
    detalhe: `${nomeDaFamilia(f.prefixo, sentido, null)} → tua regra · confirmou ${fam.vezes}× pelo lote`,
    diferenca: 0,
    confianca: 'MEDIA',
    alvo: {
      categoryId: fam.categoryId, regraId: fam.id, regraRotulo: `FAMÍLIA · ${f.prefixo}`, familia: true,
      // ⚠️ só entra no lote a família cuja categoria ENCERRA a linha (senão ela voltaria pra caixa depois do OK)
      familiaNoLote: categoriaResolveSozinha(cat.dreGroup),
    },
  }
}

export interface RegraAprendida {
  regraId: string
  tipo: typeof CONTRAPARTE_TIPO_MATCH | typeof TIPO_CONTA_DESCRICAO
  padrao: string
  /** o nome do grupo na faixa e na prévia */
  rotulo: string
  categoryId: string
  categoria: string
  /** false = a regra já existia igual (o gesto confirmou o que ela já dizia) */
  nasceu: boolean
}

/**
 * ⭐⭐ R120 — o gesto do dono ENSINA (uma confirmação basta). Pagador declarado → regra CONTRAPARTE;
 * sem ele → regra conta+descrição (R80). ⛔ Nunca pelo valor. ⛔ Linha cujo pagador é a própria
 * empresa NÃO ensina (ela é transferência, nunca receita). ⚠️ A regra só SUGERE: o palpite que ela
 * gera entra no lote revisável (R122) e nunca confirma sozinho.
 */
export async function aprenderDoGesto(
  db: PrismaClient, companyId: string, txId: string, categoryId: string,
): Promise<RegraAprendida | null> {
  const tx = await db.transaction.findFirst({
    where: { id: txId, bankAccount: { companyId } },
    select: { bankAccountId: true, description: true, counterpartyName: true, type: true },
  })
  if (!tx) return null
  const empresa = await db.company.findUnique({ where: { id: companyId }, select: { cnpj: true, name: true } })
  // ⭐⭐⭐ R131 ① — só a casa COM perna espelho não ensina; venda no nome da casa ensina como qualquer venda
  if (await ehTransferenciaDaCasaPorId(db, companyId, txId, empresa)) return null
  if (!(await isCategoryLearnable(db as never, categoryId))) return null
  const cat = await db.category.findFirst({ where: { id: categoryId, companyId }, select: { name: true, type: true } })
  if (!cat) return null
  // ⛔⛔ R125 ② — o sweep do CDB confirmado como venda NUNCA ensina (o gesto vale só pra ESTA linha)
  if (sweepComVenda(tx.description, tx.type, cat.type)) return null

  const pagador = tx.counterpartyName?.trim() ? counterpartyRulePattern(tx.counterpartyName) : ''
  const tipo = pagador ? CONTRAPARTE_TIPO_MATCH : TIPO_CONTA_DESCRICAO
  if (!pagador && (!tx.bankAccountId || !chaveDaDescricao(tx.description ?? ''))) return null
  const padrao = pagador || padraoContaDescricao(tx.bankAccountId!, tx.description ?? '')

  const antes = await db.aiLearningRule.findUnique({
    where: { companyId_tipoMatch_padrao: { companyId, tipoMatch: tipo, padrao } },
    select: { categoryId: true, isActive: true },
  })
  const regra = await db.aiLearningRule.upsert({
    where: { companyId_tipoMatch_padrao: { companyId, tipoMatch: tipo, padrao } },
    create: { companyId, tipoMatch: tipo, padrao, categoryId, fonte: 'CONCILIACAO', confianca: 1.0 },
    update: { categoryId, isActive: true },
    select: { id: true },
  })
  return {
    regraId: regra.id, tipo, padrao, rotulo: rotuloDoPadrao(padrao), categoryId, categoria: cat.name,
    nasceu: !antes || antes.categoryId !== categoryId || !antes.isActive,
  }
}

export interface FamiliaAprendida { regraId: string; padrao: string; prefixo: string; categoryId: string; categoria: string; nasceu: boolean }

/**
 * ⭐⭐ R123 — "aprender a FAMÍLIA" (o 2º nível da oferta, só no clique do dono). ⛔ Recusa (null):
 * linha sem cara de família, pagador = a própria empresa, categoria que não se aprende ou que
 * contradiz o sentido. ⛔ Nunca pelo valor: a chave é conta + direção + operação.
 */
export async function aprenderAFamilia(
  db: PrismaClient, companyId: string, txId: string, categoryId: string,
): Promise<FamiliaAprendida | null> {
  const tx = await db.transaction.findFirst({
    where: { id: txId, bankAccount: { companyId } },
    select: { bankAccountId: true, description: true, counterpartyName: true, type: true },
  })
  if (!tx?.bankAccountId) return null
  const sentido = tx.type === 'CREDIT' ? 'ENTRADA' : 'SAIDA'
  const f = familiaDaLinha({ descricao: tx.description, pagador: tx.counterpartyName }, sentido)
  if (!f) return null
  const empresa = await db.company.findUnique({ where: { id: companyId }, select: { cnpj: true, name: true } })
  // ⭐⭐⭐ R131 ① — a mesma pergunta do aprender (UM dono: `espelho-da-casa.ts`)
  if (await ehTransferenciaDaCasaPorId(db, companyId, txId, empresa)) return null
  if (!(await isCategoryLearnable(db as never, categoryId))) return null
  const cat = await db.category.findFirst({ where: { id: categoryId, companyId }, select: { name: true, type: true } })
  if (!cat) return null
  if ((tx.type === 'CREDIT' && cat.type === 'EXPENSE') || (tx.type === 'DEBIT' && cat.type === 'INCOME')) return null
  // ⛔⛔ R125 ② — família NUNCA nasce de sweep com venda (a mesma pergunta das três portas do aprender)
  if (sweepComVenda(tx.description, tx.type, cat.type)) return null
  const padrao = padraoDaFamilia(tx.bankAccountId, sentido, f.prefixo)
  const antes = await db.aiLearningRule.findUnique({
    where: { companyId_tipoMatch_padrao: { companyId, tipoMatch: TIPO_FAMILIA, padrao } },
    select: { categoryId: true, isActive: true },
  })
  const regra = await db.aiLearningRule.upsert({
    where: { companyId_tipoMatch_padrao: { companyId, tipoMatch: TIPO_FAMILIA, padrao } },
    create: { companyId, tipoMatch: TIPO_FAMILIA, padrao, categoryId, fonte: 'CONCILIACAO', confianca: 1.0 },
    update: { categoryId, isActive: true },
    select: { id: true },
  })
  return { regraId: regra.id, padrao, prefixo: f.prefixo, categoryId, categoria: cat.name, nasceu: !antes || antes.categoryId !== categoryId || !antes.isActive }
}
