/**
 * ⭐⭐ R161 ⑪ — A NOTA MORA NA CONTA (11/12/2026, lei `docs/criar-referencia-v1-2.html`).
 *
 * Os bytes ficam NO BANCO (`anexos_de_conta.bytes`, bytea): herdam o `pg_dump`/restore que já existe —
 * nenhuma rotina nova de backup, nenhum arquivo solto no disco do servidor, nada no repo.
 *   · teto 10 MB (aqui E no CHECK da tabela);
 *   · tipo decidido pelos BYTES (assinatura do arquivo), nunca pelo nome nem pelo header do navegador;
 *   · uma nota, N contas: o anexo guarda o `grupo` (rateio/parcelas) — todas as irmãs abrem a MESMA nota;
 *   · SEM OCR: o anexo não preenche campo nenhum (lei do fato).
 */
import { createHash } from 'node:crypto'
import type { Prisma, PrismaClient } from '@prisma/client'
import type { AuthContext } from '@/lib/auth/rbac'
import { logAudit } from '@/lib/audit'

type Db = PrismaClient | Prisma.TransactionClient

export const TETO_DO_ANEXO = 10 * 1024 * 1024
export const TIPOS_DO_ANEXO = ['application/pdf', 'image/jpeg', 'image/png'] as const
export type TipoDoAnexo = (typeof TIPOS_DO_ANEXO)[number]

export class AnexoError extends Error {
  constructor(message: string, public code: string, public status = 422) { super(message); this.name = 'AnexoError' }
}

/** o tipo pelos bytes mágicos: %PDF · FF D8 FF · 89 50 4E 47 */
export function tipoPelosBytes(b: Uint8Array): TipoDoAnexo | null {
  if (b.length >= 4 && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46) return 'application/pdf'
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg'
  if (b.length >= 4 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png'
  return null
}

/** a empresa da conta (Transaction não tem companyId) + a chave da nota compartilhada */
export async function contaDoAnexo(db: Db, id: string) {
  const t = await db.transaction.findUnique({
    where: { id },
    select: {
      id: true, type: true, dueDate: true, grupoDaNota: true, installmentGroupId: true,
      supplier: { select: { companyId: true } }, employee: { select: { companyId: true } },
      category: { select: { companyId: true } }, bankAccount: { select: { companyId: true } },
    },
  })
  if (!t || t.type !== 'DEBIT' || !t.dueDate) return null
  const companyId = t.supplier?.companyId ?? t.employee?.companyId ?? t.category?.companyId ?? t.bankAccount?.companyId ?? null
  if (!companyId) return null
  return { id: t.id, companyId, grupo: t.grupoDaNota ?? t.installmentGroupId ?? null }
}

export interface AnexoMeta { id: string; nome: string; mime: string; tamanho: number; criadoEm: string }

export async function anexosDaConta(db: Db, conta: { id: string; companyId: string; grupo: string | null }): Promise<AnexoMeta[]> {
  const rs = await db.anexoDeConta.findMany({
    where: { companyId: conta.companyId, OR: [{ transactionId: conta.id }, ...(conta.grupo ? [{ grupo: conta.grupo }] : [])] },
    select: { id: true, nome: true, mime: true, tamanho: true, criadoEm: true },
    orderBy: { criadoEm: 'asc' },
  })
  return rs.map((r) => ({ ...r, criadoEm: r.criadoEm.toISOString() }))
}

export async function salvarAnexo(
  db: PrismaClient, ctx: AuthContext,
  conta: { id: string; companyId: string; grupo: string | null },
  arquivo: { nome: string; bytes: Uint8Array },
): Promise<AnexoMeta> {
  if (arquivo.bytes.length === 0) throw new AnexoError('Arquivo vazio.', 'VAZIO')
  if (arquivo.bytes.length > TETO_DO_ANEXO) throw new AnexoError('A nota passa de 10 MB.', 'GRANDE_DEMAIS', 413)
  const mime = tipoPelosBytes(arquivo.bytes)
  if (!mime) throw new AnexoError('Só PDF, JPG ou PNG.', 'TIPO')
  const nome = (arquivo.nome || 'nota').replace(/[\\/\u0000-\u001f]/g, '_').slice(0, 160).trim() || 'nota'
  const sha256 = createHash('sha256').update(arquivo.bytes).digest('hex')
  return db.$transaction(async (trx) => {
    const a = await trx.anexoDeConta.create({
      data: {
        companyId: conta.companyId, transactionId: conta.id, grupo: conta.grupo, nome, mime,
        tamanho: arquivo.bytes.length, sha256, bytes: Buffer.from(arquivo.bytes), criadoPorId: ctx.user.id,
      },
      select: { id: true, nome: true, mime: true, tamanho: true, criadoEm: true },
    })
    await logAudit(ctx, { action: 'CREATE', entityType: 'AnexoDeConta', entityId: a.id, metadata: { gesto: 'ANEXAR_NOTA', transactionId: conta.id, grupo: conta.grupo, mime, tamanho: a.tamanho, sha256 } }, trx)
    return { ...a, criadoEm: a.criadoEm.toISOString() }
  })
}

export async function lerAnexo(db: Db, conta: { id: string; companyId: string; grupo: string | null }, anexoId: string) {
  return db.anexoDeConta.findFirst({
    where: { id: anexoId, companyId: conta.companyId, OR: [{ transactionId: conta.id }, ...(conta.grupo ? [{ grupo: conta.grupo }] : [])] },
    select: { nome: true, mime: true, bytes: true },
  })
}

/** ⭐ R161 ⑪ — a mesa: qual linha TEM nota (pela própria conta ou pelo grupo das irmãs) → o href que abre */
export async function notasDasLinhas(
  db: Db, companyId: string,
  linhas: ReadonlyArray<{ id: string; grupoDaNota?: string | null; installmentGroupId?: string | null }>,
): Promise<Map<string, { href: string }>> {
  const out = new Map<string, { href: string }>()
  if (!linhas.length) return out
  const grupos = [...new Set(linhas.flatMap((l) => [l.grupoDaNota, l.installmentGroupId]).filter((x): x is string => !!x))]
  const as = await db.anexoDeConta.findMany({
    where: { companyId, OR: [{ transactionId: { in: linhas.map((l) => l.id) } }, ...(grupos.length ? [{ grupo: { in: grupos } }] : [])] },
    select: { id: true, transactionId: true, grupo: true },
    orderBy: { criadoEm: 'asc' },
  })
  for (const l of linhas) {
    const a = as.find((x) => x.transactionId === l.id) ?? as.find((x) => !!x.grupo && (x.grupo === l.grupoDaNota || x.grupo === l.installmentGroupId))
    if (a) out.set(l.id, { href: `/api/contas-a-pagar/${l.id}/anexo/${a.id}` })
  }
  return out
}
