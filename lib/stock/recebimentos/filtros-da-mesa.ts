// ⭐⭐ R235 ④ ⑤ — A BARRA DA MESA E A URL (lei docs/recebimentos-referencia-v4.html · v4 parte 2, 24/12/2026). PURO.
//
// A barra (datas · fornecedor · valor · prazo SEFAZ · ordem · agrupar · visões · recolher) e o clique no painel
// (dia · faixa de espera · balde de boleto — liga/desliga) viram UM estado; a URL grava esse estado inteiro e o F5
// devolve a mesma mesa. A tela só desenha o que isto decide.
// ⛔ O relógio só EXIBE: `hoje` (dia do Brasil) chega do servidor; nada aqui lê `new Date()`.
import { estadoDaLinha, type Aba, type EstadoDaLinha, type LinhaMinima, type Ordem } from './fila-da-tela'
import { baldeDoVencimento, faixaDaEspera, type IdDaFaixa, type IdDoBalde, type Parcela } from './painel-da-fila'

export type FiltroDeDatas = 'todas' | 'hoje' | '7d' | '30d' | 'velhas'
export type FiltroDeValor = 'todos' | 'ate500' | '500a2000' | 'acima2000'
export type FiltroDePrazo = 'todos' | 'perto' | 'vencido'
export type Agrupar = 'estado' | 'fornecedor' | 'dia'
export type Visao = 'vencido' | 'esta-semana' | 'prazo-perto' | 'mais-de-30'

export interface FiltrosDaMesa {
  datas: FiltroDeDatas
  forn: string | null
  valor: FiltroDeValor
  prazo: FiltroDePrazo
  agrupar: Agrupar
  /** clique no gráfico: a nota que CHEGOU neste dia (na aba recebidas: a que foi recebida nele) */
  dia: string | null
  espera: IdDaFaixa | null
  boleto: IdDoBalde | null
}

export const FILTROS_VAZIOS: FiltrosDaMesa = { datas: 'todas', forn: null, valor: 'todos', prazo: 'todos', agrupar: 'estado', dia: null, espera: null, boleto: null }

export const ROTULO_DATAS: Record<FiltroDeDatas, string> = { todas: 'todas as datas', hoje: 'emitidas hoje', '7d': 'últimos 7 dias', '30d': 'últimos 30 dias', velhas: 'mais de 30 dias' }
export const ROTULO_VALOR: Record<FiltroDeValor, string> = { todos: 'valor', ate500: 'até R$ 500', '500a2000': 'R$ 500 a 2.000', acima2000: 'acima de R$ 2.000' }
export const ROTULO_PRAZO: Record<FiltroDePrazo, string> = { todos: 'prazo SEFAZ', perto: 'prazo perto (30 dias)', vencido: 'prazo vencido' }
export const ROTULO_AGRUPAR: Record<Agrupar, string> = { estado: 'por estado', fornecedor: 'por fornecedor', dia: 'por dia de chegada' }
/** as visões prontas — cada uma é só uma combinação dos filtros acima (nada novo é gravado) */
export const VISOES: ReadonlyArray<{ id: Visao; rotulo: string; aplica: Partial<FiltrosDaMesa> }> = [
  { id: 'vencido', rotulo: 'boleto vencido', aplica: { boleto: 'vencido' } },
  { id: 'esta-semana', rotulo: 'boleto até domingo', aplica: { boleto: 'esta' } },
  { id: 'prazo-perto', rotulo: 'prazo SEFAZ perto', aplica: { prazo: 'perto' } },
  { id: 'mais-de-30', rotulo: 'esperando mais de 30 dias', aplica: { espera: 'mais30' } },
]
export const visaoAtiva = (f: FiltrosDaMesa): Visao | null =>
  VISOES.find((v) => Object.entries(v.aplica).every(([k, x]) => f[k as keyof FiltrosDaMesa] === x) && contarFiltros(f) === 1)?.id ?? null

/** quantos filtros estão ligados (o "agrupar" não filtra) */
export function contarFiltros(f: FiltrosDaMesa): number {
  return (f.datas !== 'todas' ? 1 : 0) + (f.forn ? 1 : 0) + (f.valor !== 'todos' ? 1 : 0) + (f.prazo !== 'todos' ? 1 : 0) + (f.dia ? 1 : 0) + (f.espera ? 1 : 0) + (f.boleto ? 1 : 0)
}

const DIA = 86_400_000
const diasEntre = (de: string, ate: string) => Math.round((Date.parse(`${ate}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) / DIA)
/** o dia do Brasil de um instante ISO (a tela recorta por ele; nunca o slice do UTC) */
const DIA_BR = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' })
export const diaBrDe = (iso: string) => DIA_BR.format(new Date(iso))

export interface LinhaFiltravel extends LinhaMinima {
  esperandoDias: number | null
  parcelas: readonly Parcela[]
  chegouEm: string
  prazo: { estado: string; chip?: boolean }
}

export function aplicarFiltros<T extends LinhaFiltravel>(linhas: readonly T[], f: FiltrosDaMesa, hoje: string): T[] {
  return linhas.filter((l) => {
    if (f.datas !== 'todas') {
      if (!l.dataEmissao) return false
      const d = diasEntre(diaBrDe(l.dataEmissao), hoje)
      if (f.datas === 'hoje' && d !== 0) return false
      if (f.datas === '7d' && d > 7) return false
      if (f.datas === '30d' && d > 30) return false
      if (f.datas === 'velhas' && d <= 30) return false
    }
    if (f.forn && (l.emitCnpj ?? l.emitNome ?? '') !== f.forn) return false
    const v = l.vNF ?? 0
    if (f.valor === 'ate500' && v > 500) return false
    if (f.valor === '500a2000' && (v <= 500 || v > 2000)) return false
    if (f.valor === 'acima2000' && v <= 2000) return false
    if (f.prazo === 'perto' && !(l.prazo.estado === 'NO_PRAZO' && l.prazo.chip)) return false
    if (f.prazo === 'vencido' && l.prazo.estado !== 'VENCIDA') return false
    if (f.dia && diaBrDe(l.chegouEm) !== f.dia) return false
    if (f.espera && faixaDaEspera(l.esperandoDias) !== f.espera) return false
    if (f.boleto && !l.parcelas.some((p) => baldeDoVencimento(p.dVenc, hoje) === f.boleto)) return false
    return true
  })
}

/* ── os grupos da mesa ─────────────────────────────────────────────────────────────────────────────────── */
export interface GrupoDaMesa<T> { chave: string; rotulo: string; tom: 'g-ver' | 'g-amb' | 'g-slt'; linhas: T[]; n: number; v: number; estado?: EstadoDaLinha }
const GRUPOS_POR_ESTADO: ReadonlyArray<{ e: EstadoDaLinha; chave: string; rotulo: string; tom: GrupoDaMesa<unknown>['tom'] }> = [
  { e: 'PRONTA', chave: 'prontas', rotulo: 'PRONTAS', tom: 'g-ver' },
  { e: 'ITEM_NOVO', chave: 'novo', rotulo: 'ITEM NOVO', tom: 'g-amb' },
  { e: 'A_CAMINHO', chave: 'caminho', rotulo: 'ITENS A CAMINHO', tom: 'g-slt' },
  { e: 'NAO_E_COMPRA', chave: 'nao', rotulo: 'NÃO É COMPRA', tom: 'g-amb' },
  { e: 'PRA_DEPOIS', chave: 'depois', rotulo: 'PRA DEPOIS', tom: 'g-slt' },
]
const r2 = (n: number) => Math.round(n * 100) / 100
const fechar = <T extends { vNF: number | null }>(g: Omit<GrupoDaMesa<T>, 'n' | 'v'>): GrupoDaMesa<T> => ({ ...g, n: g.linhas.length, v: r2(g.linhas.reduce((t, l) => t + (l.vNF ?? 0), 0)) })

/** R235 ② — a lista JÁ ordenada vira grupos (a ordem dentro de cada grupo é a da lista); grupo vazio não aparece */
export function agruparMesa<T extends LinhaFiltravel>(ordenadas: readonly T[], agrupar: Agrupar): GrupoDaMesa<T>[] {
  if (agrupar === 'estado') {
    return GRUPOS_POR_ESTADO.map((g) => fechar<T>({ chave: g.chave, rotulo: g.rotulo, tom: g.tom, estado: g.e, linhas: ordenadas.filter((l) => estadoDaLinha(l) === g.e) })).filter((g) => g.n > 0)
  }
  const chaveDe = (l: T) => (agrupar === 'fornecedor' ? (l.emitCnpj ?? l.emitNome ?? '—') : diaBrDe(l.chegouEm))
  const ordem: string[] = []
  const por = new Map<string, T[]>()
  for (const l of ordenadas) { const k = chaveDe(l); if (!por.has(k)) { por.set(k, []); ordem.push(k) } por.get(k)!.push(l) }
  const grupos = ordem.map((k) => fechar<T>({
    chave: `${agrupar}:${k}`,
    rotulo: agrupar === 'fornecedor' ? (por.get(k)![0].emitNome ?? '(sem nome)').toUpperCase() : `CHEGOU ${k.slice(8, 10)}/${k.slice(5, 7)}`,
    tom: 'g-slt', linhas: por.get(k)!,
  }))
  // fornecedor: o que mais pesa primeiro · dia: o mais novo primeiro
  return agrupar === 'fornecedor' ? grupos.sort((a, b) => b.v - a.v) : grupos.sort((a, b) => b.chave.localeCompare(a.chave))
}

/* ── a URL (R235 ⑤: F5 não perde nada) ─────────────────────────────────────────────────────────────────── */
const ABAS: Aba[] = ['fila', 'prontas', 'novo', 'caminho', 'nao', 'depois', 'arquivadas', 'recebidas']
const ORDENS: Ordem[] = ['declarada', 'valor', 'espera', 'fornecedor', 'emissao', 'itens', 'boleto']
const um = <T extends string>(v: string | null, ok: readonly T[], padrao: T): T => (v && (ok as readonly string[]).includes(v) ? (v as T) : padrao)
const umOuNull = <T extends string>(v: string | null, ok: readonly T[]): T | null => (v && (ok as readonly string[]).includes(v) ? (v as T) : null)

export interface EstadoDaMesa { aba: Aba; q: string; ordem: Ordem; dir: 'asc' | 'desc'; f: FiltrosDaMesa }

export function lerDaUrl(sp: { get(k: string): string | null }): EstadoDaMesa {
  const dia = sp.get('dia')
  return {
    aba: um(sp.get('aba'), ABAS, 'fila'),
    q: (sp.get('q') ?? '').trim(),
    ordem: um(sp.get('o'), ORDENS, 'declarada'),
    dir: um(sp.get('dir'), ['asc', 'desc'] as const, 'asc'),
    f: {
      datas: um(sp.get('d'), ['todas', 'hoje', '7d', '30d', 'velhas'] as const, 'todas'),
      forn: sp.get('f') || null,
      valor: um(sp.get('v'), ['todos', 'ate500', '500a2000', 'acima2000'] as const, 'todos'),
      prazo: um(sp.get('p'), ['todos', 'perto', 'vencido'] as const, 'todos'),
      agrupar: um(sp.get('g'), ['estado', 'fornecedor', 'dia'] as const, 'estado'),
      dia: dia && /^\d{4}-\d{2}-\d{2}$/.test(dia) ? dia : null,
      espera: umOuNull(sp.get('e'), ['ate2', 'ate7', 'ate30', 'mais30'] as const),
      boleto: umOuNull(sp.get('b'), ['vencido', 'esta', 'prox1', 'prox2', 'depois'] as const),
    },
  }
}

/** grava SÓ o que difere do padrão (a URL limpa é a mesa padrão); `mes` fica com quem o conhece */
export function gravarNaQuery(u: URLSearchParams, e: EstadoDaMesa): URLSearchParams {
  const set = (k: string, v: string | null, padrao: string | null) => { if (v && v !== padrao) u.set(k, v); else u.delete(k) }
  set('aba', e.aba, 'fila'); set('q', e.q, ''); set('o', e.ordem, 'declarada'); set('dir', e.dir, 'asc')
  set('d', e.f.datas, 'todas'); set('f', e.f.forn, null); set('v', e.f.valor, 'todos'); set('p', e.f.prazo, 'todos')
  set('g', e.f.agrupar, 'estado'); set('dia', e.f.dia, null); set('e', e.f.espera, null); set('b', e.f.boleto, null)
  return u
}
