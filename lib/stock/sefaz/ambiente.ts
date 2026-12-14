// ⭐⭐⭐ R181 — SEFAZ SEM SOLUÇO (lei docs/recebimentos-referencia-v3.html · decisão do dono 13/12)
//
// ① SÓ PRODUÇÃO FALA COM A SEFAZ: dev, staging, CI e o Mac NUNCA consultam com o certificado real.
//    A trava mora na ÚNICA porta de rede (`postSefazSoap`) — distribuição, evento e consulta por chave
//    passam todos por ela, então não existe caminho que esqueça. Produção = o host `contaia-prod`.
// ② A RÉGUA DO 656: depois de "sem documentos" (137) ou de alcançar o fim (ultNSU = maxNSU), a próxima
//    consulta só ≥ 61 min depois — e depois de um 656, ≥ 61 min também. Com o cron de hora em hora, a
//    rodada seguinte PULA de propósito (nunca bate no limite exato de 1h, que era o soluço: o bloqueio
//    vencia em :00:05 e o cron rodava em :00:04).
// ③ O CURSOR NUNCA PULA DOCUMENTO: numa página 138, o cursor só avança até o último NSU CONTÍNUO que
//    foi TRATADO (gravado, ou evento reconhecido) — ultNSU+1, +2, …. Documento que chegou e não foi
//    tratado (tipo desconhecido) ou buraco na sequência = LACUNA: o cursor para ali, a rodada seguinte
//    pede de novo a partir dela, e a lacuna aparece no log e no card de saúde (nunca pulada calada).
import { hostname } from 'node:os'

export const HOST_DE_PRODUCAO = 'contaia-prod'
export const ESPERA_DEPOIS_DE_VAZIO_MS = 61 * 60_000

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
  if (r.cStat === '656' || r.cStat === '137' || (r.cStat === '138' && fim)) return new Date(agora.getTime() + ESPERA_DEPOIS_DE_VAZIO_MS)
  return null
}

/**
 * ③ — até onde o cursor pode andar: o último NSU contínuo a partir de `ultNSU` entre os documentos
 * que chegaram. Se a SEFAZ diz `ultNSU` da resposta maior que isso, há LACUNA: o cursor para nela.
 */
export function cursorSemLacuna(ultNSUAnterior: string, nsusTratados: readonly string[], ultNSUDaResposta: string): { ate: string; lacuna: boolean } {
  // NSU = 15 dígitos: cabe em Number sem perda (≤ 999.999.999.999.999 < 2^53)
  const pad = (n: number) => String(n).padStart(15, '0')
  const recebidos = new Set(nsusTratados.map((n) => Number(n)))
  let cur = Number(ultNSUAnterior || '0')
  // ⚠️ PRIMEIRA CARGA (cursor 0): a SEFAZ começa no documento mais antigo que ainda guarda (os anteriores
  // expiraram — medido: a 1ª página de 20/08 começou no 13358). Esse salto inicial é legítimo; dentro dele, não.
  const alvo = Number(ultNSUDaResposta || '0')
  if (cur === 0 && recebidos.size) cur = Math.min(Math.min(...recebidos) - 1, alvo) // ⛔ nunca além do que a SEFAZ respondeu
  while (cur < alvo && recebidos.has(cur + 1)) cur += 1
  return { ate: pad(cur), lacuna: cur < alvo }
}
