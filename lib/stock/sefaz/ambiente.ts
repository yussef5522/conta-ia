// ⭐⭐⭐ R181 — SEFAZ SEM SOLUÇO (lei docs/recebimentos-referencia-v3.html · decisão do dono 13/12)
//
// ① SÓ PRODUÇÃO FALA COM A SEFAZ: dev, staging, CI e o Mac NUNCA consultam com o certificado real.
//    A trava mora na ÚNICA porta de rede (`postSefazSoap`) — distribuição, evento e consulta por chave
//    passam todos por ela, então não existe caminho que esqueça. Produção = o host `contaia-prod`.
// ② A RÉGUA DO 656: depois de "sem documentos" (137) ou de alcançar o fim (ultNSU = maxNSU), a próxima
//    consulta só ≥ 61 min depois — e depois de um 656, ≥ 61 min também. Com o cron de hora em hora, a
//    rodada seguinte PULA de propósito (nunca bate no limite exato de 1h, que era o soluço: o bloqueio
//    vencia em :00:05 e o cron rodava em :00:04).
// ③ O CURSOR NUNCA PULA DOCUMENTO CALADO — emenda de 22/12 (sprint "o robô que não para calado"): o cursor
//    não para mais na lacuna (re-pedir NSU antigo pelo distNSU é 656 de SEQUÊNCIA, NT 2014.002 §3.11.4.1 ②);
//    o NSU não tratado vira PULADO "a buscar" (stock_sefaz_nsu_pulado) e volta pela consulta pontual (consNSU).
//    A lacuna continua no log (LACUNA) e no card de saúde.
import { hostname } from 'node:os'
import { reguaDoNome } from '@/lib/nomes/regua-do-nome'

export const HOST_DE_PRODUCAO = 'contaia-prod'
/** depois de um 656 (e do 656 da consulta pontual): ≥ 61 min — a NT bloqueia o CNPJ por 1 h; a folga de 1 min evita o soluço */
export const ESPERA_DEPOIS_DE_VAZIO_MS = 61 * 60_000
/**
 * ⭐ TESTE AUTORIZADO pelo dono (sprint "recebimentos v4 · 1 de 6", 23/12/2026) — depois de uma resposta BOA do distNSU
 * (137, ou 138 que alcançou o fim) a próxima consulta espera 91 min, não 61 (com a linha de 5 min do cron: ~95 min reais
 * em vez de ~65). Por quê: em 24 h quase todo 656 veio 65 min depois de uma resposta nossa que deu certo, e a seguinte
 * passou — pode ser a nossa espera curta, não (só) o outro consumidor. Depois de um 656 segue 61 (~65).
 * ⚠️ PRA VOLTAR: trocar 91 por 61 (uma linha). Se o resultado de 24 h piorar, volta.
 * Alarmes conferidos: S1 (> 6 h sem resposta útil) · S3 (pulado > 6 h) · S6 (3 lotes com 656) não dependem desta espera
 * além do 1º intervalo depois de uma resposta boa (~95 min ≪ 6 h).
 */
export const ESPERA_DEPOIS_DE_RESPOSTA_BOA_MS = 91 * 60_000

export class SefazForaDeProducaoError extends Error {
  constructor(host: string) {
    super(`A SEFAZ só é consultada em produção (${HOST_DE_PRODUCAO}); este host é "${host}". Nada foi enviado.`)
    this.name = 'SefazForaDeProducaoError'
  }
}

/** ① — lança se este processo não é o de produção. `host` injetável (teste). */
export function exigirProducaoParaSefaz(host: string = hostname()): void {
  if (host !== HOST_DE_PRODUCAO) throw new SefazForaDeProducaoError(host)
}

/** ② — até quando não consultar de novo, dado o que a SEFAZ acabou de responder. null = pode seguir. */
export function proximaConsultaPermitida(r: { cStat: string; ultNSU: string; maxNSU: string }, agora: Date): Date | null {
  const fim = Number(r.ultNSU || '0') >= Number(r.maxNSU || '0')
  if (r.cStat === '656') return new Date(agora.getTime() + ESPERA_DEPOIS_DE_VAZIO_MS)
  if (r.cStat === '137' || (r.cStat === '138' && fim)) return new Date(agora.getTime() + ESPERA_DEPOIS_DE_RESPOSTA_BOA_MS)
  return null
}

/**
 * ⭐⭐ A3 (22/12/2026 — substitui a R181 ③ "o cursor para na lacuna"): numa página 138 o cursor SEGUE até o ultNSU
 * da resposta; os NSUs do intervalo que NÃO foram tratados (tipo desconhecido, sem chave, ou buraco na sequência)
 * voltam pela consulta PONTUAL (consNSU — NT 2014.002 §3.11.3). ⛔ Re-pedir NSU antigo pelo distNSU é o 656 de
 * SEQUÊNCIA da §3.11.4.1 ② — foi assim que a R181 ③ arriscava a fila eterna.
 * Devolve os faltantes (números) e até onde o cursor vai. O cursor NUNCA anda pra trás.
 */
export function faltantesDaPagina(ultNSUAnterior: string, nsusTratados: readonly string[], ultNSUDaResposta: string): { ate: number; faltantes: number[] } {
  const recebidos = new Set(nsusTratados.map((n) => Number(n)))
  const cur = Number(ultNSUAnterior || '0')
  const alvo = Number(ultNSUDaResposta || '0')
  if (!Number.isSafeInteger(alvo) || alvo <= cur) return { ate: cur, faltantes: [] }
  // ⚠️ PRIMEIRA CARGA (cursor 0): a SEFAZ começa no documento mais antigo que ainda guarda (os anteriores expiraram —
  // medido: a 1ª página de 20/08 começou no 13358). Antes do 1º documento recebido não há faltante.
  const inicio = cur === 0 ? (recebidos.size ? Math.min(...recebidos) : alvo + 1) : cur + 1
  const faltantes: number[] = []
  for (let n = inicio; n <= alvo; n++) if (!recebidos.has(n)) faltantes.push(n)
  return { ate: alvo, faltantes }
}

/**
 * ⭐⭐ A1 (22/12/2026) — os 656 se separam pelo xMotivo NORMATIVO (NT 2014.002 v1.40 §3.11.4):
 *   SEQUENCIA — "Deve ser utilizado o ultNSU nas solicitacoes subsequentes" (§3.11.4.1 ②)
 *   TEMPO     — "Deve ser aguardado 1 hora … caso nao existam mais documentos" (§3.11.4.1 ①)
 *   LIMITE    — "ultrapassou o limite de 20 consultas por hora" (§3.11.4.2, consChNFe/consNSU)
 *   OUTRO     — qualquer outro texto: trata como TEMPO (o comportamento de antes)
 * ⚠️ É o texto FIXO da norma (não texto livre de usuário): é o único campo onde a SEFAZ diz qual regra mordeu.
 */
export type Tipo656 = 'SEQUENCIA' | 'TEMPO' | 'LIMITE' | 'OUTRO'
export function tipoDo656(xMotivo: string | null | undefined): Tipo656 {
  const t = reguaDoNome(String(xMotivo ?? '')) // a régua ÚNICA da casa: sem acento, MAIÚSCULA, pontuação vira espaço
  if (t.includes('UTILIZADO O ULTNSU')) return 'SEQUENCIA'
  if (t.includes('AGUARDADO 1 HORA')) return 'TEMPO'
  if (t.includes('LIMITE DE 20 CONSULTAS')) return 'LIMITE'
  return 'OUTRO'
}

/** NSU válido da SEFAZ (1–15 dígitos) → número; qualquer outra coisa → null. */
export function nsuValido(s: string | null | undefined): number | null {
  const t = String(s ?? '').trim()
  if (!/^\d{1,15}$/.test(t)) return null
  return Number(t)
}

export const padNSU = (n: number) => String(n).padStart(15, '0')
