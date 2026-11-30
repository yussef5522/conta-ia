/**
 * ⭐⭐⭐ R89 — TUDO QUE VENCE NUMA TELA SÓ (30/11/2026, lei `docs/contas-referencia.html` P11/P12).
 *
 * Parcelas de empréstimo e faturas de cartão aparecem em Contas a Pagar como LINHAS, por
 * ADAPTADOR DE LEITURA: origem na cara (EMPRÉSTIMO / FATURA) e a ação vai pela porta PRÓPRIA
 * (pagar parcela → tela do contrato, a porta única `vincularPagamentoDeParcela`; ver fatura →
 * tela do cartão).
 * ⛔⛔ NUNCA viram registro de conta: só `findMany`. Criar `Transaction` PAYABLE pra elas contaria
 * em dobro no DRE (a parcela tem o split juros/principal e a retenção próprios; a fatura já tem as
 * compras). O guard conta as contas antes e depois.
 */
import type { PrismaClient } from '@prisma/client'
import { CONTRATO_VISIVEL } from '@/lib/loans/ficha'
import { lerCarteira } from '@/lib/credit-card-pj/carteira'

export const ADAPTADOR_CRIA_CONTA = false as const
export const JANELA_DIAS = 60

export interface LinhaDeOutraTela {
  id: string
  tipo: 'parcela' | 'fatura'
  origem: 'EMPRÉSTIMO' | 'FATURA'
  quem: string
  vence: string // YYYY-MM-DD
  valor: number
  /** a porta própria (nunca gravar daqui) */
  acaoPorta: string
  href: string
}
export interface DeOutrasTelas {
  linhas: LinhaDeOutraTela[]
  totais: { parcelas: { n: number; v: number }; faturas: { n: number; v: number } }
}

const r2 = (n: number) => Math.round(n * 100) / 100
const somaDias = (iso: string, d: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + d * 86_400_000).toISOString().slice(0, 10)

/** `hoje` é o dia do Brasil (YYYY-MM-DD) — o relógio não decide aqui dentro */
export async function lerDeOutrasTelas(db: PrismaClient, companyId: string, hoje: string): Promise<DeOutrasTelas> {
  const ate = somaDias(hoje, JANELA_DIAS)
  const parcelas = await db.loanInstallment.findMany({
    where: { loan: { companyId, ...CONTRATO_VISIVEL }, status: { not: 'PAID' }, dueDate: { lte: new Date(`${ate}T23:59:59Z`) } },
    select: { id: true, number: true, dueDate: true, payment: true, paidTotal: true, loan: { select: { id: true, lender: true, contractNumber: true, termMonths: true } } },
    orderBy: { dueDate: 'asc' },
  })
  const linhasP: LinhaDeOutraTela[] = parcelas.map((p) => ({
    id: `parcela:${p.id}`, tipo: 'parcela', origem: 'EMPRÉSTIMO',
    quem: `Parcela ${p.number}/${p.loan.termMonths} — ${p.loan.lender}${p.loan.contractNumber ? ` ${p.loan.contractNumber}` : ''}`,
    vence: p.dueDate.toISOString().slice(0, 10),
    valor: r2(Math.max(0, p.payment - (p.paidTotal ?? 0))),
    acaoPorta: 'pagar parcela → porta única', href: `/empresas/${companyId}/emprestimos/${p.loan.id}`,
  }))

  const carteira = await lerCarteira(companyId, hoje, db as never)
  const desde = somaDias(hoje, -30)
  const linhasF: LinhaDeOutraTela[] = carteira.cartoes.flatMap((c) => c.faturas
    .filter((f) => f.estado !== 'paga' && f.falta > 0.005 && f.vencimento >= desde && f.vencimento <= ate)
    .map((f) => ({
      id: `fatura:${c.id}:${f.mes}`, tipo: 'fatura' as const, origem: 'FATURA' as const,
      quem: `Fatura ${[c.bankName, c.brand].filter(Boolean).join(' ') || c.name}`,
      vence: f.vencimento, valor: r2(f.falta),
      acaoPorta: 'ver fatura → tela de cartões', href: `/empresas/${companyId}/cartoes/${c.id}`,
    })))

  const linhas = [...linhasP, ...linhasF].sort((a, b) => a.vence.localeCompare(b.vence))
  return {
    linhas,
    totais: {
      parcelas: { n: linhasP.length, v: r2(linhasP.reduce((s, l) => s + l.valor, 0)) },
      faturas: { n: linhasF.length, v: r2(linhasF.reduce((s, l) => s + l.valor, 0)) },
    },
  }
}
