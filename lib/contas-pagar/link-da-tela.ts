// ⭐⭐ O LINK PRA TELA DE CONTAS A PAGAR — uma porta só (16/12/2026, mini "três portas quebradas", PASSO 2).
//
// O radar da mesa e a fita do dia montavam `/empresas/:id/contas-a-pagar?escopo=…` à mão — rota que NÃO existe
// (a tela mora em `/contas-a-pagar?empresaId=`), e a página nem lia `?escopo=`: o clique do dono dava 404.
// ⛔ Quem aponta pra Contas a Pagar monta o link AQUI; e a página lê a aba pelo MESMO `escopoDaUrl`.

/** a lista FECHADA de abas que um link pode pedir (as 4 da lei, R97). Fora dela = abre em Todas. */
export const ESCOPOS_DO_LINK = ['VENCIDA', 'VENCE_HOJE', 'A_PAGAR', 'PAGA'] as const
export type EscopoDoLink = (typeof ESCOPOS_DO_LINK)[number]

/** `?escopo=` → a aba inicial, só se estiver na lista fechada; qualquer outro valor é ignorado */
export function escopoDaUrl(v: string | null | undefined): EscopoDoLink | undefined {
  return (ESCOPOS_DO_LINK as readonly string[]).includes(v ?? '') ? (v as EscopoDoLink) : undefined
}

/** o href da tela de Contas a Pagar, na empresa e (opcional) na aba pedidas */
export function linkDasContasAPagar(empresaId: string, escopo?: EscopoDoLink): string {
  const q = new URLSearchParams({ empresaId })
  if (escopo) q.set('escopo', escopo)
  return `/contas-a-pagar?${q.toString()}`
}

/**
 * ⭐ R203 ② (16/12) — a URL GRAVA aba, meio e mês (F5 não perde nada) e LÊ pelas MESMAS listas fechadas.
 * O recorte das pagas (conciliadas · no caixa · aguardando) grava como a aba PAGA (o recorte é do controle).
 */
const MEIOS_DO_LINK = ['boleto', 'pix', 'dinheiro', 'cartao', 'sem'] as const
export type MeioDoLink = (typeof MEIOS_DO_LINK)[number]
export function meioDaUrl(v: string | null | undefined): MeioDoLink | undefined {
  return (MEIOS_DO_LINK as readonly string[]).includes(v ?? '') ? (v as MeioDoLink) : undefined
}
/** "AAAA-MM" de verdade (mês 01–12), senão nada */
export function mesDaUrl(v: string | null | undefined): string | undefined {
  return v && /^\d{4}-(0[1-9]|1[0-2])$/.test(v) ? v : undefined
}
/** o escopo que vai pra URL: a aba (lista fechada); recorte das pagas vira PAGA */
export function escopoParaUrl(escopo: string | undefined): EscopoDoLink | undefined {
  if (!escopo) return undefined
  if (escopo.startsWith('PAGA')) return 'PAGA'
  return escopoDaUrl(escopo)
}
