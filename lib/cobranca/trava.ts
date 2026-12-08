// ⭐ TRAVA DE CONCORRÊNCIA DOS CRONS (Sprint Admin 3, 07/12/2026). Dois não rodam juntos.
// A linha (travas_de_cron) vale até `ate`; vencida, o próximo toma a vez — processo morto não trava pra sempre.
// Tomar = INSERT (a PK segura a corrida) ou UPDATE condicionado a `ate < agora` (só um vence).
import type { PrismaClient } from '@prisma/client'

export async function tomarTrava(db: PrismaClient, nome: string, dono: string, agora: Date, duracaoMs: number): Promise<boolean> {
  const ate = new Date(agora.getTime() + duracaoMs)
  const r = await db.travaDeCron.updateMany({ where: { nome, ate: { lt: agora } }, data: { dono, ate } })
  if (r.count === 1) return true
  try {
    await db.travaDeCron.create({ data: { nome, dono, ate } })
    return true
  } catch (e) {
    if ((e as { code?: string })?.code === 'P2002') return false // outro está com ela e ela não venceu
    throw e
  }
}

/** devolve só se ainda é o dono (quem estourou o prazo e perdeu a vez não solta a do outro) */
export async function soltarTrava(db: PrismaClient, nome: string, dono: string): Promise<void> {
  await db.travaDeCron.deleteMany({ where: { nome, dono } })
}

export async function comTrava<T>(
  db: PrismaClient, nome: string, dono: string, agora: Date, duracaoMs: number, fn: () => Promise<T>,
): Promise<{ rodou: true; resultado: T } | { rodou: false }> {
  if (!(await tomarTrava(db, nome, dono, agora, duracaoMs))) return { rodou: false }
  try {
    return { rodou: true, resultado: await fn() }
  } finally {
    await soltarTrava(db, nome, dono)
  }
}
