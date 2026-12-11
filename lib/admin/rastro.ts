// ⭐⭐ R109 — O RASTRO DE PLATAFORMA TEM UMA PORTA (Sprint Admin 2, 02/12/2026; lei docs/admin-referencia-v5.html).
//
// "TODA ação admin grava ANTES de responder (mata o fire-and-forget do void prisma…)". Esta é a porta:
//   - é `async` e o chamador AWAITA — se o rastro não grava, a ação não responde sucesso (lança);
//   - aceita a transação da própria ação (`tx`): a mudança e o rastro nascem juntos ou não nascem;
//   - ⛔ RECUSA metadata com chave de segredo (senha/token/chave/secret/hash). "Senha nunca no rastro"
//     deixa de ser disciplina e vira impossibilidade: a gravação lança antes de tocar o banco.

import type { Prisma, PrismaClient } from '@prisma/client'

export type Db = PrismaClient | Prisma.TransactionClient

/** as ações de plataforma deste sprint (strings — a coluna é texto livre desde o Sprint 1.6) */
export const ACAO = {
  ACESSO_NEGADO: 'ADMIN_ACESSO_NEGADO',
  CORTESIA_GRANTED: 'CORTESIA_GRANTED', // mesma string do script do sprint 1 (a timeline lê as duas origens)
  DESCONTO: 'ASSINATURA_DESCONTO',
  MESES_GRATIS: 'ASSINATURA_MESES_GRATIS',
  TROCAR_PLANO: 'ASSINATURA_TROCAR_PLANO',
  TRIAL_ENCERRADO: 'ASSINATURA_TRIAL_ENCERRADO',
  SUSPENDER: 'EMPRESA_SUSPENSA',
  REATIVAR: 'EMPRESA_REATIVADA',
  EXCLUIR_ORFA: 'EMPRESA_ORFA_EXCLUIDA',
  SEM_DONA_LIGADA: 'ASSINATURA_SEM_DONA_LIGADA',
  SEM_DONA_EXCLUIDA: 'ASSINATURA_SEM_DONA_EXCLUIDA',
  IMPERSONATE_INICIO: 'IMPERSONATE',
  IMPERSONATE_FIM: 'IMPERSONATE_FIM',
  RESET_USO_UNICO: 'ADMIN_RESET_USER_PASSWORD',
  TROCAR_EMAIL: 'ADMIN_CHANGE_USER_EMAIL',
  ENCERRAR_SESSOES: 'ADMIN_ENCERRAR_SESSOES',
  REMOVER_DA_EQUIPE: 'ADMIN_REMOVER_DA_EQUIPE', // R164⑧ (v5, 11/12): tira SÓ o vínculo com a empresa — a conta continua
} as const

const CHAVE_PROIBIDA = /senha|password|token|secret|segredo|chave|hash|apikey|api_key/i

/** percorre o metadata inteiro (objetos aninhados e listas) atrás de chave de segredo */
export function chaveDeSegredoNoMetadata(m: unknown, caminho = ''): string | null {
  if (m === null || typeof m !== 'object') return null
  for (const [k, v] of Object.entries(m as Record<string, unknown>)) {
    const aqui = caminho ? `${caminho}.${k}` : k
    if (CHAVE_PROIBIDA.test(k)) return aqui
    const dentro = chaveDeSegredoNoMetadata(v, aqui)
    if (dentro) return dentro
  }
  return null
}

export interface OrigemDoPedido {
  ipAddress: string | null
  userAgent: string | null
}

export function origemDoPedido(req: { headers: { get(n: string): string | null } }): OrigemDoPedido {
  return {
    ipAddress: req.headers.get('x-forwarded-for')?.split(',')[0].trim() ?? req.headers.get('x-real-ip') ?? null,
    userAgent: req.headers.get('user-agent') ?? null,
  }
}

export interface Rastro {
  gerenciadorId: string | null
  acao: string
  entidade?: { tipo: string; id: string }
  metadata?: Record<string, unknown>
  origem?: OrigemDoPedido
}

/** grava o rastro e DEVOLVE o id. Lança se não gravou — o chamador não responde sucesso sem rastro. */
export async function gravarRastro(db: Db, r: Rastro): Promise<string> {
  const proibida = chaveDeSegredoNoMetadata(r.metadata)
  if (proibida) throw new Error(`rastro recusado: o metadata carrega a chave "${proibida}" (segredo nunca entra no rastro)`)
  const linha = await db.gerenciadorAuditLog.create({
    data: {
      gerenciadorId: r.gerenciadorId,
      action: r.acao,
      entityType: r.entidade?.tipo ?? null,
      entityId: r.entidade?.id ?? null,
      metadata: r.metadata ? JSON.stringify(r.metadata) : null,
      ipAddress: r.origem?.ipAddress ?? null,
      userAgent: r.origem?.userAgent ?? null,
    },
    select: { id: true },
  })
  return linha.id
}
