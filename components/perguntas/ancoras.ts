// ⭐ AS ÂNCORAS DAS PERGUNTAS DO SISTEMA (lei de 19/11) — PORTA ÚNICA: a tela desenha a pergunta com este
// `id` e o aviso do sininho pousa em `#<id>`. Módulo PURO (sem Prisma): o servidor e a tela importam daqui.
export const ANCORAS = {
  DIA_PARADO: 'pergunta-dia-parado',
  GEMEOS: 'pergunta-gemeos',
  SANIDADE: 'pergunta-sanidade',
  CONFLITO: 'pergunta-conflito',
  JA_EXISTE: 'pergunta-ja-existe',
  PAGAMENTO_DA_FATURA: 'pergunta-pagamento-da-fatura',
  // (24/11) R51 — o sininho vigia o cartão: fatura vencendo sem pagamento, fatura não importada, limite > 80%
  CARTAO_VIGIA: 'pergunta-cartao-vigia',
  // (25/11) a ficha que chegou depois: venda de dia fechado sem baixa — baixar agora o que ficou pra trás?
  FICHA_TARDIA: 'pergunta-ficha-tardia',
  // (13/12) R187 — o par venda × devolução da fila de recebimentos: "esta devolução anula aquela venda?" / proposta de estorno
  PAR_DA_NOTA: 'pergunta-par-da-nota',
} as const
