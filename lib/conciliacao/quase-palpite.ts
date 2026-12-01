/**
 * ⭐⭐⭐ R99 — O QUASE-PALPITE POR NOME (30/11/2026, lei `docs/conciliacao-referencia.html` v3).
 *
 * Caso real: OESA 700,47 na Stone. O palpite automático exige valor perto (±5%) e data perto; quando
 * a conta é a MESMA mas o número veio diferente (juros, desconto, nota com frete), ele cala e a linha
 * cai em "O que é isto?" só com categoria. É exatamente ali que a busca de contas mais falta faz.
 *
 * Esta régua usa o `scoreMatch` de sempre (mesmos pesos, mesmo jaroWinkler) em modo "SÓ NOME":
 * `allowAnyAmount` liga; valor e data NÃO eliminam ninguém — só desempatam e viram o PORQUÊ
 * ("valor difere −13,43"). O CORTE é só de nome.
 *
 * ⭐ O CORTE, MEDIDO em prod (caçula, 30/11, 15 linhas sem palpite × 110 abertas, leitura):
 *   · jaroWinkler ≥ 0,85 sozinho (10 pts) ......... 3 linhas · 8 ofertas · 1 sem a palavra do nome
 *   · jaroWinkler ≥ 0,65 (5 pts) .................. 11 linhas · 33 ofertas · 33 sem a palavra do nome
 *   · qualquer palavra identificadora ............ 6 linhas · 18 ofertas · 18 sem a palavra do nome
 *     ("COMERCIO", "REPRESENTACOES": casava fornecedor por razão social genérica)
 *   · ⭐ a PALAVRA DISTINTIVA do nome da conta ...... 3 linhas · 8 ofertas · 0 falso-amigo
 * → corte = a palavra distintiva (a 1ª palavra que identifica, fora as de razão social) aparece
 *   INTEIRA na linha; os pontos de nome do scoreMatch ORDENAM.
 *
 * ⛔ Quase-palpite é OFERTA, nunca gesto: nada aqui grava, nada aqui acende o OK. O clique abre a
 * busca com a conta marcada e o QUADRO DA DIFERENÇA (R88); quem grava é a porta de sempre.
 */
import { scoreMatch } from './match'
import { palavrasQueIdentificam } from './nome-da-conta-manual'
import { normalizeForMatch } from './normalize-for-match'
import type { ContaAberta } from './mesa-extras'

/** até quantas ofertas a mesa mostra (a lei: até 3) */
export const MAX_QUASE = 3
/** palavras de RAZÃO SOCIAL: identificam o tipo de empresa, nunca QUEM é (medido: 18 falso-amigos) */
export const RAZAO_SOCIAL = new Set([
  'comercio', 'comercial', 'representacoes', 'representacao', 'repr', 'distribuidora', 'distribuicao', 'industria',
  'industrial', 'servicos', 'alimentos', 'bebidas', 'produtos', 'ltda', 'eireli', 'brasil', 'empresa', 'atacado',
  'atacadista', 'varejo', 'transportes', 'logistica', 'importacao', 'exportacao', 'participacoes', 'holding',
])

export interface LinhaDoQuase { descricao: string; valor: number; data: string; sentido: 'SAIDA' | 'ENTRADA' }
export interface QuasePalpite {
  contaId: string
  /** os pontos de NOME do scoreMatch (fornecedor + descrição) — a ordem */
  pontosDoNome: number
  /** a palavra que bateu dos dois lados (o porquê legível) */
  palavra: string
  /** linha − conta (negativo = o banco pagou MENOS que a conta) */
  diferenca: number
  /** precisa do quadro da diferença (R88) pra casar */
  pedeQuadro: boolean
  porque: string
}

const r2 = (n: number) => Math.round(n * 100) / 100
const fmt = (n: number) => n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const dia = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00:00Z`)

/** a palavra que diz QUEM é a conta (a 1ª identificadora fora da razão social); null = ninguém pode afirmar */
export function palavraDistintiva(nome: string): string | null {
  return palavrasQueIdentificam(nome).find((p) => !RAZAO_SOCIAL.has(p)) ?? null
}

/** os pontos de NOME de uma conta contra a linha (o scoreMatch de sempre, só as colunas do nome) */
export function nomeDaConta(linha: LinhaDoQuase, c: ContaAberta): { pontos: number; palavra: string | null } {
  const lifecycle = c.tipo === 'PAGAR' ? 'PAYABLE' as const : 'RECEIVABLE' as const
  const ofx = { id: 'linha', description: linha.descricao, amount: Math.abs(linha.valor), type: linha.sentido === 'SAIDA' ? 'DEBIT' as const : 'CREDIT' as const, date: dia(linha.data), supplierId: null, bankAccountId: '' }
  const daLinha = new Set(normalizeForMatch(linha.descricao).split(/\s+/))
  let pontos = 0
  let palavra: string | null = null
  for (const nome of [c.fornecedor, c.descricao].filter((x): x is string => !!x && x.trim().length > 0)) {
    const s = scoreMatch(ofx, { id: c.id, lifecycle, description: nome, amount: c.valor, dueDate: dia(c.vencimento ?? linha.data), supplierId: null, customerId: null, categoryId: null }, { allowAnyAmount: true })
    if (s) pontos = Math.max(pontos, s.breakdown.supplier + s.breakdown.description)
    const w = palavraDistintiva(nome)
    if (!palavra && w && daLinha.has(w)) palavra = w
  }
  return { pontos, palavra }
}

/** ⭐ R99 — até 3 contas abertas do MESMO sentido cujo NOME bate, mesmo com valor/data diferentes */
export function quasePalpitesPorNome(linha: LinhaDoQuase, abertas: readonly ContaAberta[], max = MAX_QUASE): QuasePalpite[] {
  const tipo = linha.sentido === 'SAIDA' ? 'PAGAR' : 'RECEBER'
  const valor = Math.abs(linha.valor)
  const t = dia(linha.data).getTime()
  const longe = (c: ContaAberta) => Math.abs(dia(c.vencimento ?? linha.data).getTime() - t)
  return abertas
    .filter((c) => c.tipo === tipo)
    .map((c) => ({ c, n: nomeDaConta(linha, c) }))
    .filter((x): x is { c: ContaAberta; n: { pontos: number; palavra: string } } => !!x.n.palavra)
    .sort((a, b) => b.n.pontos - a.n.pontos || Math.abs(valor - a.c.valor) - Math.abs(valor - b.c.valor) || longe(a.c) - longe(b.c) || a.c.id.localeCompare(b.c.id))
    .slice(0, max)
    .map(({ c, n }) => {
      const diferenca = r2(valor - c.valor)
      const exato = Math.abs(diferenca) <= 0.01
      return {
        contaId: c.id, pontosDoNome: n.pontos, palavra: n.palavra, diferenca, pedeQuadro: !exato,
        porque: exato ? 'nome bate · valor exato' : `nome bate · valor difere ${diferenca < 0 ? '−' : '+'}${fmt(Math.abs(diferenca))} → quadro da diferença`,
      }
    })
}
