// ⭐⭐ O CICLO DIÁRIO DA COBRANÇA (Sprint Admin 3, 07/12/2026; lei R106 · R110 · R111).
//
//   1. emitir         — uma fatura por empresa+ciclo (a chave mora no banco); AGENDADA → gateway → EMITIDA
//   2. cobrarCartoes  — cartão: tentativa 0 no dia D; falhou → D+1 · D+3 · D+7 na MESMA fatura (mesmo paymentId)
//   3. lembrar        — Pix/boleto (e cartão sem token): D−3 · D0 · D+3 no sininho da empresa + evento na fatura
//   4. vencer         — passou do dia D sem pagar → VENCIDA, assinatura PAST_DUE
//   5. suspender      — D+15 sem pagar → só-leitura (R110)
//
// Tudo idempotente (re-rodar no mesmo dia não duplica nada) e tudo recebe `agora` (o relógio não decide sozinho).
// ⛔ Log só por contagem + código; nada de corpo do gateway, nada de token.
import type { PrismaClient } from '@prisma/client'
import type { Db } from '@/lib/admin/rastro'
import { registrarAviso } from '@/lib/avisos/central'
import type { GatewayDeCobranca } from './gateway'
import {
  ANTECEDENCIA_DA_EMISSAO, DIAS_ATE_SUSPENDER, diaBR, fimDoPeriodo, instanteDoDia, lembreteDeHoje, proximaTentativa,
  somarDiasAoDia, valorDaFatura, venceuHaDias, type Ciclo, type Forma,
} from './regua'
import { cortesiaNaFatura, pagarFatura, registrarEvento, suspenderPorCobranca, naTransacao, EM_ABERTO } from './fatura'

const num = (d: { toString(): string } | null) => (d === null ? null : Math.round(Number(d.toString()) * 100) / 100)
const referencia = (faturaId: string) => `fatura:${faturaId}`
export const ehReferenciaDeFatura = (ref: string | null | undefined): string | null =>
  ref && ref.startsWith('fatura:') ? ref.slice('fatura:'.length) : null

export interface Contagem { [k: string]: number }

// ─────────────────────────────────────────────────────────────── 1. EMITIR

export async function emitir(db: PrismaClient, gateway: GatewayDeCobranca, agora: Date): Promise<Contagem> {
  const c: Contagem = { agendadas: 0, jaExistiam: 0, cortesias: 0, emitidas: 0, semCliente: 0, abaixoDoMinimo: 0, falhaGateway: 0, semEmpresa: 0 }
  const hoje = diaBR(agora)
  const limite = instanteDoDia(somarDiasAoDia(hoje, ANTECEDENCIA_DA_EMISSAO))
  const subs = await db.subscription.findMany({
    where: {
      status: { in: ['ACTIVE', 'PAST_DUE'] }, precoContratado: { not: null }, cicloContratado: { not: null },
      formaDeCobranca: { not: null }, currentPeriodEnd: { not: null, lte: limite },
    },
  })
  for (const s of subs) {
    if (!s.companyId) { c.semEmpresa++; continue }
    const inicio = s.currentPeriodEnd!
    const ciclo = s.cicloContratado as Ciclo
    const v = valorDaFatura(num(s.precoContratado)!, ciclo, {
      descontoTipo: s.descontoTipo, descontoValor: num(s.descontoValor), descontoAte: s.descontoAte, mesesGratisAte: s.mesesGratisAte,
    }, inicio)
    const existe = await db.faturaPlataforma.findUnique({ where: { companyId_periodoInicio: { companyId: s.companyId, periodoInicio: inicio } }, select: { id: true } })
    if (existe) { c.jaExistiam++; continue }
    try {
      await naTransacao(db, async (tx) => {
        const f = await tx.faturaPlataforma.create({
          data: {
            companyId: s.companyId!, subscriptionId: s.id, planId: s.planId, planoCatalogoId: s.planoCatalogoId, ciclo,
            periodoInicio: inicio, periodoFim: fimDoPeriodo(inicio, ciclo), precoBase: v.precoBase, desconto: v.desconto,
            descontoDescricao: v.descricao, valor: v.valor, formaDeCobranca: s.formaDeCobranca as Forma,
            vencimento: instanteDoDia(diaBR(inicio)), status: 'AGENDADA',
          },
        })
        if (v.cortesia) await cortesiaNaFatura(tx, f.id, 'cron:emissor', agora, 'CRON_EMISSOR')
      })
      if (v.cortesia) c.cortesias++
      else c.agendadas++
    } catch (e) {
      // corrida com outro emissor (a trava devia impedir): o @@unique segurou — ninguém duplicou
      if ((e as { code?: string })?.code === 'P2002') { c.jaExistiam++; continue }
      throw e
    }
  }
  // AGENDADA → gateway (inclui as que caíram antes de chegar ao Asaas numa rodada anterior)
  const agendadas = await db.faturaPlataforma.findMany({ where: { status: 'AGENDADA' } })
  for (const f of agendadas) {
    const valor = num(f.valor)!
    if (valor < 5) { c.abaixoDoMinimo++; continue }
    const s = await db.subscription.findUnique({ where: { id: f.subscriptionId }, select: { gatewayCustomerId: true } })
    if (!s?.gatewayCustomerId) { c.semCliente++; continue }
    let paymentId: string
    try {
      const ja = await gateway.buscarPorReferencia(referencia(f.id))
      paymentId = ja?.id ?? (await gateway.criarCobranca({
        customerId: s.gatewayCustomerId, forma: f.formaDeCobranca as Forma, valor, vencimento: diaBR(f.vencimento),
        descricao: `CAIXAOS · ${f.planId} · ${diaBR(f.periodoInicio)} a ${diaBR(f.periodoFim)}`, referencia: referencia(f.id),
      })).id
    } catch {
      c.falhaGateway++
      continue
    }
    try {
      await naTransacao(db, async (tx) => {
        const r = await tx.faturaPlataforma.updateMany({ where: { id: f.id, status: 'AGENDADA' }, data: { status: 'EMITIDA', gatewayPaymentId: paymentId } })
        if (r.count === 1) await registrarEvento(tx, f.id, 'EMITIDA', 'CRON_EMISSOR', '', { valor, forma: f.formaDeCobranca, vencimento: diaBR(f.vencimento) })
      })
      c.emitidas++
    } catch {
      // ⛔ uma fatura com defeito não derruba o dia das outras: fica AGENDADA e a próxima rodada tenta de novo
      c.erro = (c.erro ?? 0) + 1
    }
  }
  return c
}

// ─────────────────────────────────────────────────────────────── 2. CARTÃO (tentativa 0 + retry na MESMA fatura)

export async function cobrarCartoes(db: PrismaClient, gateway: GatewayDeCobranca, agora: Date): Promise<Contagem> {
  const c: Contagem = { tentadas: 0, pagas: 0, falharam: 0, semToken: 0, esgotadas: 0 }
  const hoje = diaBR(agora)
  const candidatas = await db.faturaPlataforma.findMany({
    where: {
      formaDeCobranca: 'CREDIT_CARD', gatewayPaymentId: { not: null },
      OR: [
        { status: { in: ['EMITIDA', 'VENCIDA'] }, tentativas: 0, vencimento: { lte: instanteDoDia(hoje) } },
        { status: 'FALHOU', proximaTentativaEm: { not: null, lte: instanteDoDia(hoje) } },
      ],
    },
  })
  for (const f of candidatas) {
    const s = await db.subscription.findUnique({ where: { id: f.subscriptionId }, select: { cartaoToken: true } })
    if (!s?.cartaoToken) { c.semToken++; continue } // vai pelo lembrete (link de pagamento do Asaas)
    const k = f.tentativas // 0 = a cobrança do dia D; 1..3 = os retries
    c.tentadas++
    const r = await gateway.cobrarCartao(f.gatewayPaymentId!, s.cartaoToken)
    if (r.ok) {
      const p = await pagarFatura(db, {
        faturaId: f.id, origem: k === 0 ? 'COBRANCA_CARTAO' : 'RETRY', por: k === 0 ? 'cron:cartao' : `cron:retry-${k}`,
        em: agora, eventoOrigem: 'CRON_RETRY', detalhe: { tentativa: k, paymentId: f.gatewayPaymentId },
      })
      if (p.ok) { c.pagas++; continue }
    }
    const feitas = k + 1
    const proxima = proximaTentativa(diaBR(f.vencimento), feitas)
    await naTransacao(db, async (tx) => {
      const u = await tx.faturaPlataforma.updateMany({
        where: { id: f.id, tentativas: k, status: f.status },
        data: { status: 'FALHOU', tentativas: feitas, proximaTentativaEm: proxima ? instanteDoDia(proxima) : null },
      })
      if (u.count !== 1) return
      const motivo = r.ok ? 'PAGO_NAO_REGISTRADO' : r.motivo
      await registrarEvento(tx, f.id, k === 0 ? 'FALHOU' : 'RETRY_TENTADO', 'CRON_RETRY', `tentativa-${k}`, { motivo, paymentId: f.gatewayPaymentId })
      if (proxima) await registrarEvento(tx, f.id, 'RETRY_AGENDADO', 'CRON_RETRY', `tentativa-${feitas}`, { em: proxima, mesmaFatura: f.id, paymentId: f.gatewayPaymentId })
      await tx.subscription.updateMany({ where: { id: f.subscriptionId, status: 'ACTIVE' }, data: { status: 'PAST_DUE' } })
    })
    c.falharam++
    if (!proxima) c.esgotadas++
  }
  return c
}

// ─────────────────────────────────────────────────────────────── 3. LEMBRETES (Pix/boleto · cartão sem token)

export async function lembrar(db: PrismaClient, agora: Date): Promise<Contagem> {
  const c: Contagem = { lembretes: 0 }
  const hoje = diaBR(agora)
  const abertas = await db.faturaPlataforma.findMany({
    where: { status: { in: ['EMITIDA', 'VENCIDA', 'FALHOU'] }, vencimento: { gte: instanteDoDia(somarDiasAoDia(hoje, -3)), lte: instanteDoDia(somarDiasAoDia(hoje, 3)) } },
  })
  for (const f of abertas) {
    const marco = lembreteDeHoje(diaBR(f.vencimento), hoje)
    if (!marco) continue
    if (f.formaDeCobranca === 'CREDIT_CARD') {
      const s = await db.subscription.findUnique({ where: { id: f.subscriptionId }, select: { cartaoToken: true } })
      if (s?.cartaoToken) continue // cartão com token: quem age é o retry, não o lembrete (lei R106)
    }
    const novo = await registrarEvento(db, f.id, 'LEMBRETE', 'CRON_LEMBRETE', marco, { canal: 'sininho' })
    if (!novo.novo) continue
    const valor = num(f.valor)!.toFixed(2).replace('.', ',')
    const venc = diaBR(f.vencimento).split('-').reverse().join('/')
    await registrarAviso({
      companyId: f.companyId, setor: 'financeiro', severidade: marco === 'D+3' ? 'coral' : 'ambar',
      titulo: marco === 'D+3' ? 'Pague a assinatura do CAIXAOS — venceu há 3 dias' : `Pague a assinatura do CAIXAOS até ${venc}`,
      corpo: `A mensalidade de R$ ${valor} vence em ${venc}. Sem o pagamento, a empresa fica só pra leitura ${DIAS_ATE_SUSPENDER} dias depois do vencimento.`,
      oQueFazer: 'Pague pelo link da cobrança que chegou do Asaas (Pix ou boleto).',
      origem: 'COBRANCA_PLATAFORMA', alvo: f.id,
    }, db)
    c.lembretes++
  }
  return c
}

// ─────────────────────────────────────────────────────────────── 4. VENCER

export async function vencer(db: PrismaClient, agora: Date): Promise<Contagem> {
  const c: Contagem = { venceram: 0 }
  const hoje = diaBR(agora)
  const passadas = await db.faturaPlataforma.findMany({ where: { status: 'EMITIDA', vencimento: { lt: instanteDoDia(hoje) } } })
  for (const f of passadas) {
    if (venceuHaDias(diaBR(f.vencimento), hoje) < 1) continue
    await marcarVencida(db, f.id, 'CRON_VENCIMENTO')
    c.venceram++
  }
  return c
}

/** EMITIDA → VENCIDA + assinatura PAST_DUE (o cron e o webhook PAYMENT_OVERDUE passam aqui) */
export async function marcarVencida(db: Db, faturaId: string, origem: 'CRON_VENCIMENTO' | 'WEBHOOK'): Promise<boolean> {
  return naTransacao(db, async (tx) => {
    const f = await tx.faturaPlataforma.findUnique({ where: { id: faturaId } })
    if (!f || f.status !== 'EMITIDA') return false
    await tx.faturaPlataforma.update({ where: { id: f.id }, data: { status: 'VENCIDA' } })
    await registrarEvento(tx, f.id, 'VENCEU', origem, '', { vencimento: diaBR(f.vencimento) })
    await tx.subscription.updateMany({ where: { id: f.subscriptionId, status: 'ACTIVE' }, data: { status: 'PAST_DUE' } })
    return true
  })
}

// ─────────────────────────────────────────────────────────────── 5. SUSPENDER (D+15)

export async function suspender(db: PrismaClient, agora: Date): Promise<Contagem> {
  const c: Contagem = { suspensas: 0, jaSuspensas: 0 }
  const hoje = diaBR(agora)
  const corte = instanteDoDia(somarDiasAoDia(hoje, -DIAS_ATE_SUSPENDER))
  const devendo = await db.faturaPlataforma.findMany({ where: { status: { in: [...EM_ABERTO] }, vencimento: { lte: corte } } })
  for (const f of devendo) {
    if (venceuHaDias(diaBR(f.vencimento), hoje) < DIAS_ATE_SUSPENDER) continue
    const ok = await naTransacao(db, (tx) => suspenderPorCobranca(tx, f.id, agora))
    if (ok) {
      c.suspensas++
      await registrarAviso({
        companyId: f.companyId, setor: 'financeiro', severidade: 'vermelho',
        titulo: 'Pague a assinatura para voltar a lançar',
        corpo: `A mensalidade venceu há ${DIAS_ATE_SUSPENDER} dias. A empresa está só pra leitura: nada foi apagado.`,
        oQueFazer: 'Pague pelo link da cobrança do Asaas; o acesso volta sozinho quando o pagamento cair.',
        origem: 'COBRANCA_PLATAFORMA_SUSPENSAO', alvo: f.id,
      }, db)
    } else c.jaSuspensas++
  }
  return c
}

// ─────────────────────────────────────────────────────────────── o dia inteiro, em ordem

export async function rodarCicloDaCobranca(db: PrismaClient, gateway: GatewayDeCobranca, agora: Date): Promise<Record<string, Contagem>> {
  const emissao = await emitir(db, gateway, agora)
  const cartao = await cobrarCartoes(db, gateway, agora)
  const vencimento = await vencer(db, agora)
  const lembretes = await lembrar(db, agora)
  const suspensao = await suspender(db, agora)
  return { emissao, cartao, vencimento, lembretes, suspensao }
}
