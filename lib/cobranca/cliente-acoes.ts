// ⭐⭐ AS PORTAS DO CLIENTE (Sprint Admin v2, 08/12/2026; lei R134 · R136 · R137). As 3 coisas que a empresa cliente faz:
//
//   pagarComPix     — "pagar com Pix agora": a MESMA cobrança da fatura vira Pix (medido 08/12: mesmo id; o cartão
//                     segue podendo pagá-la). Pagou → o webhook reativa sozinho (porta de sempre).
//   pagarComCartao  — o link da fatura no Asaas: o cliente digita o cartão LÁ (o número nunca passa por nós); o token
//                     desse pagamento vira o cartão guardado pelo webhook.
//   trocarCartao    — sem fatura pra pagar (ex.: aviso de validade): tokenização dedicada, SEM cobrar. O número passa só
//                     em MEMÓRIA a caminho do Asaas (decisão do dono 08/12, emenda da R134) — nunca banco, nunca log.
//                     As faturas de cartão em aberto voltam pra fila do retry com o cartão novo (próxima rodada do cron).
// ⛔ Toda porta exige a prova `podeAgir` (titular da assinatura ou OWNER da empresa) — vem de `lerCobrancaDoCliente`.
import type { PrismaClient } from '@prisma/client'
import { gravarRastro } from '@/lib/admin/rastro'
import type { GatewayDeCobranca, CartaoParaTokenizar } from './gateway'
import type { CobrancaDoCliente } from './cliente'
import { registrarEvento } from './fatura'
import { diaBR, instanteDoDia, type Forma } from './regua'
import { validadeDoFormulario, estadoDaValidade, fraseDoCartaoVencido, CODIGO_CARTAO_VENCIDO } from './validade'
import { reconciliarOrigem } from '@/lib/avisos/central'

export const ACAO_CARTAO_TROCADO = 'ASSINATURA_CARTAO_TROCADO'

type R<T> = ({ ok: true } & T) | { ok: false; status: number; erro: string; code?: string }

function semPermissao(c: CobrancaDoCliente | null): R<never> | null {
  if (!c) return { ok: false, status: 404, erro: 'Nenhuma assinatura nesta empresa.' }
  if (!c.podeAgir) return { ok: false, status: 403, erro: 'Só o titular da assinatura ou o dono da empresa mexe no pagamento.' }
  return null
}

async function faturaComCobranca(db: PrismaClient, c: CobrancaDoCliente) {
  if (!c.fatura) return null
  const f = await db.faturaPlataforma.findUnique({ where: { id: c.fatura.id } })
  return f && f.gatewayPaymentId && ['EMITIDA', 'FALHOU', 'VENCIDA'].includes(f.status) ? f : null
}

export async function pagarComPix(db: PrismaClient, g: GatewayDeCobranca, c: CobrancaDoCliente | null, agora: Date): Promise<R<{ copiaECola: string; imagemBase64: string; valor: number }>> {
  const n = semPermissao(c); if (n) return n
  const f = await faturaComCobranca(db, c!)
  if (!f) return { ok: false, status: 409, erro: 'Não há fatura em aberto pra pagar agora.' }
  const pix = await g.pixDaFatura(f.gatewayPaymentId!)
  if (!pix) return { ok: false, status: 502, erro: 'O Pix não saiu agora — tente de novo em instantes.' }
  await registrarEvento(db, f.id, 'PIX_GERADO', 'CLIENTE', diaBR(agora), { mesmaCobranca: f.gatewayPaymentId })
  return { ok: true, ...pix, valor: Number(f.valor.toString()) }
}

export async function pagarComCartao(db: PrismaClient, g: GatewayDeCobranca, c: CobrancaDoCliente | null): Promise<R<{ url: string }>> {
  const n = semPermissao(c); if (n) return n
  const f = await faturaComCobranca(db, c!)
  if (!f) return { ok: false, status: 409, erro: 'Não há fatura em aberto — troque o cartão pelo formulário.' }
  const url = await g.linkDaFatura(f.gatewayPaymentId!, 'CREDIT_CARD' as Forma)
  if (!url) return { ok: false, status: 502, erro: 'A página de pagamento não abriu agora — tente de novo em instantes.' }
  return { ok: true, url }
}

export async function trocarCartao(
  db: PrismaClient, g: GatewayDeCobranca, c: CobrancaDoCliente | null, cartao: CartaoParaTokenizar, ip: string, userId: string, agora: Date,
): Promise<R<{ ultimos4: string | null; bandeira: string | null; validade: string; faturasNaFila: number }>> {
  const n = semPermissao(c); if (n) return n
  // ⛔ R170 ④b — cartão JÁ VENCIDO é recusado ANTES do Asaas, com NOME (a tela mostra a frase; nada vai à rede).
  const validade = validadeDoFormulario(cartao.mesValidade, cartao.anoValidade)
  if (estadoDaValidade(validade, agora) === 'VENCIDO') {
    return { ok: false, status: 422, erro: fraseDoCartaoVencido(validade), code: CODIGO_CARTAO_VENCIDO }
  }
  const sub = await db.subscription.findUnique({ where: { id: c!.subscriptionId }, select: { id: true, gatewayCustomerId: true, companyId: true } })
  if (!sub?.gatewayCustomerId) return { ok: false, status: 409, erro: 'A assinatura ainda não tem cadastro no meio de pagamento — assine pela primeira vez em /assinar.' }
  const r = await g.tokenizar(sub.gatewayCustomerId, cartao, ip)
  if (!r.ok) return { ok: false, status: 422, erro: 'O cartão não foi aceito. Confira os dados e tente de novo.' }
  const filas = await db.$transaction(async (tx) => {
    await tx.subscription.update({
      where: { id: sub.id },
      data: {
        cartaoToken: r.cartao.token, cartaoUltimos4: r.cartao.ultimos4, cartaoBandeira: r.cartao.bandeira, cartaoValidade: validade,
        cartaoGuardadoEm: agora, cartaoInvalidoEm: null, formaDeCobranca: 'CREDIT_CARD',
      },
    })
    // as faturas de cartão em aberto voltam pra fila com o cartão novo — a cobrança é do cron (nunca na hora)
    const abertas = await tx.faturaPlataforma.findMany({ where: { subscriptionId: sub.id, formaDeCobranca: 'CREDIT_CARD', status: { in: ['EMITIDA', 'FALHOU', 'VENCIDA'] }, gatewayPaymentId: { not: null } } })
    for (const f of abertas) {
      if (f.status === 'FALHOU') {
        await tx.faturaPlataforma.update({ where: { id: f.id }, data: { recusaDefinitiva: false, proximaTentativaEm: instanteDoDia(diaBR(agora)) } })
      }
      await registrarEvento(tx, f.id, 'RETRY_RETOMADO', 'CLIENTE', `cartao-novo:${diaBR(agora)}`, { cartao: `${r.cartao.bandeira ?? ''} ·••• ${r.cartao.ultimos4 ?? '????'}`, proxima: 'próxima rodada do cron' })
    }
    await gravarRastro(tx, {
      gerenciadorId: null, acao: ACAO_CARTAO_TROCADO, entidade: { tipo: 'Subscription', id: sub.id },
      metadata: { companyId: sub.companyId, userId, ultimos4: r.cartao.ultimos4, bandeira: r.cartao.bandeira, validade, faturasNaFila: abertas.length, cobrouNaHora: false },
    })
    // R170 ④c — cartão novo: o aviso de validade do cartão velho (vencendo/vencido) se resolve — aviso falso não fica no sininho
    if (sub.companyId) for (const origem of ['CARTAO_VENCENDO', 'CARTAO_VENCIDO']) await reconciliarOrigem(sub.companyId, origem, [], tx)
    return abertas.length
  })
  return { ok: true, ultimos4: r.cartao.ultimos4, bandeira: r.cartao.bandeira, validade, faturasNaFila: filas }
}
