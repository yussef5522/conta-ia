-- 14/12/2026 — Mini RECEBIMENTOS v3.1 · R191 ③ O "NÃO É PAR" FICA GRAVADO (lei docs/recebimentos-referencia-v3.html).
-- Contagem de tabelas: +1 (nasce stock_nfe_nao_e_par).
--
-- 100% ADITIVA: só CREATE TABLE/INDEX. Nenhuma tabela com dado é alterada. Destino LGPD: DELETE pela empresa
-- (lib/admin/exclusao-lgpd/mapa.ts); criadoPorId/desfeitaPorId não são FK (autoria solta, como no arquivamento).

CREATE TABLE "stock_nfe_nao_e_par" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "nfeId" TEXT NOT NULL,
    "outraNfeId" TEXT NOT NULL,
    "prova" TEXT NOT NULL,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "criadoPorId" TEXT,
    "desfeitaEm" TIMESTAMP(3),
    "desfeitaPorId" TEXT,
    "ativa" TEXT,
    CONSTRAINT "stock_nfe_nao_e_par_pkey" PRIMARY KEY ("id"),
    -- REGRA 13: prova NOT NULL; ativa nullable → IS NULL explícito e PRIMEIRO
    CONSTRAINT "chk_stock_nfe_nao_e_par_prova" CHECK ("prova" IN ('PROVADO','PROVAVEL')),
    CONSTRAINT "chk_stock_nfe_nao_e_par_duas" CHECK ("nfeId" <> "outraNfeId"),
    CONSTRAINT "chk_stock_nfe_nao_e_par_ativa" CHECK (("ativa" IS NULL AND "desfeitaEm" IS NOT NULL) OR ("ativa" IS NOT NULL AND "desfeitaEm" IS NULL))
);

CREATE UNIQUE INDEX "stock_nfe_nao_e_par_ativa_key" ON "stock_nfe_nao_e_par"("ativa");
CREATE INDEX "stock_nfe_nao_e_par_companyId_idx" ON "stock_nfe_nao_e_par"("companyId");
