// Sprint CDB/Royalties (02/08/2026) — detecção de aplicação/resgate/IOF/rendimento
// automáticos (varredura Banrisul/Sicredi). Determinístico por memo. SÓ sugere;
// a classificação só grava após preview + confirmação do usuário.
//
// Natureza contábil correta:
//   APLICACAO/RESGATE = TRANSFERÊNCIA (conta corrente ↔ investimento) → fora do DRE
//   IOF               = DESPESA FINANCEIRA → entra no DRE
//   REND              = RECEITA FINANCEIRA → entra no DRE (hoje não vem no OFX — débito)
//
// ⭐⭐⭐ v11 R125 (03/12/2026, lei `docs/conciliacao-referencia.html` TELA 1G) — O SWEEP NUNCA É VENDA.
// Este detector passa a falar NA MESA. ⛔ Aplicação/resgate casam SÓ pelos TEXTOS DECLARADOS
// (medidos em prod, dossiê 03/12 17h32 — profit · Banrisul): a palavra RESGATE solta era larga
// demais (resgate de consórcio, de título de capitalização…) e o detector da mesa DECIDE o palpite.
// Banco novo com sweep = linha nova em `VARIANTES_DO_SWEEP`, com a medição — nunca um regex genérico.
// ⚠️ Módulo LEVE (sem prisma): a mesa (cliente) e o servidor leem a MESMA lista.

export type CdbNature = 'APLICACAO' | 'RESGATE' | 'IOF' | 'REND' | null

/** Nome EXATO da categoria-alvo no plano (academia/restaurante têm todas). */
export const CDB_TARGET_CATEGORY: Record<Exclude<CdbNature, null>, string> = {
  APLICACAO: 'Aplicação Financeira (saída)',
  RESGATE: 'Resgate de Aplicação (entrada)',
  IOF: 'IOF',
  REND: 'Rendimentos de Aplicações',
}

/**
 * ⭐ R125 — as variantes do sweep, DECLARADAS (medidas: 19 · 11 · 4 linhas na profit, jul–nov/2026).
 * `sentido`: o resgate ENTRA na conta corrente, a aplicação SAI — linha com o sinal trocado não é sweep.
 */
export const VARIANTES_DO_SWEEP: ReadonlyArray<{ texto: string; natureza: 'APLICACAO' | 'RESGATE'; sentido: 'ENTRADA' | 'SAIDA' }> = [
  { texto: 'APLICACAO AUTOMATICA CDB', natureza: 'APLICACAO', sentido: 'SAIDA' },
  { texto: 'RESGATE CDB AUTOMATICO', natureza: 'RESGATE', sentido: 'ENTRADA' },
  { texto: 'RESGATE AUTOMATICO CDB', natureza: 'RESGATE', sentido: 'ENTRADA' },
]

const normal = (s: string) => s.toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Z0-9]+/g, ' ').trim()
const temAFrase = (d: string, frase: string) => ` ${d} `.includes(` ${frase} `)

/** a variante declarada que a descrição traz (a frase inteira, entre palavras) */
export function varianteDoSweep(description: string | null | undefined) {
  const d = normal(description ?? '')
  if (!d) return null
  return VARIANTES_DO_SWEEP.find((v) => temAFrase(d, v.texto)) ?? null
}

export function detectCdbNature(description: string | null | undefined): CdbNature {
  const d = normal(description ?? '')
  if (!d) return null
  // ⛔ R125 — aplicação/resgate SÓ pelos textos declarados (a palavra solta não decide nada)
  const v = varianteDoSweep(d)
  if (v) return v.natureza
  // "REND CDB AUT" / "RENDIMENTO CDB" — só quando ligado a CDB/aplicação
  if (/\bREND/.test(d) && /(CDB|APLICA|POUP)/.test(d)) return 'REND'
  // IOF (imposto sobre a aplicação) — palavra isolada
  if (/\bIOF\b/.test(d)) return 'IOF'
  return null
}

/** true quando a natureza é transferência (fora do DRE): aplicação/resgate. */
export function isCdbTransfer(nature: CdbNature): boolean {
  return nature === 'APLICACAO' || nature === 'RESGATE'
}

/**
 * ⭐⭐ R125 — A LINHA É SWEEP? (a porta única: palpite da caixa, trava do resolver, travas do aprender,
 * a etiqueta da mesa). Texto declarado E o sentido da variante (`CREDIT` = entrada).
 */
export function sweepDaLinha(description: string | null | undefined, type: string | null | undefined): { natureza: 'APLICACAO' | 'RESGATE'; texto: string } | null {
  const v = varianteDoSweep(description)
  if (!v) return null
  const sentido = type === 'CREDIT' ? 'ENTRADA' : type === 'DEBIT' ? 'SAIDA' : null
  return sentido === v.sentido ? { natureza: v.natureza, texto: v.texto } : null
}

/**
 * ⛔⛔ R125 ② — A REGRA NUNCA NASCE DE SWEEP COM CATEGORIA DE VENDA. Toda porta de aprender da mesa
 * (o gesto, a família, a fila do fluxo) pergunta AQUI antes de gravar regra.
 */
export function sweepComVenda(description: string | null | undefined, type: string | null | undefined, tipoDaCategoria: string | null | undefined): boolean {
  return !!sweepDaLinha(description, type) && tipoDaCategoria === 'INCOME'
}

/** ⭐ R125 ① — a pergunta da trava (a mesa a desenha; o servidor recusa sem a resposta) */
export const TRAVA_DA_VENDA_EM_SWEEP = 'o texto diz CDB — é venda mesmo?'
export const CODIGO_DA_VENDA_EM_SWEEP = 'VENDA_EM_SWEEP'

/** ⭐ R127 — o bolso: `relatedPartyType` da perna confirmada aponta pra conta-bolso (vínculo aditivo, sem migration) */
export const RELACAO_DO_BOLSO = 'BOLSO_CDB'
export const ETIQUETA_DO_CDB = '⚙ CDB AUTOMÁTICO'
export const SECAO_DE_TRANSFERENCIAS = 'TRANSFERÊNCIAS E APLICAÇÕES'
export const SELO_NAO_AFETA_DRE = 'NÃO AFETA DRE'
export const SELO_NUNCA_E_VENDA = 'NUNCA É VENDA'
/** a chave do grupo da prévia (um grupo por banco) */
export const grupoDoCdb = (banco: string) => `CDB_AUTOMATICO:${banco}`
export const nomeDoBolso = (banco: string) => `CDB · ${banco}`

/** "banrisul" → "Banrisul" — o banco como o dono lê */
export function bancoDaConta(c: { bankName?: string | null; name?: string | null }): string {
  const b = (c.bankName?.trim() || c.name?.trim() || 'banco').toLowerCase()
  return b.replace(/(^|\s)\S/g, (x) => x.toUpperCase())
}
