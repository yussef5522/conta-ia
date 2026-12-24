// ⭐⭐⭐ FLUXO ABRE NO MÊS; ESTOQUE MOSTRA O ESTADO DE AGORA (14/09/2026) — régua da casa.
//
// **O dono:** *"número de FLUXO (aconteceu no tempo) abre no mês; número de ESTOQUE
// (saldo, dívida aberta, posição) mostra o estado ATUAL sempre. Saldo de conta e Posição
// de estoque NÃO ganham filtro de mês — são fotos de agora."*
//
// ⛔⛔ **E A RAZÃO DOS DOIS TEMPOS É NÃO ESCONDER DÍVIDA:** *"VENCIDAS mostra TODAS as
// vencidas em aberto SEMPRE — esconder vencida de agosto seria mentir que não devo."* Um
// filtro de mês sobre dívida aberta faria o sistema afirmar, na virada do mês, que uma
// conta parou de existir.
//
// ⚠️ O MÊS É O DO BRASIL, pelo mesmo motivo do `inicioDoDiaBrasil`: o servidor roda em
// UTC, e no dia 1º às 00h30 de São Paulo o `new Date()` ainda diz o mês anterior.

/** ⚠️ o mês corrente NO FUSO DE QUEM OLHA — `2026-09`, nunca o do servidor */
export function mesCorrente(now: Date = new Date()): string {
  const br = new Date(now.getTime() - 3 * 60 * 60 * 1000) // UTC−3
  return `${br.getUTCFullYear()}-${String(br.getUTCMonth() + 1).padStart(2, '0')}`
}

/**
 * ⭐ O DIA do Brasil como `YYYY-MM-DD` — irmão do `mesCorrente`, e pelo MESMO motivo: o
 * servidor roda em UTC, e às 21h de São Paulo o `new Date().toISOString()` já diz amanhã.
 *
 * ⚠️ Mudou de casa em 10/10 (`lib/margem/janela.ts` → aqui) quando a tela de Vendas precisou
 * da mesma pergunta: *"que dia é hoje pra quem olha?"* é do PROJETO, não da margem — e a 2ª
 * cópia nasceria no primeiro módulo que precisasse dela sem saber que ela já existia (foi o
 * que aconteceu com o `pctBR`). `lib/margem/janela.ts` REEXPORTA, então os chamadores de lá
 * seguem funcionando sem saber que ela mudou de lugar.
 */
export function hojeBrasil(agora: Date = new Date()): string {
  return new Date(agora.getTime() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10)
}

export interface JanelaDoMes {
  /** `YYYY-MM` */
  mes: string
  /** meia-noite do dia 1º, em UTC */
  de: Date
  /** o instante seguinte ao último dia — comparar com `lt`, nunca `lte` */
  ate: Date
}

/**
 * ⭐ A janela de um mês. ⚠️ O fim é EXCLUSIVO (`< ate`): usar o último dia às 23:59:59
 * perde o que cair no último segundo, e é o tipo de borda que ninguém vê até acontecer.
 */
export function janelaDoMes(mes: string): JanelaDoMes {
  const [a, m] = mes.split('-').map(Number)
  return {
    mes,
    de: new Date(Date.UTC(a, m - 1, 1)),
    ate: new Date(Date.UTC(m === 12 ? a + 1 : a, m === 12 ? 0 : m, 1)),
  }
}

/**
 * ⭐ A1 (Recebimentos v4 · parte 2, 24/12/2026) — a janela do mês NO DIA DO BRASIL (00:00 BRT do dia 1º ao 00:00 BRT
 * do dia 1º seguinte). Pra INSTANTE (conferência, nota baixada): às 21:30 de 31/12 em São Paulo já é 01/01 em UTC, e a
 * `janelaDoMes` (meia-noite UTC) jogava a recebida no mês seguinte. ⚠️ A `janelaDoMes` fica como está: 11 telas a usam
 * (vendas, transações, empréstimos, custos fixos, mesa de operações, contas a pagar) — mudar a régua delas não é deste bloco.
 * Fim EXCLUSIVO (`< ate`), como a irmã.
 */
export function janelaDoMesBrasil(mes: string): JanelaDoMes {
  const [a, m] = mes.split('-').map(Number)
  return {
    mes,
    de: new Date(Date.UTC(a, m - 1, 1, 3)),
    ate: new Date(Date.UTC(m === 12 ? a + 1 : a, m === 12 ? 0 : m, 1, 3)),
  }
}

/** ⭐ anda no calendário — é o ‹ › do cabeçalho */
export function mesVizinho(mes: string, passo: -1 | 1): string {
  const [a, m] = mes.split('-').map(Number)
  const d = new Date(Date.UTC(a, m - 1 + passo, 1))
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
}

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']

/**
 * ⭐ o rótulo do cabeçalho: *"setembro"* no ano corrente, *"setembro de 2025"* fora dele.
 *
 * ⚠️ Repetir o ano todo mês é ruído; **omiti-lo num mês de OUTRO ano é mentira** — o dono
 * navegando pra trás precisa saber onde está.
 */
export function rotuloDoMes(mes: string, now: Date = new Date()): string {
  const [a, m] = mes.split('-').map(Number)
  const nome = MESES[m - 1] ?? mes
  return mes.slice(0, 4) === mesCorrente(now).slice(0, 4) ? nome : `${nome} de ${a}`
}
