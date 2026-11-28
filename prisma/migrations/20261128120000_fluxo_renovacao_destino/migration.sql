-- 28/11/2026 — R67: o destino da diferença da renovação de limite (sprint Fluxo de caixa v1).
-- 100% ADITIVA: 1 CREATE TABLE nova. Nenhuma tabela existente é tocada; nenhum dado é reescrito.
CREATE TABLE "fluxo_renovacao_destino" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "creditoId" TEXT NOT NULL,
    "debitoId" TEXT NOT NULL,
    "diferenca" DOUBLE PRECISION NOT NULL,
    "destino" TEXT NOT NULL,
    "texto" TEXT,
    "decididoPorId" TEXT,
    "decididoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "fluxo_renovacao_destino_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "fluxo_renovacao_destino_companyId_creditoId_debitoId_key" ON "fluxo_renovacao_destino"("companyId", "creditoId", "debitoId");
