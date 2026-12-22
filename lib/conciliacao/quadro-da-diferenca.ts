/**
 * ⭐⭐⭐ R88 — O QUADRO DA DIFERENÇA É UM SÓ (30/11/2026, lei `docs/contas-referencia.html` P13).
 *
 * ⛔ O defeito: o palpite da mesa abria o quadro (quanto + por quê + atraso), e a BUSCA MANUAL
 * zerava os dois campos (`linha-da-mesa.tsx:158`) e travava o OK ao centavo (`:162-163`) — o
 * 110 × 135 do dono não tinha caminho, embora o servidor aceitasse.
 * ⭐ Agora os DOIS caminhos chamam ESTA função: mesmos campos, mesmo veredicto, mesmo corpo.
 * O sinal confere aqui também (a mesa recusa e diz porquê antes do servidor recusar).
 */
import { avaliarDiferenca, type MotivoDaDiferenca, type VeredictoDaDiferenca } from './regua-da-diferenca'
import { avaliarDistanciaDeDatas, type VeredictoDaData } from './regua-da-data'
import { sinalConfere, porqueDoSinal, destinoDaDiferenca } from './diferenca-financeira'

export const CAMPOS_DO_QUADRO = ['diferença (quanto e por quê)', 'atraso declarado', 'motivo com sinal conferido'] as const

export interface EntradaDoQuadro {
  caminho: 'palpite' | 'busca-manual'
  /** o valor da linha do banco (positivo) */
  valorDaLinha: number
  /** o valor da conta escolhida (positivo) */
  valorDaConta: number
  dataDaLinha: string | Date
  vencimentoDaConta: string | Date | null
  motivo: MotivoDaDiferenca | null
  livre?: string
  /** ⭐ R171 ③ — OUTRO vira lançamento: a categoria escolhida pro filho */
  categoriaDoOutro?: string | null
  atrasoOk: boolean
}

export interface Quadro {
  caminho: EntradaDoQuadro['caminho']
  campos: readonly string[]
  /** banco − conta (+ = pagou a mais) */
  diferenca: number
  vd: VeredictoDaDiferenca
  vdata: VeredictoDaData | null
  perguntaDiferenca: boolean
  perguntaAtraso: boolean
  sinalOk: boolean
  porqueDoSinal: string | null
  /** o que vira no DRE (despesa financeira só juros/multa a mais) */
  destino: ReturnType<typeof destinoDaDiferenca> | null
  /** dá pra confirmar? */
  respondido: boolean
  /** o que vai no corpo do gesto (EscolhasDoGesto) */
  escolhas: { diferenca: { valor: number; motivo: MotivoDaDiferenca; livre?: string; categoriaDoOutro?: string | null } | null; distanciaAceita: number | null }
  /**
   * ⭐⭐ R171 ② — a PORTA AO CENTAVO: até ±0,02 (≠ 0) não há pergunta, mas o botão DIZ o que vai nascer
   * ("✓ é juros/multa · lançar R$ 0,02 e conciliar"). null quando não há o que lançar.
   */
  aoCentavo: { frase: string; destino: ReturnType<typeof destinoDaDiferenca> } | null
}

const r2 = (n: number) => Math.round(n * 100) / 100
const d = (x: string | Date) => (x instanceof Date ? x : new Date(x))

export function quadroDaDiferenca(e: EntradaDoQuadro): Quadro {
  const diferenca = r2(e.valorDaLinha - e.valorDaConta)
  const vd = avaliarDiferenca(e.valorDaLinha, diferenca, e.motivo !== null)
  // ⭐ B2 (22/12) — a faixa nova pergunta igual: mesmas pills, mesma gravação
  const perguntaDiferenca = vd.degrau === 'OFERECE' || vd.degrau === 'PERGUNTA' || vd.degrau === 'ACIMA_DO_TETO'
  const vdata = e.vencimentoDaConta ? avaliarDistanciaDeDatas(d(e.dataDaLinha), d(e.vencimentoDaConta), e.atrasoOk ? undefined : null) : null
  const perguntaAtraso = !!vdata && vdata.degrau === 'PERGUNTA'
  const sinalOk = !perguntaDiferenca || !e.motivo || sinalConfere(e.motivo, diferenca)
  const livreOk = e.motivo !== 'OUTRO' || ((e.livre ?? '').trim().length > 1 && !!e.categoriaDoOutro)
  const difRespondida = vd.degrau === 'FECHA' || (perguntaDiferenca && !!e.motivo && sinalOk && livreOk)
  const dataRespondida = !vdata || (vdata.degrau !== 'PERGUNTA' && vdata.degrau !== 'RECUSA') || (perguntaAtraso && e.atrasoOk)
  return {
    caminho: e.caminho,
    campos: CAMPOS_DO_QUADRO,
    diferenca, vd, vdata, perguntaDiferenca, perguntaAtraso, sinalOk,
    porqueDoSinal: !sinalOk && e.motivo ? porqueDoSinal(e.motivo, diferenca) : null,
    destino: perguntaDiferenca && e.motivo ? destinoDaDiferenca(e.motivo, diferenca) : null,
    respondido: difRespondida && dataRespondida,
    aoCentavo: vd.degrau === 'FECHA' && diferenca !== 0 ? fraseAoCentavo(diferenca) : null,
    escolhas: {
      diferenca: perguntaDiferenca && e.motivo ? { valor: diferenca, motivo: e.motivo, ...(e.motivo === 'OUTRO' ? { livre: e.livre, categoriaDoOutro: e.categoriaDoOutro ?? null } : {}) } : null,
      distanciaAceita: perguntaAtraso && e.atrasoOk ? vdata!.dias : null,
    },
  }
}

/** ⭐ R171 ② — a frase do botão ao centavo (a lei: "✓ é juros/multa · lançar R$ 0,02 e conciliar") */
export function fraseAoCentavo(diferenca: number) {
  const destino = destinoDaDiferenca(null, diferenca)
  const v = destino.valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
  return { frase: `✓ é ${diferenca > 0 ? 'juros/multa' : 'desconto'} · lançar ${v} e conciliar`, destino }
}

