-- 14/12/2026 — Sprint RECEBIMENTOS v3 · R184 + R177 ⑥ A CATEGORIA E O MEIO NASCEM NA NOTA
-- (lei docs/recebimentos-referencia-v3.html). Contagem de tabelas: 222 → 223 (nasce stock_nfe_classificacao).
-- 100% ADITIVA: só CREATE TABLE/INDEX. Nenhuma tabela com dado é alterada; o legado não é reprocessado.

CREATE TABLE "stock_nfe_classificacao" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "nfeId" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "fonteCategoria" TEXT NOT NULL,
    "meio" TEXT,
    "fonteMeio" TEXT,
    "definidaPorId" TEXT,
    "definidaEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "stock_nfe_classificacao_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "chk_stock_nfe_classificacao_fonte" CHECK ("fonteCategoria" IN ('REGRA','HISTORIA','ESCOLHA')),
    -- REGRA 13: meio/fonteMeio nullable → IS NULL explícito e PRIMEIRO; os dois andam juntos
    CONSTRAINT "chk_stock_nfe_classificacao_meio" CHECK (
      ("meio" IS NULL AND "fonteMeio" IS NULL)
      OR ("meio" IS NOT NULL AND "fonteMeio" IS NOT NULL AND "meio" IN ('boleto','pix','dinheiro','cartao') AND "fonteMeio" IN ('REGRA','HISTORIA','ESCOLHA'))
    )
);

CREATE UNIQUE INDEX "stock_nfe_classificacao_companyId_nfeId_key" ON "stock_nfe_classificacao"("companyId", "nfeId");
CREATE INDEX "stock_nfe_classificacao_companyId_idx" ON "stock_nfe_classificacao"("companyId");
