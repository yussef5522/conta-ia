// ⭐⭐ R191 ③ — O "NÃO É PAR" FICA GRAVADO (lei docs/recebimentos-referencia-v3.html · emenda v3.1, 14/12).
//
// O dono diz no ⋯ de qualquer uma das duas linhas que a venda e a devolução NÃO são par. A decisão vira um fato
// datado em `stock_nfe_nao_e_par` e a natureza (`natureza.ts`) passa a ignorar aquele par: a venda volta pro
// trilho de compra, a devolução fica como "devolução". Desfazer = o MESMO registro ganha `desfeitaEm`.
//
// ⛔ PORTA ÚNICA: a tela, a rota e o teste gravam por aqui. O servidor RECALCULA o par (nunca confia na tela):
//    só se nega um par que os detectores ainda acham.
// ⛔ Nada aqui arquiva, estorna ou fala com a SEFAZ.
import type { PrismaClient, Prisma } from '@prisma/client'
import { prisma as defaultPrisma } from '@/lib/db'
import { acharPar, chaveDoNaoEPar } from './natureza'
import { notaParaNatureza } from './arquivar'
import { StatusDaNotaError } from './guarda-status'

type Db = PrismaClient | Prisma.TransactionClient

/** As chaves dos "não é par" VIVOS que tocam estas notas. */
export async function naoEParVivos(db: Db, companyId: string, nfeIds: string[]): Promise<Set<string>> {
  if (!nfeIds.length) return new Set()
  const rows = await db.stockNfeNaoEPar.findMany({
    where: { companyId, ativa: { not: null }, OR: [{ nfeId: { in: nfeIds } }, { outraNfeId: { in: nfeIds } }] },
    select: { ativa: true },
  })
  return new Set(rows.map((r) => r.ativa!))
}

export async function marcarNaoEPar(input: { companyId: string; nfeId: string; outraNfeId: string; userId?: string | null }, db: PrismaClient = defaultPrisma): Promise<{ id: string }> {
  const [a, b] = await Promise.all([notaParaNatureza(db, input.companyId, input.nfeId), notaParaNatureza(db, input.companyId, input.outraNfeId)])
  if (!a || !b) throw new StatusDaNotaError('Nota não encontrada nesta empresa.', 404)
  const par = acharPar(a, [a, b])
  if (!par || par.outraId !== b.id) throw new StatusDaNotaError('Estas duas notas não formam um par.', 422)
  const dev = par.ladoDevolucao === 'ESTA' ? a : b
  const outra = dev === a ? b : a
  const ativa = chaveDoNaoEPar(a.id, b.id)
  const ja = await db.stockNfeNaoEPar.findFirst({ where: { companyId: input.companyId, ativa }, select: { id: true } })
  if (ja) return ja // idempotente: o segundo clique não cria outro
  return db.stockNfeNaoEPar.create({
    data: { companyId: input.companyId, nfeId: dev.id, outraNfeId: outra.id, prova: par.prova, criadoPorId: input.userId ?? null, ativa },
    select: { id: true },
  })
}

export async function desfazerNaoEPar(input: { companyId: string; nfeId: string; outraNfeId: string; userId?: string | null }, db: PrismaClient = defaultPrisma): Promise<{ desfeitos: number }> {
  const r = await db.stockNfeNaoEPar.updateMany({
    where: { companyId: input.companyId, ativa: chaveDoNaoEPar(input.nfeId, input.outraNfeId) },
    data: { ativa: null, desfeitaEm: new Date(), desfeitaPorId: input.userId ?? null },
  })
  if (r.count !== 1) throw new StatusDaNotaError('Este "não é par" já foi desfeito.', 409)
  return { desfeitos: r.count }
}
