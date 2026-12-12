// ⭐⭐ O CICLO DIÁRIO DA COBRANÇA (Sprint Admin 3, 07/12/2026 · v2 08/12/2026; lei R106 · R110 · R111 · R134–R140).
//
//   1. emitir         — uma fatura por empresa+ciclo (a chave mora no banco); AGENDADA → gateway → EMITIDA.
//                       Copia a RÉGUA vigente (R140, nunca retroativa). Abaixo do mínimo do gateway → CORTESIA carimbada.
//                       Fatura ESTORNADA (R139) ganha cobrança nova no gateway — a MESMA fatura, a régua conta do estorno.
//   2. cobrarCartoes  — cartão guardado (R134): tentativa 0 no dia D; recusa CLASSIFICADA (R135): definitiva → zero retry
//                       + cartão novo; passageira → os dias da régua DA FATURA, na MESMA cobrança. Falhou → aviso NA HORA (R136).
//   3. vencer         — passou do dia D sem pagar → VENCIDA, assinatura PAST_DUE
//   4. lembrar        — sem cartão válido: D−3 · D0 · D+3 no sininho + evento na fatura
//   5. suspender      — D+N (régua da fatura) sem pagar → só-leitura (R110); a tela do suspenso é a R137
//   6. avisarValidade — cartão que vence no mês seguinte → aviso ANTES de falhar (R136)
//
// Tudo idempotente (re-rodar no mesmo dia não duplica nada) e tudo recebe `agora` (o relógio não decide sozinho).
// ⛔ Log só por contagem + código; nada de corpo do gateway, nada de token.
import type { PrismaClient } from '@prisma/client'
import type { Db } from '@/lib/admin/rastro'
import { registrarAviso } from '@/lib/avisos/central'
import type { GatewayDeCobranca } from './gateway'
import {
  ANTECEDENCIA_DA_EMISSAO, MINIMO_DO_GATEWAY, diaBR, diaBaseDaFatura, fimDoPeriodo, instanteDoDia, lembreteDeHoje,
  proximaTentativa, somarDiasAoDia, valorDaFatura, venceuHaDias, beneficiosDaAssinatura, type Ciclo, type Forma,
} from './regua'
import { descontoAteAncorado } from '@/lib/coupons/efeito'
import { ancorarDuracaoSePendente } from '@/lib/coupons/ancorar'
import { lerReguaVigente, reguaDaFatura } from './regua-do-dono'
import { classificarRecusa } from './recusas'
import { estadoDaValidade } from './validade'
import { cortesiaNaFatura, pagarFatura, registrarEvento, suspenderPorCobranca, naTransacao, EM_ABERTO } from './fatura'

const num = (d: { toString(): string } | null) => (d === null ? null : Math.round(Number(d.toString()) * 100) / 100)
const referencia = (faturaId: string) => `fatura:${faturaId}`
const brl = (v: number) => v.toFixed(2).replace('.', ',')
/** "fatura:<id>" ou, na reemissão depois do estorno, "fatura:<id>:<dia>" — devolve o id */
export const ehReferenciaDeFatura = (ref: string | null | undefined): string | null =>
  ref && ref.startsWith('fatura:') ? ref.slice('fatura:'.length).split(':')[0] || null : null

export interface Contagem { [k: string]: number }

/** o token guardado VÁLIDO da assinatura (recusado como inválido = sem cartão → trilho de lembrete, R134) */
async function tokenValido(db: Db, subscriptionId: string): Promise<string | null> {
  const s = await db.subscription.findUnique({ where: { id: subscriptionId }, select: { cartaoToken: true, cartaoInvalidoEm: true } })
  return s?.cartaoToken && !s.cartaoInvalidoEm ? s.cartaoToken : null
}

// ─────────────────────────────────────────────────────────────── 1. EMITIR

/**
 * `escopo` (opcional, SÓ teste): limita a varredura às assinaturas dadas — os arquivos de teste rodam em paralelo
 * no mesmo banco e o emissor é global. O cron nunca passa escopo: a régua de produção segue varrendo tudo.
 */
export async function emitir(db: PrismaClient, gateway: GatewayDeCobranca, agora: Date, escopo?: { subscriptionIds: string[] }): Promise<Contagem> {
  const c: Contagem = { agendadas: 0, jaExistiam: 0, cortesias: 0, abaixoDoMinimo: 0, emitidas: 0, reemitidas: 0, semCliente: 0, falhaGateway: 0, semEmpresa: 0 }
  const hoje = diaBR(agora)
  const limite = instanteDoDia(somarDiasAoDia(hoje, ANTECEDENCIA_DA_EMISSAO))
  const regua = await lerReguaVigente(db, agora)
  const subs = await db.subscription.findMany({
    where: {
      status: { in: ['ACTIVE', 'PAST_DUE'] }, precoContratado: { not: null }, cicloContratado: { not: null },
      formaDeCobranca: { not: null }, currentPeriodEnd: { not: null, lte: limite },
      ...(escopo ? { id: { in: escopo.subscriptionIds } } : {}),
    },
  })
  for (const s of subs) {
    if (!s.companyId) { c.semEmpresa++; continue }
    const inicio = s.currentPeriodEnd!
    const ciclo = s.cicloContratado as Ciclo
    // R141 — duração de cupom ainda sem data (ativado por um caminho que não ancorou): ancora neste ciclo
    const descontoAte = s.descontoAncorar ? descontoAteAncorado(s.descontoAncorar, inicio, ciclo) : s.descontoAte
    const v = valorDaFatura(num(s.precoContratado)!, ciclo, beneficiosDaAssinatura({ ...s, descontoAte }, s.planId), inicio)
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
            diasRetry: regua.diasRetry.join(','), diaSuspensao: regua.diaSuspensao,
          },
        })
        if (s.descontoAncorar) await ancorarDuracaoSePendente(tx, s.id, inicio, ciclo)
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
  // AGENDADA → gateway (inclui as que caíram antes de chegar ao Asaas) · ESTORNADA → cobrança NOVA na mesma fatura (R139)
  const pendentes = await db.faturaPlataforma.findMany({ where: { status: { in: ['AGENDADA', 'ESTORNADA'] }, gatewayPaymentId: null, ...(escopo ? { subscriptionId: { in: escopo.subscriptionIds } } : {}) } })
  for (const f of pendentes) {
    const valor = num(f.valor)!
    // ⭐ R140 — abaixo do mínimo do gateway: CORTESIA automática carimbada (nada fica parado em AGENDADA)
    if (f.status === 'AGENDADA' && valor > 0 && valor < MINIMO_DO_GATEWAY) {
      await naTransacao(db, (tx) => cortesiaNaFatura(tx, f.id, 'régua:abaixo-do-minimo', agora, 'CRON_EMISSOR', { descricao: `abaixo do mínimo (R$ ${brl(valor)} < R$ ${brl(MINIMO_DO_GATEWAY)})` }))
      c.abaixoDoMinimo++
      continue
    }
    const s = await db.subscription.findUnique({ where: { id: f.subscriptionId }, select: { gatewayCustomerId: true } })
    if (!s?.gatewayCustomerId) { c.semCliente++; continue }
    const reemissao = f.status === 'ESTORNADA'
    // a referência da reemissão é OUTRA (a cobrança estornada segue no gateway com a dela)
    const ref = reemissao ? `${referencia(f.id)}:${diaBR(f.reabertaEm ?? agora)}` : referencia(f.id)
    let paymentId: string
    try {
      const ja = await gateway.buscarPorReferencia(ref)
      paymentId = ja?.id ?? (await gateway.criarCobranca({
        customerId: s.gatewayCustomerId, forma: f.formaDeCobranca as Forma, valor,
        vencimento: reemissao ? diaBR(f.reabertaEm ?? agora) : diaBR(f.vencimento),
        descricao: `CAIXAOS · ${f.planId} · ${diaBR(f.periodoInicio)} a ${diaBR(f.periodoFim)}`, referencia: ref,
      })).id
    } catch {
      c.falhaGateway++
      continue
    }
    try {
      await naTransacao(db, async (tx) => {
        const r = await tx.faturaPlataforma.updateMany({ where: { id: f.id, status: f.status, gatewayPaymentId: null }, data: { status: 'EMITIDA', gatewayPaymentId: paymentId } })
        if (r.count === 1) {
          await registrarEvento(tx, f.id, reemissao ? 'REEMITIDA' : 'EMITIDA', 'CRON_EMISSOR', reemissao ? paymentId : '', { valor, forma: f.formaDeCobranca, vencimento: reemissao ? diaBR(f.reabertaEm ?? agora) : diaBR(f.vencimento), paymentId })
        }
      })
      if (reemissao) c.reemitidas++
      else c.emitidas++
    } catch {
      // ⛔ uma fatura com defeito não derruba o dia das outras: fica como estava e a próxima rodada tenta de novo
      c.erro = (c.erro ?? 0) + 1
    }
  }
  return c
}

// ─────────────────────────────────────────────────────────────── 2. CARTÃO (tentativa 0 + retry na MESMA fatura)

/** R136 — a falha avisa NO MOMENTO: sininho (o banner lê o estado da fatura) + marco AVISO na fita */
async function avisarFalha(db: Db, f: { id: string; companyId: string; valor: { toString(): string }; vencimento: Date }, definitiva: boolean, rotulo: string, marco: string) {
  await registrarAviso({
    companyId: f.companyId, setor: 'financeiro', severidade: 'vermelho',
    titulo: definitiva ? 'Atualize o cartão da assinatura — o banco recusou' : 'Atualize o cartão da assinatura — o pagamento falhou',
    corpo: `A mensalidade de R$ ${brl(num(f.valor)!)} não passou no cartão (${rotulo}).${definitiva ? ' Esse cartão não será cobrado de novo.' : ' Vamos tentar de novo nos próximos dias.'}`,
    oQueFazer: 'Atualize o cartão ou pague com Pix na tela da assinatura.',
    acaoRotulo: 'atualizar cartão', acaoHref: '/assinatura/cartao',
    origem: 'COBRANCA_FALHA', alvo: f.id,
  }, db)
  await registrarEvento(db, f.id, 'AVISO', 'CRON_RETRY', `falha:${marco}`, { banner: true, sininho: true, definitiva })
}

export async function cobrarCartoes(db: PrismaClient, gateway: GatewayDeCobranca, agora: Date): Promise<Contagem> {
  const c: Contagem = { tentadas: 0, pagas: 0, falharam: 0, definitivas: 0, semToken: 0, esgotadas: 0, pausadas: 0, foraDoMapa: 0 }
  const hoje = diaBR(agora)
  const candidatas = await db.faturaPlataforma.findMany({
    where: {
      formaDeCobranca: 'CREDIT_CARD', gatewayPaymentId: { not: null }, recusaDefinitiva: false,
      OR: [
        { status: { in: ['EMITIDA', 'VENCIDA'] }, tentativas: 0, vencimento: { lte: instanteDoDia(hoje) } },
        { status: 'FALHOU', proximaTentativaEm: { not: null, lte: instanteDoDia(hoje) } },
      ],
    },
  })
  for (const f of candidatas) {
    if (f.retryPausado) { c.pausadas++; continue }
    const token = await tokenValido(db, f.subscriptionId)
    if (!token) { c.semToken++; continue } // R134 — vai pelo lembrete (Pix/link da fatura)
    const r = await cobrarUmaVez(db, gateway, f, token, agora, 'CRON_RETRY')
    c.tentadas++
    if (r === 'PAGA') c.pagas++
    else {
      c.falharam++
      if (r === 'DEFINITIVA') c.definitivas++
      if (r === 'ESGOTOU') c.esgotadas++
      if (r === 'FORA_DO_MAPA') c.foraDoMapa++
    }
  }
  return c
}

type DesfechoDaTentativa = 'PAGA' | 'PASSAGEIRA' | 'ESGOTOU' | 'DEFINITIVA' | 'FORA_DO_MAPA' | 'MUDOU'

/**
 * UMA tentativa no cartão guardado, na MESMA cobrança — o cron e o "cobrar agora" da central passam aqui.
 * ⛔ Recusa definitiva (R135): zero retries daqui pra frente e, se o token morreu, a assinatura perde o cartão (lembrete).
 */
export async function cobrarUmaVez(
  db: PrismaClient, gateway: GatewayDeCobranca,
  f: { id: string; companyId: string; subscriptionId: string; gatewayPaymentId: string | null; tentativas: number; status: string; vencimento: Date; valor: { toString(): string }; diasRetry: string | null; diaSuspensao: number | null },
  token: string, agora: Date, origem: 'CRON_RETRY' | 'ADMIN', por?: string,
): Promise<DesfechoDaTentativa> {
  const k = f.tentativas // 0 = a cobrança do dia D; 1.. = os retries
  const r = await gateway.cobrarCartao(f.gatewayPaymentId!, token)
  if (r.ok) {
    const p = await pagarFatura(db, {
      faturaId: f.id, origem: k === 0 ? 'COBRANCA_CARTAO' : 'RETRY', por: por ?? (k === 0 ? 'cron:cartao' : `cron:retry-${k}`),
      em: agora, eventoOrigem: origem, detalhe: { tentativa: k, paymentId: f.gatewayPaymentId },
      ...(origem === 'ADMIN' && por ? { gerenciadorId: por } : {}),
    })
    if (p.ok) return 'PAGA'
  }
  const recusa = r.ok ? { chave: 'PAGO_NAO_REGISTRADO', rotulo: 'pago no gateway, não registrado aqui', tipo: 'PASSAGEIRA' as const, invalidaToken: false, listar: true } : classificarRecusa(r.motivo, r.texto)
  const definitiva = recusa.tipo === 'DEFINITIVA'
  const feitas = k + 1
  const proxima = definitiva ? null : proximaTentativa(diaBR(f.vencimento), feitas, reguaDaFatura(f).diasRetry)
  let mudou = false
  await naTransacao(db, async (tx) => {
    const u = await tx.faturaPlataforma.updateMany({
      where: { id: f.id, tentativas: k, status: f.status },
      data: { status: 'FALHOU', tentativas: feitas, proximaTentativaEm: proxima ? instanteDoDia(proxima) : null, ultimaRecusa: recusa.chave, recusaDefinitiva: definitiva },
    })
    if (u.count !== 1) { mudou = true; return }
    const detalhe = { motivo: recusa.chave, rotulo: recusa.rotulo, tipo: recusa.tipo, codigo: r.ok ? null : r.motivo, ...(recusa.listar ? { foraDoMapa: true } : {}), paymentId: f.gatewayPaymentId }
    await registrarEvento(tx, f.id, k === 0 ? 'FALHOU' : 'RETRY_TENTADO', origem, `tentativa-${k}`, detalhe)
    if (definitiva) await registrarEvento(tx, f.id, 'RECUSA_DEFINITIVA', origem, `tentativa-${k}`, { motivo: recusa.chave, rotulo: recusa.rotulo, retries: 0 })
    if (proxima) await registrarEvento(tx, f.id, 'RETRY_AGENDADO', origem, `tentativa-${feitas}`, { em: proxima, mesmaFatura: f.id, paymentId: f.gatewayPaymentId })
    if (recusa.invalidaToken) {
      await tx.subscription.update({ where: { id: f.subscriptionId }, data: { cartaoInvalidoEm: agora } })
      await registrarEvento(tx, f.id, 'CARTAO_INVALIDO', origem, `tentativa-${k}`, { motivo: recusa.chave, trilho: 'lembrete' })
    }
    await tx.subscription.updateMany({ where: { id: f.subscriptionId, status: 'ACTIVE' }, data: { status: 'PAST_DUE' } })
  })
  if (mudou) return 'MUDOU'
  await avisarFalha(db, f, definitiva, recusa.rotulo, `tentativa-${k}`)
  if (definitiva) return 'DEFINITIVA'
  if (recusa.listar) return 'FORA_DO_MAPA'
  return proxima ? 'PASSAGEIRA' : 'ESGOTOU'
}

// ─────────────────────────────────────────────────────────────── 3. LEMBRETES (Pix/boleto · cartão sem token válido)

export async function lembrar(db: PrismaClient, agora: Date): Promise<Contagem> {
  const c: Contagem = { lembretes: 0 }
  const hoje = diaBR(agora)
  const abertas = await db.faturaPlataforma.findMany({ where: { status: { in: ['EMITIDA', 'VENCIDA', 'FALHOU'] } } })
  for (const f of abertas) {
    const base = diaBaseDaFatura(f)
    const marco = lembreteDeHoje(base, hoje)
    if (!marco) continue
    if (f.formaDeCobranca === 'CREDIT_CARD' && !f.recusaDefinitiva && (await tokenValido(db, f.subscriptionId))) continue // quem age é o retry (R106)
    const marcoDoEvento = f.reabertaEm ? `${marco}@${diaBR(f.reabertaEm)}` : marco
    const novo = await registrarEvento(db, f.id, 'LEMBRETE', 'CRON_LEMBRETE', marcoDoEvento, { canal: 'sininho' })
    if (!novo.novo) continue
    const valor = brl(num(f.valor)!)
    const venc = base.split('-').reverse().join('/')
    const suspensao = reguaDaFatura(f).diaSuspensao
    await registrarAviso({
      companyId: f.companyId, setor: 'financeiro', severidade: marco === 'D+3' ? 'coral' : 'ambar',
      titulo: marco === 'D+3' ? 'Pague a assinatura do CAIXAOS — venceu há 3 dias' : `Pague a assinatura do CAIXAOS até ${venc}`,
      corpo: `A mensalidade de R$ ${valor} vence em ${venc}. Sem o pagamento, a empresa fica só pra leitura ${suspensao} dias depois do vencimento.`,
      oQueFazer: 'Pague com Pix ou atualize o cartão na tela da assinatura.',
      acaoRotulo: 'pagar agora', acaoHref: '/assinatura/cartao',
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
  const passadas = await db.faturaPlataforma.findMany({ where: { status: 'EMITIDA' } })
  for (const f of passadas) {
    if (venceuHaDias(diaBaseDaFatura(f), hoje) < 1) continue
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
    await registrarEvento(tx, f.id, 'VENCEU', origem, f.reabertaEm ? diaBR(f.reabertaEm) : '', { vencimento: diaBaseDaFatura(f) })
    await tx.subscription.updateMany({ where: { id: f.subscriptionId, status: 'ACTIVE' }, data: { status: 'PAST_DUE' } })
    return true
  })
}

// ─────────────────────────────────────────────────────────────── 5. SUSPENDER (D+N da régua DA FATURA)

export async function suspender(db: PrismaClient, agora: Date): Promise<Contagem> {
  const c: Contagem = { suspensas: 0, jaSuspensas: 0 }
  const hoje = diaBR(agora)
  // ⛔ sem filtro de vencimento no banco: a régua conta do DIA-BASE (o estorno reabre e recomeça — R139)
  const devendo = await db.faturaPlataforma.findMany({ where: { status: { in: [...EM_ABERTO] } } })
  for (const f of devendo) {
    const dias = reguaDaFatura(f).diaSuspensao
    if (venceuHaDias(diaBaseDaFatura(f), hoje) < dias) continue
    const ok = await naTransacao(db, (tx) => suspenderPorCobranca(tx, f.id, agora))
    if (ok) {
      c.suspensas++
      await registrarAviso({
        companyId: f.companyId, setor: 'financeiro', severidade: 'vermelho',
        titulo: 'Pague a assinatura para voltar a lançar',
        corpo: `A mensalidade venceu há ${dias} dias. A empresa está só pra leitura: nada foi apagado.`,
        oQueFazer: 'Pague com Pix ou atualize o cartão; o acesso volta sozinho quando o pagamento cair.',
        acaoRotulo: 'pagar agora', acaoHref: '/assinatura/cartao',
        origem: 'COBRANCA_PLATAFORMA_SUSPENSAO', alvo: f.id,
      }, db)
    } else c.jaSuspensas++
  }
  return c
}

// ─────────────────────────────────────────────────────────────── 6. VALIDADE DO CARTÃO (aviso no mês ANTERIOR)

// ⭐ R170 ④ — a régua da validade mora em ./validade (mesSeguinte segue exportado daqui pelos chamadores antigos)
export { mesSeguinte } from './validade'

/**
 * ⭐ R170 ④c — o aviso pega os DOIS casos: VENCENDO (vence no mês seguinte — azul, troque antes de falhar) e VENCIDO
 * (o mês já passou — vermelho, a próxima cobrança VAI falhar). Só cartão guardado ainda válido (`cartaoInvalidoEm` nulo:
 * o recusado já tem o aviso da falha) e assinatura ACTIVE/PAST_DUE. Idempotente: `origem + alvo` (sub:validade) é a
 * chave do upsert da central — rodar 2× no mesmo dia não duplica.
 * ⚠️ Validade DESCONHECIDA (null — o checkout hospedado não a devolve) não é avisada: o mês que não se sabe não se
 * afirma. A rede de baixo é a recusa "cartão vencido" virar DEFINITIVA (para de tentar e pede outro cartão).
 * `escopo` (opcional) restringe às assinaturas dadas — o cron passa nada (a tabela inteira); o teste passa as suas.
 */
export async function avisarValidade(db: PrismaClient, agora: Date, escopo?: { subscriptionIds: string[] }): Promise<Contagem> {
  const c: Contagem = { avisados: 0, vencidos: 0 }
  const subs = await db.subscription.findMany({
    where: {
      cartaoToken: { not: null }, cartaoInvalidoEm: null, cartaoValidade: { not: null }, status: { in: ['ACTIVE', 'PAST_DUE'] }, companyId: { not: null },
      ...(escopo ? { id: { in: escopo.subscriptionIds } } : {}),
    },
    select: { id: true, companyId: true, cartaoUltimos4: true, cartaoValidade: true },
  })
  for (const s of subs) {
    const estado = estadoDaValidade(s.cartaoValidade, agora)
    if (estado !== 'VENCENDO' && estado !== 'VENCIDO') continue
    const final = s.cartaoUltimos4 ?? '????'
    const r = await registrarAviso(estado === 'VENCENDO' ? {
      companyId: s.companyId!, setor: 'financeiro', severidade: 'azul',
      titulo: `Troque o cartão ·••• ${final} antes de ele vencer`,
      corpo: `O cartão da assinatura vence em ${s.cartaoValidade}. Trocando antes, a próxima mensalidade passa sem falhar.`,
      oQueFazer: 'Atualize o cartão na tela da assinatura.',
      acaoRotulo: 'atualizar cartão', acaoHref: '/assinatura/cartao',
      origem: 'CARTAO_VENCENDO', alvo: `${s.id}:${s.cartaoValidade}`,
    } : {
      companyId: s.companyId!, setor: 'financeiro', severidade: 'vermelho',
      titulo: `Troque o cartão ·••• ${final} — ele já venceu`,
      corpo: `O cartão da assinatura venceu em ${s.cartaoValidade}. A próxima mensalidade não vai passar nele.`,
      oQueFazer: 'Atualize o cartão ou pague com Pix na tela da assinatura.',
      acaoRotulo: 'atualizar cartão', acaoHref: '/assinatura/cartao',
      origem: 'CARTAO_VENCIDO', alvo: `${s.id}:${s.cartaoValidade}`,
    }, db)
    if (!r.reaberto) { if (estado === 'VENCENDO') c.avisados++; else c.vencidos++ }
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
  const validade = await avisarValidade(db, agora)
  return { emissao, cartao, vencimento, lembretes, suspensao, validade }
}
