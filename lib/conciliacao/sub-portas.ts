/**
 * ⭐⭐⭐ R88 — AS SUB-PORTAS PELA MESA = TELA ANTIGA, campo a campo (30/11/2026, lei P16).
 *
 * ⛔ O furo do dossiê: a mesa listava o contrato só por nome + nº da parcela, e o aporte só por
 * nome + valor da parcela — sem o "já aportado" que distingue os dois títulos de capitalização da
 * Caçula. A régua aqui é a CÓPIA LITERAL dos menus de `components/conciliacao/caixa-de-entrada.tsx`
 * (contrato: :292-299; aporte: :1478-1483) — a tela antiga fica intocada até 06/12, e o teste
 * `sub-portas.test.ts` prende os dois textos.
 */
const brl = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const dia = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`

/** o painel da lei, na ordem do dono */
export const PAINEIS_DA_TELA_ANTIGA = {
  distribuicao: ['sócio', 'retirou ou já gastou', 'confirmar'],
  emprestimo: ['contrato', 'parcela'],
  investimento: ['destino', 'aporte', 'acumulado mostrado'],
} as const

export interface EmprestimoDaLista {
  id: string; lender: string; contractNumber: string | null
  proximaParcelaNumero: number | null; proximaParcelaDate?: string | null; proximaParcelaValor?: number | null
  /** ⭐ v7 — quanto falta da próxima em aberto (o veredito); null = a apurar */
  proximaParcelaFalta?: number | null
}
export interface OpcaoDeContrato {
  id: string; nome: string; detalhe: string; parcela: number
  /** ⭐ v7 R116 — o credor curto (a lei: "CEF · nº 34") e quanto falta da parcela (null = a apurar) */
  credor?: string; falta?: number | null
}

/** ⭐ v7 — o nome que o dono lê no rádio (a lei escreve "CEF", não "Caixa Econômica Federal") */
export function credorCurto(lender: string): string {
  const n = lender.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()
  if (n === 'caixa economica federal') return 'CEF'
  if (n === 'banco do brasil') return 'BB'
  return lender
}

/** ⭐ contrato + A parcela num toque só (o servidor exige as duas) */
export function opcoesDeContrato(loans: readonly EmprestimoDaLista[]): OpcaoDeContrato[] {
  return loans
    .filter((l) => l.proximaParcelaNumero != null)
    .map((l) => ({
      id: l.id,
      parcela: l.proximaParcelaNumero!,
      credor: credorCurto(l.lender), falta: l.proximaParcelaFalta ?? null,
      nome: `${l.lender}${l.contractNumber ? ` · ${l.contractNumber}` : ''}`,
      detalhe: `parcela ${l.proximaParcelaNumero}${l.proximaParcelaDate ? ` · vence ${dia(l.proximaParcelaDate.slice(0, 10))}` : ''}${l.proximaParcelaValor != null ? ` · ${brl(l.proximaParcelaValor)}` : ''}`,
    }))
}

export interface InvestimentoDaLista { id: string; nome: string; valorParcela: number; totalAportado?: number; aportes?: number }
export interface OpcaoDeAporte { id: string; nome: string; detalhe: string; valorParcela: number; totalAportado: number }

/** ⭐ destino · valor do aporte · O ACUMULADO (o que distingue dois contratos parecidos) */
export function opcoesDeAporte(contratos: readonly InvestimentoDaLista[]): OpcaoDeAporte[] {
  return contratos.map((iv) => ({
    id: iv.id, nome: iv.nome, valorParcela: iv.valorParcela, totalAportado: iv.totalAportado ?? 0,
    detalhe: `${brl(iv.valorParcela)}/mês${iv.aportes ? ` · já aportado ${brl(iv.totalAportado ?? 0)} em ${iv.aportes}` : ' · primeiro aporte'}`,
  }))
}
