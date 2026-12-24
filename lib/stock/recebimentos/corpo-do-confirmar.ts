// ⭐⭐ SPRINT "O DIA DO ROBÔ E O SEM DATA" (23/12/2026) — O CORPO DO CONFIRMAR TEM UM DONO SÓ.
// A tela (`components/estoque/conferencia-view.tsx`) MONTA o corpo por `montarCorpoDoConfirmar`; a rota
// (`app/api/empresas/[id]/estoque/recebimentos/[nfeId]/confirmar/route.ts`) VALIDA pelo `corpoDoConfirmarSchema`.
// O tipo que a função devolve é o `z.input` do schema: campo que a tela mande e a rota não conheça não compila.
//
// ⛔ A CLASSE DE DEFEITO (2 vezes):
//   · 22/12 — o resíduo: a rota respondia sem `code` e a tela nunca casava (a pergunta morria em rosa);
//   · 23/12 — o "sem data (defino depois)": a tela manda `pagamento: { semDataDefinirDepois: true }` desde 13/09
//     (ad058f5e), a lib (`confirmar-conferencia.ts`) trata desde então, mas o schema da rota só conhecia `parcelas`
//     → 400 "Required" — a porta existia na tela e no motor, e a ROTA no meio não deixava passar.
// O teste de contrato (`lib/stock/recebimentos/__tests__/contrato-do-confirmar.integration.test.ts`) roda as portas da
// tela por ESTA função contra a rota de verdade.
// ⚠️ Arquivo sem prisma e sem next: a tela (cliente) importa daqui.
import { z } from 'zod'
import { DESTINOS, type DestinoDaLinha } from '@/lib/stock/destino-da-linha'
import { CATEGORIAS_ESTOQUE, type CategoriaEstoque } from '@/lib/stock/sugestoes'

/** número digitado pela pessoa ("5.604,75" · "12,5" · "12.5") — a régua da tela (era de `embalagem-da-linha.tsx`) */
export const lerNumero = (s: string) => Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s)

export const itemDoConfirmarSchema = z.object({
  nfeItemId: z.string(),
  cProd: z.string().default(''),
  xProd: z.string(),
  uCom: z.string().default(''),
  // ⭐ 05/09: a unidade tributária (o desempate) e a que o dono conferiu
  uTrib: z.string().nullable().optional(),
  unidadeEntrada: z.string().nullable().optional(),
  qtdNota: z.coerce.number(),
  vUnCom: z.coerce.number(),
  qtdRecebida: z.coerce.number().positive('quantidade recebida tem que ser > 0'),
  motivo: z.string().nullable().optional(),
  fotoBase64: z.string().nullable().optional(),
  /**
   * ⭐⭐⭐ O DESTINO DA LINHA (20/10) — e a lista DERIVA do dono único (`DESTINOS`), nunca
   * é digitada aqui.
   *
   * ⛔ Repetir os valores à mão é a cicatriz de 25/09, em que o `z.enum` escrito à mão
   * deixou **dois gestos mortos por dias**: quem acrescenta destino na lib não sabe que
   * existe uma 2ª lista na rota, e o campo passa a ser **recortado em silêncio** pelo zod.
   */
  destino: z.enum(DESTINOS as unknown as [DestinoDaLinha, ...DestinoDaLinha[]]).nullable().optional(),
  /** o nome do equipamento (só vale quando o destino é EQUIPAMENTO) */
  equipamentoNome: z.string().nullable().optional(),
  /** ⭐ R179 ① — a pessoa respondeu a pergunta da embalagem desta linha (gesto, nunca default) */
  embalagemRespondida: z.boolean().optional(),
  /**
   * ⛔ `null` quando a linha é EQUIPAMENTO — máquina não aponta pra item de prateleira.
   * ⚠️ Linha de ESTOQUE sem mapeado é RECUSADA pelo `confirmarConferencia`, com a frase que
   * ensina a saída — nunca ignorada.
   */
  mapeado: z.object({
    itemId: z.string(),
    nome: z.string().min(1),
    unidadeControle: z.enum(['KG', 'UN', 'LT']),
    categoria: z.enum(CATEGORIAS_ESTOQUE as unknown as [CategoriaEstoque, ...CategoriaEstoque[]]).optional(),
    fatorConversao: z.coerce.number().positive().default(1),
    novo: z.boolean(),
  // ⚠️ `.default(null)` e não `.optional()`: corpo sem o campo tem que chegar como `null`
  // explícito, nunca `undefined` — "ausente" e "não é estoque" têm que ser a MESMA coisa
  // aqui, senão o leitor seguinte precisa aprender um 3º estado.
  }).nullable().default(null),
})

/**
 * ⭐ O BOLETO DE PAPEL (04/09) e o "SEM DATA — DEFINO DEPOIS" (13/09) — as duas respostas da porta do pagamento
 * que viajam aqui (a 3ª, cortesia, é o campo `cortesia`). OPCIONAL: nota COM boleto no XML não manda nada.
 * ⛔ 23/12 — o ramo `semDataDefinirDepois` faltava: a rota recusava com 400 a porta que a tela oferece.
 */
export const pagamentoDoConfirmarSchema = z.union([
  z.object({
    parcelas: z.array(z.object({
      dVenc: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Data da parcela inválida.'),
      valor: z.number().positive('Valor da parcela inválido.'),
    })).max(24),
  }),
  z.object({ semDataDefinirDepois: z.literal(true) }),
])

export const corpoDoConfirmarSchema = z.object({
  fornecedor: z.object({ cnpj: z.string(), nome: z.string(), uf: z.string().nullable().optional() }),
  /**
   * ⭐ 23/09 — a resposta do dono à pergunta do resíduo (409 `RESIDUO_AO_CRUZAR_O_ZERO`):
   * *"sim, esta entrada pode limpar o custo pendurado do item que estava negativo"*.
   * ⚠️ Nasce ausente de propósito — confirmar tem que ser um GESTO, nunca um default.
   */
  confirmouResiduo: z.boolean().optional(),
  /**
   * ⭐⭐⭐ CORTESIA/BONIFICAÇÃO (04/11/2026) — a mercadoria entra, a cobrança não nasce.
   * ⚠️ Nasce ausente de propósito: marcar cortesia é um GESTO do dono, nunca um default —
   * e o servidor recusa se o XML trouxer duplicata (ver `confirmar-conferencia.ts`).
   */
  cortesia: z.boolean().optional(),
  cortesiaMotivo: z.string().trim().max(200).optional(),
  pagamento: pagamentoDoConfirmarSchema.optional(),
  itens: z.array(itemDoConfirmarSchema).min(1),
  // PONTE 1 — bloco "BOLETOS DA NOTA": nada vai pro financeiro sem estes campos.
  enviarBoletos: z.boolean().optional(),
  /** nº das duplicatas marcadas (as sugestões só nascem no confirmar); vazio = todas */
  boletosSelecionados: z.array(z.string()).optional(),
  /** aceite pra cadastrar o fornecedor no financeiro com o dado do XML */
  cadastrarFornecedor: z.boolean().optional(),
  /** ⭐ R184 + R177 ⑥ — a categoria (e o meio) da conta a pagar desta nota, escolhidos no Escolhedor */
  classificacao: z.object({
    categoryId: z.string().min(1),
    fonteCategoria: z.enum(['REGRA', 'HISTORIA', 'ESCOLHA']),
    meio: z.enum(['boleto', 'pix', 'dinheiro', 'cartao']).nullable().optional(),
    fonteMeio: z.enum(['REGRA', 'HISTORIA', 'ESCOLHA']).nullable().optional(),
  }).nullable().optional(),
  /** ⭐ R157 ③ — "lembrar pra este fornecedor": grava a REGRA (categoria + meio) depois que a conta nasce */
  lembrarRegra: z.boolean().optional(),
})

export type CorpoDoConfirmar = z.input<typeof corpoDoConfirmarSchema>
export type ItemDoCorpo = z.input<typeof itemDoConfirmarSchema>
type Fonte = 'REGRA' | 'HISTORIA' | 'ESCOLHA'

/** o que a TELA tem na mão na hora do clique (o estado da conferência) */
export interface TelaDoConfirmar {
  fornecedor: { cnpj: string; nome: string; uf?: string | null }
  itens: ItemDoCorpo[]
  /** nº das duplicatas marcadas no bloco "boletos da nota" */
  boletos: string[]
  cadastrarFornecedor: boolean
  confirmouResiduo: boolean
  cortesia: boolean
  /** a porta "informar o vencimento": o que a pessoa digitou (texto, vírgula decimal) */
  parcelasPapel: { dVenc: string; valor: string }[]
  /** a porta "sem data (defino depois)" */
  semDataDefinirDepois: boolean
  geraConta: boolean
  categoria: { categoryId: string; fonte: Fonte } | null
  meio: { meio: 'boleto' | 'pix' | 'dinheiro' | 'cartao'; fonte: Fonte } | null
  lembrar: boolean
}

/** PURO — o corpo que a tela manda pro confirmar (a MESMA montagem de antes, só saiu da tela pra ter dono) */
export function montarCorpoDoConfirmar(t: TelaDoConfirmar): CorpoDoConfirmar {
  return {
    fornecedor: { cnpj: t.fornecedor.cnpj, nome: t.fornecedor.nome, uf: t.fornecedor.uf },
    itens: t.itens,
    enviarBoletos: t.boletos.length > 0,
    boletosSelecionados: t.boletos,
    cadastrarFornecedor: t.cadastrarFornecedor,
    ...(t.confirmouResiduo ? { confirmouResiduo: true } : {}),
    // ⭐ só vai quando marcado — e o servidor recusa se o XML tiver duplicata
    ...(t.cortesia ? { cortesia: true } : {}),
    // ⚠️ só manda se o dono preencheu: lista vazia é "a definir", não erro
    // ⛔ vírgula decimal COM milhar ("5.604,75"): `Number(v.replace(',', '.'))` dava NaN — lê pela régua da tela
    pagamento: t.parcelasPapel.length && t.parcelasPapel.every((p) => p.dVenc && lerNumero(p.valor) > 0)
      ? { parcelas: t.parcelasPapel.map((p) => ({ dVenc: p.dVenc, valor: Math.round(lerNumero(p.valor) * 100) / 100 })) }
      : t.semDataDefinirDepois
      ? { semDataDefinirDepois: true }
      : undefined,
    // ⭐ R184 + R177 ⑥ — a categoria (e o meio) da conta a pagar que esta nota gera
    ...(t.geraConta && t.categoria ? { classificacao: { categoryId: t.categoria.categoryId, fonteCategoria: t.categoria.fonte, meio: t.meio?.meio ?? null, fonteMeio: t.meio?.fonte ?? null }, lembrarRegra: t.lembrar } : {}),
  }
}
