// ⭐ R103 (1.3) — AVISO É LÍNGUA DE GENTE. Lei: docs/emprestimos-referencia.html (TELA 4).
//
// ⛔ O DEFEITO: os `warnings` crus do modelo iam direto pra tela — o dono leu "indexer null",
// "rateType", "parcelasAPagarLista". Texto livre do modelo não diz O QUE DECIDIR.
//
// ⭐ A REGRA: o que o dono vê nasce AQUI, de regra determinística sobre os campos extraídos — cada
// aviso diz o que decidir, em português, ou não aparece. O do pós-fixado é o texto EXATO da lei
// (TELA 4); a decisão dele é o próprio botão "conferir e salvar". Os avisos crus vão pro log (a rota).
// Porta única: a tela NUNCA renderiza `extraction.warnings`.

import type { ContractExtraction } from './contract-extract'
import { problemasDaSequencia, provasDoContrato } from './cronograma-do-contrato'

const brl = (n: number) => n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export const NOME_DO_INDEXADOR: Record<string, string> = {
  CDI: 'CDI',
  SELIC: 'SELIC',
  IPCA: 'IPCA',
  TR: 'TR',
  OUTRO: 'outro indexador',
}

export interface AvisoDoContrato {
  /** o que o dono lê — sempre uma decisão em português */
  texto: string
  /** pede ação antes de salvar (âmbar forte) ou só informa (âmbar) */
  bloqueia: boolean
  /** chave do ⓘ da lei quando houver (ex.: 'tr') */
  info?: 'pos'
}

export function avisosDoContrato(e: ContractExtraction): AvisoDoContrato[] {
  const a: AvisoDoContrato[] = []
  const lista = e.parcelasAPagarLista
  const liberacao = e.dataLiberacao ?? e.dataContratacao

  if (e.principal == null) {
    a.push({ texto: 'Não achei o valor liberado no PDF — preencha o valor liberado antes de salvar.', bloqueia: true })
  }
  if (liberacao == null) {
    a.push({ texto: 'Não achei a data da liberação no PDF — preencha a data em que o dinheiro caiu antes de salvar.', bloqueia: true })
  }

  if (e.rateType === 'POS') {
    if (e.indexer) {
      a.push({
        texto: `Pós-fixado em ${NOME_DO_INDEXADOR[e.indexer]}: a parcela do mês é a estimativa do banco — o valor exato vem no extrato e casa na mesa como juros do contrato.`,
        bloqueia: false,
        info: 'pos',
      })
    } else {
      a.push({
        texto: 'O contrato é pós-fixado mas não achei o indexador no PDF — escolha CDI, SELIC, IPCA, TR ou outro antes de salvar.',
        bloqueia: true,
      })
    }
  }

  if (lista.length === 0) {
    a.push({
      texto: 'O PDF não trouxe o cronograma de parcelas — as parcelas serão calculadas pela taxa. Confira a 1ª parcela com o contrato antes de salvar.',
      bloqueia: false,
    })
  } else {
    if (e.nParcelas != null && (e.parcelasPagas ?? 0) === 0 && e.nParcelas !== lista.length) {
      a.push({
        texto: `O contrato diz ${e.nParcelas} parcelas, mas a tabela lida tem ${lista.length} — confira se faltou alguma página do PDF.`,
        bloqueia: true,
      })
    }
    if (liberacao) {
      for (const p of problemasDaSequencia(lista, liberacao)) {
        a.push({ texto: `O cronograma lido tem um furo: ${p} — corrija o campo antes de salvar.`, bloqueia: true })
      }
    }
  }

  const provas = provasDoContrato({
    parcelas: lista,
    liberado: e.principal,
    iof: e.iof,
    tarifas: e.tarifas,
    financiado: e.valorFinanciado,
    descontoQuitacao: e.descontoQuitacao,
    valorLiquidacao: e.valorLiquidacao,
  })
  if (provas.financiadoFecha === false && provas.financiadoCalculado != null && e.valorFinanciado != null) {
    a.push({
      texto: `O financiado do PDF (${brl(e.valorFinanciado)}) não bate com liberado + IOF (${brl(provas.financiadoCalculado)}) — confira o IOF antes de salvar.`,
      bloqueia: true,
    })
  }
  return a
}
