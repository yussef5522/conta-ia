/**
 * ⭐ O CONTRATO DO GESTO DA CAIXA — saiu da rota (29/11) pra a MESA, o LOTE e a prova de
 * equivalência (R87) validarem o corpo pelo MESMO schema que a rota usa. ⛔ Rota do Next não
 * pode exportar nada além dos métodos, então ele mora aqui.
 */
import { z } from 'zod'
import { ACOES_ACEITAS } from './caixa-de-entrada'

export const schemaDoResolver = z.object({
  empresaId: z.string().min(1),
  txId: z.string().min(1),
  /**
   * ⛔⛔ **DERIVADO, nunca digitado.** A lista à mão deixou DOIS gestos de 25/09 nascerem
   * quebrados em prod (`AVULSA_CONFIRMADA` e `APORTE_INVESTIMENTO` → 400 *"Gesto
   * inválido"*), porque quem os acrescentou na lib não sabia que havia uma segunda lista
   * aqui. Agora gesto novo fora do schema é impossível.
   */
  // ⭐ os chips do balcão + os gestos de VOLTA (oferecidos no arquivo). Derivado da lib,
  // nunca digitado — a lição de 25/09, quando dois gestos novos deram "Gesto inválido" por
  // dias porque o enum repetia a lista à mão.
  acao: z.enum(ACOES_ACEITAS),
  cardId: z.string().optional(),
  invoiceMonth: z.string().nullable().optional(),
  loanId: z.string().optional(),
  installmentNumber: z.number().int().optional(),
  categoryId: z.string().optional(),
  /** ⭐ R65 (25/11) — o dono confirmou o palpite "juros de cheque especial": vira regra da conta */
  aprenderCheque: z.boolean().optional(),
  /** ⭐⭐ R125 ① — a dupla confirmação da venda em linha de sweep do CDB (sem ela o resolver recusa) */
  vendaEmSweep: z.literal(true).optional(),
  estornoDeTxId: z.string().optional(),
  parTxId: z.string().optional(),
  /** ⭐ o(s) alvo(s) do CASAR quando o palpite já os traz POR ID (20/09) */
  contaIds: z.array(z.string().min(1)).max(50).optional(),
  diferencaAceita: z.number().optional(),
  /**
   * ⭐ 24/09 — o MOTIVO da diferença, escolhido na tela. Vai pro rastro da conta.
   * ⚠️ Lista fechada (o rastro é o que o contador lê); `OUTRO` traz o texto do dono.
   */
  motivoDaDiferenca: z.enum(['JUROS', 'MULTA', 'TARIFA', 'DESCONTO', 'OUTRO']).optional(),
  motivoLivre: z.string().trim().max(80).optional(),
  /** ⭐ R171 ③ — OUTRO vira lançamento: a categoria que o dono escolheu pra diferença */
  categoriaDoOutro: z.string().min(1).optional(),
  /**
   * ⭐ 25/09 — os dias de atraso/adiantamento que o dono CONFIRMOU no card (a LAMANA).
   *
   * ⚠️ **Tem que estar aqui.** O zod recorta o corpo, então campo que a tela manda e o
   * schema não declara **some em silêncio** — foi assim que o `empresaId` do lote produziu
   * um *"Gesto inválido"* em 23/09, com a tela prometendo o que o servidor nunca recebeu.
   */
  distanciaAceita: z.number().int().nonnegative().optional(),
  /** ⭐ 25/09 — o contrato de investimento que a linha aporta, e a competência */
  contractId: z.string().optional(),
  competencia: z.string().regex(/^\d{4}-\d{2}$/).optional(),
})
