/**
 * ⭐⭐⭐ v7 R117 — OS PEDAÇOS DO DIA SÃO UM GESTO SÓ (a conta garantida, 01/12/2026, lei v7 · P32).
 *
 * O caso do dono (prod, 25/11, Sicredi): a parcela nº 24 de R$ 10.234,35 sai do extrato em TRÊS
 * linhas — AMORTIZACAO 7.353,39 · LIQUIDACAO 2.636,78 · LIQUIDACAO 244,18. A regra de 19/10
 * (`lib/loans/link-payment.ts`, a MESMA regex `CONTA_GARANTIDA`) já OFERECIA isso no detalhe do
 * contrato; a mesa mostrava três linhas soltas e, sem palpite, pedia três gestos.
 *
 * ⭐ Aqui: as linhas AMORTIZACAO/LIQUIDACAO CONTRATO-X do MESMO dia e da MESMA conta viram UM cartão
 * (≥ 2 pedaços), com a soma Σ; o candidato é a parcela aberta cujo "quanto falta" bate com Σ AO
 * CENTAVO — uma só, senão nenhuma (a escolha manual abre). O OK grava pela rota do detalhe do
 * contrato (`POST …/parcelas/[n]` com `transactionIds`) — o MESMO registro, campo a campo (R87).
 * ⛔ Pagamento de parcela NUNCA é despesa financeira: o vínculo é ao contrato principal (P32).
 */
import { CONTA_GARANTIDA } from '@/lib/loans/link-payment'
import type { OpcaoDeContrato } from './sub-portas'

const r2 = (n: number) => Math.round(n * 100) / 100

export interface LinhaDoPedaco { id: string; descricao: string; data: string; conta: string | null; valor: number; sentido: 'SAIDA' | 'ENTRADA' }

export interface GrupoDaContaGarantida {
  chave: string
  /** o contrato que o extrato escreve (ex.: C61022527) */
  contrato: string
  data: string
  conta: string | null
  /** os pedaços, na ordem do maior pro menor (a lei lista assim) */
  pedacos: { id: string; rotulo: string; valor: number }[]
  soma: number
}

/** ⭐ os grupos do dia: mesma regex da regra de 19/10, mesmo dia, mesma conta, ≥ 2 pedaços, só saída */
export function gruposDaContaGarantida(linhas: readonly LinhaDoPedaco[]): GrupoDaContaGarantida[] {
  const por = new Map<string, { contrato: string; l: LinhaDoPedaco }[]>()
  for (const l of linhas) {
    if (l.sentido !== 'SAIDA') continue
    const m = CONTA_GARANTIDA.exec(l.descricao ?? '')
    if (!m) continue
    const k = `${m[1].toUpperCase()}|${l.data.slice(0, 10)}|${l.conta ?? ''}`
    por.set(k, [...(por.get(k) ?? []), { contrato: m[1].toUpperCase(), l }])
  }
  const out: GrupoDaContaGarantida[] = []
  for (const [chave, xs] of por) {
    if (xs.length < 2) continue
    const pedacos = xs.map(({ l }) => ({ id: l.id, rotulo: (l.descricao.trim().split(/\s+/)[0] ?? '').toUpperCase(), valor: r2(Math.abs(l.valor)) }))
      .sort((a, b) => b.valor - a.valor)
    out.push({ chave, contrato: xs[0].contrato, data: xs[0].l.data.slice(0, 10), conta: xs[0].l.conta, pedacos, soma: r2(pedacos.reduce((s, p) => s + p.valor, 0)) })
  }
  return out
}

/** ⭐ o candidato: UMA parcela aberta cujo "quanto falta" bate com Σ ao centavo (dois batendo = nenhum) */
export function parcelaDosPedacos(soma: number, contratos: readonly OpcaoDeContrato[]): OpcaoDeContrato | null {
  const batem = contratos.filter((c) => c.falta != null && Math.abs(c.falta - soma) <= 0.01)
  return batem.length === 1 ? batem[0] : null
}

/** o texto do extrato no topo do cartão: os prefixos distintos + o contrato mascarado como o dono lê */
export function descricaoDoGrupo(g: GrupoDaContaGarantida): string {
  const prefixos = [...new Set(g.pedacos.map((p) => p.rotulo))].join(' / ')
  return `${prefixos} CONTRATO-${g.contrato}`
}
