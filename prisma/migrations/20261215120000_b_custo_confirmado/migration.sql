-- 15/12/2026 — Mini v3.1 FECHO · B: A SENTINELA PERGUNTA UMA VEZ SÓ (lei docs/recebimentos-referencia-v3.html).
-- Contagem de tabelas: 224 → 225 (nasce stock_custo_confirmado).
-- 100% ADITIVA: só CREATE TABLE/INDEX. Nenhuma tabela com dado é alterada. Destino LGPD: DELETE pela empresa.

CREATE TABLE "stock_custo_confirmado" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "custo" DOUBLE PRECISION NOT NULL,
    "conferenceId" TEXT NOT NULL,
    "nfeItemId" TEXT NOT NULL,
    "confirmadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "confirmadoPorId" TEXT,
    CONSTRAINT "stock_custo_confirmado_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "chk_stock_custo_confirmado_custo" CHECK ("custo" > 0)
);

CREATE INDEX "stock_custo_confirmado_companyId_itemId_confirmadoEm_idx" ON "stock_custo_confirmado"("companyId", "itemId", "confirmadoEm");
