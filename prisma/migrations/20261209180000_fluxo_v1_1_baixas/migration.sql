-- 09/12/2026 — Sprint Fluxo de Caixa v1.1 (lei docs/fluxo-referencia-v1-1.html · R150: PAGO NÃO É VENCIDO).
-- 100% ADITIVA PURA: UMA tabela nova, vazia. Nenhuma tabela existente é tocada (0 linhas reescritas).
-- Contagem de tabelas esperada: 215 → 216.
-- ⛔ A baixa NUNCA aponta FK pra transactions (a transaction nunca é tocada nem presa); só pra companies.

CREATE TABLE "baixas_do_radar" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "alvo" TEXT NOT NULL,
    "valor" DOUBLE PRECISION NOT NULL,
    "pagoEm" TIMESTAMP(3) NOT NULL,
    "origem" TEXT NOT NULL,
    "txId" TEXT,
    "porUserId" TEXT,
    "criadaEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "desfeitaEm" TIMESTAMP(3),
    "desfeitaPor" TEXT,
    "ativa" TEXT,
    "txAtiva" TEXT,
    CONSTRAINT "baixas_do_radar_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "baixas_do_radar_ativa_key" ON "baixas_do_radar"("ativa");
CREATE UNIQUE INDEX "baixas_do_radar_txAtiva_key" ON "baixas_do_radar"("txAtiva");
CREATE INDEX "baixas_do_radar_companyId_idx" ON "baixas_do_radar"("companyId");

ALTER TABLE "baixas_do_radar" ADD CONSTRAINT "baixas_do_radar_companyId_fkey"
  FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- REGRA 13: colunas nullable com IS NOT NULL explícito e PRIMEIRO.
--  · alvo no formato declarado; origem na lista; valor > 0
--  · EXTRATO/CASADA exigem a prova (txId); DONO nunca tem txId
--  · viva ⟺ desfeitaEm NULL: viva tem ativa = alvo e txAtiva = txId; desfeita tem as duas NULL
ALTER TABLE "baixas_do_radar" ADD CONSTRAINT "chk_baixas_do_radar_lei" CHECK (
  "alvo" ~ '^(cartao:[A-Za-z0-9_-]+:[0-9]{4}-[0-9]{2}|parcela:[A-Za-z0-9_-]+)$'
  AND "origem" IN ('EXTRATO','CASADA','DONO')
  AND "valor" > 0
  AND (
    ("origem" IN ('EXTRATO','CASADA') AND "txId" IS NOT NULL AND length(trim("txId")) > 0)
    OR ("origem" = 'DONO' AND "txId" IS NULL)
  )
  AND (
    ("desfeitaEm" IS NULL AND "ativa" IS NOT NULL AND "ativa" = "alvo"
      AND (("txId" IS NULL AND "txAtiva" IS NULL) OR ("txId" IS NOT NULL AND "txAtiva" IS NOT NULL AND "txAtiva" = "txId")))
    OR ("desfeitaEm" IS NOT NULL AND "ativa" IS NULL AND "txAtiva" IS NULL)
  )
);
