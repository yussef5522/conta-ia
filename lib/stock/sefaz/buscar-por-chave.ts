// ESTOQUE FASE 1 item 4 — "chegou sem aparecer na fila": busca UMA NF-e por chave na
// SEFAZ (consChNFe) e coloca na fila. Idempotente (nota já baixada → devolve a existente).
// Persiste pelo helper ÚNICO (persistSefazDoc) — mesma porta do download. Só stock_.

import type { PrismaClient, Prisma } from '@prisma/client'
import { prisma as defaultPrisma } from '@/lib/db'
import { persistSefazDoc } from './persist-doc'
import { conexaoDaEmpresa, SemConexaoSefazError } from './conexao'
import { ESPERA_DEPOIS_DE_VAZIO_MS } from './ambiente'
import { pontuaisNaUltimaHora, ORCAMENTO_PONTUAL_POR_HORA } from './pulados'
import { PREFIXO_CONSCHNFE, registrarFalhaDeConsulta } from './rastro'

type Db = PrismaClient | Prisma.TransactionClient

const CHAVE_RE = /^\d{44}$/

export interface BuscarChaveResult {
  ok: boolean
  motivo: string
  cStat?: string
  chave: string
  nfeId?: string
  status?: 'AGUARDANDO_MERCADORIA' | 'HISTORICA' | 'CONFIRMADA'
  jaExistia?: boolean
  naFila?: boolean
}

export async function buscarNfePorChave(input: { companyId: string; chave: string; db?: Db; now?: Date }): Promise<BuscarChaveResult> {
  const db = input.db ?? defaultPrisma
  const chave = input.chave.replace(/\D/g, '')
  if (!CHAVE_RE.test(chave)) return { ok: false, motivo: 'A chave tem que ter 44 dígitos.', chave }

  // idempotente: se a nota já está no sistema, não bate na SEFAZ de novo
  const existente = await db.stockNfe.findUnique({ where: { companyId_chave: { companyId: input.companyId, chave } }, select: { id: true, status: true } })
  if (existente) {
    return { ok: true, motivo: 'Essa nota já estava no sistema.', chave, nfeId: existente.id, status: existente.status as BuscarChaveResult['status'], jaExistia: true, naFila: existente.status === 'AGUARDANDO_MERCADORIA' }
  }

  const state = await db.stockSefazState.findUnique({ where: { companyId: input.companyId }, select: { dataCorte: true, blockedUntil: true } })
  if (!state?.dataCorte) return { ok: false, motivo: 'Configure a data de corte do estoque antes de buscar notas.', chave }
  const now = input.now ?? new Date()
  if (state.blockedUntil && state.blockedUntil > now) return { ok: false, motivo: `SEFAZ bloqueada até ${state.blockedUntil.toLocaleString('pt-BR')} (consumo indevido). Tente depois.`, chave }

  // ⭐ B4 (22/12/2026) — o botão respeita o MESMO orçamento do buscador de pulados: a SEFAZ corta em 20 consultas
  // pontuais por hora SOMANDO consChNFe + consNSU (NT 2014.002 §3.11.4.2); a casa usa 15. Recusa ANTES de abrir a rede.
  const orc = await pontuaisNaUltimaHora(db, input.companyId, now)
  if (orc.usadas >= ORCAMENTO_PONTUAL_POR_HORA) {
    const hora = orc.liberaEm ? orc.liberaEm.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' }) : 'daqui a 1 hora'
    return { ok: false, motivo: `Limite de ${ORCAMENTO_PONTUAL_POR_HORA} consultas pontuais à SEFAZ nesta hora atingido (busca por chave + NSUs pulados). Tente de novo às ${hora}.`, chave }
  }

  let cx
  try { cx = await conexaoDaEmpresa(db, input.companyId) } catch (e) {
    if (e instanceof SemConexaoSefazError) return { ok: false, motivo: e.message.replace('Sem certificado ATIVO', 'Sem certificado ativo'), chave }
    throw e
  }
  const t0 = Date.now()
  let resp
  try {
    resp = await cx.consultar({ consChNFe: chave })
  } catch (e) {
    // ⭐ A2 — a consulta que não voltou também deixa rastro (e conta no orçamento da hora)
    await registrarFalhaDeConsulta(db, { companyId: input.companyId, nsuPedido: '0', erro: e, tempoMs: Date.now() - t0, prefixo: `${PREFIXO_CONSCHNFE}${chave.slice(-8)}: `, criadoEm: now })
    return { ok: false, motivo: 'A SEFAZ não respondeu agora (rede ou tempo esgotado). Tente de novo em alguns minutos.', chave }
  }

  await db.stockSefazLog.create({ data: { criadoEm: now, companyId: input.companyId, nsuInicial: '0', nsuFinal: resp.ultNSU || '0', nDocs: resp.docs.length, cStat: resp.cStat, xMotivo: `${PREFIXO_CONSCHNFE}${chave.slice(-8)}: ${resp.xMotivo}`.slice(0, 250), tempoMs: Math.max(0, Date.now() - t0) } })

  if (resp.cStat === '656') {
    // ⭐ B4 — o 656 da consulta por chave bloqueia a EMPRESA (§3.11.4: "o CNPJ é bloqueado por 1 hora"): o robô e o buscador esperam junto
    await db.stockSefazState.update({ where: { companyId: input.companyId }, data: { blockedUntil: new Date(now.getTime() + ESPERA_DEPOIS_DE_VAZIO_MS) } })
    return { ok: false, motivo: 'SEFAZ bloqueou por consumo indevido (aguarde ~1h).', cStat: resp.cStat, chave }
  }

  const docNfe = resp.docs.find((d) => (d.tipo === 'resumo' || d.tipo === 'completo') && d.chave === chave) ?? resp.docs.find((d) => d.tipo === 'resumo' || d.tipo === 'completo')
  if (!docNfe) return { ok: false, motivo: resp.xMotivo || 'A SEFAZ não devolveu essa nota (você é a destinatária dela?).', cStat: resp.cStat, chave }

  const res = await persistSefazDoc(db, input.companyId, docNfe, state.dataCorte)
  if (!res.nfeId) return { ok: false, motivo: 'Documento veio sem chave utilizável.', cStat: resp.cStat, chave }

  return {
    ok: true,
    cStat: resp.cStat,
    chave,
    nfeId: res.nfeId,
    status: res.status ?? undefined,
    naFila: res.status === 'AGUARDANDO_MERCADORIA',
    motivo: res.status === 'AGUARDANDO_MERCADORIA' ? 'Nota encontrada e colocada na fila.' : res.status === 'HISTORICA' ? 'Nota encontrada, mas é anterior à data de corte (histórica).' : 'Nota encontrada.',
  }
}
