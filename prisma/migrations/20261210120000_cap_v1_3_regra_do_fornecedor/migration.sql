-- 10/12/2026 — Sprint Contas a Pagar v1.3 (lei docs/cap-referencia-v1-3.html · R157③: REGRA POR FORNECEDOR).
-- 100% ADITIVA PURA: UMA tabela nova, vazia. Nenhuma tabela existente é tocada (0 linhas reescritas).
-- Contagem de tabelas esperada: 216 → 217.
-- ⭐ "lembrar para as próximas": o DONO diz que as próximas contas deste fornecedor nascem com esta categoria.
--    NUNCA nasce sozinha (só pelo gesto da tela) e é desfazível — desfazer carimba desfeitaEm (o rastro fica).
-- ⛔ Sem FK pra transactions (a regra nunca prende conta); FK só pra companies (cascata, como a baixa do radar).

CREATE TABLE "regras_do_fornecedor" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "supplierId" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "porUserId" TEXT,
    "criadaEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "desfeitaEm" TIMESTAMP(3),
    "desfeitaPor" TEXT,
    "ativa" TEXT,
    CONSTRAINT "regras_do_fornecedor_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "regras_do_fornecedor_ativa_key" ON "regras_do_fornecedor"("ativa");
CREATE INDEX "regras_do_fornecedor_companyId_idx" ON "regras_do_fornecedor"("companyId");

ALTER TABLE "regras_do_fornecedor" ADD CONSTRAINT "regras_do_fornecedor_companyId_fkey"
  FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- REGRA 13: colunas nullable com IS NOT NULL explícito e PRIMEIRO.
--  · supplierId/categoryId não vazios
--  · viva ⟺ desfeitaEm NULL: viva tem ativa = supplierId (UMA viva por fornecedor); desfeita tem ativa NULL
ALTER TABLE "regras_do_fornecedor" ADD CONSTRAINT "chk_regras_do_fornecedor_lei" CHECK (
  length(trim("supplierId")) > 0
  AND length(trim("categoryId")) > 0
  AND (
    ("desfeitaEm" IS NULL AND "ativa" IS NOT NULL AND "ativa" = "supplierId")
    OR ("desfeitaEm" IS NOT NULL AND "ativa" IS NULL)
  )
);
