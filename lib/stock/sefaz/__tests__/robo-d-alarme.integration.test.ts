// ⭐⭐ SPRINT "O ROBÔ QUE NÃO PARA CALADO" (22/12/2026) — PARTE D: nota parada vira alarme.
// O caso REAL reposto: último 138 em 16/12 21:00 BRT (17/12 00:00Z), depois 63 × 656 "use o ultNSU" de 2 em 2 h
// até 22/12 04:00 BRT — e nenhum alarme tocou (o juiz não olhava a SEFAZ; o cartão mostrava a hora do último 656).
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { prisma } from '@/lib/db'
import { checkSefaz, lerSaudeDoRobo, avisarIncidenteSefaz, type EnviarAlarme } from '../alarme'
import { saudeDaSefaz } from '../saude'
import { ddmmBR, hhmm } from '@/components/recebimentos/tipos'

const CNPJ = '88123456000353'
let companyId = ''
const AGORA = new Date('2026-12-22T07:00:05Z') // 22/12 04:00 BRT
const pad = (n: number) => String(n).padStart(15, '0')
const SEQ = 'Rejeicao: Consumo Indevido (Deve ser utilizado o ultNSU nas solicitacoes subsequentes. Tente apos 1 hora) · maxNSU=000000000000000'
const H = 3_600_000
const log = (criadoEm: Date, cStat: string, xMotivo = 'ok', ini = pad(16804), fim = pad(16882)) => prisma.stockSefazLog.create({ data: { companyId, criadoEm, cStat, xMotivo, nsuInicial: ini, nsuFinal: fim, nDocs: 0 } })
const certVenceEm = (dias: number) => prisma.stockCertificate.updateMany({ where: { companyId }, data: { validadeAte: new Date(AGORA.getTime() + dias * 24 * H + 60_000) } })

/** o caso real: 138 em 17/12 00:00:10Z e 63 recusas de sequência, de 2 em 2 h, terminando em AGORA */
async function reporCincoDiasDe656() {
  await log(new Date('2026-12-17T00:00:10Z'), '138', 'Documento(s) localizado(s)', pad(16801), pad(16804))
  for (let i = 62; i >= 0; i--) await log(new Date(AGORA.getTime() - i * 2 * H + 2_000 - 7_000), '656', SEQ)
}

beforeEach(async () => {
  await prisma.company.deleteMany({ where: { cnpj: CNPJ } })
  companyId = (await prisma.company.create({ data: { cnpj: CNPJ, name: 'ROBO-D' } })).id
  await prisma.stockSefazState.create({ data: { companyId, dataCorte: new Date('2026-08-20T03:00:00Z'), ultNSU: pad(16804), maxNSU: pad(16804) } })
  await prisma.stockCertificate.create({ data: { companyId, pfxCipher: 'x', senhaCipher: 'x', cnpj: CNPJ, validadeDe: new Date('2026-05-18T00:00:00Z'), validadeAte: new Date('2027-05-18T00:00:00Z'), status: 'ATIVO' } })
})
afterEach(async () => {
  for (const t of ['stockSefazLog', 'stockSefazState', 'stockSefazNsuPulado', 'stockCertificate'] as const) {
    // @ts-expect-error dinâmico
    await prisma[t].deleteMany({ where: { companyId } })
  }
  await prisma.company.deleteMany({ where: { id: companyId } })
})

describe('D1 — o juiz acusa a SEFAZ parada (o caso real reposto)', () => {
  // ⭐ EMENDA C3 (22/12, conserto único): o S2 deixou de ser alarme — vira INFORMAÇÃO ("outro sistema na fila · N hoje")
  it('5 dias de 656: FALHA S1 (sem resposta útil há 126 h); as recusas de sequência viram INFORMAÇÃO, não alarme; a linha é número', async () => {
    await reporCincoDiasDe656()
    const l = (await checkSefaz(prisma, AGORA)).find((x) => x.companyId === companyId)!
    expect(l.checks.map((c) => c.invariante)).toEqual(['S1'])
    expect(l.info).toBe('3 recusas de sequência hoje')
    expect(l.linha).toBe('SEFAZ · última resposta boa há 126 h · 63 recusas · 0 a buscar')
  })

  it('o lado SÃO (guard de 2 lados): última resposta boa há 1 h, nada a buscar, certificado longe → zero FALHA', async () => {
    await log(new Date(AGORA.getTime() - H), '137', 'Nenhum documento localizado')
    const l = await lerSaudeDoRobo(prisma, companyId, AGORA)
    expect(l.checks).toEqual([])
    expect(l.linha).toBe('SEFAZ · última resposta boa há 1 h · 0 recusas · 0 a buscar')
  })

  // ⭐ EMENDA C3 (22/12): S1 mede resposta ÚTIL — 137/138 do distNSU, 656 de sequência ADOTADO (SALTO) ou lote com 137/138
  it('6 h é o limite; resposta ÚTIL = distNSU 137/138 · SALTO adotado · consNSU do lote 137/138 — e NÃO a busca manual (consChNFe) nem a LACUNA', async () => {
    await log(new Date(AGORA.getTime() - 6 * H - 59 * 60_000), '137')
    expect((await lerSaudeDoRobo(prisma, companyId, AGORA)).checks).toEqual([])
    await prisma.stockSefazLog.deleteMany({ where: { companyId } })
    await log(new Date(AGORA.getTime() - 7 * H), '137')
    await log(new Date(AGORA.getTime() - H), '138', 'consChNFe 12345678: Documento localizado')
    await log(new Date(AGORA.getTime() - H), 'LACUNA', 'faltou NSU')
    expect((await lerSaudeDoRobo(prisma, companyId, AGORA)).checks.map((c) => c.invariante)).toEqual(['S1'])
    await log(new Date(AGORA.getTime() - H), '138', `consNSU ${pad(16805)}: Documento localizado`)
    expect((await lerSaudeDoRobo(prisma, companyId, AGORA)).checks).toEqual([])
    await prisma.stockSefazLog.deleteMany({ where: { companyId, xMotivo: { startsWith: 'consNSU' } } })
    await log(new Date(AGORA.getTime() - 2 * H), 'SALTO', 'cursor adotado do 656 de sequência', pad(16882), pad(16883))
    expect((await lerSaudeDoRobo(prisma, companyId, AGORA)).checks).toEqual([])
  })

  // ⭐ EMENDA C3 (22/12): S3 passou de 24 h pra 6 h; S4/S5 só informam (nível aviso — não derrubam o selo)
  it('S3 pulado parado > 6 h ou FALHOU · S4 salto > 200 · S5 certificado ≤ 30 dias — cada um com o seu lado são', async () => {
    await log(new Date(AGORA.getTime() - H), '137')
    await prisma.stockSefazNsuPulado.create({ data: { companyId, nsu: pad(16805), origem: 'CARGA_MANUAL', criadoEm: new Date(AGORA.getTime() - 5 * H) } })
    await log(new Date(AGORA.getTime() - 2 * H), 'SALTO', 'cursor adotado', pad(16804), pad(16882)) // 78: normal
    await certVenceEm(31)
    expect((await lerSaudeDoRobo(prisma, companyId, AGORA)).checks).toEqual([])

    await prisma.stockSefazNsuPulado.updateMany({ where: { companyId }, data: { criadoEm: new Date(AGORA.getTime() - 7 * H) } })
    await log(new Date(AGORA.getTime() - 2 * H), 'SALTO', 'cursor adotado', pad(16882), pad(17100)) // 218
    await certVenceEm(30)
    const l = await lerSaudeDoRobo(prisma, companyId, AGORA)
    expect(l.checks.map((c) => `${c.invariante}:${c.nivel}`)).toEqual(['S3:erro', 'S4:aviso', 'S5:aviso'])
    expect(l.linha).toBe('SEFAZ · última resposta boa há 1 h · 0 recusas · 1 a buscar · salto de 218 NSUs · certificado vence em 30 dias')

    await prisma.stockSefazNsuPulado.updateMany({ where: { companyId }, data: { criadoEm: AGORA, estado: 'FALHOU' } })
    expect((await lerSaudeDoRobo(prisma, companyId, AGORA)).checks.map((c) => c.invariante)).toContain('S3')
  })
})

describe('D2 — o robô avisa NA HORA, uma vez por incidente', () => {
  it('1ª condição → envia e marca ALARME · enquanto durar não repete · voltou ao normal → ALARME_FIM · parou de novo → envia de novo', async () => {
    const enviados: string[] = []
    const enviar: EnviarAlarme = async (m) => { enviados.push(m.assunto); return { ok: true } }
    const url = 'https://contaia.com.br/x'
    await reporCincoDiasDe656()
    expect(await avisarIncidenteSefaz({ db: prisma, companyId, agora: AGORA, enviar, urlRecebimentos: url })).toBe('ENVIADO')
    expect(enviados).toEqual(['⛔ SEFAZ · última resposta boa há 126 h · 63 recusas · 0 a buscar'])
    expect(await avisarIncidenteSefaz({ db: prisma, companyId, agora: new Date(AGORA.getTime() + H), enviar, urlRecebimentos: url })).toBe('NADA')
    expect(enviados).toHaveLength(1)
    await log(new Date(AGORA.getTime() + 2 * H), '137')
    expect(await avisarIncidenteSefaz({ db: prisma, companyId, agora: new Date(AGORA.getTime() + 2 * H + 60_000), enviar, urlRecebimentos: url })).toBe('FIM')
    expect(await avisarIncidenteSefaz({ db: prisma, companyId, agora: new Date(AGORA.getTime() + 10 * H), enviar, urlRecebimentos: url })).toBe('ENVIADO')
    expect(enviados).toHaveLength(2)
  })

  it('envio que falhou NÃO marca: tenta de novo na rodada seguinte', async () => {
    await reporCincoDiasDe656()
    let n = 0
    const falha: EnviarAlarme = async () => { n++; return { ok: false, motivo: 'sem destinatário' } }
    expect(await avisarIncidenteSefaz({ db: prisma, companyId, agora: AGORA, enviar: falha, urlRecebimentos: 'x' })).toBe('FALHOU_ENVIO')
    expect(await avisarIncidenteSefaz({ db: prisma, companyId, agora: AGORA, enviar: falha, urlRecebimentos: 'x' })).toBe('FALHOU_ENVIO')
    expect(n).toBe(2)
    expect(await prisma.stockSefazLog.count({ where: { companyId, cStat: 'ALARME' } })).toBe(0)
  })
})

describe('D3 — o cartão mostra a DATA quando o último download bom não é de hoje', () => {
  it('no caso real: a última consulta é um 656 de hoje, mas o número do cartão é o 138 de 16/12 21:00 (BRT), com a data', async () => {
    await reporCincoDiasDe656()
    const s = await saudeDaSefaz(prisma, companyId, AGORA)
    expect(s.ultimaConsulta?.cStat).toBe('656')
    expect(s.ultimoDownloadBom).toEqual({ em: '2026-12-17T00:00:10.000Z', ehHoje: false })
    expect(`${ddmmBR(s.ultimoDownloadBom!.em)} ${hhmm(s.ultimoDownloadBom!.em)}`).toBe('16/12 21:00')
  })

  it('download bom de hoje (dia do Brasil) → ehHoje, só a hora; SALTO/ALARME não contam como consulta', async () => {
    await log(new Date('2026-12-22T03:30:00Z'), '137') // 22/12 00:30 BRT
    await log(new Date('2026-12-22T06:00:00Z'), 'ALARME', 'x')
    const s = await saudeDaSefaz(prisma, companyId, AGORA)
    expect(s.ultimoDownloadBom).toEqual({ em: '2026-12-22T03:30:00.000Z', ehHoje: true })
    expect(s.ultimaConsulta?.cStat).toBe('137')
    expect(s.consultas24h).toBe(1)
    // 02:30Z de 22/12 ainda é 21/12 no Brasil → NÃO é de hoje
    await prisma.stockSefazLog.deleteMany({ where: { companyId } })
    await log(new Date('2026-12-22T02:30:00Z'), '137')
    expect((await saudeDaSefaz(prisma, companyId, AGORA)).ultimoDownloadBom?.ehHoje).toBe(false)
  })
})

// ⭐⭐ SPRINT "CONSERTOS DO RAIO-X" (23/12/2026) — D1: o e-mail do juiz diz o FATO. "Outro sistema" é suspeita, não fato:
// sai do e-mail, da tela e de todo texto que a pessoa lê. Pino `juiz-s2` da emenda 23/12 da lei do Recebimentos.
describe('D1 — a linha do S2 é só o fato', () => {
  it('o texto do pino da lei, e nenhum "outro sistema" no que a pessoa lê', async () => {
    const { readFileSync } = await import('node:fs')
    const { join } = await import('node:path')
    const lei = readFileSync(join(process.cwd(), 'docs/recebimentos-referencia-v3.html'), 'utf8')
    expect(lei.match(/juiz-s2: "([^"]+)"/)?.[1]).toBe('N recusas de sequência hoje')
    const { infoDasRecusas } = await import('../alarme')
    expect(infoDasRecusas(3)).toBe('3 recusas de sequência hoje')
    expect(infoDasRecusas(1)).toBe('1 recusa de sequência hoje')
    expect(infoDasRecusas(0)).toBeNull()
    for (const n of [0, 1, 3]) expect(infoDasRecusas(n) ?? '').not.toMatch(/outro sistema/i)
  })
})
