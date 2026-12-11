// ⛔⛔ CURA DE FERRO — O COOKIE DE EMPRESA SÓ NASCE COM VÍNCULO PROVADO (Sprint Admin 1, 02/12/2026).
//
// Lei: docs/admin-referencia-v4.html ("select-and-redirect passa a checar acesso antes de gravar o
// cookie de empresa").
//
// O CASO: `GET /api/empresas/[id]/select-and-redirect` gravava `current_empresa_id` com QUALQUER
// id vindo da URL, sem perguntar se o usuário pertence àquela empresa. E a irmã
// (`POST /api/empresas/atual`) checava só a porta ANTIGA (`userCompany`) — recusaria o convidado,
// que nasce no RBAC (`userCompanyRole`). *Checar UMA porta e concluir "não tem" é o bug* (a
// cicatriz do `empresa-do-usuario.ts`).
//
// ⭐ PORTA ÚNICA COMO IMPOSSIBILIDADE (REGRA 4 + 5): `setCurrentEmpresaCookie` exige um
// `VinculoProvado` — e o ÚNICO jeito de fabricar um é `provarVinculoComEmpresa`, que olha as
// DUAS portas (`empresasDoUsuario`). Esquecer a checagem deixa de compilar.
//
// ⭐ R109: a recusa grava o rastro ANTES de responder (evento de sistema no rastro da
// plataforma — `gerenciadorId` NULL). Se o rastro falhar, a recusa continua (fail closed).

import type { PrismaClient } from '@prisma/client'
import { prisma as defaultPrisma } from '@/lib/db'
import { empresasDoUsuario } from '@/lib/subscription/por-empresa'

declare const MARCA_DO_VINCULO: unique symbol

/** Prova de que `userId` pertence a `companyId`. Só `provarVinculoComEmpresa` fabrica. */
export interface VinculoProvado {
  readonly userId: string
  readonly companyId: string
  readonly [MARCA_DO_VINCULO]: true
}

export const ACAO_SELECAO_RECUSADA = 'EMPRESA_SELECAO_RECUSADA'

export async function provarVinculoComEmpresa(
  userId: string,
  companyId: string,
  contexto: { origem: string; ipAddress?: string | null; userAgent?: string | null },
  db: PrismaClient = defaultPrisma,
): Promise<VinculoProvado | null> {
  const empresas = await empresasDoUsuario(userId, db)
  if (empresas.includes(companyId)) {
    return { userId, companyId } as VinculoProvado
  }
  try {
    await db.gerenciadorAuditLog.create({
      data: {
        gerenciadorId: null,
        action: ACAO_SELECAO_RECUSADA,
        entityType: 'Company',
        entityId: companyId.slice(0, 64),
        metadata: JSON.stringify({ userId, origem: contexto.origem }),
        ipAddress: contexto.ipAddress ?? null,
        userAgent: contexto.userAgent?.slice(0, 300) ?? null,
      },
    })
  } catch {
    // ⛔ sem `err.message`: exceção do Prisma pode carregar a URI do banco.
    console.error('[vinculo-com-empresa] falha ao gravar rastro da recusa (a recusa segue)')
  }
  return null
}
