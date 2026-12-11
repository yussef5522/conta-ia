// ⭐⭐ LEITURA DO CATÁLOGO — a fonte única de preço/limite/IA (Sprint Admin 1, 02/12/2026).
//
// Lei: docs/admin-referencia-v4.html R105 — PREÇO É DADO COM VIGÊNCIA. A versão vigente de um plano é
// a linha de `plano_catalogo` com o MAIOR `validFrom` <= agora e `ativo`.
//
// ⛔ Catálogo vazio/sem versão vigente NÃO vira preço default: o plano simplesmente não está à
// venda e o checkout recusa com motivo nomeado (503 `PLANO_SEM_PRECO_VIGENTE`). *Default que resolve é
// default que esconde* — cobrar um número que ninguém aprovou é pior que não cobrar.
//
// ⛔ Assinatura EXISTENTE nunca é precificada por aqui (grandfathering de nascença): ela guarda o
// contratado em `Subscription.precoContratado` — a ponte é lib/planos/contrato.ts.

import type { PrismaClient } from '@prisma/client'
import { prisma as defaultPrisma } from '@/lib/db'
import { ORDEM_DOS_PLANOS, ehPlanoId, type PlanoId } from './config'
import type { PlanoVigente } from './vitrine'

const emNumero = (d: { toString(): string }) => Math.round(Number(d.toString()) * 100) / 100

/** Todos os planos com versão vigente em `agora`, na ordem da escada. */
export async function lerCatalogoVigente(
  db: PrismaClient = defaultPrisma,
  agora: Date = new Date(),
): Promise<PlanoVigente[]> {
  // ⛔ Sprint Admin 3 (07/12): o filtro de `ativo` mora DEPOIS da escolha da versão. Filtrar no WHERE
  // fazia "desativar" (versão nova com ativo=false) RESSUSCITAR a versão ativa anterior, com o preço velho.
  const linhas = await db.planoCatalogo.findMany({
    where: { validFrom: { lte: agora } },
    orderBy: [{ codigo: 'asc' }, { validFrom: 'desc' }],
  })
  const vistos = new Set<string>()
  const vigentes = new Map<PlanoId, PlanoVigente>()
  for (const l of linhas) {
    if (!ehPlanoId(l.codigo) || vistos.has(l.codigo)) continue // 1ª = a de maior validFrom
    vistos.add(l.codigo)
    if (!l.ativo) continue // a versão mais nova DIZ que o plano saiu de venda
    vigentes.set(l.codigo, {
      versaoId: l.id,
      codigo: l.codigo,
      nome: l.nome,
      precoMensal: emNumero(l.precoMensal),
      precoAnual: emNumero(l.precoAnual),
      limiteEmpresas: l.limiteEmpresas,
      temIA: l.temIA,
      validFrom: l.validFrom.toISOString(),
    })
  }
  return ORDEM_DOS_PLANOS.flatMap((c) => (vigentes.has(c) ? [vigentes.get(c)!] : []))
}

export async function planoVigente(
  codigo: string,
  db: PrismaClient = defaultPrisma,
  agora: Date = new Date(),
): Promise<PlanoVigente | null> {
  return (await lerCatalogoVigente(db, agora)).find((p) => p.codigo === codigo) ?? null
}

/** Todas as versões de um plano (qualquer vigência) — pra achar qual versão um valor cobrado é. */
export async function versoesDoPlano(codigo: string, db: PrismaClient = defaultPrisma) {
  const linhas = await db.planoCatalogo.findMany({ where: { codigo }, orderBy: { validFrom: 'desc' } })
  return linhas.map((l) => ({ versaoId: l.id, precoMensal: emNumero(l.precoMensal), precoAnual: emNumero(l.precoAnual) }))
}

// ⭐ Leitura da VITRINE (landing, /planos — páginas ISR com `revalidate = 60`). Banco fora no build
// ou no pedido → vitrine SEM preço (a seção some), nunca um preço default; o ISR refaz em 60s.
// Checkout e /assinar usam `lerCatalogoVigente`/`planoVigente` direto (sem engolir erro).
export async function lerCatalogoDaVitrine(db: PrismaClient = defaultPrisma): Promise<PlanoVigente[]> {
  try {
    return await lerCatalogoVigente(db)
  } catch {
    // ⛔ sem err.message: exceção do Prisma pode carregar a URI do banco.
    console.error('[catalogo] falha ao ler o catálogo da vitrine')
    return []
  }
}
