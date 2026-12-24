// ⭐⭐ R194 ① — UM NÚMERO, UMA RÉGUA (lei docs/recebimentos-referencia-v3.html · emenda v3.1, 14/12).
//
// O número do cartão é o número da aba que ele abre: a MESMA função que filtra a aba conta o cartão.
//   NÃO É COMPRA → filtrarPorAba(fila, 'nao') · ARQUIVADAS → a lista das arquivadas · RECEBIDAS → a lista das
//   recebidas (NF-e conferida E entrada manual do mês, na mesma lista — o servidor monta).
// ⛔ O caso (print do dono 14/12 14:13): o cartão dizia 85 e a aba 81 — o cartão somava as 4 entradas manuais
//    do mês no cliente (outra régua: `data` em UTC, teto de 50) e a aba nunca as listava.
// PURO.
import { filtrarPorAba, gruposDaFila, type LinhaMinima } from './fila-da-tela'

type ComValor = { vNF: number | null }
const soma = (xs: ComValor[]) => Math.round(xs.reduce((t, x) => t + (x.vNF ?? 0), 0) * 100) / 100

export function numerosDosCartoes<F extends LinhaMinima & { natureza: LinhaMinima['natureza'] & { selos: Array<{ tipo: string }> } }, A extends ComValor & { motivo: string }, R extends ComValor>(
  d: { fila: readonly F[]; arquivadas: readonly A[]; recebidas: readonly R[] },
) {
  // ⭐ v4 parte 1 (B3 · R233 ①, 23/12) — "pra depois" NÃO soma no herói: a base é a aba fila (a mesma régua que a
  // separa de "pra depois"); a aba "pra depois" segue com a conta dela (contadores/filtrarPorAba 'depois').
  // ⭐ v4 · parte 2 (A6) — o herói e os cartões leem os GRUPOS (a mesma função da aba e do grupo da mesa)
  const g = gruposDaFila(d.fila)
  const nao = filtrarPorAba(d.fila, 'nao')
  return {
    compras: { valor: g.compras.v, notas: g.compras.n },
    prontas: { valor: g.prontas.v, notas: g.prontas.n },
    novo: { valor: g.novo.v, notas: g.novo.n },
    caminho: { valor: g.caminho.v, notas: g.caminho.n },
    naoCompra: { valor: soma(nao), notas: nao.length, devolucoes: nao.filter((n) => n.natureza.selos.some((s) => s.tipo === 'TPNF_ENTRADA' || s.tipo === 'CFOP_DEVOLUCAO')).length },
    arquivadas: {
      valor: soma([...d.arquivadas]), notas: d.arquivadas.length,
      naoEMinha: d.arquivadas.filter((a) => a.motivo === 'NAO_E_MINHA').length,
      recusadas: d.arquivadas.filter((a) => a.motivo === 'RECUSADA_NA_ENTREGA' || a.motivo === 'NAO_CHEGOU').length,
      pares: d.arquivadas.filter((a) => a.motivo === 'PAR_DEVOLUCAO').length,
    },
    recebidas: { valor: soma([...d.recebidas]), entradas: d.recebidas.length },
  }
}
