// ⭐⭐ R170 ④ — A VALIDADE DO CARTÃO, NUM LUGAR SÓ (11/12/2026).
//
// "MM/AAAA" é o formato que mora em `Subscription.cartaoValidade`. Quem pergunta "vence mês que vem?" (o aviso do
// cron, o banner do cliente) ou "já venceu?" (a troca de cartão, o aviso, o banner) pergunta AQUI — antes eram duas
// réguas (a troca não olhava validade nenhuma e o aviso só conhecia "mês seguinte").
//
// ⚠️ Cartão vale ATÉ O FIM do mês impresso: 05/2026 ainda passa em 31/05/2026 e está vencido a partir de 01/06/2026.
// ⚠️ O relógio NUNCA é lido aqui: `agora` vem de quem chama (o cron injeta; a rota passa o instante do pedido).
// ⚠️ `null` = validade DESCONHECIDA (o checkout hospedado do Asaas não devolve a validade — ver o webhook): nunca vira
//    "em dia" nem "vencido" por palpite.
import { diaBR } from './regua'

export type EstadoDaValidade = 'VENCIDO' | 'VENCENDO' | 'EM_DIA' | 'DESCONHECIDA'

/** "MM/AAAA" a partir do que o formulário manda ("5"/"05" · "26"/"2026") */
export function validadeDoFormulario(mes: string, ano: string): string {
  return `${mes.padStart(2, '0')}/${ano.length === 2 ? `20${ano}` : ano}`
}

/** índice absoluto do mês (ano*12 + mês-1) de um "MM/AAAA"; null se não for esse formato */
function indiceDaValidade(v: string | null | undefined): number | null {
  const m = /^(\d{2})\/(\d{4})$/.exec(v ?? '')
  if (!m) return null
  const mes = Number(m[1])
  if (mes < 1 || mes > 12) return null
  return Number(m[2]) * 12 + (mes - 1)
}

function indiceDeHoje(agora: Date): number {
  const [a, m] = diaBR(agora).split('-').map(Number)
  return a * 12 + (m - 1)
}

/** "MM/AAAA" do mês seguinte a `agora` (no Brasil) */
export function mesSeguinte(agora: Date): string {
  const [a, m] = diaBR(agora).split('-').map(Number)
  const am = m === 12 ? [a + 1, 1] : [a, m + 1]
  return `${String(am[1]).padStart(2, '0')}/${am[0]}`
}

/** ⭐ A régua: vencido (mês < o de hoje) · vencendo (é o mês seguinte) · em dia · desconhecida */
export function estadoDaValidade(validade: string | null | undefined, agora: Date): EstadoDaValidade {
  const v = indiceDaValidade(validade)
  if (v === null) return 'DESCONHECIDA'
  const hoje = indiceDeHoje(agora)
  if (v < hoje) return 'VENCIDO'
  if (v === hoje + 1) return 'VENCENDO'
  return 'EM_DIA'
}

/** ⛔ o erro COM NOME da troca de cartão vencido (a tela mostra a frase; o código é o contrato) */
export const CODIGO_CARTAO_VENCIDO = 'CARTAO_VENCIDO'
export const fraseDoCartaoVencido = (validade: string) => `Cartão vencido em ${validade} — use um cartão dentro da validade.`
