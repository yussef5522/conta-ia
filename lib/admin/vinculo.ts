// ⭐⭐ R164② — A RÉGUA DO VÍNCULO, UMA PORTA SÓ (Sprint Admin v5, 11/12/2026; lei docs/admin-referencia-v5.html).
// O vínculo usuário↔empresa mora em DUAS tabelas: `user_companies` (antiga — só quem CRIA a empresa grava) e
// `user_company_roles` (nova — o CONVITE grava SÓ aqui). Ler uma só foi o defeito do dossiê quem-é-quem (11/12):
// a equipe aparecia "sem empresa". Toda tela/porta que pergunta "quem é de qual empresa" lê AQUI (REGRA 4).
// Dono = OWNER/ADMIN em qualquer das duas (a régua da Sala 3, lib/admin/salas.ts).
import type { Prisma } from '@prisma/client'
import type { Db } from './rastro'

export const PAPEIS_DE_DONO = ['OWNER', 'ADMIN'] as const

export function ehPapelDeDono(papel: string | null | undefined): boolean {
  return !!papel && (PAPEIS_DE_DONO as readonly string[]).includes(papel)
}

export interface Vinculo {
  userId: string
  companyId: string
  /** o papel real: o da tabela nova (RBAC) quando existe, senão o texto da antiga */
  papel: string
  dono: boolean
  ehAparelho: boolean
}

/** os vínculos das DUAS tabelas, um por (usuário, empresa) — dono se for OWNER/ADMIN em QUALQUER uma delas */
export async function lerVinculos(db: Db, filtro: { userIds?: string[]; companyIds?: string[] }): Promise<Vinculo[]> {
  const w: { userId?: { in: string[] }; companyId?: { in: string[] } } = {}
  if (filtro.userIds) w.userId = { in: filtro.userIds }
  if (filtro.companyIds) w.companyId = { in: filtro.companyIds }
  const [leg, pap] = await Promise.all([
    db.userCompany.findMany({ where: w, select: { userId: true, companyId: true, role: true } }),
    db.userCompanyRole.findMany({ where: w, select: { userId: true, companyId: true, ehAparelho: true, role: { select: { name: true } } } }),
  ])
  const por = new Map<string, Vinculo>()
  for (const p of pap) {
    por.set(`${p.userId}|${p.companyId}`, { userId: p.userId, companyId: p.companyId, papel: p.role.name, dono: ehPapelDeDono(p.role.name), ehAparelho: p.ehAparelho })
  }
  for (const l of leg) {
    const k = `${l.userId}|${l.companyId}`
    const ja = por.get(k)
    if (ja) ja.dono = ja.dono || ehPapelDeDono(l.role)
    else por.set(k, { userId: l.userId, companyId: l.companyId, papel: l.role, dono: ehPapelDeDono(l.role), ehAparelho: false })
  }
  return [...por.values()]
}

/** where do Prisma: o usuário tem vínculo com ALGUMA empresa (nas duas tabelas) */
export const TEM_EMPRESA: Prisma.UserWhereInput = { OR: [{ companies: { some: {} } }, { userCompanyRoles: { some: {} } }] }
/** where do Prisma: nenhum vínculo em nenhuma das duas */
export const SEM_EMPRESA: Prisma.UserWhereInput = { companies: { none: {} }, userCompanyRoles: { none: {} } }
/** where do Prisma: é DONO (OWNER/ADMIN) de alguma empresa, em qualquer das duas */
export const DONO_DE_EMPRESA: Prisma.UserWhereInput = {
  OR: [
    { companies: { some: { role: { in: [...PAPEIS_DE_DONO] } } } },
    { userCompanyRoles: { some: { role: { name: { in: [...PAPEIS_DE_DONO] } } } } },
  ],
}
/** where do Prisma: EQUIPE de cliente — tem vínculo e não é dono de nenhuma */
export const EQUIPE_DE_CLIENTE: Prisma.UserWhereInput = { AND: [TEM_EMPRESA, { NOT: DONO_DE_EMPRESA }] }
/** where do Prisma: CLIENTE DA PLATAFORMA — dono de empresa, ou sem empresa nenhuma (assinante ou cadastro solto) */
export const CLIENTE_DA_PLATAFORMA: Prisma.UserWhereInput = { OR: [DONO_DE_EMPRESA, SEM_EMPRESA] }
