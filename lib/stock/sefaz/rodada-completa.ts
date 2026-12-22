// ⭐⭐ C2 (sprint "conserto único", 22/12/2026 — decisão 5 do dono) — A RODADA SAI ASSIM QUE A ESPERA VENCE.
// Caso medido em 22/12: o 656 bloqueia até o minuto 01 e a linha horária roda no minuto 00 — perdia a hora por 1 minuto e
// só rodava 2 h depois (06·08·10·…·20). Agora a linha de 5 min (scripts/cron-sefaz-manifestacoes.ts) também dispara a
// rodada do download quando o bloqueio E a espera de 61 min desde a última consulta já venceram → ~65 min entre rodadas.
// A linha horária fica (crontab não muda). As DUAS passam por AQUI, com a MESMA trava de instância única (arquivo com
// O_EXCL + pid): nunca 2 rodadas ao mesmo tempo. A ordem da rodada FICA: lote dos pulados → distNSU (C1).
import { openSync, closeSync, writeSync, readFileSync, unlinkSync, statSync } from 'node:fs'
import type { PrismaClient } from '@prisma/client'
import { runSefazDownload } from './download'
import { garantirCienciaPendentes } from './garantir-ciencia'
import { runBuscarPulados } from './pulados'
import { rodadaDoRobo } from './rodada'
import { avisarIncidenteSefaz, type EnviarAlarme } from './alarme'

/** a espera depois de qualquer consulta do robô (a mesma folga de 1 min do bloqueio pós-656) */
export const ESPERA_ENTRE_RODADAS_MIN = 61
export const TRAVA_DA_RODADA = '/tmp/conta-ia-sefaz-rodada.lock'
/** trava velha (processo morto ou > 30 min) é descartada — uma rodada leva ~1 min */
const TRAVA_VELHA_MS = 30 * 60_000

export type Gatilho = 'HORA' | 'ESPERA_VENCIDA'

/** PURO — a espera venceu? (sem bloqueio vigente E ≥ 61 min desde a última consulta) */
export function esperaVencida(state: { blockedUntil: Date | null; lastRunAt: Date | null } | null, agora: Date): boolean {
  if (!state) return false
  if (state.blockedUntil && state.blockedUntil.getTime() > agora.getTime()) return false
  return !state.lastRunAt || agora.getTime() - state.lastRunAt.getTime() >= ESPERA_ENTRE_RODADAS_MIN * 60_000
}

/** a trava de instância única: devolve o "soltar" ou null se outra rodada está em curso */
export function pegarTrava(caminho = TRAVA_DA_RODADA, agora = Date.now()): (() => void) | null {
  const tentar = () => {
    const fd = openSync(caminho, 'wx')
    writeSync(fd, String(process.pid)); closeSync(fd)
    return () => { try { if (readFileSync(caminho, 'utf8') === String(process.pid)) unlinkSync(caminho) } catch { /* já saiu */ } }
  }
  try { return tentar() } catch { /* existe: velha? */ }
  try {
    const pid = Number(readFileSync(caminho, 'utf8'))
    let vivo = false
    try { if (pid > 0) { process.kill(pid, 0); vivo = true } } catch { vivo = false }
    if (vivo && agora - statSync(caminho).mtimeMs < TRAVA_VELHA_MS) return null
    unlinkSync(caminho)
    return tentar()
  } catch { return null }
}

export interface DependenciasDaRodada {
  db: PrismaClient
  agora: () => Date
  enviarAlarme: EnviarAlarme
  base: string
  log: (linha: string) => void
  erro: (linha: string) => void
  /** os fios reais por padrão; o teste injeta */
  lote?: (companyId: string) => ReturnType<typeof runBuscarPulados>
  download?: (companyId: string) => ReturnType<typeof runSefazDownload>
  ciencia?: (companyId: string) => ReturnType<typeof garantirCienciaPendentes>
  trava?: string
}

/** A rodada do robô pra uma empresa: lote → distNSU → Ciência das resumo-only → alarme (uma vez por incidente). */
export async function rodadaCompletaDaEmpresa(d: DependenciasDaRodada, companyId: string, stamp: string): Promise<void> {
  const lote = d.lote ?? ((id: string) => runBuscarPulados({ companyId: id }))
  const download = d.download ?? ((id: string) => runSefazDownload({ companyId: id }))
  const ciencia = d.ciencia ?? ((id: string) => garantirCienciaPendentes({ companyId: id, db: d.db }))
  const rod = await rodadaDoRobo({ db: d.db, companyId, agora: d.agora(), lote: () => lote(companyId), download: () => download(companyId) })
  if ('erro' in rod.lote) d.erro(`[sefaz ${stamp}] ${companyId}: pulados ERRO (o distNSU seguiu) ${rod.lote.erro}`)
  else if (rod.lote.parouPor !== 'NADA_A_BUSCAR') {
    const b = rod.lote
    const tipos = Object.entries(b.porTipo).map(([t, n]) => `${n} ${t}`).join(' · ') || '—'
    d.log(`[sefaz ${stamp}] ${companyId}: pulados — orçamento ${b.orcamentoDoLote ?? '—'} · ${b.buscados} buscado(s) · ${b.recuperados} recuperado(s) (${tipos}) · ${b.naoExiste} não existe(m) · ${b.falhas} falha(s) · parou: ${b.parouPor}`)
  }
  try {
    if ('erro' in rod.download) throw new Error(rod.download.erro)
    const r = rod.download
    d.log(`[sefaz ${stamp}] ${companyId}: cStat ${r.cStat} · ${r.paginas}pág · ${r.totalDocs}docs · novas ${r.novas} · hist ${r.historicas}${r.blocked ? ` · BLOQUEADO até ${r.bloqueadoAte}` : ''}`)
    // CIÊNCIA das resumo-only (fix da Focatto, 23/08): sem ela a SEFAZ nunca entrega o XML completo. Idempotente.
    const c = await ciencia(companyId)
    if (c.candidatas > 0) {
      d.log(`[sefaz ${stamp}] ${companyId}: ciência — ${c.candidatas} resumo-only · ${c.enviadas} enviada(s) · ${c.jaManifestadas} já ok · ${c.desistidas} desistida(s) · ${c.erros.length} erro(s)`)
      for (const e of c.erros) d.erro(`[sefaz ${stamp}]   ciência FALHOU ${e.emitNome ?? e.chave}: ${e.cStat ?? ''} ${e.motivo}`)
    }
    // ⛔ as manifestações conclusivas NÃO moram aqui: só a linha de 5 min envia (decisão do dono, 13/12).
  } catch (e) {
    d.erro(`[sefaz ${stamp}] ${companyId}: ERRO ${(e as Error).message}`)
  }
  try {
    const a = await avisarIncidenteSefaz({ db: d.db, companyId, agora: d.agora(), enviar: d.enviarAlarme, urlRecebimentos: `${d.base}/empresas/${companyId}/estoque/recebimentos` })
    if (a !== 'NADA') d.log(`[sefaz ${stamp}] ${companyId}: alarme — ${a}`)
  } catch (e) {
    d.erro(`[sefaz ${stamp}] ${companyId}: alarme ERRO ${(e as Error).message}`)
  }
}

/**
 * O robô: as empresas com certificado ATIVO. `HORA` (a linha horária) roda todas, como sempre; `ESPERA_VENCIDA` (a linha
 * de 5 min) só as que têm a espera vencida — e não faz NADA (nem log) quando nenhuma tem. Uma empresa falhando não para as outras.
 */
export async function rodarRoboDaSefaz(d: DependenciasDaRodada, gatilho: Gatilho): Promise<{ rodou: string[]; travado: boolean }> {
  const certs = await d.db.stockCertificate.findMany({ where: { status: 'ATIVO' }, select: { companyId: true } })
  let ids = [...new Set(certs.map((c) => c.companyId))]
  if (gatilho === 'ESPERA_VENCIDA') {
    const agora = d.agora()
    const estados = await d.db.stockSefazState.findMany({ where: { companyId: { in: ids } }, select: { companyId: true, blockedUntil: true, lastRunAt: true } })
    ids = estados.filter((s) => esperaVencida(s, agora)).map((s) => s.companyId)
    if (!ids.length) return { rodou: [], travado: false }
  }
  const soltar = pegarTrava(d.trava)
  const stamp = d.agora().toISOString()
  if (!soltar) {
    d.log(`[sefaz ${stamp}] rodada já em curso (${gatilho === 'HORA' ? 'linha horária' : 'espera vencida'}) — esta não roda`)
    return { rodou: [], travado: true }
  }
  try {
    d.log(`[sefaz ${stamp}] ${ids.length} empresa(s) com cert ativo${gatilho === 'ESPERA_VENCIDA' ? ' · disparada pela espera vencida' : ''}`)
    for (const id of ids) await rodadaCompletaDaEmpresa(d, id, stamp)
    return { rodou: ids, travado: false }
  } finally {
    soltar()
  }
}
