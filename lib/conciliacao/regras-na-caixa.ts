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
 * ⭐ "Confirmou 2× igual → vira regra?": a OFERTA nasce do DADO (duas linhas da mesma conta, com
 * a mesma descrição canônica, gravadas na mesma categoria) — e só vira regra no clique do dono.
 */
import type { PrismaClient } from '@prisma/client'
import { loadActiveRules } from '@/lib/ai-categorizer/apply'
import { buildRuleIndex, predictCategory, type RuleIndex } from '@/lib/ai-categorizer/predict'
import { isCategoryLearnable } from '@/lib/ai-categorizer/is-learnable'
import { TIPO_CONTA_DESCRICAO, padraoContaDescricao } from '@/lib/fluxo-caixa/fila'
import { categoriaResolveSozinha } from './categoria-nao-quita'
import type { CandidatoBruto } from './palpite-da-linha'

export interface RegrasDaCaixa {
  index: RuleIndex
  contaDescricao: Map<string, { id: string; categoryId: string; vezes: number }>
  categorias: Map<string, { name: string; dreGroup: string | null; type: string }>
  vezesPorRegra: Map<string, { padrao: string; vezes: number }>
}

export async function regrasDaCaixa(db: PrismaClient, companyId: string): Promise<RegrasDaCaixa> {
  const [snap, cd, cats] = await Promise.all([
    loadActiveRules(companyId),
    db.aiLearningRule.findMany({
      where: { companyId, tipoMatch: TIPO_CONTA_DESCRICAO, isActive: true, categoryId: { not: null } },
      select: { id: true, padrao: true, categoryId: true, vezesAplicada: true },
    }),
    db.category.findMany({ where: { companyId }, select: { id: true, name: true, dreGroup: true, type: true } }),
  ])
  return {
    index: buildRuleIndex(companyId, snap),
    contaDescricao: new Map(cd.map((r) => [r.padrao, { id: r.id, categoryId: r.categoryId!, vezes: r.vezesAplicada }])),
    categorias: new Map(cats.map((c) => [c.id, { name: c.name, dreGroup: c.dreGroup, type: c.type }])),
    vezesPorRegra: new Map(snap.map((r) => [r.id, { padrao: r.padrao, vezes: r.vezesAplicada }])),
  }
}

/** ⭐ o candidato que a regra oferece (ou nada) — sempre PALPITE, o dono confirma */
export function palpiteDaRegra(
  r: RegrasDaCaixa,
  l: { description: string | null; type: string; bankAccountId: string | null },
): CandidatoBruto | null {
  const desc = l.description ?? ''
  if (!desc.trim()) return null
  let categoryId: string | null = null
  let regraId = ''
  let frase = ''
  let confianca = 0
  const cd = l.bankAccountId ? r.contaDescricao.get(padraoContaDescricao(l.bankAccountId, desc)) : undefined
  if (cd) {
    categoryId = cd.categoryId; regraId = cd.id; confianca = 1
    frase = `tua regra desta conta · aplicada ${cd.vezes}×`
  } else {
    const p = predictCategory({ description: desc, type: l.type }, r.index)
    if (!p?.categoryId) return null
    categoryId = p.categoryId; regraId = p.ruleId; confianca = p.confidence
    const v = r.vezesPorRegra.get(p.ruleId)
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
    alvo: { categoryId, regraId },
  }
}

export interface OfertaDeRegra { padrao: string; categoryId: string; categoria: string; vezes: number }

/**
 * ⭐ "2× igual" — a mesma conta, a mesma descrição canônica, a mesma categoria em ≥2 linhas
 * resolvidas, e nenhuma regra ativa pra esse padrão ainda.
 */
export async function ofertaDeRegra(
  db: PrismaClient, companyId: string, txId: string, categoryId: string,
): Promise<OfertaDeRegra | null> {
  const tx = await db.transaction.findFirst({
    where: { id: txId, bankAccount: { companyId } },
    select: { bankAccountId: true, description: true },
  })
  if (!tx?.bankAccountId || !tx.description?.trim()) return null
  if (!(await isCategoryLearnable(db as never, categoryId))) return null
  const padrao = padraoContaDescricao(tx.bankAccountId, tx.description)
  const ja = await db.aiLearningRule.findFirst({
    where: { companyId, tipoMatch: TIPO_CONTA_DESCRICAO, padrao, isActive: true }, select: { id: true },
  })
  if (ja) return null
  const irmas = await db.transaction.findMany({
    where: { bankAccountId: tx.bankAccountId, categoryId, lifecycle: 'EFFECTED', status: 'RECONCILED' },
    select: { description: true },
    take: 500,
  })
  const vezes = irmas.filter((t) => padraoContaDescricao(tx.bankAccountId!, t.description ?? '') === padrao).length
  if (vezes < 2) return null
  const cat = await db.category.findFirst({ where: { id: categoryId, companyId }, select: { name: true } })
  return cat ? { padrao, categoryId, categoria: cat.name, vezes } : null
}

/** ⭐ o "sim, vira regra" — só no clique; a mesma régua da oferta é re-checada no servidor */
export async function aceitarOfertaDeRegra(
  db: PrismaClient, companyId: string, txId: string, categoryId: string,
): Promise<OfertaDeRegra | null> {
  const o = await ofertaDeRegra(db, companyId, txId, categoryId)
  if (!o) return null
  await db.aiLearningRule.upsert({
    where: { companyId_tipoMatch_padrao: { companyId, tipoMatch: TIPO_CONTA_DESCRICAO, padrao: o.padrao } },
    create: { companyId, tipoMatch: TIPO_CONTA_DESCRICAO, padrao: o.padrao, categoryId, fonte: 'CONCILIACAO', confianca: 1.0 },
    update: { categoryId, isActive: true },
  })
  return o
}
