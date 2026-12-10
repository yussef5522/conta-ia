-- 10/12/2026 — Sprint Contas a Pagar v1.5 (lei docs/cap-referencia-v1-5.html · R159: O MEIO DA CONTA).
-- Contagem de tabelas: 217 → 217 (NENHUMA tabela nova).
--
-- ⚠️ ALTERs em tabelas com DADOS REAIS
-- | tabela               | operação                          | tipo     | linhas afetadas | risco | mitigação                                  |
-- | transactions         | ADD COLUMN "meioPlanejado" NULL   | aditiva  | 0 reescritas    | baixo | nullable, sem default; nada é preenchido   |
-- | transactions         | ADD COLUMN "meioRegraId" NULL     | aditiva  | 0 reescritas    | baixo | nullable, sem default (rastro da regra)    |
-- | transactions         | ADD CHECK chk_transactions_meio   | aditiva  | 0 (todas NULL)  | baixo | NULL passa por construção (IS NULL 1º)     |
-- | regras_do_fornecedor | ADD COLUMN "meio" NULL            | aditiva  | 0 (tabela vazia)| nulo  | —                                          |
-- | regras_do_fornecedor | categoryId DROP NOT NULL          | relaxa   | 0 (tabela vazia)| nulo  | o CHECK novo exige categoria OU meio       |
-- | regras_do_fornecedor | CHECK trocado (mesma lei + meio)  | relaxa   | 0 (tabela vazia)| nulo  | provado em PGlite (REGRA 13)               |
--
-- ⛔ ZERO backfill: nenhuma conta existente ganha meio aqui. Meio é CLIQUE do dono (ou regra que ele ligou).

ALTER TABLE "transactions" ADD COLUMN "meioPlanejado" TEXT;
ALTER TABLE "transactions" ADD COLUMN "meioRegraId" TEXT;
ALTER TABLE "transactions" ADD CONSTRAINT "chk_transactions_meio" CHECK (
  "meioPlanejado" IS NULL OR "meioPlanejado" IN ('boleto', 'pix', 'dinheiro', 'cartao')
);

ALTER TABLE "regras_do_fornecedor" ADD COLUMN "meio" TEXT;
ALTER TABLE "regras_do_fornecedor" ALTER COLUMN "categoryId" DROP NOT NULL;
ALTER TABLE "regras_do_fornecedor" DROP CONSTRAINT "chk_regras_do_fornecedor_lei";
-- REGRA 13: nullable com IS NOT NULL explícito e PRIMEIRO
ALTER TABLE "regras_do_fornecedor" ADD CONSTRAINT "chk_regras_do_fornecedor_lei" CHECK (
  "supplierId" IS NOT NULL AND length(trim("supplierId")) > 0
  AND ("categoryId" IS NULL OR length(trim("categoryId")) > 0)
  AND ("meio" IS NULL OR "meio" IN ('boleto', 'pix', 'dinheiro', 'cartao'))
  AND ("categoryId" IS NOT NULL OR "meio" IS NOT NULL)
  AND (
    ("desfeitaEm" IS NULL AND "ativa" IS NOT NULL AND "ativa" = "supplierId")
    OR ("desfeitaEm" IS NOT NULL AND "ativa" IS NULL)
  )
);

-- ⭐ R159① — a IMPORTAÇÃO: o meio da linha em staging (do arquivo ou da revisão). Tabela transitória
-- (linhas de lote em revisão); coluna nullable, sem default, 0 linhas reescritas.
-- | staged_payable_rows  | ADD COLUMN "meio" NULL            | aditiva  | 0 reescritas    | baixo | nullable; lida só no confirm               |
ALTER TABLE "staged_payable_rows" ADD COLUMN "meio" TEXT;
