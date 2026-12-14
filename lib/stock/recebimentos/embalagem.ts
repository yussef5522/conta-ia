// ⭐⭐⭐ R179 ① ⑦ — O CATÁLOGO DE EMBALAGENS (o fator com memória) · lei docs/recebimentos-referencia-v3.html
//
// Por (fornecedor, código) o sistema guarda as EMBALAGENS vistas — cada (unidade da nota, fator) é
// UMA entrada, com a data da última conferência. Embalagem nova ADICIONA e PERGUNTA; nunca o último
// fator sobrescrevendo calado (o caso Garoto UN→CX→KG; o molho OESA 103180 de 28/08: 12,12 virou
// 1,01 no mapa sem ninguém saber).
//
// ⭐ Desenho reenquadrado (pente 03:33): o catálogo alimenta o MESMO campo "1 UN = __" que já existe.
// ⛔ O LEGADO (o mapa de hoje + a história dos movimentos) entra no catálogo como "A_CONFIRMAR"
//    sempre que a evidência diz que o fator já mudou ou que o custo fugiu — nunca herdado como
//    confiável (decisão do dono, 13/12, depois do raio-x dos 44).
//
// PURO: sem banco.
import { normalizarUnidade } from '../unidade-de-entrada'

export type EstadoDaEmbalagem = 'CONFIRMADA' | 'A_CONFIRMAR'

export interface Embalagem {
  /** unidade comercial da nota (normalizada) */
  unidadeNota: string
  /** quantas unidades de controle cabem em 1 unidade da nota */
  fator: number
  estado: EstadoDaEmbalagem
  /** YYYY-MM-DD da última conferência que usou esta embalagem (null = nunca conferida por gente) */
  ultimaConferencia: string | null
  /** de onde veio: CONFERENCIA (gente) | LEGADO (mapa/histórico de antes do catálogo) */
  origem: 'CONFERENCIA' | 'LEGADO'
}

const r4 = (n: number) => Math.round((n + 1e-12) * 10_000) / 10_000
/** dois fatores são a mesma embalagem? (tolerância de arredondamento de XML: 0,1%) */
export function mesmoFator(a: number, b: number): boolean {
  return Math.abs(a - b) <= Math.max(a, b) * 0.001
}

export function chaveDaEmbalagem(unidadeNota: string | null | undefined, fator: number): string {
  return `${normalizarUnidade(unidadeNota)}|${r4(fator)}`
}

// ── R179 ⑦ — a PROVA DA PRÓPRIA NOTA (qTrib/uTrib) ─────────────────────────────

type Familia = 'MASSA' | 'VOLUME' | 'UNIDADE'
/** unidade → (família, quanto vale na unidade de controle da família) */
const UNIDADES: Record<string, [Familia, number]> = {
  KG: ['MASSA', 1], G: ['MASSA', 0.001], GR: ['MASSA', 0.001], GRS: ['MASSA', 0.001],
  LT: ['VOLUME', 1], ML: ['VOLUME', 0.001],
  UN: ['UNIDADE', 1], LATA: ['UNIDADE', 1], LAT: ['UNIDADE', 1], GRF: ['UNIDADE', 1], GARRAFA: ['UNIDADE', 1], PEC: ['UNIDADE', 1], PECA: ['UNIDADE', 1],
}
const FAMILIA_DO_CONTROLE: Record<string, Familia> = { KG: 'MASSA', LT: 'VOLUME', UN: 'UNIDADE' }

/**
 * O fator que a NOTA declara (qTrib/uTrib) na unidade de controle do item — ou null quando a nota
 * não resolve (uTrib de outra família, quantidades ausentes). Diferente da `fatorDaNota` antiga, que
 * só via KG/UN/LT literais e descartava 1:1: aqui LAT conta como UN e 1:1 é uma prova (Coca LT12:
 * a nota diz LAT × 7 = 7 UN → fator 1; o mapa lembrado diz 12).
 */
export function provaDaNota(l: { qCom: number | null; uTrib: string | null; qTrib: number | null; unidadeControle: string }): number | null {
  const fam = FAMILIA_DO_CONTROLE[l.unidadeControle]
  if (!fam || !l.qCom || !l.qTrib || l.qCom <= 0 || l.qTrib <= 0) return null
  const u = UNIDADES[normalizarUnidade(l.uTrib)] ?? UNIDADES[(l.uTrib ?? '').toUpperCase().replace(/[^A-Z]/g, '')]
  if (!u || u[0] !== fam) return null
  return r4((l.qTrib * u[1]) / l.qCom)
}

// ── R179 ① — o veredito da linha contra o catálogo ──────────────────────────────

export type VereditoDaEmbalagem =
  /** a embalagem proposta já é conhecida e confirmada: vale sem pergunta */
  | { estado: 'CONHECIDA'; embalagem: Embalagem }
  /** conhecida, mas herdada do legado com evidência contra: pergunta antes de valer */
  | { estado: 'A_CONFIRMAR'; embalagem: Embalagem }
  /** fator (ou unidade) que o catálogo nunca viu: ADICIONA e PERGUNTA — as conhecidas continuam */
  | { estado: 'NOVA'; conhecidas: Embalagem[] }
  /** código sem catálogo: primeira vez — vale o que a pessoa conferir */
  | { estado: 'PRIMEIRA_VEZ' }

export function vereditoDaEmbalagem(catalogo: readonly Embalagem[], unidadeNota: string | null | undefined, fatorProposto: number): VereditoDaEmbalagem {
  if (!catalogo.length) return { estado: 'PRIMEIRA_VEZ' }
  const u = normalizarUnidade(unidadeNota)
  const achada = catalogo.find((e) => e.unidadeNota === u && mesmoFator(e.fator, fatorProposto))
  if (!achada) return { estado: 'NOVA', conhecidas: [...catalogo] }
  return achada.estado === 'CONFIRMADA' ? { estado: 'CONHECIDA', embalagem: achada } : { estado: 'A_CONFIRMAR', embalagem: achada }
}

/** o que precisa de RESPOSTA humana antes do confirmar valer (a pergunta na linha) */
export function exigePergunta(v: VereditoDaEmbalagem): boolean {
  return v.estado === 'NOVA' || v.estado === 'A_CONFIRMAR'
}

/**
 * Registrar a conferência no catálogo (a pessoa respondeu / a linha conhecida passou):
 * ADICIONA a embalagem se nova, ou CONFIRMA a existente — e NUNCA remove nem altera as outras.
 */
export function registrarNoCatalogo(catalogo: readonly Embalagem[], unidadeNota: string | null | undefined, fator: number, dia: string): Embalagem[] {
  const u = normalizarUnidade(unidadeNota)
  const i = catalogo.findIndex((e) => e.unidadeNota === u && mesmoFator(e.fator, fator))
  if (i < 0) return [...catalogo, { unidadeNota: u, fator: r4(fator), estado: 'CONFIRMADA', ultimaConferencia: dia, origem: 'CONFERENCIA' }]
  return catalogo.map((e, j) => (j === i ? { ...e, estado: 'CONFIRMADA', ultimaConferencia: dia } : e))
}

/**
 * O LEGADO vira catálogo: o fator do mapa de hoje + os fatores EFETIVOS que a história gravou
 * (quantidade do movimento ÷ qCom da linha). Cada (unidade, fator) distinto é uma embalagem.
 * ⛔ Tudo nasce A_CONFIRMAR quando: o código já teve MAIS DE UM fator pra mesma unidade (alguém
 *    sobrescreveu), ou o custo da última entrada fugiu da banda do item (a sentinela disse).
 *    Sem evidência contra, o legado vale como CONFIRMADA (é o que o dono conferiu até hoje).
 */
export function catalogoDoLegado(l: {
  mapa: { unidadeNota: string | null; fator: number } | null
  historico: Array<{ unidadeNota: string | null; fatorEfetivo: number; dia: string }>
  custoSuspeito: boolean
}): Embalagem[] {
  const out: Embalagem[] = []
  const add = (u: string | null, f: number, dia: string | null) => {
    if (!(f > 0)) return
    const un = normalizarUnidade(u)
    const e = out.find((x) => x.unidadeNota === un && mesmoFator(x.fator, f))
    if (e) { if (dia && (!e.ultimaConferencia || dia > e.ultimaConferencia)) e.ultimaConferencia = dia; return }
    out.push({ unidadeNota: un, fator: r4(f), estado: 'CONFIRMADA', ultimaConferencia: dia, origem: 'LEGADO' })
  }
  for (const h of l.historico) add(h.unidadeNota, h.fatorEfetivo, h.dia)
  if (l.mapa) add(l.mapa.unidadeNota, l.mapa.fator, null)
  const porUnidade = new Map<string, number>()
  for (const e of out) porUnidade.set(e.unidadeNota, (porUnidade.get(e.unidadeNota) ?? 0) + 1)
  const mudou = [...porUnidade.values()].some((n) => n > 1)
  if (mudou || l.custoSuspeito) return out.map((e) => ({ ...e, estado: 'A_CONFIRMAR' }))
  return out
}
