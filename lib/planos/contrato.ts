// ⭐⭐ R105 — GRANDFATHERING DE NASCENÇA (Sprint Admin 1, 02/12/2026; lei docs/admin-referencia-v5.html).
//
// "Mudança NUNCA é retroativa: vale do próximo ciclo e só pra assinatura nova; quem assina mantém o
// preço até o dono migrar com aviso e data." Duas regras puras, uma porta cada:
//
//   1. `precoParaCobrar` — o checkout de quem JÁ tem contrato no mesmo plano+ciclo cobra o preço
//      GUARDADO na assinatura, nunca o do catálogo de hoje. Contrato novo (sem preço, ou outro
//      plano/ciclo) cobra o catálogo vigente.
//   2. `contratoNaAtivacao` — quando o gateway confirma o pagamento, o registro passa a guardar o que
//      foi COBRADO (o valor real do Asaas), o plano e o ciclo. Renovação do mesmo contrato não reescreve
//      nada (o preço nasceu uma vez).
//
// ⛔ Ninguém lê o preço de uma assinatura existente no catálogo. A única ponte é esta.

import type { CicloDeCobranca, PlanoVigente } from './vitrine'
import { valorDoCiclo } from './vitrine'
import { valorDaFatura, type Beneficios } from '@/lib/cobranca/regua'

export interface ContratoGuardado {
  planId: string
  precoContratado: { toString(): string } | number | null
  cicloContratado: string | null
}

const num = (v: { toString(): string } | number) => Math.round(Number(v.toString()) * 100) / 100

export function temContratoNoMesmoPlano(sub: ContratoGuardado, codigo: string, ciclo: CicloDeCobranca): boolean {
  return sub.precoContratado !== null && sub.planId === codigo && sub.cicloContratado === ciclo
}

export function precoParaCobrar(
  sub: ContratoGuardado | null,
  plano: PlanoVigente,
  ciclo: CicloDeCobranca,
): { valor: number; origem: 'CONTRATO_GUARDADO' | 'CATALOGO_VIGENTE'; versaoId: string | null } {
  if (sub && temContratoNoMesmoPlano(sub, plano.codigo, ciclo)) {
    return { valor: num(sub.precoContratado!), origem: 'CONTRATO_GUARDADO', versaoId: null }
  }
  return { valor: valorDoCiclo(plano, ciclo), origem: 'CATALOGO_VIGENTE', versaoId: plano.versaoId }
}

export interface DadosDoContrato {
  planId: string
  precoContratado: number
  cicloContratado: CicloDeCobranca
  planoCatalogoId: string | null
  precoContratadoEm: Date
}

/**
 * O que gravar na assinatura quando o pagamento é confirmado — ou `null` (não mexe).
 *
 * `versoesDoPlano`: as versões do catálogo daquele plano (qualquer vigência). A versão gravada é a
 * cujo valor do ciclo bate com o COBRADO; nenhuma bate (cupom, valor antigo) → `null` declarado,
 * e o preço guardado continua sendo o cobrado (a verdade do contrato é o gateway).
 */
export function contratoNaAtivacao(
  sub: ContratoGuardado,
  ref: { planId: string; ciclo: CicloDeCobranca },
  valorCobrado: number | null | undefined,
  versoesDoPlano: Array<Pick<PlanoVigente, 'versaoId' | 'precoMensal' | 'precoAnual'>>,
  agora: Date,
  /** R141 — o benefício da assinatura (cupom/cortesia) que o checkout aplicou; sem ele, o cobrado é o cheio */
  beneficios?: Beneficios | null,
  /** R141 — o preço CHEIO que o checkout DECLAROU na referência (`|cheio:`) — o dado vence a dedução */
  cheioDeclarado?: number | null,
): DadosDoContrato | null {
  // ausência ≠ zero: sem valor cobrado, não se inventa preço
  if (valorCobrado === null || valorCobrado === undefined || !(valorCobrado > 0)) return null
  if (temContratoNoMesmoPlano(sub, ref.planId, ref.ciclo)) return null // renovação: nasce uma vez
  const cobrado = num(valorCobrado)
  const bate = (a: number, b: number) => Math.abs(a - b) < 0.005
  if (cheioDeclarado && cheioDeclarado > cobrado) {
    const cheio = num(cheioDeclarado)
    const v = versoesDoPlano.find((x) => bate(valorDoCiclo(x, ref.ciclo), cheio))
    return { planId: ref.planId, precoContratado: cheio, cicloContratado: ref.ciclo, planoCatalogoId: v?.versaoId ?? null, precoContratadoEm: agora }
  }
  // ⭐ R141 — com benefício, a versão é a cujo valor COM o benefício bate com o cobrado, e o contrato guarda o
  // preço CHEIO dela (a régua desconta em cima; guardar o cobrado descontaria DUAS vezes).
  const comBeneficio = beneficios
    ? versoesDoPlano.find((v) => {
        const r = valorDaFatura(valorDoCiclo(v, ref.ciclo), ref.ciclo, beneficios, agora)
        return r.desconto > 0 && bate(r.valor, cobrado)
      })
    : undefined
  const versao = comBeneficio ?? versoesDoPlano.find((v) => bate(valorDoCiclo(v, ref.ciclo), cobrado))
  return {
    planId: ref.planId,
    precoContratado: comBeneficio ? num(valorDoCiclo(comBeneficio, ref.ciclo)) : cobrado,
    cicloContratado: ref.ciclo,
    planoCatalogoId: versao?.versaoId ?? null,
    precoContratadoEm: agora,
  }
}
