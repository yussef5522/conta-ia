// ⭐⭐ R186 ③ + R178 ① — A FILA DA TELA: estado da linha, a ORDEM DECLARADA, os contadores vivos e o par
// junto (lei docs/recebimentos-referencia-v3.html). PURO — a tela só desenha o que isto decide.
//
// Ordem declarada: PRONTAS primeiro, depois ITEM NOVO, depois NÃO É COMPRA, depois PRA DEPOIS — e dentro de
// cada grupo, as MAIS VELHAS antes (emissão asc). O par (venda × devolução) anda JUNTO na lista.

// ⭐ v4 · parte 2 (R235 ③, 24/12) — A CAMINHO é estado próprio: só o resumo, a Ciência aceita, nenhum item ainda
// (o servidor decide `aCaminho` — `lib/stock/recebimentos/a-caminho.ts`). Não é "item novo" e não leva "conferir".
export type EstadoDaLinha = 'PRONTA' | 'ITEM_NOVO' | 'A_CAMINHO' | 'NAO_E_COMPRA' | 'PRA_DEPOIS'
export type Aba = 'fila' | 'prontas' | 'novo' | 'caminho' | 'nao' | 'depois' | 'arquivadas' | 'recebidas'

export interface LinhaMinima {
  id: string
  emitNome: string | null
  emitCnpj: string | null
  vNF: number | null
  dataEmissao: string | null
  nItens: number
  mapeados: number
  adiada: boolean
  /** R235 ③ — só resumo + Ciência aceita + sem itens (ausente = não está a caminho) */
  aCaminho?: boolean
  /** v4 · parte 2 — as parcelas que valem (a ordem por BOLETO = o 1º vencimento; sem parcela vai pro fim) */
  parcelas?: ReadonlyArray<{ dVenc: string }>
  natureza: { trilho: 'COMPRA' | 'NAO_E_COMPRA'; par: { outraId: string } | null }
}

export function estadoDaLinha(l: LinhaMinima): EstadoDaLinha {
  if (l.adiada) return 'PRA_DEPOIS'
  if (l.natureza.trilho === 'NAO_E_COMPRA') return 'NAO_E_COMPRA'
  if (l.aCaminho) return 'A_CAMINHO'
  return l.nItens > 0 && l.mapeados >= l.nItens ? 'PRONTA' : 'ITEM_NOVO'
}

const PESO: Record<EstadoDaLinha, number> = { PRONTA: 0, ITEM_NOVO: 1, A_CAMINHO: 2, NAO_E_COMPRA: 3, PRA_DEPOIS: 4 }

export type Ordem = 'declarada' | 'fornecedor' | 'emissao' | 'itens' | 'valor' | 'espera' | 'boleto'

/** A ordem DECLARADA (ou a da coluna clicada). O par fica colado: a 2ª nota do par vem logo depois da 1ª. */
export function ordenarFila<T extends LinhaMinima>(linhas: readonly T[], ordem: Ordem = 'declarada', dir: 'asc' | 'desc' = 'asc'): T[] {
  const s = dir === 'asc' ? 1 : -1
  const dia = (l: T) => l.dataEmissao ?? '9999'
  const cmp = (a: T, b: T): number => {
    switch (ordem) {
      case 'fornecedor': return s * (a.emitNome ?? '').localeCompare(b.emitNome ?? '')
      case 'emissao': return s * dia(a).localeCompare(dia(b))
      case 'itens': return s * (a.nItens - b.nItens)
      case 'valor': return s * ((a.vNF ?? 0) - (b.vNF ?? 0))
      case 'espera': return s * dia(b).localeCompare(dia(a))
      case 'boleto': { const v = (l: T) => (l.parcelas?.length ? [...l.parcelas].map((p) => p.dVenc).sort()[0] : null); const va = v(a), vb = v(b)
        return va === vb ? 0 : va == null ? 1 : vb == null ? -1 : s * va.localeCompare(vb) }
      default: return PESO[estadoDaLinha(a)] - PESO[estadoDaLinha(b)] || dia(a).localeCompare(dia(b)) || a.id.localeCompare(b.id)
    }
  }
  const base = [...linhas].sort(cmp)
  // o par anda junto: a 2ª entra logo depois da 1ª que aparecer
  const porId = new Map(base.map((l) => [l.id, l]))
  const visto = new Set<string>()
  const out: T[] = []
  for (const l of base) {
    if (visto.has(l.id)) continue
    out.push(l); visto.add(l.id)
    const outra = l.natureza.par ? porId.get(l.natureza.par.outraId) : undefined
    if (outra && !visto.has(outra.id)) { out.push(outra); visto.add(outra.id) }
  }
  return out
}

export function filtrarPorAba<T extends LinhaMinima>(linhas: readonly T[], aba: Aba): T[] {
  switch (aba) {
    case 'prontas': return linhas.filter((l) => estadoDaLinha(l) === 'PRONTA')
    case 'novo': return linhas.filter((l) => estadoDaLinha(l) === 'ITEM_NOVO')
    case 'caminho': return linhas.filter((l) => estadoDaLinha(l) === 'A_CAMINHO')
    case 'nao': return linhas.filter((l) => estadoDaLinha(l) === 'NAO_E_COMPRA')
    case 'depois': return linhas.filter((l) => estadoDaLinha(l) === 'PRA_DEPOIS')
    case 'fila': return linhas.filter((l) => estadoDaLinha(l) !== 'PRA_DEPOIS')
    default: return []
  }
}

/** Os contadores VIVOS de cada aba (sobre a busca aplicada — o número diz o que a aba vai mostrar). */
export function contadores(linhas: readonly LinhaMinima[]): Record<'fila' | 'prontas' | 'novo' | 'caminho' | 'nao' | 'depois', number> {
  const g = gruposDaFila(linhas)
  return { fila: g.fila.n, prontas: g.prontas.n, novo: g.novo.n, caminho: g.caminho.n, nao: g.nao.n, depois: g.depois.n }
}

type ComValor = LinhaMinima
export interface Grupo<T> { n: number; v: number; linhas: T[] }
const r2 = (n: number) => Math.round(n * 100) / 100
const grupo = <T extends ComValor>(ls: T[]): Grupo<T> => ({ n: ls.length, v: r2(ls.reduce((t, l) => t + (l.vNF ?? 0), 0)), linhas: ls })

/**
 * ⭐⭐ A6 (v4 · parte 2) — UM NÚMERO, UMA FUNÇÃO: os grupos da fila. O cartão, a aba e o grupo da mesa leem DAQUI.
 *   compras (o herói, R233 ①) = prontas + item novo + a caminho — "pra depois" não soma;
 *   fila (a aba) = compras + não é compra.
 */
export function gruposDaFila<T extends ComValor>(linhas: readonly T[]) {
  const por = (e: EstadoDaLinha) => linhas.filter((l) => estadoDaLinha(l) === e)
  const prontas = por('PRONTA'), novo = por('ITEM_NOVO'), caminho = por('A_CAMINHO'), nao = por('NAO_E_COMPRA'), depois = por('PRA_DEPOIS')
  const compras = linhas.filter((l) => { const e = estadoDaLinha(l); return e === 'PRONTA' || e === 'ITEM_NOVO' || e === 'A_CAMINHO' })
  return {
    prontas: grupo(prontas), novo: grupo(novo), caminho: grupo(caminho), nao: grupo(nao), depois: grupo(depois),
    compras: grupo(compras), fila: grupo(linhas.filter((l) => estadoDaLinha(l) !== 'PRA_DEPOIS')),
  }
}

/** A próxima nota da esteira depois de `atual` (R186 ①): a seguinte NA ORDEM DECLARADA da fila, pulando a própria. */
export function proximaDaEsteira<T extends LinhaMinima>(linhas: readonly T[], atualId: string): T | null {
  const fila = ordenarFila(filtrarPorAba(linhas, 'fila'))
  const i = fila.findIndex((l) => l.id === atualId)
  const resto = i < 0 ? fila : [...fila.slice(i + 1), ...fila.slice(0, i)]
  // a caminho não se confere (R235 ③): a esteira pula como pula o não é compra
  return resto.find((l) => l.id !== atualId && estadoDaLinha(l) !== 'NAO_E_COMPRA' && estadoDaLinha(l) !== 'A_CAMINHO') ?? null
}
