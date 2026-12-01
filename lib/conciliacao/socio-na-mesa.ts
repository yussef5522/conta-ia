/**
 * ⭐⭐ R101 — O PAINEL DO SÓCIO NA LINHA DA MESA (30/11/2026, lei conciliação v4).
 *
 * A casca muda, a porta não: o painel compacto da mesa lê o MESMO contexto
 * (`/api/empresas/:id/withdrawal-context`), exige os MESMOS campos do `WithdrawalPanel`
 * (sócio · tipo · perfil PF · conta PF · categoria do gasto quando "já gastei") e monta o corpo
 * pelo MESMO `buildPontePayload` → `/api/pontes`. Esta lib é pura (o guard e a prova a executam).
 */
import { buildPontePayload, type PontePayload } from '@/lib/bridges/build-ponte-payload'
import type { WithdrawalKind } from '@/lib/withdrawals/tipos-da-retirada'

export interface LucroDoContexto { desde: string; lucroApurado: number; distribuido: number; disponivel: number; negativo: boolean; naoClassificado: { count: number; valor: number } }
export interface PerfilDoContexto {
  id: string; name: string
  accounts: { id: string; name: string; bankName: string | null }[]
  expenseCategories: { id: string; name: string; color?: string | null }[]
}
export interface ContextoDaRetirada {
  socios: { id: string; nome: string; papel: string }[]
  profiles: PerfilDoContexto[]
  lucroContext: LucroDoContexto | null
}
export interface EstadoDaRetirada {
  socioId: string; kind: WithdrawalKind | ''; profileId: string; accountId: string
  spendChecked: boolean; spendCategoryId: string
}

/** o estado inicial — o MESMO auto-preenchimento do painel antigo (perfil único → conta única) */
export function estadoInicial(ctx: ContextoDaRetirada | null, kind: WithdrawalKind | null | undefined): EstadoDaRetirada {
  const p = ctx && ctx.profiles.length === 1 ? ctx.profiles[0] : null
  return {
    socioId: '', kind: kind ?? '', profileId: p?.id ?? '', accountId: p && p.accounts.length === 1 ? p.accounts[0].id : '',
    spendChecked: false, spendCategoryId: '',
  }
}

/** a MESMA regra do `canSubmit` do painel antigo */
export function podeConfirmarRetirada(e: EstadoDaRetirada): boolean {
  return e.socioId !== '' && e.kind !== '' && e.profileId !== '' && e.accountId !== '' && (!e.spendChecked || e.spendCategoryId !== '')
}

/** ⛔ o corpo sai do MESMO construtor do painel antigo — nunca um objeto montado à mão */
export function corpoDaRetirada(empresaId: string, pjTransactionId: string, e: EstadoDaRetirada): PontePayload {
  return buildPontePayload({
    companyId: empresaId, pjTransactionId, profileId: e.profileId, pfBankAccountId: e.accountId,
    kind: e.kind, socioPFId: e.socioId, spendChecked: e.spendChecked, spendCategoryId: e.spendCategoryId,
  })
}

/** o placar do lucro numa linha (apurado · já distribuído · disponível · desde mm/aaaa) */
export function placarDoLucro(l: LucroDoContexto) {
  const [y, m] = l.desde.split('-')
  return {
    itens: [
      { rotulo: 'apurado', valor: l.lucroApurado, disponivel: false },
      { rotulo: 'já distribuído', valor: l.distribuido, disponivel: false },
      { rotulo: 'disponível', valor: l.disponivel, disponivel: !l.negativo },
    ],
    desde: m && y ? `${m}/${y}` : l.desde,
    pendentes: l.naoClassificado.count > 0 ? l.naoClassificado : null,
  }
}

/**
 * ⭐ R101 — ONDE o painel do sócio entra na fila (o índice ANTES do qual ele é desenhado):
 * logo depois da linha, se ela ainda está na caixa; senão no lugar dela (antes da que era a
 * próxima); sem referência, no fim. Nunca no topo por padrão — o topo é o teleporte que morreu.
 */
export function posicaoDoSocio(ids: readonly string[], linhaId: string, antesDe: string | null): number {
  const i = ids.indexOf(linhaId)
  if (i >= 0) return i + 1
  const j = antesDe ? ids.indexOf(antesDe) : -1
  return j >= 0 ? j : ids.length
}
