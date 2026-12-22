// ⭐⭐ PORTA ÚNICA DA PERGUNTA DA LINHA (sprint "conserto único", 22/12/2026).
// Caso: o FORNECEDOR 08.850.740 — 3 × 422 "Confira a embalagem" em 22/12 (16:18 · 16:19 · 16:24). A linha "item novo"
// mapeada NA TELA pra um item que já existe era julgada com DUAS réguas: a tela usava o histórico carregado quando a
// nota abriu (vazio: a linha não tinha item) → não perguntava; o servidor usava o histórico do item escolhido → 422.
// Sem pergunta na tela, sem "veio assim": a nota ficava presa.
// ⛔ Agora as duas pontas decidem por ESTA função, com a régua montada por `reguaDaLinha` (catalogo-db.ts):
//    a tela pede a régua do item escolhido pela rota `…/[nfeId]/regua`; o servidor monta a mesma no confirmar.
import { sentinelaDeCusto, custoPorUnidadeDeEstoque, sentinelaPergunta, type Sentinela } from './sentinela'
import { vereditoDaEmbalagem, type Embalagem } from './embalagem'

/** o que se sabe do (fornecedor, código, item) — catálogo de embalagens, histórico de custo, último custo confirmado */
export interface ReguaDaLinha { catalogo: Embalagem[]; historicoDeCusto: number[]; custoConfirmado: number | null }

export type EstadoDaPergunta = 'SENTINELA' | 'NOVA' | 'A_CONFIRMAR'

export interface PerguntaDaLinha { pendente: boolean; estado: EstadoDaPergunta | null; sentinela: Sentinela; custo: number }

/** PURO: a linha pede resposta? (sentinela FORA que ainda pergunta · embalagem NOVA · "a confirmar") — e ninguém respondeu */
export function perguntaDaLinha(a: { uCom: string | null; vUnCom: number; fator: number; cProd: string | null; respondida: boolean; regua: ReguaDaLinha }): PerguntaDaLinha {
  const custo = custoPorUnidadeDeEstoque(a.vUnCom, a.fator)
  const sentinela = sentinelaDeCusto(custo, a.regua.historicoDeCusto)
  const v = a.cProd ? vereditoDaEmbalagem(a.regua.catalogo, a.uCom, a.fator) : null
  const estado: EstadoDaPergunta | null = sentinelaPergunta(sentinela, a.regua.custoConfirmado) ? 'SENTINELA'
    : v?.estado === 'NOVA' ? 'NOVA' : v?.estado === 'A_CONFIRMAR' ? 'A_CONFIRMAR' : null
  return { pendente: !a.respondida && estado !== null, estado, sentinela, custo }
}
