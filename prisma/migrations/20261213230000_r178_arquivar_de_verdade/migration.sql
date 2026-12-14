-- 13/12/2026 — Sprint RECEBIMENTOS v3 · R178 ② ARQUIVAR DE VERDADE (lei docs/recebimentos-referencia-v3.html).
-- Contagem de tabelas: 219 → 220 (nasce stock_nfe_arquivamento).
--
-- 100% ADITIVA: só CREATE TABLE/INDEX. Nenhuma tabela com dado é alterada.
-- ⚠️ O status 'ARQUIVADA' em stock_nfe.status NÃO exige ALTER (a coluna é TEXT livre).
-- ⛔ A migração das 34 notas escondidas é um passo SEPARADO (scripts/r178-arquivar-as-escondidas.ts),
--    autorizado pelo dono em 13/12, com pg_dump antes e foto de controle — nunca dentro desta migration.

CREATE TABLE "stock_nfe_arquivamento" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "nfeId" TEXT NOT NULL,
    "chave" TEXT NOT NULL,
    "motivo" TEXT NOT NULL,
    "statusAnterior" TEXT NOT NULL,
    "parNfeId" TEXT,
    "parProva" TEXT,
    "recusaId" TEXT,
    "origem" TEXT NOT NULL DEFAULT 'GESTO',
    "arquivadaEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "arquivadaPorId" TEXT,
    "desfeitaEm" TIMESTAMP(3),
    "desfeitaPorId" TEXT,
    "ativa" TEXT,
    CONSTRAINT "stock_nfe_arquivamento_pkey" PRIMARY KEY ("id"),
    -- REGRA 13: motivo/origem NOT NULL; parProva nullable → IS NULL explícito e PRIMEIRO
    CONSTRAINT "chk_stock_nfe_arquivamento_motivo" CHECK ("motivo" IN ('NAO_E_MINHA','RECUSADA_NA_ENTREGA','NAO_CHEGOU','PAR_DEVOLUCAO')),
    CONSTRAINT "chk_stock_nfe_arquivamento_origem" CHECK ("origem" IN ('GESTO','MIGRACAO_R178')),
    CONSTRAINT "chk_stock_nfe_arquivamento_par" CHECK (
      ("motivo" <> 'PAR_DEVOLUCAO' AND "parNfeId" IS NULL AND "parProva" IS NULL)
      OR ("motivo" = 'PAR_DEVOLUCAO' AND "parNfeId" IS NOT NULL AND "parProva" IS NOT NULL AND "parProva" IN ('PROVADO','PROVAVEL'))
    ),
    -- ativa = nfeId enquanto vale; NULL depois de desfeita (e desfeita exige desfeitaEm)
    CONSTRAINT "chk_stock_nfe_arquivamento_ativa" CHECK (
      ("ativa" IS NULL AND "desfeitaEm" IS NOT NULL) OR ("ativa" IS NOT NULL AND "ativa" = "nfeId" AND "desfeitaEm" IS NULL)
    )
);

CREATE UNIQUE INDEX "stock_nfe_arquivamento_ativa_key" ON "stock_nfe_arquivamento"("ativa");
CREATE INDEX "stock_nfe_arquivamento_companyId_idx" ON "stock_nfe_arquivamento"("companyId");
CREATE INDEX "stock_nfe_arquivamento_companyId_nfeId_idx" ON "stock_nfe_arquivamento"("companyId", "nfeId");
