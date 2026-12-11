// ⭐ CORTESIA MANUAL COM RASTRO — a ponte até a ficha da SALA 3 existir (Sprint Admin 1, 02/12/2026).
//
// Lei: docs/admin-referencia-v4.html R107 ("GRÁTIS PRA SEMPRE (= GRANTED, que hoje só nasce por
// script)... Tudo pede motivo e grava quem/quando/o quê"). Até o botão nascer (sprint 2+), o dono
// libera alguém na hora por `scripts/dar-cortesia.ts`, que chama ESTE motor.
//
// Regras: empresa por ID (REGRA 8 — nunca por nome) e ABORTA se não existe neste banco (REGRA 8b);
// motivo obrigatório; sem `confirmar` só SIMULA (mostra de → para); com `confirmar`, a troca e o
// rastro vão na MESMA transação. A assinatura achada é a DA EMPRESA (companyId) ou, no histórico, a
// do dono/admin — e nesse caso ela GANHA a empresa como dona (R111: "a assinatura é DA EMPRESA").

import type { PrismaClient } from '@prisma/client'
import { prisma as defaultPrisma } from '@/lib/db'
import { gravarRastro, type OrigemDoPedido } from '@/lib/admin/rastro'
import { esquecerCacheDoRelogio } from './relogio'

export const ACAO_CORTESIA_GRANTED = 'CORTESIA_GRANTED'

export type ResultadoCortesia =
  | { tipo: 'EMPRESA_NAO_EXISTE' }
  | { tipo: 'MOTIVO_OBRIGATORIO' }
  | { tipo: 'SEM_ASSINATURA' }
  | { tipo: 'JA_GRANTED'; subscriptionId: string }
  | { tipo: 'SIMULADO' | 'FEITO'; subscriptionId: string; de: string; para: 'GRANTED'; ganhaEmpresa: boolean }

export async function assinaturaDaEmpresa(db: PrismaClient, companyId: string) {
  const direta = await db.subscription.findFirst({ where: { companyId } })
  if (direta) return direta
  const donos = await db.userCompanyRole.findMany({
    where: { companyId, role: { name: { in: ['OWNER', 'ADMIN'] } } }, select: { userId: true },
  })
  const legado = await db.userCompany.findMany({
    where: { companyId, role: { in: ['OWNER', 'ADMIN'] } }, select: { userId: true },
  })
  const ids = [...new Set([...donos, ...legado].map((d) => d.userId))]
  if (ids.length === 0) return null
  return db.subscription.findFirst({ where: { userId: { in: ids } }, orderBy: { createdAt: 'asc' } })
}

export async function darCortesiaGranted(
  // ⭐ Sprint Admin 2: o BOTÃO da ficha chama este MESMO motor (porta única) passando o gerenciador;
  // o script segue passando só `quem` (gerenciadorId null = feito fora do painel, declarado).
  entrada: { companyId: string; motivo: string; quem: string; gerenciadorId?: string | null; origem?: OrigemDoPedido; via?: string },
  opcoes: { confirmar: boolean },
  db: PrismaClient = defaultPrisma,
): Promise<ResultadoCortesia> {
  const motivo = entrada.motivo.trim()
  if (motivo.length < 5) return { tipo: 'MOTIVO_OBRIGATORIO' }
  const empresa = await db.company.findUnique({ where: { id: entrada.companyId }, select: { id: true } })
  if (!empresa) return { tipo: 'EMPRESA_NAO_EXISTE' }
  const sub = await assinaturaDaEmpresa(db, empresa.id)
  if (!sub) return { tipo: 'SEM_ASSINATURA' }
  if (sub.status === 'GRANTED') return { tipo: 'JA_GRANTED', subscriptionId: sub.id }

  const ganhaEmpresa = sub.companyId === null
  const base = { subscriptionId: sub.id, de: sub.status, para: 'GRANTED' as const, ganhaEmpresa }
  if (!opcoes.confirmar) return { tipo: 'SIMULADO', ...base }

  await db.$transaction(async (tx) => {
    const r = await tx.subscription.updateMany({
      where: { id: sub.id, status: sub.status }, // ninguém mexeu entre a leitura e aqui
      data: { status: 'GRANTED', trialEndsAt: null, ...(ganhaEmpresa ? { companyId: empresa.id } : {}) },
    })
    if (r.count !== 1) throw new Error('a assinatura mudou durante a cortesia — nada gravado, rode de novo')
    await gravarRastro(tx, {
      gerenciadorId: entrada.gerenciadorId ?? null,
      acao: ACAO_CORTESIA_GRANTED,
      entidade: { tipo: 'Subscription', id: sub.id },
      metadata: {
        de: sub.status, para: 'GRANTED', companyId: empresa.id, ganhaEmpresa,
        motivo, quem: entrada.quem, origem: entrada.via ?? 'scripts/dar-cortesia.ts',
      },
      origem: entrada.origem,
    })
  })
  // o acesso volta SEM re-login: o proxy deste processo esquece o "bloqueado" guardado (R111)
  esquecerCacheDoRelogio()
  return { tipo: 'FEITO', ...base }
}
