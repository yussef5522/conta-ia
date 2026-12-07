/**
 * ⭐⭐⭐ R122 — A PRÉVIA DO L (03/12/2026, lei `docs/conciliacao-referencia.html` v9, TELA 1E).
 *
 * **O defeito:** o "✓ confirmar N prontos · L" mandava TODOS os prontos de uma vez, às cegas — o
 * dono não via o que ia gravar, nem tirava UMA linha errada. Agora o L abre a prévia ANTES de gravar:
 * grupos POR REGRA (regra · categoria · contagem · soma), ✓ por linha, total que recalcula, Esc fecha
 * sem gravar. ⛔ A gravação continua sendo a do lote de sempre (`/api/conciliacao/bulk-confirmar` →
 * `confirmarProntos`, cada linha pela porta do OK) — o cliente manda só IDS, em fatias de 200.
 *
 * ⭐ O FORA DO PADRÃO (régua da ficha de 02/12, que morava no `detect-outliers` solto): a FORMA da
 * descrição (maiúsculas, números viram `#`). Salvaguardas: mínimo 5 itens e a forma nº 1 cobrindo
 * ≥ 60%. O PADRÃO = a forma nº 1 + toda forma com mais de 10% do grupo (a régua do código original;
 * ⚠️ a ficha resumiu como "as 2 formas mais frequentes", mas com top-2 o caso real dela — 1 TED no
 * meio de 117 PIX — nunca acusaria: a TED seria a 2ª forma). ⛔ Heurística SUGERE, nunca decide: o
 * outlier vem DESMARCADO e destacado no topo do grupo — o dono marca se quiser.
 */
import type { PalpiteDaLinha } from './palpite-da-linha'
import { GRUPO_DA_PROPRIA_EMPRESA, SELO_DA_PROPRIA_EMPRESA } from './propria-empresa'

/** o limite da rota `bulk-confirmar` — o cliente fatia, a rota segue com o dela */
export const LOTE_MAXIMO = 200
/** quantas linhas o grupo mostra antes do "▸ mais N" */
export const LINHAS_VISIVEIS = 3
export const FORA_DO_PADRAO = { minimo: 5, dominante: 0.6, fatiaDoPadrao: 0.1 } as const

export interface LinhaDaPrevia {
  id: string; data: string; descricao: string; valor: number; palpite: PalpiteDaLinha
  /** ⭐ v11 — o sentido da linha (o grupo do CDB soma entrada e saída SEPARADAS) */
  sentido?: 'ENTRADA' | 'SAIDA'
}
export interface GrupoDaPrevia {
  chave: string
  /** o nome da regra ("STONE CRED VISA", "R C A") — o que o dono reconhece */
  rotulo: string
  /** a categoria (ou "TRANSFERÊNCIA ⇄" na trava de ouro) */
  categoria: string
  propriaEmpresa: boolean
  selo: string | null
  /** os outliers PRIMEIRO (o topo do grupo), depois as demais por data desc */
  linhas: LinhaDaPrevia[]
  foraDoPadrao: ReadonlySet<string>
  /** ⭐ R124 — POR QUE cada uma está fora: a forma da descrição (ficha 02/12) ou o VALOR (3× a mediana) */
  motivoDoFora: ReadonlyMap<string, 'FORMA' | 'VALOR'>
  /** ⭐ R123 — o grupo é uma família (operação + conta + direção), não um pagador */
  familia: boolean
  /** ⭐⭐ v11 R125 — o grupo do CDB automático (o bolso): pílula de categoria POR LINHA, entrada e saída separadas */
  cdb: boolean
}

/** a forma da descrição: maiúsculas, cada número vira `#`, espaços colapsados */
export function formaDaDescricao(d: string): string {
  return d.toUpperCase().replace(/\d+/g, '#').replace(/\s+/g, ' ').trim()
}

/** ⭐ os ids FORA DO PADRÃO de um grupo (vazio quando a amostra não sustenta a suspeita) */
export function foraDoPadrao(itens: ReadonlyArray<{ id: string; descricao: string }>): Set<string> {
  if (itens.length < FORA_DO_PADRAO.minimo) return new Set()
  const n = new Map<string, number>()
  for (const it of itens) { const f = formaDaDescricao(it.descricao); n.set(f, (n.get(f) ?? 0) + 1) }
  const ord = [...n.entries()].sort((a, b) => b[1] - a[1])
  if ((ord[0]?.[1] ?? 0) / itens.length < FORA_DO_PADRAO.dominante) return new Set()
  const padrao = new Set([ord[0]![0], ...ord.filter(([, c]) => c / itens.length > FORA_DO_PADRAO.fatiaDoPadrao).map(([f]) => f)])
  return new Set(itens.filter((it) => !padrao.has(formaDaDescricao(it.descricao))).map((it) => it.id))
}

/** ⭐ o teclado da prévia: Esc FECHA (sem gravar); nenhuma tecla confirma — o OK é só o clique */
export function teclaDaPrevia(key: string): 'FECHAR' | null {
  return key === 'Escape' ? 'FECHAR' : null
}

/**
 * ⭐⭐ R124 — O FAROL POR VALOR (no lote INTEIRO): em grupo com ≥ 5 itens, valor acima de 3× a MEDIANA
 * do grupo é suspeito (a aluna de 5.000 no meio dos 99,90). 199,80 no meio de 99,90 NÃO dispara (2× =
 * plano maior). Grupo pequeno não tem farol (variância natural). ⛔ Sugere, nunca decide.
 */
export const FAROL_DO_VALOR = { minimo: 5, multiplo: 3 } as const

export function mediana(vs: readonly number[]): number {
  const o = [...vs].sort((a, b) => a - b)
  if (!o.length) return 0
  const m = Math.floor(o.length / 2)
  return o.length % 2 ? o[m]! : (o[m - 1]! + o[m]!) / 2
}

/** o farol da lei, na forma dela: `farolValor(v, mediana, n)` */
export const farolValor = (v: number, med: number, n: number): boolean => n >= FAROL_DO_VALOR.minimo && v > med * FAROL_DO_VALOR.multiplo

export function foraPeloValor(itens: ReadonlyArray<{ id: string; valor: number }>): Set<string> {
  if (itens.length < FAROL_DO_VALOR.minimo) return new Set()
  const med = mediana(itens.map((i) => Math.abs(i.valor)))
  return new Set(itens.filter((i) => farolValor(Math.abs(i.valor), med, itens.length)).map((i) => i.id))
}

/**
 * ⭐⭐ R124 EMENDADA (07/12/2026, OK do dono) — o farol por VALOR NÃO se aplica a grupo de TRANSFERÊNCIA/sweep:
 * o valor ali não tem padrão por natureza (o banco move o que sobrou/faltou — na profit, 7 das 17 pernas do CDB
 * passavam de 3× a mediana e vinham desmarcadas). Continua valendo em TODO grupo de receita e despesa.
 * O farol da FORMA (ficha 02/12) segue igual em todos.
 */
export const farolDoValorVale = (g: { cdb: boolean; propriaEmpresa: boolean }): boolean => !g.cdb && !g.propriaEmpresa

/** a chave do grupo: a REGRA (alvo.regraId); pronto que não veio de regra agrupa pela família */
export function chaveDoGrupo(p: PalpiteDaLinha): string {
  return typeof p.alvo.regraId === 'string' && p.alvo.regraId ? p.alvo.regraId : `acao:${p.acao}`
}

const semIcone = (s: string) => s.replace(/^[^A-Za-zÀ-ú0-9]+/, '').trim()

/** ⭐ os grupos da prévia — `filtro` = só a regra recém-nascida ("revisar as N" da faixa, R120) */
export function gruposDaPrevia(linhas: readonly LinhaDaPrevia[], filtro?: string | null): GrupoDaPrevia[] {
  const por = new Map<string, LinhaDaPrevia[]>()
  for (const l of linhas) {
    const k = chaveDoGrupo(l.palpite)
    if (filtro && k !== filtro) continue
    por.set(k, [...(por.get(k) ?? []), l])
  }
  const grupos = [...por.entries()].map(([chave, ls]): GrupoDaPrevia => {
    const p = ls[0]!.palpite
    const propria = chave === GRUPO_DA_PROPRIA_EMPRESA
    const cdb = p.alvo.cdb === 'RESGATE' || p.alvo.cdb === 'APLICACAO'
    const porForma = foraDoPadrao(ls)
    const porValor = farolDoValorVale({ cdb, propriaEmpresa: propria }) ? foraPeloValor(ls) : new Set<string>()
    const motivo = new Map<string, 'FORMA' | 'VALOR'>()
    for (const id of porForma) motivo.set(id, 'FORMA')
    for (const id of porValor) motivo.set(id, 'VALOR')
    const fora = new Set(motivo.keys())
    const porData = [...ls].sort((a, b) => (a.data < b.data ? 1 : a.data > b.data ? -1 : 0))
    return {
      chave,
      rotulo: typeof p.alvo.regraRotulo === 'string' && p.alvo.regraRotulo ? p.alvo.regraRotulo : semIcone(p.familia),
      categoria: propria ? 'TRANSFERÊNCIA ⇄' : cdb ? CATEGORIA_DO_GRUPO_CDB : chave.startsWith('acao:') ? 'cada linha com o seu alvo' : p.titulo,
      propriaEmpresa: propria,
      selo: propria ? SELO_DA_PROPRIA_EMPRESA : null,
      linhas: [...porData.filter((l) => fora.has(l.id)), ...porData.filter((l) => !fora.has(l.id))],
      foraDoPadrao: fora,
      motivoDoFora: motivo,
      familia: p.alvo.familia === true,
      cdb,
    }
  })
  // os grupos maiores primeiro; a trava de ouro fecha a lista (é a única que não é receita/despesa)
  return grupos.sort((a, b) => Number(a.propriaEmpresa) - Number(b.propriaEmpresa) || b.linhas.length - a.linhas.length)
}

/** o cabeçalho da prévia: "35 prontas · 3 regras" · "38 prontas · 1 família" · "40 prontas · 2 regras · 1 família" */
export function cabecalhoDaPrevia(grupos: readonly GrupoDaPrevia[]): string {
  const n = grupos.reduce((s, g) => s + g.linhas.length, 0)
  // ⭐ v11 — o grupo do CDB conta como família (lei TELA 1G: "17 prontas · 1 família")
  const f = grupos.filter((g) => g.familia || g.cdb).length
  const r = grupos.length - f
  const partes = [`${n} pronta${n === 1 ? '' : 's'}`]
  if (r || !f) partes.push(`${r} regra${r === 1 ? '' : 's'}`)
  if (f) partes.push(`${f} família${f === 1 ? '' : 's'}`)
  return partes.join(' · ')
}

/** ⭐ o estado inicial: tudo marcado MENOS o fora do padrão (sugere, nunca decide) */
export function marcadasIniciais(grupos: readonly GrupoDaPrevia[]): Set<string> {
  return new Set(grupos.flatMap((g) => g.linhas.filter((l) => !g.foraDoPadrao.has(l.id)).map((l) => l.id)))
}

const r2 = (n: number) => Math.round(n * 100) / 100

/** a soma de UM grupo — só as marcadas (o número do cabeçalho recalcula vivo) */
export function somaDoGrupo(g: GrupoDaPrevia, marcadas: ReadonlySet<string>): number {
  return r2(g.linhas.reduce((s, l) => s + (marcadas.has(l.id) ? Math.abs(l.valor) : 0), 0))
}

/** ⭐ v11 R125 — o grupo do CDB: a categoria do grupo e a de cada linha (sem o "(entrada)/(saída)") */
export const CATEGORIA_DO_GRUPO_CDB = 'Transferências e Aplicações'
export const categoriaCurta = (titulo: string) => titulo.replace(/\s*\((entrada|saída)\)\s*$/i, '').trim()

/** ⭐ v11 R125 — entrada e saída SEPARADAS (só as marcadas): "+77.595,09 · −36.995,76" — nunca somadas juntas */
export function somaPorSentido(linhas: readonly LinhaDaPrevia[], marcadas: ReadonlySet<string>): { entra: number; sai: number } {
  let entra = 0, sai = 0
  for (const l of linhas) {
    if (!marcadas.has(l.id)) continue
    if ((l.sentido ?? (l.valor < 0 ? 'SAIDA' : 'ENTRADA')) === 'SAIDA') sai += Math.abs(l.valor); else entra += Math.abs(l.valor)
  }
  return { entra: r2(entra), sai: r2(sai) }
}

/** o rodapé: quantas marcadas e quanto somam (o botão "✓ confirmar N" lê daqui) */
export function totalDaPrevia(grupos: readonly GrupoDaPrevia[], marcadas: ReadonlySet<string>): { n: number; soma: number } {
  let n = 0
  for (const g of grupos) for (const l of g.linhas) if (marcadas.has(l.id)) n++
  return { n, soma: r2(grupos.reduce((s, g) => s + somaDoGrupo(g, marcadas), 0)) }
}

/** ⭐ as marcadas, NA ORDEM da prévia — o que vai pro servidor (nada fora da prévia viaja) */
export function idsMarcados(grupos: readonly GrupoDaPrevia[], marcadas: ReadonlySet<string>): string[] {
  return grupos.flatMap((g) => g.linhas.filter((l) => marcadas.has(l.id)).map((l) => l.id))
}

/** ⭐ fatias de até `LOTE_MAXIMO` — a cura do limite da rota, transparente pro dono */
export function fatiasDoLote<T>(xs: readonly T[], tamanho: number = LOTE_MAXIMO): T[][] {
  const out: T[][] = []
  for (let i = 0; i < xs.length; i += tamanho) out.push(xs.slice(i, i + tamanho))
  return out
}

/** o placar somado das fatias (o mesmo texto de hoje: confirmadas · já tinham saído · pediram tua mão) */
export interface PlacarDoLote { confirmadas: number; puladas: number; erros: { txId: string; erro: string }[] }
export function somarPlacar(ps: readonly PlacarDoLote[]): PlacarDoLote {
  return ps.reduce((a, p) => ({ confirmadas: a.confirmadas + p.confirmadas, puladas: a.puladas + p.puladas, erros: [...a.erros, ...p.erros] }), { confirmadas: 0, puladas: 0, erros: [] })
}

/**
 * ⭐ manda as marcadas em fatias, UMA chamada por vez (a seguinte só sai depois da anterior responder).
 * Idempotente pelo servidor: linha que outra aba já resolveu volta como "pulada", nunca grava 2×.
 */
export async function confirmarEmFatias(
  ids: readonly string[], manda: (fatia: string[]) => Promise<PlacarDoLote>,
): Promise<PlacarDoLote> {
  const placares: PlacarDoLote[] = []
  for (const f of fatiasDoLote([...new Set(ids)])) placares.push(await manda(f))
  return somarPlacar(placares)
}
