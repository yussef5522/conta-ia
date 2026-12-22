// ⭐⭐ PARTE B (sprint "o robô que não para calado", 22/12/2026) — OS PULADOS VOLTAM UM A UM.
//
// Um NSU vira "pulado A_BUSCAR" quando o cursor passa por cima dele sem tratá-lo: 656 de SEQUÊNCIA (A1), LACUNA
// numa página 138 (A3), ou a carga manual autorizada (16805–16882 da Caçula, 22/12). Volta pela consulta pontual
// (consNSU — NT 2014.002 §3.11.3: UM documento por consulta; 137 = o AN não gerou o NSU, desconsiderar).
//
// O BUSCADOR roda dentro da linha horária do robô, ANTES do distNSU, e SÓ sem bloqueio em vigor:
//   ⛔ na "hora do meio" (distNSU esperando os 61 min) NÃO roda — o histórico não provou que consulta pontual
//      dentro dessa espera escapa do 656 (perícia 0-E de 22/12: zero casos medidos). O bloqueio cobre as duas.
//   ORÇAMENTO: ≤ 15 consultas pontuais por hora corrida, SOMANDO as consultas por chave do botão (a SEFAZ corta em
//   20 somando consChNFe + consNSU, §3.11.4.2). 2 s entre uma e outra. Mais antigos primeiro.
//   138 → trata pela porta de sempre (tratarDocSefaz) → RECUPERADO (tipoDoc) · documento ilegível → FALHOU
//   137 → NAO_EXISTE · 656 → para na hora, bloqueia 61 min · erro/timeout/outro cStat → para, conta tentativa
//   (5 tentativas → FALHOU, entra no alarme).
import type { PrismaClient, Prisma } from '@prisma/client'
import { prisma as defaultPrisma } from '@/lib/db'
import { ESPERA_DEPOIS_DE_VAZIO_MS, padNSU } from './ambiente'
import type { SefazResponse } from './parse-response'
import { tratarDocSefaz } from './tratar-doc'
import { ondeConsultaDistNSU, ondeConsultaPontual, PREFIXO_CONSNSU, registrarFalhaDeConsulta } from './rastro'
import { conexaoDaEmpresa } from './conexao'

type Db = PrismaClient | Prisma.TransactionClient

export type OrigemDoPulado = 'SEQUENCIA_656' | 'LACUNA' | 'CARGA_MANUAL'
export const ORCAMENTO_PONTUAL_POR_HORA = 15
export const PAUSA_ENTRE_PONTUAIS_MS = 2_000
export const TETO_TENTATIVAS_PULADO = 5
const HORA_MS = 60 * 60_000

/** Grava os NSUs como A_BUSCAR. Idempotente: NSU já registrado (em qualquer estado) não é tocado. Devolve quantos nasceram. */
export async function registrarPulados(db: Db, companyId: string, nsus: readonly number[], origem: OrigemDoPulado): Promise<number> {
  if (!nsus.length) return 0
  let criados = 0
  const todos = [...new Set(nsus)].sort((a, b) => a - b)
  for (let i = 0; i < todos.length; i += 1000) {
    const lote = todos.slice(i, i + 1000).map(padNSU)
    const ja = new Set((await db.stockSefazNsuPulado.findMany({ where: { companyId, nsu: { in: lote } }, select: { nsu: true } })).map((p) => p.nsu))
    const novos = lote.filter((n) => !ja.has(n))
    if (novos.length) criados += (await db.stockSefazNsuPulado.createMany({ data: novos.map((nsu) => ({ companyId, nsu, origem })) })).count
  }
  return criados
}

/** Quantas consultas pontuais (consNSU + consChNFe) a empresa fez na última hora corrida — o MESMO contador pro buscador e pro botão. */
export async function pontuaisNaUltimaHora(db: Db, companyId: string, agora: Date): Promise<{ usadas: number; liberaEm: Date | null }> {
  const desde = new Date(agora.getTime() - HORA_MS)
  const onde = { ...ondeConsultaPontual(companyId), criadoEm: { gt: desde } }
  const [usadas, maisVelha] = await Promise.all([
    db.stockSefazLog.count({ where: onde }),
    db.stockSefazLog.findFirst({ where: onde, orderBy: { criadoEm: 'asc' }, select: { criadoEm: true } }),
  ])
  return { usadas, liberaEm: maisVelha ? new Date(maisVelha.criadoEm.getTime() + HORA_MS) : null }
}

/**
 * ⭐⭐ PROTEÇÃO (b) — O LOTE NUNCA MATA O distNSU DE FOME (22/12/2026, mudança de plano do dono).
 * Cada lote que consultou deixa uma MARCA no log (cStat LOTE_OK · LOTE_656 · LOTE_ERRO, nDocs = o orçamento dele):
 *   · lote tomou 656 → a PRÓXIMA rodada liberada faz SÓ o distNSU (sem lote);
 *   · depois disso o lote volta com METADE do orçamento do lote que tomou o 656 (mínimo 3);
 *   · só volta a 15 depois de 2 lotes LIMPOS (sem 656 e sem erro) seguidos;
 *   · 3 lotes seguidos com 656 = lote SUSPENSO (e o juiz acusa: S6). LOTE_ERRO não conta nem pra lá nem pra cá.
 */
export const MINIMO_DO_LOTE_REDUZIDO = 3
export const LOTES_LIMPOS_PRA_VOLTAR = 2
export const LOTES_656_PRA_SUSPENDER = 3
export type PlanoDoLote = { acao: 'RODA'; orcamento: number } | { acao: 'SO_DISTNSU' } | { acao: 'SUSPENSO' }

/** ⭐ C5 (22/12, conserto único) — o lote SUSPENSO tenta de novo sozinho 24 h depois do último 656, com orçamento 3 */
export const HORAS_DA_SUSPENSAO = 24
export const ORCAMENTO_DA_TENTATIVA = 3

export async function planoDoLote(db: Db, companyId: string, agora: Date = new Date()): Promise<PlanoDoLote> {
  const marcas = (await db.stockSefazLog.findMany({ where: { companyId, cStat: { in: ['LOTE_OK', 'LOTE_656'] }, criadoEm: { lte: agora } }, orderBy: { criadoEm: 'desc' }, take: 20, select: { cStat: true, nDocs: true, criadoEm: true } }))
  if (!marcas.length) return { acao: 'RODA', orcamento: ORCAMENTO_PONTUAL_POR_HORA }
  if (marcas.length >= LOTES_656_PRA_SUSPENDER && marcas.slice(0, LOTES_656_PRA_SUSPENDER).every((m) => m.cStat === 'LOTE_656')) {
    // ⭐ C5 — sem botão: 24 h depois do último 656, UMA tentativa com orçamento 3. Limpa → sai da suspensão (a régua
    // normal de volta: 2 lotes limpos → 15). 656 de novo → os 3 últimos seguem 656 → suspenso por mais 24 h.
    const desde = agora.getTime() - marcas[0].criadoEm.getTime()
    return desde >= HORAS_DA_SUSPENSAO * 3_600_000 ? { acao: 'RODA', orcamento: ORCAMENTO_DA_TENTATIVA } : { acao: 'SUSPENSO' }
  }
  const ultima = marcas[0]
  if (ultima.cStat === 'LOTE_656') {
    // a próxima rodada liberada é do distNSU: enquanto não houver consulta do distNSU DEPOIS do 656 do lote, o lote não roda
    const distDepois = await db.stockSefazLog.count({ where: { ...ondeConsultaDistNSU(companyId), criadoEm: { gt: ultima.criadoEm } } })
    if (!distDepois) return { acao: 'SO_DISTNSU' }
    return { acao: 'RODA', orcamento: Math.max(MINIMO_DO_LOTE_REDUZIDO, Math.floor((ultima.nDocs || ORCAMENTO_PONTUAL_POR_HORA) / 2)) }
  }
  let limpos = 0
  for (const m of marcas) {
    if (m.cStat === 'LOTE_OK') { limpos++; if (limpos >= LOTES_LIMPOS_PRA_VOLTAR) return { acao: 'RODA', orcamento: ORCAMENTO_PONTUAL_POR_HORA }; continue }
    // achou o 656 antes de 2 limpos: segue no orçamento reduzido do lote limpo mais recente
    return { acao: 'RODA', orcamento: marcas[0].nDocs || ORCAMENTO_PONTUAL_POR_HORA }
  }
  return { acao: 'RODA', orcamento: ORCAMENTO_PONTUAL_POR_HORA }
}

export interface ResultadoDoBuscador {
  buscados: number
  recuperados: number
  naoExiste: number
  falhas: number
  porTipo: Record<string, number>
  parouPor: 'BLOQUEIO' | 'ORCAMENTO' | '656' | 'ERRO' | 'NADA_A_BUSCAR' | 'FIM' | 'SO_DISTNSU' | 'SUSPENSO'
  orcamentoDoLote?: number
}

export async function buscarPulados(input: {
  companyId: string
  db?: Db
  agora: Date
  consultar: (nsu: string) => Promise<SefazResponse>
  dormir?: (ms: number) => Promise<void>
  relogio?: () => number // duração (ms) — só exibe, nunca decide
}): Promise<ResultadoDoBuscador> {
  const db = input.db ?? defaultPrisma
  const relogio = input.relogio ?? Date.now
  const dormir = input.dormir ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)))
  const r: ResultadoDoBuscador = { buscados: 0, recuperados: 0, naoExiste: 0, falhas: 0, porTipo: {}, parouPor: 'FIM' }
  // ⭐ a linha do log nasce no relógio da PORTA (agora + o tempo decorrido): o orçamento da hora conta pelo mesmo relógio
  const inicio = relogio()
  const quando = () => new Date(input.agora.getTime() + Math.max(0, relogio() - inicio))

  const state = await db.stockSefazState.findUnique({ where: { companyId: input.companyId }, select: { blockedUntil: true, dataCorte: true } })
  if (!state) return { ...r, parouPor: 'NADA_A_BUSCAR' }
  if (state.blockedUntil && state.blockedUntil > input.agora) return { ...r, parouPor: 'BLOQUEIO' }

  const plano = await planoDoLote(db, input.companyId, input.agora)
  if (plano.acao === 'SUSPENSO') return { ...r, parouPor: 'SUSPENSO' }
  if (plano.acao === 'SO_DISTNSU') return { ...r, parouPor: 'SO_DISTNSU' }
  r.orcamentoDoLote = plano.orcamento
  const { usadas } = await pontuaisNaUltimaHora(db, input.companyId, input.agora)
  const vagas = Math.min(plano.orcamento, ORCAMENTO_PONTUAL_POR_HORA - usadas)
  const fila = await db.stockSefazNsuPulado.findMany({ where: { companyId: input.companyId, estado: 'A_BUSCAR' }, orderBy: { nsu: 'asc' }, take: Math.max(vagas, 0) || 1, select: { id: true, nsu: true, tentativas: true } })
  if (!fila.length) return { ...r, parouPor: 'NADA_A_BUSCAR' }
  if (vagas <= 0) return { ...r, parouPor: 'ORCAMENTO' }

  const contarFalha = async (p: { id: string; tentativas: number }, motivo: string) => {
    const t = p.tentativas + 1
    await db.stockSefazNsuPulado.update({ where: { id: p.id }, data: { tentativas: t, ultimoErro: motivo.slice(0, 250), ...(t >= TETO_TENTATIVAS_PULADO ? { estado: 'FALHOU', resolvidoEm: input.agora } : {}) } })
    r.falhas++
  }

  for (let i = 0; i < fila.length; i++) {
    const p = fila[i]
    if (i > 0) await dormir(PAUSA_ENTRE_PONTUAIS_MS)
    r.buscados++
    const t0 = relogio()
    let resp: SefazResponse
    try {
      resp = await input.consultar(p.nsu)
    } catch (e) {
      await registrarFalhaDeConsulta(db, { companyId: input.companyId, nsuPedido: p.nsu, erro: e, tempoMs: relogio() - t0, prefixo: `${PREFIXO_CONSNSU}${p.nsu}: `, criadoEm: quando() })
      await contarFalha(p, 'erro de rede/timeout na consulta pontual')
      r.parouPor = 'ERRO'
      break
    }
    await db.stockSefazLog.create({ data: { criadoEm: quando(), companyId: input.companyId, nsuInicial: p.nsu, nsuFinal: resp.ultNSU || '', nDocs: resp.docs.length, cStat: resp.cStat, xMotivo: `${PREFIXO_CONSNSU}${p.nsu}: ${resp.xMotivo}`.slice(0, 250), tempoMs: Math.max(0, Math.round(relogio() - t0)) } })

    if (resp.cStat === '138') {
      const doc = resp.docs.find((d) => Number(d.nsu) === Number(p.nsu)) ?? resp.docs[0]
      const t = doc ? await tratarDocSefaz(db, input.companyId, doc, state.dataCorte) : null
      if (t?.tratado) {
        await db.stockSefazNsuPulado.update({ where: { id: p.id }, data: { estado: 'RECUPERADO', tipoDoc: t.tipo, resolvidoEm: input.agora, ultimoErro: null } })
        r.recuperados++
        r.porTipo[t.tipo] = (r.porTipo[t.tipo] ?? 0) + 1
      } else {
        // documento que veio e não se lê: insistir não muda nada → FALHOU já (entra no alarme)
        await db.stockSefazNsuPulado.update({ where: { id: p.id }, data: { estado: 'FALHOU', tentativas: p.tentativas + 1, ultimoErro: `138 com documento ilegível (${doc?.tipo ?? 'sem documento'})`, resolvidoEm: input.agora } })
        r.falhas++
      }
      continue
    }
    if (resp.cStat === '137') {
      await db.stockSefazNsuPulado.update({ where: { id: p.id }, data: { estado: 'NAO_EXISTE', resolvidoEm: input.agora, ultimoErro: null } })
      r.naoExiste++
      continue
    }
    if (resp.cStat === '656') {
      await db.stockSefazState.update({ where: { companyId: input.companyId }, data: { blockedUntil: new Date(input.agora.getTime() + ESPERA_DEPOIS_DE_VAZIO_MS) } })
      r.parouPor = '656'
      break
    }
    await contarFalha(p, `cStat ${resp.cStat}: ${resp.xMotivo}`)
    r.parouPor = 'ERRO'
    break
  }
  // ⭐ (b) a MARCA do lote (só lote que consultou): é dela que o plano do próximo lote se lê
  if (r.buscados > 0) {
    const cStat = r.parouPor === '656' ? 'LOTE_656' : r.parouPor === 'ERRO' ? 'LOTE_ERRO' : 'LOTE_OK'
    await db.stockSefazLog.create({ data: { criadoEm: quando(), companyId: input.companyId, nsuInicial: fila[0].nsu, nsuFinal: fila[r.buscados - 1].nsu, nDocs: plano.orcamento, cStat, xMotivo: `lote de pulados: orçamento ${plano.orcamento} · ${r.buscados} buscado(s) · ${r.recuperados} recuperado(s) · ${r.naoExiste} não existe(m) · ${r.falhas} falha(s) · parou: ${r.parouPor}`.slice(0, 250), tempoMs: 0 } })
  }
  return r
}

/** Wire real: abre a conexão da empresa SÓ se houver o que buscar e não houver bloqueio (sem pendência = sem rede). */
export async function runBuscarPulados(input: { companyId: string; db?: Db; agora?: Date }): Promise<ResultadoDoBuscador> {
  const db = input.db ?? defaultPrisma
  const agora = input.agora ?? new Date()
  const pend = await db.stockSefazNsuPulado.count({ where: { companyId: input.companyId, estado: 'A_BUSCAR' } })
  if (!pend) return { buscados: 0, recuperados: 0, naoExiste: 0, falhas: 0, porTipo: {}, parouPor: 'NADA_A_BUSCAR' }
  const st = await db.stockSefazState.findUnique({ where: { companyId: input.companyId }, select: { blockedUntil: true } })
  if (st?.blockedUntil && st.blockedUntil > agora) return { buscados: 0, recuperados: 0, naoExiste: 0, falhas: 0, porTipo: {}, parouPor: 'BLOQUEIO' }
  const cx = await conexaoDaEmpresa(db, input.companyId)
  return buscarPulados({ companyId: input.companyId, db, agora, consultar: (nsu) => cx.consultar({ consNSU: nsu }) })
}
