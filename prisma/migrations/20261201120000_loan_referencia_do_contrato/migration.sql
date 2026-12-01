-- 01/12/2026 — R103: informativos do contrato lido do PDF (referência de liquidação + CET).
-- 100% ADITIVA: 3 colunas NULLABLE em "loans", sem default, sem backfill. Nenhum dado é reescrito;
-- nenhum leitor de saldo/custo/DRE lê estas colunas.
ALTER TABLE "loans" ADD COLUMN "liquidacaoReferencia" DOUBLE PRECISION;
ALTER TABLE "loans" ADD COLUMN "liquidacaoReferenciaEm" TIMESTAMP(3);
ALTER TABLE "loans" ADD COLUMN "cetMensal" DOUBLE PRECISION;
