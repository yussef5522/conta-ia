// ⭐ R181 ③ — O CARD DE SAÚDE DA SEFAZ + o estado da manifestação por nota (lei docs/recebimentos-referencia-v3.html).
// Só LÊ. A tela diz a hora REAL: "sai às HH:MM · desfazer" → "enviada HH:MM" → "rejeitada: motivo".
import type { PrismaClient, Prisma } from '@prisma/client'
import { TP_EVENTO } from './evento'
import { ondeALinhaPega } from './manifestacao'
import { MARCAS_QUE_NAO_SAO_CONSULTA, ondeConsultaDistNSU } from './rastro'

type Db = PrismaClient | Prisma.TransactionClient
const CONCLUSIVOS: string[] = [TP_EVENTO.DESCONHECIMENTO, TP_EVENTO.OP_NAO_REALIZADA, TP_EVENTO.CONFIRMACAO]

export type EstadoDaManifestacao =
  | { estado: 'AGENDADA'; tpEvento: string; saiEm: string }
  | { estado: 'ENVIANDO'; tpEvento: string }
  | { estado: 'ENVIADA'; tpEvento: string; em: string }
  | { estado: 'REJEITADA'; tpEvento: string; cStat: string | null; motivo: string }
  | { estado: 'CANCELADA'; tpEvento: string }
  /** D — saiu da fila de envio SEM chamar a SEFAZ (ex.: prazo vencido); o motivo diz por quê */
  | { estado: 'NAO_ENVIADA'; tpEvento: string; motivo: string }

/** O estado da ÚLTIMA manifestação conclusiva de cada chave (a que vale). */
export async function manifestacoesPorChave(db: Db, companyId: string, chaves: string[]): Promise<Map<string, EstadoDaManifestacao>> {
  const out = new Map<string, EstadoDaManifestacao>()
  if (!chaves.length) return out
  const evs = await db.stockSefazEvent.findMany({
    where: { companyId, chave: { in: chaves }, tpEvento: { in: CONCLUSIVOS } },
    orderBy: [{ criadoEm: 'asc' }, { id: 'asc' }],
    select: { chave: true, tpEvento: true, status: true, cStat: true, xMotivo: true, proximoRetry: true, atualizadoEm: true },
  })
  for (const e of evs) {
    const s: EstadoDaManifestacao =
      e.status === 'ENVIADO' ? { estado: 'ENVIADA', tpEvento: e.tpEvento, em: e.atualizadoEm.toISOString() }
      : e.status === 'ENVIANDO' ? { estado: 'ENVIANDO', tpEvento: e.tpEvento }
      : e.status === 'CANCELADO' ? { estado: 'CANCELADA', tpEvento: e.tpEvento }
      : e.status === 'NAO_ENVIADA' ? { estado: 'NAO_ENVIADA', tpEvento: e.tpEvento, motivo: e.xMotivo ?? '' }
      : e.status === 'ERRO' && e.cStat ? { estado: 'REJEITADA', tpEvento: e.tpEvento, cStat: e.cStat, motivo: e.xMotivo ?? '' }
      : e.status === 'ERRO' && !e.proximoRetry ? { estado: 'REJEITADA', tpEvento: e.tpEvento, cStat: null, motivo: e.xMotivo ?? '' }
      : { estado: 'AGENDADA', tpEvento: e.tpEvento, saiEm: (e.proximoRetry ?? e.atualizadoEm).toISOString() }
    out.set(e.chave, s)
  }
  return out
}

export interface SaudeDaSefaz {
  ultimaConsulta: { em: string; cStat: string | null } | null
  /** ⭐ D3 (22/12/2026) — o número do cartão: o último download BOM (137/138 do distNSU), com "é de hoje?" decidido
   * no servidor pelo dia do BRASIL (o relógio só EXIBE). Não sendo de hoje, o cartão mostra a DATA ("16/12 21:00"). */
  ultimoDownloadBom: { em: string; ehHoje: boolean } | null
  bloqueadaAte: string | null
  consultas24h: number
  consumoIndevido24h: number
  lacunas24h: number
  manifestacoes: { agendadas: number; rejeitadas: number; noTeto: number }
  cienciasComErro24h: number
  /** ⭐ R194 ③ — o que mora atrás do "ver" do cartão: as rejeitadas COM o motivo (as 10 mais novas) */
  rejeitadasComMotivo: Array<{ chave: string; tpEvento: string; cStat: string | null; motivo: string; em: string }>
}

export async function saudeDaSefaz(db: Db, companyId: string, agora: Date): Promise<SaudeDaSefaz> {
  const desde = new Date(agora.getTime() - 86_400_000)
  const naoMarca = { notIn: [...MARCAS_QUE_NAO_SAO_CONSULTA] }
  const [ultima, state, consultas, c656, lacunas, agendadas, rejeitadas, noTeto, ciencias, rejLista, bom] = await Promise.all([
    db.stockSefazLog.findFirst({ where: { companyId, cStat: naoMarca }, orderBy: { criadoEm: 'desc' }, select: { criadoEm: true, cStat: true } }),
    db.stockSefazState.findUnique({ where: { companyId }, select: { blockedUntil: true } }),
    db.stockSefazLog.count({ where: { companyId, criadoEm: { gte: desde }, cStat: naoMarca } }),
    db.stockSefazLog.count({ where: { companyId, criadoEm: { gte: desde }, cStat: '656' } }),
    db.stockSefazLog.count({ where: { companyId, criadoEm: { gte: desde }, cStat: 'LACUNA' } }),
    // ⛔ D (v3.1 fecho) — "aguardando envio" = o que a linha de 5 min VAI pegar (a mesma porta) + o que está saindo agora
    db.stockSefazEvent.count({ where: { companyId, OR: [ondeALinhaPega(), { status: 'ENVIANDO', tpEvento: { in: CONCLUSIVOS } }] } }),
    db.stockSefazEvent.count({ where: { companyId, tpEvento: { in: CONCLUSIVOS }, status: 'ERRO', cStat: { not: null } } }),
    db.stockSefazEvent.count({ where: { companyId, tpEvento: { in: CONCLUSIVOS }, status: 'ERRO', cStat: null, proximoRetry: null } }),
    db.stockSefazEvent.count({ where: { companyId, tpEvento: TP_EVENTO.CIENCIA, status: 'ERRO', criadoEm: { gte: desde } } }),
    // a MESMA régua do contador `rejeitadas` + `noTeto` (com cStat, ou sem cStat e sem nova tentativa)
    db.stockSefazEvent.findMany({
      where: { companyId, tpEvento: { in: CONCLUSIVOS }, status: 'ERRO', OR: [{ cStat: { not: null } }, { cStat: null, proximoRetry: null }] },
      orderBy: { atualizadoEm: 'desc' }, take: 10,
      select: { chave: true, tpEvento: true, cStat: true, xMotivo: true, atualizadoEm: true },
    }),
    db.stockSefazLog.findFirst({ where: { ...ondeConsultaDistNSU(companyId), cStat: { in: ['137', '138'] }, criadoEm: { lte: agora } }, orderBy: { criadoEm: 'desc' }, select: { criadoEm: true } }),
  ])
  const diaBR = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })
  return {
    ultimaConsulta: ultima ? { em: ultima.criadoEm.toISOString(), cStat: ultima.cStat } : null,
    ultimoDownloadBom: bom ? { em: bom.criadoEm.toISOString(), ehHoje: diaBR(bom.criadoEm) === diaBR(agora) } : null,
    bloqueadaAte: state?.blockedUntil && state.blockedUntil > agora ? state.blockedUntil.toISOString() : null,
    consultas24h: consultas, consumoIndevido24h: c656, lacunas24h: lacunas,
    manifestacoes: { agendadas, rejeitadas, noTeto },
    cienciasComErro24h: ciencias,
    rejeitadasComMotivo: rejLista.map((e) => ({ chave: e.chave, tpEvento: e.tpEvento, cStat: e.cStat, motivo: e.xMotivo ?? '', em: e.atualizadoEm.toISOString() })),
  }
}
