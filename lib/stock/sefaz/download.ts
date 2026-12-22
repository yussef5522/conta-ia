// ESTOQUE FASE 0 item 2 — orquestrador do download SEFAZ. Loop por NSU, persiste
// stock_nfe (status por DATA DE CORTE), loga cada chamada, respeita o bloqueio 1h.
// O LOOP é testável por injeção do `pager` (a chamada real fica no client.ts).
//
// ⭐⭐ SPRINT "O ROBÔ QUE NÃO PARA CALADO" (22/12/2026) — caso: 63 × 656 "Deve ser utilizado o ultNSU" seguidos,
// de 16/12 21:00 a 22/12, sem ninguém saber, porque o código nunca adotava o número que a SEFAZ devolvia.
//   A1 — 656 de SEQUÊNCIA: adota o ultNSU devolvido (só se válido e MAIOR que o cursor), os NSUs do meio viram
//        pulados "a buscar" (consNSU), espera os 61 min. Os outros 656 ficam como eram.
//   A2 — timeout/erro de rede deixa linha no log (NSU pedido, tipo, duração); o cursor não se mexe.
//   A3 — LACUNA: o cursor segue; o que faltou vira pulado. Nunca re-pede NSU antigo pelo distNSU.
//   ⛔ o cursor NUNCA anda pra trás, e só 137/138 (ou o 656 de sequência) o movem.

import { faltantesDaPagina, proximaConsultaPermitida, tipoDo656, nsuValido, padNSU } from './ambiente'
import type { PrismaClient, Prisma } from '@prisma/client'
import { prisma as defaultPrisma } from '@/lib/db'
import { type SefazResponse } from './parse-response'
import { tratarDocSefaz } from './tratar-doc'
import { registrarPulados } from './pulados'
import { registrarFalhaDeConsulta } from './rastro'
import { conexaoDaEmpresa } from './conexao'

type Db = PrismaClient | Prisma.TransactionClient

const MAX_PAGINAS = 50 // trava de segurança (≈2500 docs/rodada)
const CSTAT_DOCS = '138'
const CSTAT_VAZIO = '137'
const CSTAT_CONSUMO_INDEVIDO = '656'

export interface DownloadResult {
  cStat: string
  xMotivo: string
  ultNSU: string
  maxNSU: string
  paginas: number
  totalDocs: number
  novas: number // AGUARDANDO_MERCADORIA (dataEmissao >= corte)
  historicas: number // HISTORICA (dataEmissao < corte)
  eventos: number
  blocked: boolean // a SEFAZ bloqueou (consumo indevido)
  bloqueadoAte?: string
}

/** Uma "página" da SEFAZ: recebe o ultNSU, devolve a resposta parseada. */
export type SefazPager = (ultNSU: string) => Promise<SefazResponse>

const nsuNum = (s: string) => Number(String(s).replace(/\D/g, '') || '0')

/** O LOOP puro (testável): pagina do ultNSU até maxNSU, persiste, loga. */
export async function downloadSefaz(input: {
  companyId: string
  pager: SefazPager
  db?: Db
  now?: Date
  relogio?: () => number // duração (ms) — só exibe, nunca decide
}): Promise<DownloadResult> {
  const db = input.db ?? defaultPrisma
  const now = input.now ?? new Date()
  const relogio = input.relogio ?? Date.now
  const state = await db.stockSefazState.findUnique({ where: { companyId: input.companyId } })
  if (!state) throw new Error('Sem stock_sefaz_state pra empresa — configure a DATA DE CORTE antes de baixar.')

  if (state.blockedUntil && state.blockedUntil > now) {
    return { cStat: 'BLOQUEADO', xMotivo: `bloqueado até ${state.blockedUntil.toISOString()}`, ultNSU: state.ultNSU, maxNSU: state.maxNSU, paginas: 0, totalDocs: 0, novas: 0, historicas: 0, eventos: 0, blocked: true, bloqueadoAte: state.blockedUntil.toISOString() }
  }

  const corte = state.dataCorte
  let ultNSU = state.ultNSU
  let maxNSU = state.maxNSU
  let lastCStat = ''
  let lastMotivo = ''
  let paginas = 0
  const acc = { totalDocs: 0, novas: 0, historicas: 0, eventos: 0 }
  let blocked = false
  let bloqueadoAte: string | undefined

  for (let i = 0; i < MAX_PAGINAS; i++) {
    const t0 = relogio()
    let resp: SefazResponse
    try {
      resp = await input.pager(ultNSU)
    } catch (e) {
      // ⭐ A2 — a consulta que não voltou deixa rastro; o cursor fica. Se a SEFAZ processou e a resposta se perdeu,
      // a rodada seguinte toma o 656 de SEQUÊNCIA e o A1 resolve.
      await registrarFalhaDeConsulta(db, { companyId: input.companyId, nsuPedido: ultNSU, erro: e, tempoMs: relogio() - t0 })
      throw e
    }
    paginas++
    lastCStat = resp.cStat
    lastMotivo = resp.xMotivo

    await db.stockSefazLog.create({
      data: { companyId: input.companyId, nsuInicial: ultNSU, nsuFinal: resp.ultNSU, nDocs: resp.docs.length, cStat: resp.cStat, xMotivo: resp.xMotivo.slice(0, 250), tempoMs: Math.max(0, Math.round(relogio() - t0)) },
    })

    if (resp.cStat === CSTAT_CONSUMO_INDEVIDO) {
      // ⭐ R181 ② — 61 min, nunca o limite exato (o soluço de 1 s); ⭐ 8.2 — o maxNSU da resposta vai pro
      // log junto do ultNSU, pra decidir com 24 h de dado se o número "à frente" é o cursor de outro sistema
      const ate = proximaConsultaPermitida(resp, now)!
      bloqueadoAte = ate.toISOString()
      blocked = true
      await db.stockSefazLog.updateMany({ where: { companyId: input.companyId, nsuInicial: ultNSU, cStat: CSTAT_CONSUMO_INDEVIDO, criadoEm: { gte: now } }, data: { xMotivo: `${resp.xMotivo} · maxNSU=${resp.maxNSU}`.slice(0, 250) } })
      // ⭐ A1 — 656 de SEQUÊNCIA (NT 2014.002 §3.11.4.1 ②): "use o ultNSU". Desde a v1.14 o 656 do distNSU traz o
      // número; adota-o se for válido e MAIOR que o cursor (nunca pra trás). O que ficou no meio vira pulado.
      let adotado: string | null = null
      if (tipoDo656(resp.xMotivo) === 'SEQUENCIA') {
        const dev = nsuValido(resp.ultNSU)
        const cur = nsuNum(ultNSU)
        if (dev !== null && dev > cur) {
          const meio: number[] = []
          for (let n = cur + 1; n <= dev; n++) meio.push(n)
          const n = await registrarPulados(db, input.companyId, meio, 'SEQUENCIA_656')
          adotado = padNSU(dev)
          await db.stockSefazLog.create({ data: { companyId: input.companyId, nsuInicial: ultNSU, nsuFinal: adotado, nDocs: 0, cStat: 'SALTO', xMotivo: `cursor adotado do 656 de sequência: ${ultNSU} → ${adotado} (${meio.length} NSU(s) a buscar pela consulta pontual; ${n} novo(s))`.slice(0, 250), tempoMs: 0 } })
          ultNSU = adotado
        }
      }
      // ⛔ o maxNSU que vem no 656 é zero: não sobrescreve nada
      await db.stockSefazState.update({ where: { companyId: input.companyId }, data: { blockedUntil: ate, lastRunAt: now, ...(adotado ? { ultNSU: adotado } : {}) } })
      break
    }

    if (resp.cStat !== CSTAT_DOCS && resp.cStat !== CSTAT_VAZIO) {
      // erro/aviso inesperado (589, 108, 215…) → para, não insiste, e NÃO mexe no cursor
      await db.stockSefazState.update({ where: { companyId: input.companyId }, data: { lastRunAt: now } })
      break
    }

    // persiste os docs desta página (porta ÚNICA — a mesma do buscador de pulados)
    const tratados: string[] = []
    for (const doc of resp.docs) {
      acc.totalDocs++
      const t = await tratarDocSefaz(db, input.companyId, doc, corte)
      if (doc.tipo === 'evento') acc.eventos++
      if (t.tratado) tratados.push(doc.nsu)
      if (t.status === 'HISTORICA') acc.historicas++
      else if (t.status === 'AGUARDANDO_MERCADORIA') acc.novas++
    }

    // ⭐ A3 — o cursor segue até o ultNSU da resposta (nunca pra trás); o que não foi tratado vira pulado
    const pag = resp.cStat === CSTAT_DOCS ? faltantesDaPagina(ultNSU, tratados, resp.ultNSU) : { ate: Math.max(nsuNum(ultNSU), nsuValido(resp.ultNSU) ?? 0), faltantes: [] }
    if (pag.faltantes.length) {
      await registrarPulados(db, input.companyId, pag.faltantes, 'LACUNA')
      await db.stockSefazLog.create({ data: { companyId: input.companyId, nsuInicial: ultNSU, nsuFinal: padNSU(pag.ate), nDocs: 0, cStat: 'LACUNA', xMotivo: `${pag.faltantes.length} NSU(s) não tratado(s) entre ${ultNSU} e ${padNSU(pag.ate)} → a buscar pela consulta pontual; o cursor seguiu`.slice(0, 250), tempoMs: 0 } })
    }
    ultNSU = padNSU(Math.max(pag.ate, nsuNum(ultNSU)))
    maxNSU = nsuValido(resp.maxNSU) !== null ? resp.maxNSU : maxNSU
    const espera = proximaConsultaPermitida({ ...resp, ultNSU }, now)
    await db.stockSefazState.update({ where: { companyId: input.companyId }, data: { ultNSU, maxNSU, lastRunAt: now, ...(espera ? { blockedUntil: espera } : {}) } })

    // condições de parada
    if (resp.cStat === CSTAT_VAZIO) break
    if (nsuNum(ultNSU) >= nsuNum(maxNSU)) break // alcançou o fim
    if (resp.docs.length === 0) break
  }

  return { cStat: lastCStat, xMotivo: lastMotivo, ultNSU, maxNSU, paginas, ...acc, blocked, bloqueadoAte }
}

/** Wire real: abre a conexão da empresa (porta única, conexao.ts) e roda o loop. */
export async function runSefazDownload(input: { companyId: string; db?: Db; now?: Date }): Promise<DownloadResult> {
  const db = input.db ?? defaultPrisma
  const cx = await conexaoDaEmpresa(db, input.companyId)
  const res = await downloadSefaz({ companyId: input.companyId, pager: (ultNSU) => cx.consultar({ distNSU: ultNSU }), db, now: input.now })
  await db.stockCertificate.update({ where: { id: cx.certificadoId }, data: { ultimoUsoEm: input.now ?? new Date() } })
  return res
}
