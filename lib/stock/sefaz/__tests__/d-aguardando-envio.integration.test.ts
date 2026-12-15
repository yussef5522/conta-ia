// ⛔⛔ D (v3.1 fecho, 15/12 · lei docs/recebimentos-referencia-v3.html) — "AGUARDANDO ENVIO" SÓ CONTA O QUE A LINHA DE
// 5 MINUTOS VAI PEGAR. O caso: a Confirmação de 13/09 (M. Ivan) ficou PENDENTE sem `proximoRetry` — o processador nunca
// a pegaria e o cartão dizia "1 aguardando envio" pra sempre. A régua é UMA (`ondeALinhaPega`).
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { prisma } from '@/lib/db'
import { saudeDaSefaz, manifestacoesPorChave } from '../saude'
import { pendenciasDaLinha } from '../linha-de-manifestacoes'

const CNPJ = '88115115000171'
let companyId = ''
const ch = (n: number) => `43261288115115000171550010000${String(n).padStart(15, '0')}`.slice(0, 44)
const AGORA = new Date('2026-12-15T12:00:00Z')

beforeEach(async () => {
  await prisma.company.deleteMany({ where: { cnpj: CNPJ } })
  companyId = (await prisma.company.create({ data: { cnpj: CNPJ, name: 'D AGUARDANDO' } })).id
})
afterEach(async () => {
  await prisma.stockSefazEvent.deleteMany({ where: { companyId } })
  await prisma.company.deleteMany({ where: { id: companyId } })
})

describe('D — aguardando envio = o que a linha pega', () => {
  it('a órfã (PENDENTE sem horário) NÃO conta; a agendada conta; a NAO_ENVIADA sai da fila e diz por quê', async () => {
    await prisma.stockSefazEvent.create({ data: { companyId, chave: ch(1), tpEvento: '210200', status: 'PENDENTE', tentativas: 1, proximoRetry: null } }) // a órfã de 13/09
    expect((await saudeDaSefaz(prisma, companyId, AGORA)).manifestacoes.agendadas).toBe(0)
    await prisma.stockSefazEvent.create({ data: { companyId, chave: ch(2), tpEvento: '210220', status: 'PENDENTE', tentativas: 0, proximoRetry: new Date('2026-12-15T12:10:00Z') } })
    expect((await saudeDaSefaz(prisma, companyId, AGORA)).manifestacoes.agendadas).toBe(1)
    // a linha acorda pela MESMA régua (esta rodada: só o vencido; a de 12:10 ainda não)
    const antes = await pendenciasDaLinha(prisma, AGORA)
    expect(await pendenciasDaLinha(prisma, new Date('2026-12-15T12:11:00Z'))).toBe(antes + 1)
    await prisma.stockSefazEvent.create({ data: { companyId, chave: ch(3), tpEvento: '210220', status: 'NAO_ENVIADA', xMotivo: 'não enviada · prazo vencido', tentativas: 0, proximoRetry: null } })
    expect((await saudeDaSefaz(prisma, companyId, AGORA)).manifestacoes.agendadas).toBe(1)
    expect((await manifestacoesPorChave(prisma, companyId, [ch(3)])).get(ch(3))).toEqual({ estado: 'NAO_ENVIADA', tpEvento: '210220', motivo: 'não enviada · prazo vencido' })
  })
})
