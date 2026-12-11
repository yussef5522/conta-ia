/**
 * ⭐ R159① — o meio que vem do ARQUIVO da importação (lei `docs/cap-referencia-v1-7.html`).
 *
 * Regra DETERMINÍSTICA sobre campo DECLARADO: a coluna se acha pelo NOME do cabeçalho ("forma de pagamento",
 * "meio de pagamento", "meio"…) e a célula vira meio só quando o texto É um dos 4 (sinônimos fechados). Texto
 * que não bate → null: a revisão PERGUNTA por linha. Nunca palpite por descrição/valor.
 */
import type { Meio } from './meio'

const sem = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()

const CABECALHOS = ['forma de pagamento', 'forma pagamento', 'forma de pgto', 'forma pgto', 'meio de pagamento', 'meio pagamento', 'meio', 'como pagar', 'pagar via']

/** o índice da coluna do meio, ou null quando o arquivo não tem */
export function colunaDoMeio(headers: readonly (string | null | undefined)[]): number | null {
  const i = headers.findIndex((h) => h != null && CABECALHOS.includes(sem(String(h))))
  return i < 0 ? null : i
}

const SINONIMOS: Array<[Meio, RegExp]> = [
  ['boleto', /^(boleto|boleto bancario|bol|titulo)$/],
  ['pix', /^(pix|transferencia pix)$/],
  ['dinheiro', /^(dinheiro|especie|em especie|caixa|cash)$/],
  ['cartao', /^(cartao|cartao de credito|cartao credito|credito|cartao de debito|cartao debito|debito)$/],
]

/** o texto da célula → um dos 4, ou null (a revisão pergunta) */
export function meioDoTexto(t: unknown): Meio | null {
  if (typeof t !== 'string' || !t.trim()) return null
  const s = sem(t)
  for (const [m, re] of SINONIMOS) if (re.test(s)) return m
  return null
}
