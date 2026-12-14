// ⭐⭐ R178 ② — o miolo da migração AUTORIZADA das notas escondidas (decisão do dono, 13/12/2026).
// O script `scripts/r178-arquivar-as-escondidas.ts` é só a casca de CLI; a lógica (e a prova) mora aqui.
//
// ⛔ Trava de contagem E valor: o achado tem que bater EXATO com o esperado, senão aborta sem gravar.
// ⛔ SEM EVENTO SEFAZ: a contagem de `stock_sefaz_event` é conferida DENTRO da transação.
// ⛔ Tudo ou nada: uma transação só.
import type { PrismaClient } from '@prisma/client'
import { arquivarNaTransacao, type MotivoDeArquivo } from './arquivar'

export interface AlvoDaMigracao { nfeId: string; chave: string; motivo: string; centavos: number; recusaId: string }

export async function alvosDaMigracao(db: PrismaClient, companyId: string): Promise<AlvoDaMigracao[]> {
  const recusas = await db.stockNfeRecusa.findMany({ where: { companyId, reabertaEm: null }, orderBy: { criadoEm: 'asc' } })
  const notas = await db.stockNfe.findMany({ where: { companyId, id: { in: recusas.map((r) => r.nfeId) } }, select: { id: true, chave: true, status: true, vNF: true } })
  const porId = new Map(notas.map((x) => [x.id, x]))
  return recusas
    .filter((r) => porId.get(r.nfeId)?.status === 'AGUARDANDO_MERCADORIA')
    .map((r) => ({ nfeId: r.nfeId, chave: porId.get(r.nfeId)!.chave, motivo: r.motivo, centavos: Math.round((porId.get(r.nfeId)!.vNF ?? 0) * 100), recusaId: r.id }))
}

export class MigracaoAbortada extends Error { constructor(m: string) { super(`ABORTA: ${m}`); this.name = 'MigracaoAbortada' } }

export async function migrarEscondidas(db: PrismaClient, companyId: string, esperado: { n: number; centavos: number }, aplicar: boolean): Promise<{ alvos: AlvoDaMigracao[]; centavos: number; aplicou: boolean }> {
  const alvos = await alvosDaMigracao(db, companyId)
  const centavos = alvos.reduce((s, a) => s + a.centavos, 0)
  if (alvos.length !== esperado.n || centavos !== esperado.centavos) {
    throw new MigracaoAbortada(`esperado ${esperado.n} notas / ${esperado.centavos} centavos, achado ${alvos.length} / ${centavos}`)
  }
  if (!aplicar) return { alvos, centavos, aplicou: false }
  const eventosAntes = await db.stockSefazEvent.count({ where: { companyId } })
  await db.$transaction(async (tx) => {
    for (const a of alvos) {
      await arquivarNaTransacao(tx, { companyId, nfeId: a.nfeId, motivo: a.motivo as MotivoDeArquivo, recusaId: a.recusaId, origem: 'MIGRACAO_R178', userId: null })
    }
    const ev = await tx.stockSefazEvent.count({ where: { companyId } })
    if (ev !== eventosAntes) throw new MigracaoAbortada(`stock_sefaz_event mudou (${eventosAntes} → ${ev}) — nenhum evento pode nascer daqui`)
  }, { timeout: 60_000 })
  return { alvos, centavos, aplicou: true }
}
