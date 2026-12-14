// ⭐⭐ R186 ③ + R178 ① — A FILA DA TELA: estado da linha, a ORDEM DECLARADA, os contadores vivos e o par
// junto (lei docs/recebimentos-referencia-v3.html). PURO — a tela só desenha o que isto decide.
//
// Ordem declarada: PRONTAS primeiro, depois ITEM NOVO, depois NÃO É COMPRA, depois PRA DEPOIS — e dentro de
// cada grupo, as MAIS VELHAS antes (emissão asc). O par (venda × devolução) anda JUNTO na lista.

export type EstadoDaLinha = 'PRONTA' | 'ITEM_NOVO' | 'NAO_E_COMPRA' | 'PRA_DEPOIS'
export type Aba = 'fila' | 'prontas' | 'novo' | 'nao' | 'depois' | 'arquivadas' | 'recebidas'

export interface LinhaMinima {
  id: string
  emitNome: string | null
  emitCnpj: string | null
  vNF: number | null
  dataEmissao: string | null
  nItens: number
  mapeados: number
  adiada: boolean
  natureza: { trilho: 'COMPRA' | 'NAO_E_COMPRA'; par: { outraId: string } | null }
}

export function estadoDaLinha(l: LinhaMinima): EstadoDaLinha {
  if (l.adiada) return 'PRA_DEPOIS'
  if (l.natureza.trilho === 'NAO_E_COMPRA') return 'NAO_E_COMPRA'
  return l.nItens > 0 && l.mapeados >= l.nItens ? 'PRONTA' : 'ITEM_NOVO'
}

const PESO: Record<EstadoDaLinha, number> = { PRONTA: 0, ITEM_NOVO: 1, NAO_E_COMPRA: 2, PRA_DEPOIS: 3 }

export type Ordem = 'declarada' | 'fornecedor' | 'emissao' | 'itens' | 'valor' | 'espera'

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
    case 'nao': return linhas.filter((l) => estadoDaLinha(l) === 'NAO_E_COMPRA')
    case 'depois': return linhas.filter((l) => estadoDaLinha(l) === 'PRA_DEPOIS')
    case 'fila': return linhas.filter((l) => estadoDaLinha(l) !== 'PRA_DEPOIS')
    default: return []
  }
}

/** Os contadores VIVOS de cada aba (sobre a busca aplicada — o número diz o que a aba vai mostrar). */
export function contadores(linhas: readonly LinhaMinima[]): Record<'fila' | 'prontas' | 'novo' | 'nao' | 'depois', number> {
  const c = { fila: 0, prontas: 0, novo: 0, nao: 0, depois: 0 }
  for (const l of linhas) {
    const e = estadoDaLinha(l)
    if (e !== 'PRA_DEPOIS') c.fila++
    if (e === 'PRONTA') c.prontas++
    else if (e === 'ITEM_NOVO') c.novo++
    else if (e === 'NAO_E_COMPRA') c.nao++
    else c.depois++
  }
  return c
}

/** A próxima nota da esteira depois de `atual` (R186 ①): a seguinte NA ORDEM DECLARADA da fila, pulando a própria. */
export function proximaDaEsteira<T extends LinhaMinima>(linhas: readonly T[], atualId: string): T | null {
  const fila = ordenarFila(filtrarPorAba(linhas, 'fila'))
  const i = fila.findIndex((l) => l.id === atualId)
  const resto = i < 0 ? fila : [...fila.slice(i + 1), ...fila.slice(0, i)]
  return resto.find((l) => l.id !== atualId && estadoDaLinha(l) !== 'NAO_E_COMPRA') ?? null
}
