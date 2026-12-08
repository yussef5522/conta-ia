// ⭐⭐ R138 ⑦ — OS CONTROLES DA FITA (Sprint Admin v2, 08/12/2026): ‖ pausar retry · ▶ retomar · cobrar agora · lembrar.
// "marcar paga ⌄" já tem porta própria (rota /pagar → `pagarFatura`, carimbo MANUAL). Tudo aqui:
//   - pede o gerenciador (o carimbo de QUEM) e grava marco na fita + rastro de plataforma na MESMA transação;
//   - "cobrar agora" passa pela MESMA tentativa do cron (`cobrarUmaVez`) — a recusa é classificada igual (R135) e o
//     pago sai carimbado COBRANCA_CARTAO/RETRY com o gerenciador como `pagaPor`.
import type { PrismaClient } from '@prisma/client'
import { registrarAviso } from '@/lib/avisos/central'
import { gravarRastro } from '@/lib/admin/rastro'
import type { Autor, Resultado } from '@/lib/admin/acoes'
import type { GatewayDeCobranca } from './gateway'
import { registrarEvento } from './fatura'
import { cobrarUmaVez } from './ciclo'
import { diaBR } from './regua'

export type AcaoDaFita = 'PAUSAR' | 'RETOMAR' | 'COBRAR_AGORA' | 'LEMBRAR'
export const ACAO_FITA = 'FATURA_CONTROLE'

export async function controlarFatura(
  db: PrismaClient, g: GatewayDeCobranca, autor: Autor, e: { faturaId: string; acao: AcaoDaFita; motivo?: string | null }, agora: Date = new Date(),
): Promise<Resultado<{ desfecho?: string }>> {
  const f = await db.faturaPlataforma.findUnique({ where: { id: e.faturaId } })
  if (!f) return { ok: false, status: 404, erro: 'Fatura não encontrada.' }
  const aberta = ['EMITIDA', 'FALHOU', 'VENCIDA'].includes(f.status)
  const marco = `${autor.gerenciadorId}:${agora.toISOString()}`
  const rastro = (tx: Parameters<typeof gravarRastro>[0], extra: Record<string, unknown> = {}) =>
    gravarRastro(tx, { gerenciadorId: autor.gerenciadorId, acao: ACAO_FITA, entidade: { tipo: 'FaturaPlataforma', id: f.id }, origem: autor.origem, metadata: { quem: autor.nome, acao: e.acao, companyId: f.companyId, motivo: e.motivo?.trim() || null, ...extra } })

  if (e.acao === 'PAUSAR' || e.acao === 'RETOMAR') {
    if (f.formaDeCobranca !== 'CREDIT_CARD' || !aberta) return { ok: false, status: 409, erro: 'Só fatura de cartão em aberto tem retry.' }
    const pausar = e.acao === 'PAUSAR'
    if (f.retryPausado === pausar) return { ok: false, status: 409, erro: pausar ? 'O retry já está pausado.' : 'O retry não está pausado.' }
    await db.$transaction(async (tx) => {
      const u = await tx.faturaPlataforma.updateMany({ where: { id: f.id, retryPausado: !pausar }, data: { retryPausado: pausar } })
      if (u.count !== 1) throw new Error('MUDOU_NO_MEIO')
      await registrarEvento(tx, f.id, pausar ? 'RETRY_PAUSADO' : 'RETRY_RETOMADO', 'ADMIN', marco, { quem: autor.nome, motivo: e.motivo?.trim() || null })
      await rastro(tx)
    })
    return { ok: true }
  }

  if (e.acao === 'LEMBRAR') {
    if (!aberta) return { ok: false, status: 409, erro: 'Só fatura em aberto recebe lembrete.' }
    await db.$transaction(async (tx) => {
      await registrarAviso({
        companyId: f.companyId, setor: 'financeiro', severidade: 'ambar',
        titulo: 'Pague a assinatura do CAIXAOS',
        corpo: `A mensalidade de R$ ${Number(f.valor.toString()).toFixed(2).replace('.', ',')} está em aberto desde ${diaBR(f.vencimento).split('-').reverse().join('/')}.`,
        oQueFazer: 'Pague com Pix ou atualize o cartão na tela da assinatura.',
        acaoRotulo: 'pagar agora', acaoHref: '/assinatura/cartao',
        origem: 'COBRANCA_PLATAFORMA', alvo: f.id,
      }, tx)
      await registrarEvento(tx, f.id, 'AVISO', 'ADMIN', marco, { sininho: true, quem: autor.nome })
      await rastro(tx)
    })
    return { ok: true }
  }

  // COBRAR_AGORA — a MESMA tentativa do cron, no cartão guardado
  if (f.formaDeCobranca !== 'CREDIT_CARD' || !aberta || !f.gatewayPaymentId) return { ok: false, status: 409, erro: 'Só fatura de cartão em aberto se cobra agora.' }
  const sub = await db.subscription.findUnique({ where: { id: f.subscriptionId }, select: { cartaoToken: true, cartaoInvalidoEm: true } })
  if (!sub?.cartaoToken || sub.cartaoInvalidoEm) return { ok: false, status: 409, erro: 'Sem cartão válido guardado — use "lembrar".' }
  await db.$transaction(async (tx) => {
    await registrarEvento(tx, f.id, 'COBRAR_AGORA', 'ADMIN', marco, { quem: autor.nome, motivo: e.motivo?.trim() || null })
    await rastro(tx)
  })
  const desfecho = await cobrarUmaVez(db, g, f, sub.cartaoToken, agora, 'ADMIN', autor.gerenciadorId)
  return { ok: true, desfecho }
}
