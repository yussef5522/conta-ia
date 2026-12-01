/**
 * ⭐ OS TIPOS DA RETIRADA — um lugar só (30/11/2026, conciliação v4 · R101).
 *
 * Moravam dentro do `WithdrawalPanel`; a mesa v4 desenha o painel do sócio com a pele dela e
 * precisa dos MESMOS cinco tipos, do MESMO "afeta DRE" e da MESMA explicação fiscal. Cópia seria
 * bug (REGRA 4): os dois painéis leem daqui. O `emoji` fica só pro painel antigo (a mesa não usa
 * emoji em controle — R102).
 */
export type WithdrawalKind = 'PRO_LABORE' | 'DISTRIBUICAO' | 'REEMBOLSO' | 'ADIANTAMENTO' | 'RETIRADA_SOCIOS'

export const KIND_INFO: Record<WithdrawalKind, { label: string; curto: string; emoji: string; affectsDre: boolean; fiscal: string }> = {
  PRO_LABORE: {
    label: 'Pró-labore', curto: 'Pró-labore', emoji: '💼', affectsDre: true,
    fiscal: 'INSS + IR. É o "salário" do sócio. Afeta a DRE como Despesa de Pessoal.',
  },
  DISTRIBUICAO: {
    label: 'Distribuição de Lucros', curto: 'Distribuição de Lucros', emoji: '🏷', affectsDre: false,
    fiscal: 'Isento de IR/INSS pro sócio (até limite legal). NÃO afeta a DRE. Só pode usar se a empresa teve LUCRO comprovado.',
  },
  REEMBOLSO: {
    label: 'Reembolso de despesa', curto: 'Reembolso', emoji: '🔄', affectsDre: true,
    fiscal: 'Sócio adiantou despesa do bolso. A categoria PJ depende do que foi reembolsado — você escolhe.',
  },
  ADIANTAMENTO: {
    label: 'Adiantamento a sócio', curto: 'Adiantamento', emoji: '💸', affectsDre: false,
    fiscal: 'Empréstimo informal da empresa pro sócio. NÃO afeta DRE. Se > 60 dias sem devolução, Receita pode reclassificar como retirada disfarçada.',
  },
  RETIRADA_SOCIOS: {
    label: 'Retirada genérica', curto: 'Genérica', emoji: '📤', affectsDre: false,
    fiscal: 'Retirada sem classificação específica. NÃO afeta DRE por default. Reclassifique depois quando tiver a apuração contábil.',
  },
}
export const TIPOS_DA_RETIRADA = Object.keys(KIND_INFO) as WithdrawalKind[]
