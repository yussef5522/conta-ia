// ⭐⭐ PARTE D (sprint "o robô que não para calado", 22/12/2026) — NOTA PARADA VIRA ALARME.
// Caso: de 16/12 21:00 a 22/12 o robô tomou 63 × 656 seguidos e NINGUÉM foi avisado — o juiz noturno não tinha
// checagem da SEFAZ e o cartão da tela mostrava a hora da última CONSULTA (que era um 656), não a do último download bom.
//
// D1 — o juiz (por empresa com certificado ativo) dá FALHA quando:
//   S1 a última resposta boa do distNSU (137 ou 138) tem mais de 6 h (ou nunca houve)
//   S2 3 recusas 656 de SEQUÊNCIA seguidas (o A1 deveria ter resolvido na 1ª)
//   S3 pulado "a buscar" há mais de 24 h, ou algum "falhou"
//   S4 um salto de mais de 200 NSUs de uma vez (nas últimas 24 h)
//   S5 o certificado vence em 30 dias ou menos
//   S6 o lote dos pulados está SUSPENSO (3 lotes seguidos com 656 — proteção b)
//   A linha é NÚMERO: "SEFAZ · última resposta boa há 31 h · 14 recusas · 78 a buscar".
// D2 — o robô manda o MESMO e-mail na hora em que a 1ª condição bate, UMA vez por incidente: marca ALARME no log;
//   enquanto a última marca for ALARME não repete; quando tudo volta ao normal, marca ALARME_FIM (o próximo é incidente novo).
//
// ⭐⭐ EMENDA C3/C4 (sprint "conserto único", 22/12/2026 — decisão 5 do dono): ALARME PELO RESULTADO.
//   · S1 mede resposta ÚTIL: 137/138 no distNSU, OU 656 de sequência ADOTADO (marca SALTO), OU lote dos pulados com
//     138/137 (consNSU). Mais de 6 h sem nenhuma = FALHA.
//   · S2 deixou de ser alarme: vira INFORMAÇÃO ("N recusas de sequência hoje" — 23/12, D1: só o fato).
//   · S3: pulado "a buscar" há mais de 6 h (era 24) ou algum "falhou".
//   · GRAVES = S1 · S3 · S6: derrubam o selo do juiz e abrem incidente no robô. S4 e S5 só informam.
import type { PrismaClient, Prisma } from '@prisma/client'
import { ondeConsultaDistNSU, PREFIXO_CONSNSU } from './rastro'
import { tipoDo656 } from './ambiente'
import { planoDoLote } from './pulados'

type Db = PrismaClient | Prisma.TransactionClient

export const HORAS_SEM_RESPOSTA_BOA = 6
export const RECUSAS_DE_SEQUENCIA_SEGUIDAS = 3
export const HORAS_PULADO_PARADO = 6
export const SALTO_GRANDE = 200
export const DIAS_CERTIFICADO = 30
const H = 3_600_000

export interface CheckSefaz { invariante: 'S1' | 'S3' | 'S4' | 'S5' | 'S6'; nivel: 'erro' | 'aviso'; detalhe: string }
/** ⭐ C4 — os que derrubam o selo do juiz, vão na frente no assunto e abrem incidente no robô */
export const GRAVES_DA_SEFAZ = ['S1', 'S3', 'S6'] as const
export const ehGrave = (c: CheckSefaz) => (GRAVES_DA_SEFAZ as readonly string[]).includes(c.invariante)
/** ⭐ C4 — o SELO da linha final do juiz: os contratos E nenhum grave da SEFAZ */
export const seloDoJuiz = (contratosOk: boolean, sefazGraves: readonly string[]) => (contratosOk && !sefazGraves.length ? '✓ OK' : '✗ FALHA')
/** o dia do Brasil (00:00 BRT) de um instante */
const inicioDoDiaBR = (d: Date) => { const br = new Date(d.getTime() - 3 * 3_600_000); return new Date(Date.UTC(br.getUTCFullYear(), br.getUTCMonth(), br.getUTCDate(), 3)) }

export interface LeituraDoRobo {
  companyId: string
  ultimaBoa: Date | null
  horasSemBoa: number | null
  recusas: number // 656 do distNSU desde a última resposta boa
  aBuscar: number
  aBuscarParados: number // A_BUSCAR há mais de 24 h
  falharam: number
  maiorSalto24h: number
  certDias: number | null
  loteSuspenso: boolean
  /** ⭐ C3 — recusas 656 de sequência no dia (Brasil): informação, não alarme */
  recusasDeSequenciaHoje: number
  /** ⭐ C3 — a informação do e-mail do juiz ("N recusas de sequência hoje"); null = nada a dizer */
  info: string | null
  linha: string
  checks: CheckSefaz[]
}

/**
 * ⭐ C3 — resposta ÚTIL: 137/138 do distNSU · 656 de sequência adotado (SALTO) · consNSU do lote com 137/138.
 * ⭐ v4 · parte 2 (R232 ③ · R234 ①, 24/12) — é também a régua do "dia sem download" do gráfico: o dia em que o robô não
 * teve NENHUMA resposta útil. Uma régua só — o alarme S1 e o gráfico nunca discordam do que é "baixou".
 */
export function ondeRespostaUtil(companyId: string): Prisma.StockSefazLogWhereInput[] {
  return [
    { ...ondeConsultaDistNSU(companyId), cStat: { in: ['137', '138'] } },
    { companyId, cStat: 'SALTO' },
    { companyId, cStat: { in: ['137', '138'] }, xMotivo: { startsWith: PREFIXO_CONSNSU } },
  ]
}

export async function lerSaudeDoRobo(db: Db, companyId: string, agora: Date): Promise<LeituraDoRobo> {
  const dist = ondeConsultaDistNSU(companyId)
  const ultimaBoaRow = await db.stockSefazLog.findFirst({
    where: { criadoEm: { lte: agora }, OR: ondeRespostaUtil(companyId) },
    orderBy: { criadoEm: 'desc' }, select: { criadoEm: true },
  })
  const ultimaBoa = ultimaBoaRow?.criadoEm ?? null
  const [recusas, recusasHoje, aBuscar, aBuscarParados, falharam, saltos, cert] = await Promise.all([
    db.stockSefazLog.count({ where: { ...dist, cStat: '656', criadoEm: { lte: agora, ...(ultimaBoa ? { gt: ultimaBoa } : {}) } } }),
    db.stockSefazLog.findMany({ where: { ...dist, cStat: '656', criadoEm: { gte: inicioDoDiaBR(agora), lte: agora } }, select: { xMotivo: true } }),
    db.stockSefazNsuPulado.count({ where: { companyId, estado: 'A_BUSCAR' } }),
    db.stockSefazNsuPulado.count({ where: { companyId, estado: 'A_BUSCAR', criadoEm: { lt: new Date(agora.getTime() - HORAS_PULADO_PARADO * H) } } }),
    db.stockSefazNsuPulado.count({ where: { companyId, estado: 'FALHOU' } }),
    db.stockSefazLog.findMany({ where: { companyId, cStat: 'SALTO', criadoEm: { gt: new Date(agora.getTime() - 24 * H), lte: agora } }, select: { nsuInicial: true, nsuFinal: true } }),
    db.stockCertificate.findFirst({ where: { companyId, status: 'ATIVO' }, orderBy: { validadeAte: 'desc' }, select: { validadeAte: true } }),
  ])
  const loteSuspenso = (await planoDoLote(db, companyId, agora)).acao === 'SUSPENSO'
  const horasSemBoa = ultimaBoa ? Math.floor((agora.getTime() - ultimaBoa.getTime()) / H) : null
  const maiorSalto24h = saltos.reduce((m, s) => Math.max(m, Number(s.nsuFinal || 0) - Number(s.nsuInicial || 0)), 0)
  const certDias = cert ? Math.floor((cert.validadeAte.getTime() - agora.getTime()) / (24 * H)) : null
  const recusasDeSequenciaHoje = recusasHoje.filter((l) => tipoDo656(l.xMotivo) === 'SEQUENCIA').length

  const checks: CheckSefaz[] = []
  if (horasSemBoa === null || horasSemBoa > HORAS_SEM_RESPOSTA_BOA) checks.push({ invariante: 'S1', nivel: 'erro', detalhe: horasSemBoa === null ? 'nenhuma resposta útil registrada (137/138 do download, 656 de sequência adotado ou lote com 137/138)' : `última resposta útil há ${horasSemBoa} h — mais de ${HORAS_SEM_RESPOSTA_BOA} h sem nota nova chegar` })
  if (aBuscarParados > 0 || falharam > 0) checks.push({ invariante: 'S3', nivel: 'erro', detalhe: `${aBuscarParados} NSU(s) pulado(s) "a buscar" há mais de ${HORAS_PULADO_PARADO} h · ${falharam} que falharam` })
  if (maiorSalto24h > SALTO_GRANDE) checks.push({ invariante: 'S4', nivel: 'aviso', detalhe: `o cursor saltou ${maiorSalto24h} NSUs de uma vez (mais de ${SALTO_GRANDE}) nas últimas 24 h` })
  if (certDias !== null && certDias <= DIAS_CERTIFICADO) checks.push({ invariante: 'S5', nivel: 'aviso', detalhe: `o certificado A1 vence em ${certDias} dia(s)` })
  if (loteSuspenso) checks.push({ invariante: 'S6', nivel: 'erro', detalhe: '3 lotes seguidos de pulados tomaram 656 — o lote está SUSPENSO (só o distNSU roda); tenta de novo sozinho 24 h depois do último 656, com orçamento 3' })

  const partes = [`SEFAZ · última resposta boa ${horasSemBoa === null ? 'nunca' : `há ${horasSemBoa} h`}`, `${recusas} recusas`, `${aBuscar} a buscar`]
  if (falharam > 0) partes.push(`${falharam} falharam`)
  if (maiorSalto24h > SALTO_GRANDE) partes.push(`salto de ${maiorSalto24h} NSUs`)
  if (certDias !== null && certDias <= DIAS_CERTIFICADO) partes.push(`certificado vence em ${certDias} dias`)
  if (loteSuspenso) partes.push('lote suspenso')
  const info = infoDasRecusas(recusasDeSequenciaHoje)
  return { companyId, ultimaBoa, horasSemBoa, recusas, aBuscar, aBuscarParados, falharam, maiorSalto24h, certDias, loteSuspenso, recusasDeSequenciaHoje, info, linha: partes.join(' · '), checks }
}

/**
 * ⭐ 23/12 (sprint "consertos do raio-x", D1) — O E-MAIL DO JUIZ DIZ O FATO: "N recusas de sequência hoje" (pino `juiz-s2`
 * da emenda 23/12). "Outro sistema" é suspeita, não fato: não entra em texto que a pessoa lê.
 */
export function infoDasRecusas(n: number): string | null {
  if (n <= 0) return null
  return `${n} ${n === 1 ? 'recusa' : 'recusas'} de sequência hoje`
}

/** D1 — todas as empresas que o robô atende (certificado ATIVO), a MESMA leitura. */
export async function checkSefaz(db: Db, agora: Date): Promise<LeituraDoRobo[]> {
  const ids = [...new Set((await db.stockCertificate.findMany({ where: { status: 'ATIVO' }, select: { companyId: true } })).map((c) => c.companyId))]
  const out: LeituraDoRobo[] = []
  for (const id of ids) out.push(await lerSaudeDoRobo(db, id, agora))
  return out
}

export type EnviarAlarme = (input: { assunto: string; html: string }) => Promise<{ ok: boolean; motivo?: string }>

export function emailDoIncidente(l: LeituraDoRobo, urlRecebimentos: string): { assunto: string; html: string } {
  const itens = l.checks.map((c) => `<li><b>${c.invariante}</b> — ${c.detalhe}</li>`).join('')
  return {
    assunto: `⛔ ${l.linha}`,
    html: `<p><b>${l.linha}</b></p><ul>${itens}</ul><p>Empresa ${l.companyId}. O robô da SEFAZ avisa uma vez por incidente; o juiz das 3h repete no relatório enquanto durar.</p><p><a href="${urlRecebimentos}">Abrir Recebimentos</a></p>`,
  }
}

/** D2 — uma vez por incidente. Devolve o que fez. */
export async function avisarIncidenteSefaz(input: { db: Db; companyId: string; agora: Date; enviar: EnviarAlarme; urlRecebimentos: string }): Promise<'ENVIADO' | 'FALHOU_ENVIO' | 'FIM' | 'NADA'> {
  const { db, companyId, agora } = input
  const l = await lerSaudeDoRobo(db, companyId, agora)
  const marca = await db.stockSefazLog.findFirst({ where: { companyId, cStat: { in: ['ALARME', 'ALARME_FIM'] } }, orderBy: { criadoEm: 'desc' }, select: { cStat: true } })
  const emIncidente = marca?.cStat === 'ALARME'
  // ⭐ C3/C4 — incidente é só GRAVE (S1 · S3 · S6); S4/S5 e a informação do S2 não abrem nem seguram incidente
  const graves = l.checks.filter(ehGrave)
  if (graves.length && !emIncidente) {
    const r = await input.enviar(emailDoIncidente(l, input.urlRecebimentos))
    if (!r.ok) return 'FALHOU_ENVIO' // não marca: tenta de novo na próxima rodada
    await db.stockSefazLog.create({ data: { criadoEm: agora, companyId, nsuInicial: '', nsuFinal: '', nDocs: 0, cStat: 'ALARME', xMotivo: `${l.linha} [${graves.map((c) => c.invariante).join(',')}]`.slice(0, 250), tempoMs: 0 } })
    return 'ENVIADO'
  }
  if (!graves.length && emIncidente) {
    await db.stockSefazLog.create({ data: { criadoEm: agora, companyId, nsuInicial: '', nsuFinal: '', nDocs: 0, cStat: 'ALARME_FIM', xMotivo: l.linha.slice(0, 250), tempoMs: 0 } })
    return 'FIM'
  }
  return 'NADA'
}
