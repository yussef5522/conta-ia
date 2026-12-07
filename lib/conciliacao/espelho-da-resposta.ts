/**
 * ⭐⭐⭐ R133 (v12, 07/12/2026) — O LADO ESQUERDO TRABALHA: o ESPELHO DA RESPOSTA (emenda do caso Cristian,
 * R119). Lei: `docs/conciliacao-referencia-v12.html` (row-cristian, P49).
 *
 * ⛔ O dono: "escolher categoria tá bem difícil e complicado... de lado esquerdo tem bem pouca coisa, tem
 * bastante espaço — e de lado direito já tá lotado de coisas: se adicionar mais algo ali vira bagunça".
 * ⭐ Quando a resposta é MONTADA de escolhas (casar com conta a pagar · soma fecha N:1 · escolha manual),
 * cada conta marcada à direita aparece NA HORA no card do banco: nome · pílula R119 · valor · ✕; a
 * soma se espelha embaixo. Pura: a tela e o teste leem a MESMA régua.
 */
import { somaFecha } from './regua-da-mesa'

export interface ContaDoEspelho { id: string; descricao: string; fornecedor: string | null; valor: number; categoria: string | null }

export interface Espelho {
  titulo: string
  linhas: { id: string; nome: string; valor: number; categoria: string | null; semNome: boolean }[]
  soma: number
  falta: number
  fecha: boolean
  /** "291,04 de 300,00" — o dinheiro inteiro, nunca percentual */
  deQuanto: string
}

const fmt = (v: number) => v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** null = nada marcado (o card do banco fica como sempre) */
export function espelhoDaResposta(marcadas: readonly string[], abertas: readonly ContaDoEspelho[], valorDaLinha: number): Espelho | null {
  const linhas = marcadas
    .map((id) => abertas.find((a) => a.id === id))
    .filter((a): a is ContaDoEspelho => !!a)
    .map((a) => ({ id: a.id, nome: a.fornecedor?.trim() || a.descricao, valor: a.valor, categoria: a.categoria, semNome: !a.categoria }))
  if (linhas.length === 0) return null
  const s = somaFecha(linhas.map((l) => l.valor), Math.abs(valorDaLinha))
  return {
    titulo: `A RESPOSTA ATÉ AQUI · ${linhas.length} CONTA${linhas.length === 1 ? '' : 'S'}`,
    linhas,
    soma: s.soma, falta: s.falta, fecha: s.fecha,
    deQuanto: `${fmt(s.soma)} de ${fmt(Math.abs(valorDaLinha))}`,
  }
}
