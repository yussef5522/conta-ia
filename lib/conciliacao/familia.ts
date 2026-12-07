/**
 * ⭐⭐⭐ R123 — A FAMÍLIA (03/12/2026, lei `docs/conciliacao-referencia.html` v10, TELA 1F `#w1f`).
 *
 * **O caso:** a v9 aprende POR PAGADOR, e a academia tem 194 pagadores pagando A MESMA COISA — o
 * dono seguia respondendo aluno por aluno (I.F.B. 99,90, A. 99,90, E. 199,80…). A família é a
 * OPERAÇÃO do banco + a conta + a direção → a categoria: um gesto ensina todos.
 *
 * ⭐ O PREFIXO É DECLARADO, nunca adivinhado — medido nos extratos reais de prod (90 dias, profit e
 * caçula, 03/12 01h55): só o Sicredi escreve operação + documento + NOME no histórico
 *   · `RECEBIMENTO PIX-PIX_CRED` (161 linhas / 131 restos distintos na profit) e o truncado `…-PIX_CRE`;
 *   · `RECEBIMENTO PIX-CX` (9/8 na profit · 12/11 na caçula);
 *   · `PAGAMENTO PIX-PIX_DEB` (77/11 na caçula).
 * Banrisul: nenhuma operação com resto variável. Stone: só `JUROS DE …` (6), que não é pessoa.
 * Banco novo com cara de família = linha nova AQUI, com a medição — nunca um regex genérico.
 *
 * ⛔ A família NUNCA casa por valor; NUNCA confirma sozinha (o palpite é sempre MÉDIA e só entra no
 * LOTE revisável, R122); pagador = a própria empresa fica FORA (a trava de ouro da R120).
 * ⚠️ Módulo LEVE: a mesa (cliente) conta a família com ele.
 */
export const TIPO_FAMILIA = 'FAMILIA'
export const ETIQUETA_DA_FAMILIA = '⚙ FAMÍLIA'

export type SentidoDaFamilia = 'ENTRADA' | 'SAIDA'

export const PREFIXOS_DA_FAMILIA: ReadonlyArray<{ re: RegExp; prefixo: string; sentido: SentidoDaFamilia; banco: string }> = [
  { re: /^RECEBIMENTO PIX-PIX_CRED?(?![A-Z])/, prefixo: 'RECEBIMENTO PIX', sentido: 'ENTRADA', banco: 'Sicredi' },
  { re: /^RECEBIMENTO PIX-CX(?![A-Z])/, prefixo: 'RECEBIMENTO PIX-CX', sentido: 'ENTRADA', banco: 'Sicredi' },
  { re: /^PAGAMENTO PIX-PIX_DEB(?![A-Z])/, prefixo: 'PAGAMENTO PIX', sentido: 'SAIDA', banco: 'Sicredi' },
]

const normal = (s: string) => s.toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim()

/** ⭐ a linha tem cara de família? → o prefixo (a operação) e o resto (o pagador, sem números) */
export function familiaDaDescricao(descricao: string | null | undefined, sentido: SentidoDaFamilia): { prefixo: string; pagador: string } | null {
  const d = normal(descricao ?? '')
  for (const f of PREFIXOS_DA_FAMILIA) {
    const m = d.match(f.re)
    if (!m || f.sentido !== sentido) continue
    const pagador = d.slice(m[0].length).replace(/[0-9]+/g, ' ').replace(/[^A-Z ]+/g, ' ').replace(/\s+/g, ' ').trim()
    return { prefixo: f.prefixo, pagador }
  }
  return null
}

/** a chave da regra: conta + direção + operação (⛔ nada de valor, nada de nome) */
/**
 * ⭐⭐⭐ R131 ④ (v12, 07/12/2026) — A FAMÍLIA COM O PAGADOR EM CAMPO PRÓPRIO.
 * ⛔ O caso real (profit · Banrisul): 61 entradas "PIX RECEBIDO" feitas UMA A UMA em 3h43 (17h07–20h50
 * de 03/12) — o Banrisul manda a operação na descrição e o pagador no campo `counterpartyName`, e a
 * família (R123) só lia o pagador DENTRO do texto (o jeito do Sicredi). A Sicredi, no mesmo dia: 175 de
 * 180 em ~1 min, pela família.
 * ⭐ A chave é a MESMA (conta + direção + operação); muda só de ONDE vem o pagador. Lista DECLARADA,
 * medida — a descrição tem que ser a operação INTEIRA (nada de "começa com").
 */
export const OPERACOES_COM_PAGADOR_EM_CAMPO: ReadonlyArray<{ re: RegExp; prefixo: string; sentido: SentidoDaFamilia; banco: string }> = [
  { re: /^PIX RECEBIDO$/, prefixo: 'PIX RECEBIDO', sentido: 'ENTRADA', banco: 'Banrisul' },
]

/**
 * ⭐ A FAMÍLIA DA LINHA — a porta única: o pagador no texto (Sicredi) OU no campo próprio (Banrisul).
 * ⛔ Sem o campo preenchido, a operação de campo NÃO forma família (pagador ausente ≠ pagador vazio).
 */
export function familiaDaLinha(
  l: { descricao: string | null | undefined; pagador: string | null | undefined },
  sentido: SentidoDaFamilia,
): { prefixo: string; pagador: string } | null {
  const doTexto = familiaDaDescricao(l.descricao, sentido)
  if (doTexto) return doTexto
  const d = normal(l.descricao ?? '')
  const pagador = normal(l.pagador ?? '').replace(/^PIX RECEBIDO\s*[-–—:]\s*/, '').replace(/[^A-Z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim()
  if (!pagador) return null
  for (const f of OPERACOES_COM_PAGADOR_EM_CAMPO) {
    if (f.sentido === sentido && f.re.test(d)) return { prefixo: f.prefixo, pagador }
  }
  return null
}

export function padraoDaFamilia(bankAccountId: string, sentido: SentidoDaFamilia, prefixo: string): string {
  return `${bankAccountId}|${sentido === 'ENTRADA' ? 'E' : 'S'}|${prefixo}`
}

export function lerPadraoDaFamilia(padrao: string): { bankAccountId: string; sentido: SentidoDaFamilia; prefixo: string } | null {
  const [bankAccountId, d, ...p] = padrao.split('|')
  if (!bankAccountId || (d !== 'E' && d !== 'S') || !p.length) return null
  return { bankAccountId, sentido: d === 'E' ? 'ENTRADA' : 'SAIDA', prefixo: p.join('|') }
}

/** o nome da família na tela: "a família · RECEBIMENTO PIX · entrada · sicredi" */
export function nomeDaFamilia(prefixo: string, sentido: SentidoDaFamilia, conta: string | null): string {
  return `a família · ${prefixo} · ${sentido === 'ENTRADA' ? 'entrada' : 'saída'}${conta ? ` · ${conta.toLowerCase()}` : ''}`
}

/**
 * ⭐ a contagem REAL na cara da oferta ("357 na caixa · 194 pagadores"): as linhas da caixa da MESMA
 * conta + direção + operação. ⛔ A linha da própria empresa não conta (ela é transferência, R120).
 */
export function contagemDaFamilia(
  linhas: ReadonlyArray<{ conta: string | null; sentido: SentidoDaFamilia; descricao: string; pagador?: string | null; propriaEmpresa?: boolean }>,
  alvo: { conta: string | null; sentido: SentidoDaFamilia; prefixo: string },
): { naCaixa: number; pagadores: number } {
  const pagadores = new Set<string>()
  let naCaixa = 0
  for (const l of linhas) {
    if (l.propriaEmpresa || l.conta !== alvo.conta || l.sentido !== alvo.sentido) continue
    const f = familiaDaLinha({ descricao: l.descricao, pagador: l.pagador }, l.sentido)
    if (!f || f.prefixo !== alvo.prefixo) continue
    naCaixa++
    pagadores.add(f.pagador)
  }
  return { naCaixa, pagadores: pagadores.size }
}
