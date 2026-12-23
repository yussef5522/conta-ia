-- ⭐ B3 (sprint "consertos do raio-x", 23/12/2026) — CANCELADA OU NEGADA NÃO SE RECEBE: a nota na fila com cSitNFe 2
-- (denegada) ou com Ciência/Desconhecimento que voltou 650/651 sai pela porta única do arquivo com o motivo novo
-- CANCELADA_OU_NEGADA (origem a mesma do A4, CANCELAMENTO_SEFAZ).
-- ⚠️ ALTER em tabela com DADOS REAIS: só ALARGA a lista do motivo (mesmos 5 valores + 1). Nenhuma linha muda; toda linha
-- existente satisfaz a lista nova. Nenhuma coluna, nenhum índice, nenhum dado tocado. A origem não muda.
ALTER TABLE "stock_nfe_arquivamento" DROP CONSTRAINT "chk_stock_nfe_arquivamento_motivo";
ALTER TABLE "stock_nfe_arquivamento" ADD CONSTRAINT "chk_stock_nfe_arquivamento_motivo" CHECK ("motivo" IN ('NAO_E_MINHA','RECUSADA_NA_ENTREGA','NAO_CHEGOU','PAR_DEVOLUCAO','CANCELADA_PELO_FORNECEDOR','CANCELADA_OU_NEGADA'));
