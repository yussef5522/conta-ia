// ⭐⭐ R246 — AS DUAS ABAS (recebidas · arquivadas), os grupos da mesa (lei docs/recebimentos-referencia-v4.html · v4 parte 4).
//
// ① RECEBIDAS por DIA de recebimento, no fuso da empresa (o `dia` vem do servidor: NF-e = a conferência, manual = a data
//   dela), com o total do dia. A soma dos dias FECHA com a lista (e a lista é a régua do cartão — R194 ①): toda linha cai
//   em exatamente 1 grupo; a linha sem dia não some, vai pro grupo "sem data".
// ② ARQUIVADAS por MOTIVO (as duas canceladas — pelo fornecedor e "cancelada ou negada" — num grupo só, como a lei);
//   dentro do grupo, o prazo da SEFAZ que vence PRIMEIRO vem antes; depois as sem prazo a cumprir (manifestada ou sem
//   autorização lida); por último as vencidas (não há mais o que fazer).
// PURO.
import type { SituacaoDoPrazo } from './prazo-sefaz'

export interface GrupoDaAba<T> { chave: string; rotulo: string; tom: string; n: number; v: number; linhas: T[]; extra: string | null }

const cent = (n: number) => Math.round(n * 100)
const somar = (xs: ReadonlyArray<{ vNF: number | null }>) => cent(xs.reduce((t, x) => t + (x.vNF ?? 0), 0)) / 100
const SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
/** "ter 22/12" de um dia YYYY-MM-DD (o dia já é do Brasil: lê o texto, sem fuso) */
export const rotuloDoDia = (d: string) => `${SEMANA[new Date(`${d}T12:00:00Z`).getUTCDay()]} ${d.slice(8, 10)}/${d.slice(5, 7)}`

export function diasDasRecebidas<R extends { dia?: string | null; vNF: number | null; confirmadoEm: string | null }>(rs: readonly R[]): GrupoDaAba<R>[] {
  const m = new Map<string, R[]>()
  for (const r of rs) { const k = r.dia ?? '—'; m.set(k, [...(m.get(k) ?? []), r]) }
  return [...m].sort(([a], [b]) => (a === '—' ? 1 : b === '—' ? -1 : b.localeCompare(a))).map(([dia, linhas]) => {
    const ordenadas = [...linhas].sort((a, b) => (b.confirmadoEm ?? '').localeCompare(a.confirmadoEm ?? ''))
    return { chave: dia, rotulo: dia === '—' ? 'sem data' : rotuloDoDia(dia), tom: 'g-ver', n: linhas.length, v: somar(linhas), linhas: ordenadas, extra: null }
  })
}

const MOTIVO: Record<string, { chave: string; rotulo: string; tom: string }> = {
  NAO_E_MINHA: { chave: 'NAO_E_MINHA', rotulo: 'NÃO É MINHA', tom: 'g-slt' },
  RECUSADA_NA_ENTREGA: { chave: 'RECUSADA_NA_ENTREGA', rotulo: 'RECUSADA NA ENTREGA', tom: 'g-amb' },
  NAO_CHEGOU: { chave: 'NAO_CHEGOU', rotulo: 'NÃO CHEGOU', tom: 'g-amb' },
  PAR_DEVOLUCAO: { chave: 'PAR_DEVOLUCAO', rotulo: 'PAR · DEVOLUÇÃO', tom: 'g-slt' },
  CANCELADA_PELO_FORNECEDOR: { chave: 'CANCELADA', rotulo: 'CANCELADA', tom: 'g-slt' },
  CANCELADA_OU_NEGADA: { chave: 'CANCELADA', rotulo: 'CANCELADA', tom: 'g-slt' },
}
export const grupoDoMotivo = (motivo: string) => MOTIVO[motivo] ?? { chave: motivo, rotulo: motivo.replace(/_/g, ' '), tom: 'g-slt' }

/** a ordem dentro do grupo: no prazo (o que vence primeiro) → sem prazo a cumprir → vencidas (a mais recente primeiro) */
export function ordemDoPrazo(p: SituacaoDoPrazo): [number, number] {
  if (p.estado === 'NO_PRAZO') return [0, p.diasRestantes]
  if (p.estado === 'VENCIDA') return [2, p.diasVencida]
  return [1, 0]
}
/** o tom do prazo na linha: até 7 dias rose · até 30 âmbar · vencido cinza (R246 ②) */
export function tomDoPrazo(p: SituacaoDoPrazo): 'w-ros' | 'w-amb' | 'muted' | '' {
  if (p.estado === 'VENCIDA') return 'muted'
  if (p.estado !== 'NO_PRAZO') return ''
  return p.diasRestantes <= 7 ? 'w-ros' : p.diasRestantes <= 30 ? 'w-amb' : ''
}

export function gruposDasArquivadas<A extends { motivo: string; vNF: number | null; prazo: SituacaoDoPrazo; arquivadaEm: string }>(as: readonly A[]): GrupoDaAba<A>[] {
  const m = new Map<string, A[]>()
  for (const a of as) { const k = grupoDoMotivo(a.motivo).chave; m.set(k, [...(m.get(k) ?? []), a]) }
  return [...m].map(([chave, linhas]) => {
    const g = grupoDoMotivo(linhas[0].motivo)
    const ordenadas = [...linhas].sort((a, b) => {
      const [ga, da] = ordemDoPrazo(a.prazo), [gb, db] = ordemDoPrazo(b.prazo)
      return ga - gb || da - db || b.arquivadaEm.localeCompare(a.arquivadaEm)
    })
    const urgentes = linhas.filter((a) => a.prazo.estado === 'NO_PRAZO' && a.prazo.diasRestantes <= 7).length
    return { chave, rotulo: g.rotulo, tom: g.tom, n: linhas.length, v: somar(linhas), linhas: ordenadas, extra: urgentes ? `${urgentes} com prazo até 7 dias` : null }
  }).sort((a, b) => b.n - a.n || a.rotulo.localeCompare(b.rotulo))
}

/** ⭐ R246 ① — a soma dos grupos fecha com a lista, ao centavo e na contagem (a régua do cartão) */
export const gruposFecham = <T extends { vNF: number | null }>(grupos: ReadonlyArray<GrupoDaAba<T>>, lista: readonly T[]) =>
  grupos.reduce((t, g) => t + g.n, 0) === lista.length && cent(grupos.reduce((t, g) => t + g.v, 0)) === cent(somar(lista))
