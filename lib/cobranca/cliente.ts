// ⭐⭐ O LADO DO CLIENTE (Sprint Admin v2, 08/12/2026; lei R134 · R136 · R137 — SALA 7 do desenho).
// UMA leitura do estado da cobrança da empresa do usuário; o banner, a tela do suspenso e a página do cartão leem DAQUI.
// ⛔ O banner não é "gravado": ele é o ESTADO (fatura falhou e não pagou → aparece; pagou → some sozinho).
// ⛔ Nada aqui devolve token: só o que se mostra (últimos 4, bandeira, validade).
import type { PrismaClient } from '@prisma/client'
import { prisma as defaultPrisma } from '@/lib/db'
import { empresasDoUsuario } from '@/lib/subscription/por-empresa'
import { SUSPENSO_POR_COBRANCA, diaBR } from './regua'
import { rotuloDaRecusa } from './recusas'
import { mesSeguinte } from './ciclo'

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']

export interface FaturaAberta {
  id: string; valor: number; mes: string; vence: string; status: string; forma: string
  temCobranca: boolean; falhou: boolean; definitiva: boolean; motivo: string | null
}
export interface CobrancaDoCliente {
  companyId: string
  subscriptionId: string
  /** só quem paga a assinatura (o titular) ou o OWNER da empresa mexe no cartão */
  podeAgir: boolean
  suspensaPelaRegua: boolean
  fatura: FaturaAberta | null
  cartao: { ultimos4: string | null; bandeira: string | null; validade: string | null; invalido: boolean } | null
  /** o cartão guardado vence no mês seguinte (R136: avisa ANTES de falhar) */
  vencendo: boolean
}

export async function lerCobrancaDoCliente(
  userId: string, empresaDoCookie: string | null, db: PrismaClient = defaultPrisma, agora: Date = new Date(),
): Promise<CobrancaDoCliente | null> {
  try {
    const empresas = await empresasDoUsuario(userId, db)
    const ordem = empresaDoCookie && empresas.includes(empresaDoCookie) ? [empresaDoCookie] : empresas
    for (const companyId of ordem) {
      const sub = await db.subscription.findFirst({ where: { companyId } })
      if (!sub) continue
      const [emp, dono, f] = await Promise.all([
        db.company.findUnique({ where: { id: companyId }, select: { suspensaPor: true, suspensaEm: true } }),
        db.userCompany.findFirst({ where: { userId, companyId, role: 'OWNER' }, select: { userId: true } }),
        db.faturaPlataforma.findFirst({ where: { companyId, status: { in: ['EMITIDA', 'FALHOU', 'VENCIDA', 'ESTORNADA'] } }, orderBy: { vencimento: 'desc' } }),
      ])
      const venc = f ? diaBR(f.reabertaEm ?? f.vencimento) : null
      return {
        companyId,
        subscriptionId: sub.id,
        podeAgir: sub.userId === userId || !!dono,
        suspensaPelaRegua: !!emp?.suspensaEm && emp.suspensaPor === SUSPENSO_POR_COBRANCA,
        fatura: f && venc ? {
          id: f.id, valor: Math.round(Number(f.valor.toString()) * 100) / 100, mes: MESES[Number(diaBR(f.periodoInicio).slice(5, 7)) - 1],
          vence: venc.split('-').reverse().join('/'), status: f.status, forma: f.formaDeCobranca, temCobranca: !!f.gatewayPaymentId,
          falhou: f.status === 'FALHOU' || (f.status !== 'EMITIDA' && !!f.ultimaRecusa), definitiva: f.recusaDefinitiva,
          motivo: rotuloDaRecusa(f.ultimaRecusa)?.rotulo ?? null,
        } : null,
        cartao: sub.cartaoToken ? { ultimos4: sub.cartaoUltimos4, bandeira: sub.cartaoBandeira, validade: sub.cartaoValidade, invalido: !!sub.cartaoInvalidoEm } : null,
        vencendo: !!sub.cartaoToken && !sub.cartaoInvalidoEm && sub.cartaoValidade === mesSeguinte(agora),
      }
    }
    return null
  } catch {
    // ⛔ sem `err.message` (Prisma carrega a URI). Banner que não lê é banner que não aparece — nunca tela quebrada.
    return null
  }
}
