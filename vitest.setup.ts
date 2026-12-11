// Setup do vitest — roda ANTES de qualquer arquivo de teste.
//
// Única função: impedir que a suíte encoste em banco real. Ver
// `lib/testing/guard-banco-de-teste.ts` pro porquê (30 perfis e 18 cartões criados em
// produção em 08/08/2026 por um `npx vitest` rodado dentro do servidor).
//
// ⚠️ Lê o `.env` na mão de propósito: o projeto NÃO tem `dotenv` como dependência (o
// Next carrega env por conta própria). Puxar um pacote novo só pro guard seria trocar
// uma trava simples por uma dependência a manter — e o guard precisa ser a coisa mais
// difícil de quebrar do repositório.
//
// ⚠️ E lê o arquivo ANTES de olhar `process.env`: o Prisma vai carregar o `.env` quando
// o primeiro teste de integração instanciar o client, então é o VALOR DO ARQUIVO que
// decide o destino real — checar só `process.env` daria verde num shell limpo.

import { readFileSync } from 'node:fs'
import { vi } from 'vitest'
import { resolve } from 'node:path'
import { assertBancoDeTeste } from './lib/testing/guard-banco-de-teste'

function lerDatabaseUrlDoEnv(): string | undefined {
  try {
    const txt = readFileSync(resolve(process.cwd(), '.env'), 'utf-8')
    for (const linha of txt.split('\n')) {
      const t = linha.trim()
      if (!t || t.startsWith('#')) continue
      const i = t.indexOf('=')
      if (i < 0) continue
      if (t.slice(0, i).trim() !== 'DATABASE_URL') continue
      return t.slice(i + 1).trim().replace(/^["']|["']$/g, '')
    }
  } catch {
    // sem .env (CI limpo) — cai no process.env
  }
  return undefined
}

assertBancoDeTeste(lerDatabaseUrlDoEnv() ?? process.env.DATABASE_URL)

/**
 * ⭐⭐ ESTABILIZAR (10/12/2026) — O RELÓGIO SIMULADO DA SUÍTE: `RELOGIO_DA_SUITE=<ISO com fuso>` faz a rodada
 * inteira acreditar que "agora" é aquele instante (o tempo ANDA a partir dele: `shouldAdvanceTime`, senão
 * `createdAt` empatava). Serve pra caçar BOMBA DE CALENDÁRIO: teste que só passa em certa hora/dia. A prova do
 * sprint roda a suíte em 3 horários perigosos (meio-dia · 21h30 · 23h59 de fim de mês) e exige 0 vermelhos.
 * ⚠️ Só o `Date` é falso: timers, I/O e o Prisma seguem reais.
 */
const RELOGIO = process.env.RELOGIO_DA_SUITE
if (RELOGIO) {
  const t = Date.parse(RELOGIO)
  if (Number.isNaN(t)) throw new Error(`RELOGIO_DA_SUITE inválido: ${RELOGIO}`)
  /**
   * ⚠️ Um relógio por PROCESSO, como na vida real: cada worker ganha um deslocamento aleatório DENTRO DO MESMO
   * minuto (sem isto todos os workers nasciam no mesmo milissegundo e os CNPJs feitos de `Date.now()` colidiam),
   * e o tempo é MONOTÔNICO entre os arquivos do mesmo worker (a hora real vem do `performance`, que não é falso).
   */
  const real = () => performance.timeOrigin + performance.now()
  const g = globalThis as { __deslocamentoDaSuite?: number }
  g.__deslocamentoDaSuite ??= t + Math.floor(Math.random() * 50_000) - real()
  vi.useFakeTimers({ toFake: ['Date'], shouldAdvanceTime: true, advanceTimeDelta: 1 }) // passo de 1 ms, como o relógio real (20 ms empatava o rastro)
  vi.setSystemTime(real() + g.__deslocamentoDaSuite)
  // o banco no MESMO relógio: todo PrismaClient (o da casa e os dos testes) carimba as datas pelo `Date` da suíte
  vi.doMock('@prisma/client', async (importOriginal) => {
    const real = await importOriginal<typeof import('@prisma/client')>()
    const { camposDoRelogio, comRelogioDaSuite } = await import('./lib/testing/relogio-da-suite')
    const campos = camposDoRelogio(real.Prisma.dmmf as never)
    class PrismaClientNoRelogio extends real.PrismaClient {
      constructor(...a: ConstructorParameters<typeof real.PrismaClient>) {
        super(...a)
        return comRelogioDaSuite(this as never, campos)
      }
    }
    return { ...real, PrismaClient: PrismaClientNoRelogio }
  })
}
