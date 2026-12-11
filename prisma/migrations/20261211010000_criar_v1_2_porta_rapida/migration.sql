-- 11/12/2026 — Sprint CRIAR CONTA v1.2 (lei docs/criar-referencia-v1-2.html · R161 A PORTA RÁPIDA).
-- Contagem de tabelas: 217 → 218 (nasce anexos_de_conta).
--
-- ⚠️ ALTERs em tabelas com DADOS REAIS
-- | tabela       | operação                              | tipo    | linhas afetadas | risco | mitigação                              |
-- | transactions | ADD COLUMN "categoriaRegraId" NULL    | aditiva | 0 reescritas    | baixo | nullable, sem default (rastro ⑨)       |
-- | transactions | ADD COLUMN "contaPrevistaId" NULL     | aditiva | 0 reescritas    | baixo | nullable; NÃO entra em saldo nenhum    |
-- | transactions | ADD COLUMN "numeroNota" NULL          | aditiva | 0 reescritas    | baixo | nullable (busca da mesa lê)            |
-- | transactions | ADD COLUMN "grupoDaNota" NULL + índice| aditiva | 0 reescritas    | baixo | nullable; índice em coluna toda NULL   |
--
-- ⛔ ZERO backfill: nenhuma conta existente ganha fornecedor, rastro, nota ou grupo aqui.

ALTER TABLE "transactions" ADD COLUMN "categoriaRegraId" TEXT;
ALTER TABLE "transactions" ADD COLUMN "contaPrevistaId" TEXT;
ALTER TABLE "transactions" ADD COLUMN "numeroNota" TEXT;
ALTER TABLE "transactions" ADD COLUMN "grupoDaNota" TEXT;
CREATE INDEX "transactions_grupoDaNota_idx" ON "transactions"("grupoDaNota");

-- ⭐ R161 ⑪ — a nota mora na conta (bytes no banco: herdam o pg_dump)
CREATE TABLE "anexos_de_conta" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "transactionId" TEXT,
    "grupo" TEXT,
    "nome" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "tamanho" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "bytes" BYTEA NOT NULL,
    "criadoPorId" TEXT,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "anexos_de_conta_pkey" PRIMARY KEY ("id"),
    -- REGRA 13: as colunas do CHECK são NOT NULL; a nullable entra com IS NOT NULL explícito e PRIMEIRO
    CONSTRAINT "chk_anexos_de_conta_lei" CHECK (
      "tamanho" > 0 AND "tamanho" <= 10485760
      AND octet_length("bytes") = "tamanho"
      AND "mime" IN ('application/pdf', 'image/jpeg', 'image/png')
      AND length(trim("nome")) > 0
      AND ("transactionId" IS NOT NULL OR "grupo" IS NOT NULL)
    )
);
CREATE INDEX "anexos_de_conta_companyId_idx" ON "anexos_de_conta"("companyId");
CREATE INDEX "anexos_de_conta_transactionId_idx" ON "anexos_de_conta"("transactionId");
CREATE INDEX "anexos_de_conta_grupo_idx" ON "anexos_de_conta"("grupo");
ALTER TABLE "anexos_de_conta" ADD CONSTRAINT "anexos_de_conta_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;
