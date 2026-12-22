// ⭐⭐⭐ A RÉGUA DA DIFERENÇA TEM UM DONO SÓ (12/09/2026) — ordem do dono.
//
// **O caso que abriu a frente:** OESA, linha **1.695,27** × NF 3866696 de **1.641,12**, os
// **54,15** de multa+juros de atraso (3,3% da linha — dentro do gesto explícito de ontem).
// A tela acendeu o Conciliar e o servidor respondeu:
//
// > *"Soma 1 candidate(s) (R$ 1641.12) não bate com OFX (R$ 1695.27). Diferença: R$ 54.15.
// > Tolerância máxima: R$ 0.02."*
//
// ⛔⛔ **AS RÉGUAS QUE EXISTIAM, e onde cada uma morava:**
//
// | onde | valor | papel |
// |---|---|---|
// | `escolher-na-mao.ts` `TOLERANCIA` | 0,02 | "fecha ao centavo" (card + baixa parcial) |
// | `escolher-na-mao.ts` `TETO_DA_DIFERENCA` | 25 | o que o sistema OFERECE nomeado |
// | `escolher-na-mao.ts` gesto manual | 10% da linha | o que o DONO confirma (ontem) |
// | **`/find-and-match/reconcile` `SUM_TOLERANCE`** | **0,02** | **a régua do SERVIDOR** |
// | `reconcile.ts` `AMOUNT_EQ_TOLERANCE` | 0,01 | bate o `diferencaAceita` ao centavo |
//
// **⚠️⚠️ MAS A CAUSA NÃO ERA A RÉGUA DE 0,02 — era mais simples e pior:** o card **coletava
// o nome da diferença e NUNCA o enviava**. O POST mandava só `candidateIds`, então o
// servidor não tinha como saber que havia uma diferença confirmada. Ele recusava com razão,
// e a tela prometia sem ter como cumprir. ⭐ *A régua de 0,02 é legítima pro que ela mede —
// "a soma fecha?" —; o que faltava era a segunda pergunta: "e se não fecha, o dono nomeou?"*
//
// ⭐ Aqui a régua vira UMA função que o card, o Find & Match, o lote e o SERVIDOR chamam.
// O servidor aceita exatamente o que a tela oferece: **nunca menos, nunca mais.**

const round2 = (n: number) => Math.round((n + 1e-9) * 100) / 100

/** dois centavos — arredondamento bancário, a mesma do `escolher-na-mao` e do servidor */
export const FECHA_AO_CENTAVO = 0.02
/** até aqui o SISTEMA oferece o acerto nomeado sozinho */
export const TETO_QUE_O_SISTEMA_OFERECE = 25
/** ⛔ o teto de segurança do gesto manual — *"ninguém confirma 500 de juros em nota de 600"* */
export const PERCENTUAL_DO_GESTO_MANUAL = 0.10
/**
 * ⭐⭐ B2 (sprint "conserto único", 22/12/2026 — decisão 3 do dono) — A FAIXA NOVA: acima do teto do gesto e até 50% do
 * valor DA CONTA, a diferença PERGUNTA também (mesmas pills, mesma gravação; a auditoria marca "acima do teto").
 * Caso: I., saída 475,38 × conta 417,00 (venceu 15/12, paga 19/12) — 58,38 = 14,0% da conta, acima do teto de 47,54;
 * a mesa não tinha porta ("ou baixa parcial" — que não existe desde 07/12). Acima de 50% da conta: recusa, com as portas.
 */
export const TETO_DA_FAIXA_NOVA = 0.5

export type DegrauDaDiferenca =
  /** dentro do arredondamento: fecha direto, sem pergunta nenhuma */
  | 'FECHA'
  /** o sistema oferece o acerto nomeado (≤ R$ 25) */
  | 'OFERECE'
  /** acima do automático e dentro de 10% da linha: o DONO confirma, com o valor à vista */
  | 'PERGUNTA'
  /** ⭐ B2 — acima do teto (10% da linha) e até 50% da CONTA: pergunta também, a auditoria marca "acima do teto" */
  | 'ACIMA_DO_TETO'
  /** acima de 50% da conta: não fecha aqui — trocar conta ou casar com mais contas */
  | 'RECUSA'

export interface VeredictoDaDiferenca {
  degrau: DegrauDaDiferenca
  diferenca: number
  /** até onde o gesto manual alcança NESTA linha */
  tetoDoGesto: number
  /** o Conciliar pode acender? (já considerando se o dono nomeou) */
  podeFechar: boolean
  /** a frase que a tela mostra e que vai GRAVADA no rastro quando ele confirma */
  frase: string
  /** ⭐ B2 — a diferença em % do valor da conta (1 casa), null quando a conta é zero */
  pctDaConta: number | null
}

const brl = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
/** ⭐ B2 — "+58,38" / "−37,00": a diferença com sinal, número puro (a lei da mesa) */
export const difComSinal = (dif: number) => `${dif > 0 ? '+' : '−'}${Math.abs(dif).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
/** ⭐ B2 — "diferença +58,38 · 14,0% da conta": o que a tela mostra acima do teto (número, sem frase) */
export const fraseEmNumero = (dif: number, pct: number | null) =>
  `diferença ${difComSinal(dif)}${pct === null ? '' : ` · ${pct.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}% da conta`}`

/**
 * ⭐⭐⭐ OS MOTIVOS QUE A DIFERENÇA PODE TER (24/09/2026) — decisão do dono.
 *
 * **O caso:** o palpite do BORTOLAZZO mostrava *"diferença de R$ 2,00 — dá pra fechar como
 * juros/tarifa"* e **não tinha como responder**: o ✓ Confirmar não perguntava nada, e o
 * servidor (corretamente) recusa sem a diferença nomeada. ***Exigência sem controle que
 * abre é beco*** — a régua de 23/09, agora no palpite.
 *
 * ⚠️ **LISTA FECHADA de propósito.** O motivo vai pro RASTRO da conta e é o que o contador
 * vai ler em três meses; texto livre ali vira 200 grafias da mesma coisa (a lição das duas
 * grafias do `OP.CREDITO`). `OUTRO` existe porque a vida real não cabe numa lista — e é o
 * único que pede a palavra do dono.
 */
export const MOTIVOS_DA_DIFERENCA = [
  { chave: 'JUROS', rotulo: 'juros de atraso' },
  { chave: 'MULTA', rotulo: 'multa' },
  { chave: 'TARIFA', rotulo: 'tarifa do boleto' },
  { chave: 'DESCONTO', rotulo: 'desconto concedido' },
  { chave: 'OUTRO', rotulo: 'outro' },
] as const

export type MotivoDaDiferenca = (typeof MOTIVOS_DA_DIFERENCA)[number]['chave']

/**
 * ⭐⭐ R176 ⑦ (lei `docs/mesa-emenda-referencia-v4.html`, pente do dono 01:23) — NA DIFERENÇA NÃO SE ESCOLHE
 * CATEGORIA, SE ESCOLHE O MOTIVO: 4 pills de 1 clique, cada uma com a CASA FIXA automática ao lado (o motor R171 já
 * lança sozinho — `destinoDaDiferenca` + `categoriaDaCasa`), e o "outro…" é o ÚNICO que abre o Escolhedor das 55.
 */
export const PILLS_DO_MOTIVO = [
  { chave: 'DESCONTO', rotulo: 'desconto' },
  { chave: 'JUROS', rotulo: 'juros de atraso' },
  { chave: 'MULTA', rotulo: 'multa de atraso' },
  { chave: 'TARIFA', rotulo: 'tarifa' },
  { chave: 'OUTRO', rotulo: 'outro…' },
] as const satisfies ReadonlyArray<{ chave: MotivoDaDiferenca; rotulo: string }>

/**
 * ⭐ O TEXTO QUE VAI PRO RASTRO — um dono só, pros 4 chamadores.
 *
 * ⛔ Antes era cravado (*"= juros/tarifa de boleto"*) em `reconcile.ts`, o que fazia toda
 * diferença virar "juros" no histórico — inclusive um DESCONTO, que é o oposto. Número no
 * rastro com o nome errado é pior que número sem nome.
 */
export function textoDoMotivo(motivo: MotivoDaDiferenca | null | undefined, livre?: string | null): string {
  if (motivo === 'OUTRO') {
    const t = (livre ?? '').trim()
    return t ? t : 'motivo informado pelo dono'
  }
  const achado = MOTIVOS_DA_DIFERENCA.find((m) => m.chave === motivo)
  // ⚠️ sem motivo declarado, o texto NÃO inventa um: ele diz o que dá pra afirmar.
  return achado ? achado.rotulo : 'juros/tarifa de boleto'
}

/** ⭐ até onde o dono pode confirmar uma diferença nomeada nesta linha */
export function tetoDoGestoManual(valorDaLinha: number): number {
  return round2(Math.abs(valorDaLinha) * PERCENTUAL_DO_GESTO_MANUAL)
}

/**
 * ⭐⭐ O VEREDICTO, puro — a MESMA função pros quatro chamadores.
 *
 * @param valorDaLinha o valor da linha do extrato
 * @param diferenca    linha − (o que foi marcado). Positiva = falta; negativa = passou.
 * @param nomeada      o dono deu nome à diferença (juros/multa/tarifa/desconto)?
 *
 * ⚠️ O `podeFechar` considera o nome; o `degrau` NÃO — ele descreve o TAMANHO da diferença,
 * e é o mesmo antes e depois de o dono marcar a caixinha. Misturar os dois faria a tela
 * mudar de degrau ao clicar, e o servidor avaliaria um degrau diferente do que a tela mostrou.
 */
export function avaliarDiferenca(
  valorDaLinha: number, diferenca: number, nomeada = false,
): VeredictoDaDiferenca {
  const dif = round2(diferenca)
  const abs = Math.abs(dif)
  const tetoDoGesto = tetoDoGestoManual(valorDaLinha)
  // o valor da conta (ou a soma marcada) = linha − diferença, nos dois chamadores (o quadro e a porta do servidor)
  const conta = round2(Math.abs(valorDaLinha - dif))
  const pctDaConta = conta > 0 ? Math.round((abs / conta) * 1000) / 10 : null
  if (abs <= FECHA_AO_CENTAVO) {
    return { degrau: 'FECHA', diferenca: dif, tetoDoGesto, podeFechar: true, frase: '✓ Diferença R$ 0,00', pctDaConta }
  }
  if (abs <= TETO_QUE_O_SISTEMA_OFERECE) {
    return {
      degrau: 'OFERECE', diferenca: dif, tetoDoGesto, podeFechar: nomeada, pctDaConta,
      frase: `diferença de ${brl(abs)} — dá pra fechar como juros/tarifa`,
    }
  }
  if (abs <= tetoDoGesto) {
    return {
      degrau: 'PERGUNTA', diferenca: dif, tetoDoGesto, podeFechar: nomeada, pctDaConta,
      // ⭐ a frase do dono, com o número dele dentro — é ela que vai pro rastro
      frase: `a diferença de ${brl(abs)} é juros/multa de atraso — confirmar`,
    }
  }
  // ⭐ B2 — a faixa nova: acima do teto e até 50% da conta → pergunta (o dono nomeia; o número na cara, sem frase)
  if (conta > 0 && abs <= round2(conta * TETO_DA_FAIXA_NOVA)) {
    return { degrau: 'ACIMA_DO_TETO', diferenca: dif, tetoDoGesto, podeFechar: nomeada, pctDaConta, frase: fraseEmNumero(dif, pctDaConta) }
  }
  // ⭐ B3/B4 — acima de 50% da conta: recusa, em número ("baixa parcial" não existe desde 07/12 e saiu da tela)
  return { degrau: 'RECUSA', diferenca: dif, tetoDoGesto, podeFechar: false, pctDaConta, frase: fraseEmNumero(dif, pctDaConta) }
}

/**
 * ⛔ `servidorAceitaADiferenca` MORREU (R171 ①, 11/12/2026): vivia aqui SEM chamador nenhum, enquanto o
 * reconcile 1:1 recusava a partir de R$ 0,01 com régua própria — a "menção, não uso". O veredicto do
 * servidor agora é `portaDaDiferenca` (`diferenca-financeira.ts`), chamado pelo 1:1 E pelo N:1.
 */
