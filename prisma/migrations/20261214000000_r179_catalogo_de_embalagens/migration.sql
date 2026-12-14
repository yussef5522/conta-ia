-- 14/12/2026 — Sprint RECEBIMENTOS v3 · R179 ① O CATÁLOGO DE EMBALAGENS + ⑦ vUnTrib (lei docs/recebimentos-referencia-v3.html).
-- Contagem de tabelas: 220 → 222 (nascem stock_embalagem e stock_nota_corrigida).
--
-- ⚠️ ALTERs em tabelas com DADOS REAIS
-- | tabela         | operação                       | tipo       | linhas afetadas  | risco | mitigação                                          |
-- | stock_nfe_item | ADD COLUMN "vUnTrib" nullable  | aditiva    | 0 reescritas     | baixo | sem default/backfill: as linhas antigas ficam NULL |
--
-- ⛔ ZERO dado tocado: nada de backfill. O catálogo das notas antigas é DERIVADO na leitura (legado
--    A_CONFIRMAR quando a história o desmente) e gravado só na próxima conferência de cada código.

ALTER TABLE "stock_nfe_item" ADD COLUMN "vUnTrib" DOUBLE PRECISION;

CREATE TABLE "stock_embalagem" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "supplierCnpj" TEXT NOT NULL,
    "cProd" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "chave" TEXT NOT NULL,
    "unidadeNota" TEXT NOT NULL,
    "fator" DOUBLE PRECISION NOT NULL,
    "estado" TEXT NOT NULL,
    "origem" TEXT NOT NULL,
    "ultimaConferenciaEm" TIMESTAMP(3),
    "conferidaPorId" TEXT,
    "criadaEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadaEm" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "stock_embalagem_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "chk_stock_embalagem_estado" CHECK ("estado" IN ('CONFIRMADA','A_CONFIRMAR')),
    CONSTRAINT "chk_stock_embalagem_origem" CHECK ("origem" IN ('CONFERENCIA','LEGADO')),
    CONSTRAINT "chk_stock_embalagem_fator" CHECK ("fator" > 0)
);

CREATE UNIQUE INDEX "stock_embalagem_companyId_supplierCnpj_cProd_chave_key" ON "stock_embalagem"("companyId", "supplierCnpj", "cProd", "chave");
CREATE INDEX "stock_embalagem_companyId_itemId_idx" ON "stock_embalagem"("companyId", "itemId");

-- ⭐ R179 ④ — o rastro do "corrigir esta nota"
CREATE TABLE "stock_nota_corrigida" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "nfeId" TEXT NOT NULL,
    "receiptId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "movimentoOriginalId" TEXT NOT NULL,
    "estornoId" TEXT NOT NULL,
    "relancamentoId" TEXT NOT NULL,
    "compensacaoId" TEXT,
    "fatorAntigo" DOUBLE PRECISION NOT NULL,
    "fatorNovo" DOUBLE PRECISION NOT NULL,
    "caso" TEXT NOT NULL,
    "contagemEm" TIMESTAMP(3),
    "saldoAntes" DOUBLE PRECISION NOT NULL,
    "saldoDepois" DOUBLE PRECISION NOT NULL,
    "custoAntes" DOUBLE PRECISION,
    "custoDepois" DOUBLE PRECISION,
    "criadoPorId" TEXT,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "stock_nota_corrigida_pkey" PRIMARY KEY ("id"),
    -- REGRA 13: contagemEm/compensacaoId nullable → IS NULL explícito e PRIMEIRO
    CONSTRAINT "chk_stock_nota_corrigida_caso" CHECK (
      ("caso" = 'POSTERIOR' AND "compensacaoId" IS NULL)
      OR ("caso" = 'ANTERIOR' AND "contagemEm" IS NOT NULL AND "compensacaoId" IS NOT NULL)
    ),
    CONSTRAINT "chk_stock_nota_corrigida_fator" CHECK ("fatorAntigo" > 0 AND "fatorNovo" > 0)
);

CREATE INDEX "stock_nota_corrigida_companyId_nfeId_idx" ON "stock_nota_corrigida"("companyId", "nfeId");
CREATE INDEX "stock_nota_corrigida_companyId_itemId_idx" ON "stock_nota_corrigida"("companyId", "itemId");
