// VENDAS FASE 1 (17/08/2026) — regras default da Cacula (a partir de 12/08, o
// 1º dia do PIX via Tuna; antes disso a tela não olha). Confirmadas pelo dono no
// onboarding → `confirmadoPeloDono: true`. Builder puro (usado pelo seed E pelo
// teste — REGRA 4, uma fonte só). O `vigenteDe` é 12/08/2026 (decisão do dono).
//
// Perfil (extratos reais de agosto):
//   Banrisul CARTAO   D+1 útil, sem fim de semana (inclui OP.CREDITO C/GARANTIA)
//   Sicredi  PIX      D+1 útil, sem fim de semana (TUNA PAGAMENTO, consolidado)
//   Stone    PIX      D+0, recebe fim de semana (Pix|Maquininha residual)
//   Cofre    DINHEIRO D+1 CORRIDO, recebe fim de semana (dono lança todo dia:
//            sáb=venda de sex, dom=venda de sáb, seg=venda de dom — desloca 1 dia
//            corrido, SEM bloco). recebeSabDom=true → o atraso conta dia CORRIDO,
//            não dia útil (as 3 vias convergem no bloco sex-dom sozinhas; nenhum
//            meio precisa saber do outro — a TELA agrupa e soma).

import type { RegraRecebimento, Meio } from './perfil-recebimento'

export interface CaculaAccountIds {
  banrisulId: string
  sicrediId: string
  stoneId: string
  cofreId: string
}

export const CACULA_PERFIL_VIGENTE_DE = new Date('2026-08-12T00:00:00Z')

export function buildCaculaDefaultRegras(
  ids: CaculaAccountIds,
  vigenteDe: Date = CACULA_PERFIL_VIGENTE_DE,
): RegraRecebimento[] {
  const base = { vigenteDe, vigenteAte: null as Date | null, confirmadoPeloDono: true }
  const mk = (
    bankAccountId: string,
    meio: Meio,
    diasUteisAtraso: number,
    recebeSabDom: boolean,
    origemHint: string,
  ): RegraRecebimento => ({ ...base, bankAccountId, meio, diasUteisAtraso, recebeSabDom, origemHint })

  return [
    mk(ids.banrisulId, 'CARTAO', 1, false, 'Cartão Banrisul (bandeiras + OP.CREDITO C/GARANTIA)'),
    mk(ids.sicrediId, 'PIX', 1, false, 'TUNA PAGAMENTO'),
    mk(ids.stoneId, 'PIX', 0, true, 'Pix | Maquininha (residual)'),
    mk(ids.cofreId, 'DINHEIRO', 1, true, 'Caixa loja/cofre (lançamento diário, desloca 1 dia)'),
  ]
}

// IDs reais da Cacula (do topo do CLAUDE.md — REGRA 8, resolver por ID).
export const CACULA_IDS: CaculaAccountIds = {
  banrisulId: 'cmq17z90v00qxrndl02kfn4iz',
  sicrediId: 'cmq180ksv0001aktni9wj64mq',
  stoneId: 'cmq182qfr0005aktn6q2ugpv2',
  cofreId: 'cmq2o25qe0001y2faydl1yrp5',
}

/**
 * ⭐⭐ R131 ⑤ (v12, 07/12/2026) — o perfil de recebimento da PROFIT, decidido pelo dono em 07/12:
 * D+0 nas duas contas, CARTÃO, recebe sáb/dom, vigente desde 01/07/2026 (a 1ª receita). A venda conta no
 * dia em que caiu no banco — Vendas de novembro = a receita conciliada (130.730,59). ⚠️ O PIX do Banrisul
 * (R$ 3.495,36 em nov) aparece com o rótulo cartão: escolha consciente do dono. A porta de criar o perfil
 * NA TELA fica fichada pra campanha das Vendas.
 */
export const PROFIT_COMPANY = 'cms9letnk00yatao082iw7lrb'
export const PROFIT_IDS = { banrisulId: 'cms9lhy0l019atao0nejgpck6', sicrediId: 'cmx70ghs9000f6oxs7exj07vs' } as const
export const PROFIT_PERFIL_VIGENTE_DE = new Date('2026-07-01T00:00:00Z')
export function buildProfitDefaultRegras(ids: { banrisulId: string; sicrediId: string } = PROFIT_IDS, vigenteDe: Date = PROFIT_PERFIL_VIGENTE_DE): RegraRecebimento[] {
  const base = { vigenteDe, vigenteAte: null as Date | null, confirmadoPeloDono: true }
  return [
    { ...base, bankAccountId: ids.sicrediId, meio: 'CARTAO', diasUteisAtraso: 0, recebeSabDom: true, origemHint: 'Sicredi — cartão/PIX das mensalidades (D+0, decisão do dono 07/12)' },
    { ...base, bankAccountId: ids.banrisulId, meio: 'CARTAO', diasUteisAtraso: 0, recebeSabDom: true, origemHint: 'Banrisul — cartão Vero + PIX (D+0, decisão do dono 07/12)' },
  ]
}
