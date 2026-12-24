// ⭐⭐ SPRINT "CONSERTO ÚNICO" (22/12/2026) — PARTE C: o robô com outro sistema na fila (decisão 5 do dono).
// C2 a rodada sai assim que a espera vence (linha de 5 min) · nunca dentro do bloqueio · nunca 2 ao mesmo tempo
// C4 o selo do juiz e o assunto do e-mail · C5 o lote suspenso tenta sozinho 24 h depois · C6 Ciência com 573.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { existsSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { prisma } from '@/lib/db'
import { esperaVencida, pegarTrava, rodarRoboDaSefaz, type DependenciasDaRodada } from '../rodada-completa'
import { planoDoLote, buscarPulados, registrarPulados, HORAS_DA_SUSPENSAO } from '../pulados'
import { lerSaudeDoRobo, seloDoJuiz, avisarIncidenteSefaz } from '../alarme'
import { buildJudgeAlertEmail } from '@/lib/loans/judge-alert-email'
import { garantirCienciaPendentes } from '../garantir-ciencia'
import { EVENTO_OK } from '../recepcao-evento'
import type { SefazResponse } from '../parse-response'

const CNPJ = '88123456000696'
let companyId = ''
let dir = ''
const H = 3_600_000
const T0 = new Date('2026-12-22T23:05:00Z') // 20:05 BRT
const pad = (n: number) => String(n).padStart(15, '0')
const r656: SefazResponse = { cStat: '656', xMotivo: 'Rejeicao: Consumo Indevido', ultNSU: '', maxNSU: '', docs: [] }
const r137: SefazResponse = { cStat: '137', xMotivo: 'Nenhum documento localizado', ultNSU: pad(16900), maxNSU: pad(16900), docs: [] }
const em = (h: number) => new Date(T0.getTime() + h * H)
const vazioDoBuscador = { buscados: 0, recuperados: 0, naoExiste: 0, falhas: 0, porTipo: {}, parouPor: 'NADA_A_BUSCAR' as const }
const downloadFalso = { cStat: '137', paginas: 1, totalDocs: 0, novas: 0, historicas: 0, blocked: false } as never

function deps(agora: Date, conta: { lote: number; download: number }, log: string[] = []): DependenciasDaRodada {
  return {
    db: prisma, agora: () => agora, enviarAlarme: async () => ({ ok: true }), base: 'http://x', log: (x) => log.push(x), erro: (x) => log.push(x),
    // ⭐ escopado (23/12, v4 p1): o robô é cron GLOBAL (toda empresa com certificado ATIVO no banco) — outro arquivo rodando
    // junto tem empresa com certificado; o teste conta SÓ a empresa dele (TEARDOWN ESCOPADO vale pra afirmação também)
    lote: async (id) => { if (id === companyId) conta.lote++; return vazioDoBuscador },
    download: async (id) => { if (id === companyId) conta.download++; return downloadFalso },
    ciencia: async () => ({ candidatas: 0, enviadas: 0, jaManifestadas: 0, desistidas: 0, erros: [] }),
    trava: join(dir, 'rodada.lock'),
  }
}

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'robo-f-'))
  await prisma.company.deleteMany({ where: { cnpj: CNPJ } })
  companyId = (await prisma.company.create({ data: { cnpj: CNPJ, name: 'ROBO-F' } })).id
  await prisma.stockCertificate.create({ data: { companyId, pfxCipher: 'x', senhaCipher: 'x', cnpj: CNPJ, validadeDe: em(-5000), validadeAte: em(5000), status: 'ATIVO' } })
  await prisma.stockSefazState.create({ data: { companyId, dataCorte: new Date('2026-08-20T03:00:00Z'), ultNSU: pad(16900), maxNSU: pad(16884) } })
})
afterEach(async () => {
  rmSync(dir, { recursive: true, force: true })
  for (const t of ['stockSefazLog', 'stockSefazState', 'stockSefazNsuPulado', 'stockSefazEvent', 'stockCertificate', 'stockNfe'] as const) {
    // @ts-expect-error dinâmico
    await prisma[t].deleteMany({ where: { companyId } })
  }
  await prisma.company.deleteMany({ where: { id: companyId } })
})

describe('C2 — a rodada sai assim que a espera vence', () => {
  it('a régua pura: dentro do bloqueio NUNCA; 60 min depois da última consulta ainda não; 61 sim', () => {
    expect(esperaVencida({ blockedUntil: new Date(T0.getTime() + 60_000), lastRunAt: em(-2) }, T0)).toBe(false)
    expect(esperaVencida({ blockedUntil: em(-0.01), lastRunAt: new Date(T0.getTime() - 60 * 60_000) }, T0)).toBe(false)
    expect(esperaVencida({ blockedUntil: em(-0.01), lastRunAt: new Date(T0.getTime() - 61 * 60_000) }, T0)).toBe(true)
    expect(esperaVencida(null, T0)).toBe(false)
  })

  it('a linha de 5 min: bloqueado até 21:01 → às 20:05 não faz NADA (nem log); às 21:05 a rodada inteira sai (lote → distNSU), uma vez', async () => {
    await prisma.stockSefazState.update({ where: { companyId }, data: { blockedUntil: em(56 / 60), lastRunAt: em(-5 / 60) } })
    const c = { lote: 0, download: 0 }, log: string[] = []
    const r0 = await rodarRoboDaSefaz(deps(T0, c, log), 'ESPERA_VENCIDA')
    expect([r0.rodou.includes(companyId), r0.travado]).toEqual([false, false])
    expect([c, log.filter((l) => l.includes(companyId))]).toEqual([{ lote: 0, download: 0 }, []])
    const r = await rodarRoboDaSefaz(deps(em(1), c, log), 'ESPERA_VENCIDA')
    expect(r.rodou).toContain(companyId)
    expect(c).toEqual({ lote: 1, download: 1 })
    expect(log.some((l) => l.includes('disparada pela espera vencida'))).toBe(true)
  })

  it('nunca 2 rodadas ao mesmo tempo: com a trava de outra rodada VIVA, nem a linha horária nem a de 5 min rodam; trava de processo morto é descartada', async () => {
    const d = deps(em(2), { lote: 0, download: 0 })
    writeFileSync(d.trava!, String(process.pid)) // "outra" rodada viva (este processo existe)
    expect(await rodarRoboDaSefaz(d, 'HORA')).toEqual({ rodou: [], travado: true })
    expect(await rodarRoboDaSefaz(d, 'ESPERA_VENCIDA')).toEqual({ rodou: [], travado: true })
    writeFileSync(d.trava!, '999999') // processo que não existe
    const soltar = pegarTrava(d.trava!)
    expect(soltar).not.toBeNull()
    expect(pegarTrava(d.trava!)).toBeNull() // segunda pegada enquanto a primeira vive
    soltar!()
    expect(existsSync(d.trava!)).toBe(false)
  })
})

describe('C3/C4 — o alarme pelo resultado e o selo do juiz', () => {
  it('S2 não é mais alarme: o 656 de sequência ADOTADO conta como resposta útil, o incidente S2 fecha (ALARME_FIM) e o selo fica ✓', async () => {
    // o incidente aberto às 16:00 de 22/12 [S2] e as rodadas do dia: 656 de sequência + SALTO adotado
    await prisma.stockSefazLog.create({ data: { companyId, criadoEm: em(-7), cStat: 'ALARME', xMotivo: 'SEFAZ · … [S2]', nsuInicial: '', nsuFinal: '' } })
    for (const h of [-3, -1]) {
      await prisma.stockSefazLog.create({ data: { companyId, criadoEm: em(h), cStat: '656', xMotivo: 'Rejeicao: Consumo Indevido (Deve ser utilizado o ultNSU nas solicitacoes subsequentes. Tente apos 1 hora)', nsuInicial: pad(16892), nsuFinal: pad(16895) } })
      await prisma.stockSefazLog.create({ data: { companyId, criadoEm: em(h), cStat: 'SALTO', xMotivo: 'cursor adotado do 656 de sequência', nsuInicial: pad(16892), nsuFinal: pad(16895) } })
    }
    const l = await lerSaudeDoRobo(prisma, companyId, T0)
    expect(l.checks).toEqual([])
    expect(l.info).toBe('2 recusas de sequência hoje')
    expect(seloDoJuiz(true, [])).toBe('✓ OK')
    expect(await avisarIncidenteSefaz({ db: prisma, companyId, agora: T0, enviar: async () => ({ ok: true }), urlRecebimentos: 'x' })).toBe('FIM')
  })

  it('S1 · S3 · S6 derrubam o selo e vão NA FRENTE do assunto; S4/S5 e a informação não', () => {
    expect(seloDoJuiz(true, ['S1'])).toBe('✗ FALHA')
    expect(seloDoJuiz(false, [])).toBe('✗ FALHA')
    const base = { runAt: T0, totalContracts: 11, totalFail: 0, balanceIssues: 0, byCompany: [], sharedTx: [], balanceChecks: [], juizUrl: 'x' }
    expect(buildJudgeAlertEmail({ ...base, sefazGraves: ['S1', 'S3'], infraChecks: [{ invariante: 'S1', nivel: 'erro', detalhe: 'a' }] }).subject).toMatch(/^⛔ SEFAZ S1 · S3 — 🔴 Juiz de módulo/)
    expect(buildJudgeAlertEmail({ ...base, sefazGraves: [], infraChecks: [{ invariante: 'SEFAZ', nivel: 'aviso', detalhe: '7 recusas de sequência hoje' }] }).subject).toMatch(/^🔴 Juiz de módulo/)
  })

  it('S3: pulado "a buscar" há mais de 6 h acusa (grave); com 5 h não', async () => {
    await prisma.stockSefazLog.create({ data: { companyId, criadoEm: em(-1), cStat: '137', xMotivo: 'Nenhum documento localizado', nsuInicial: pad(16900), nsuFinal: pad(16900) } })
    await prisma.stockSefazNsuPulado.create({ data: { companyId, nsu: pad(16896), origem: 'SEQUENCIA_656', criadoEm: em(-5) } })
    expect((await lerSaudeDoRobo(prisma, companyId, T0)).checks).toEqual([])
    await prisma.stockSefazNsuPulado.updateMany({ where: { companyId }, data: { criadoEm: em(-7) } })
    expect((await lerSaudeDoRobo(prisma, companyId, T0)).checks.map((c) => `${c.invariante}:${c.nivel}`)).toEqual(['S3:erro'])
  })
})

describe('C5 — o lote suspenso se destrava sozinho', () => {
  const lote = (agora: Date, resp: SefazResponse) => buscarPulados({ companyId, agora, dormir: async () => {}, consultar: async () => resp })
  const liberar = () => prisma.stockSefazState.update({ where: { companyId }, data: { blockedUntil: null } })
  const distNoLog = (quando: Date) => prisma.stockSefazLog.create({ data: { companyId, criadoEm: quando, cStat: '137', xMotivo: 'Nenhum documento localizado', nsuInicial: pad(16900), nsuFinal: pad(16900) } })

  it('3 × 656 = suspenso · 23 h depois ainda suspenso · 24 h → tenta com orçamento 3 · limpo → sai da suspensão · 656 de novo → mais 24 h', async () => {
    await registrarPulados(prisma, companyId, Array.from({ length: 20 }, (_, i) => 16901 + i), 'SEQUENCIA_656')
    for (const h of [0, 2, 4]) { await lote(em(h), r656); await liberar(); await distNoLog(em(h + 1)) }
    expect(await planoDoLote(prisma, companyId, em(4 + 23))).toEqual({ acao: 'SUSPENSO' })
    expect(await planoDoLote(prisma, companyId, em(4 + HORAS_DA_SUSPENSAO + 0.05))).toEqual({ acao: 'RODA', orcamento: 3 })
    const tentativa = await lote(em(28.05), r137)
    expect([tentativa.buscados, tentativa.orcamentoDoLote]).toEqual([3, 3])
    expect((await planoDoLote(prisma, companyId, em(29))).acao).toBe('RODA')
    // de novo 3 × 656 → suspenso; a tentativa seguinte com 656 empurra mais 24 h
    for (const h of [30, 32, 34]) { await lote(em(h), r656); await liberar(); await distNoLog(em(h + 1)) }
    expect(await planoDoLote(prisma, companyId, em(35))).toEqual({ acao: 'SUSPENSO' })
    await lote(em(34 + 24.05), r656); await liberar(); await distNoLog(em(34 + 24.5))
    expect(await planoDoLote(prisma, companyId, em(34 + 24 + 23))).toEqual({ acao: 'SUSPENSO' })
    expect(await planoDoLote(prisma, companyId, em(34 + 24 + 24.2))).toEqual({ acao: "RODA", orcamento: 3 })
  })
})

describe('C6 — Ciência que volta 573 (o outro sistema manifestou antes)', () => {
  it('573 é "evento ok" (vira ENVIADO); na rodada seguinte conta como JÁ MANIFESTADA e NÃO reenvia; a nota segue na fila esperando o XML', async () => {
    expect(EVENTO_OK.has('573')).toBe(true)
    const chave = '43261212345678000199550010000000011000000001'
    await prisma.stockNfe.create({ data: { companyId, chave, nsu: pad(16890), emitCnpj: '12345678000199', vNF: 10, tpNF: '1', status: 'AGUARDANDO_MERCADORIA', temXmlCompleto: false } })
    await prisma.stockSefazEvent.create({ data: { companyId, chave, tpEvento: '210210', nSeqEvento: 1, status: 'ENVIADO', cStat: '573', xMotivo: 'Rejeicao: Duplicidade de evento', tentativas: 1 } })
    const r = await garantirCienciaPendentes({ companyId, db: prisma })
    expect(r).toMatchObject({ candidatas: 1, enviadas: 0, jaManifestadas: 1, erros: [] })
    expect(await prisma.stockSefazEvent.count({ where: { companyId } })).toBe(1)
    expect((await prisma.stockNfe.findFirstOrThrow({ where: { companyId } })).status).toBe('AGUARDANDO_MERCADORIA')
  })
})
