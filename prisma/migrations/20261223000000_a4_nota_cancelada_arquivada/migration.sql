-- ⭐ A4 (sprint "conserto único", 22/12/2026) — NOTA CANCELADA NÃO SE RECEBE: ela sai da fila pela porta única do arquivo
-- com o motivo novo CANCELADA_PELO_FORNECEDOR e a origem nova CANCELAMENTO_SEFAZ (o robô viu o evento 110111).
-- ⚠️ ALTER em tabela com DADOS REAIS: só ALARGA as duas listas (mesmos valores + 1). Nenhuma linha muda; toda linha
-- existente satisfaz a lista nova. Nenhuma coluna, nenhum índice, nenhum dado tocado.
ALTER TABLE "stock_nfe_arquivamento" DROP CONSTRAINT "chk_stock_nfe_arquivamento_motivo";
ALTER TABLE "stock_nfe_arquivamento" ADD CONSTRAINT "chk_stock_nfe_arquivamento_motivo" CHECK ("motivo" IN ('NAO_E_MINHA','RECUSADA_NA_ENTREGA','NAO_CHEGOU','PAR_DEVOLUCAO','CANCELADA_PELO_FORNECEDOR'));
ALTER TABLE "stock_nfe_arquivamento" DROP CONSTRAINT "chk_stock_nfe_arquivamento_origem";
ALTER TABLE "stock_nfe_arquivamento" ADD CONSTRAINT "chk_stock_nfe_arquivamento_origem" CHECK ("origem" IN ('GESTO','MIGRACAO_R178','CANCELAMENTO_SEFAZ'));
