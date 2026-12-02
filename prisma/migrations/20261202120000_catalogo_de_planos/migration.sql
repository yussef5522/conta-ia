-- 02/12/2026 — Sprint Admin 1 · R105 (lei docs/admin-referencia.html): o catálogo de planos vira DADO.
-- 100% ADITIVA: 1 tabela NOVA (vazia — a escada entra pelo seed prisma/seeds/catalogo-planos.ts) +
-- 4 colunas NULLABLE em "subscriptions", sem default, sem backfill. Nenhuma linha existente é reescrita;
-- NULL nas 7 assinaturas de hoje = "sem contrato pago" (trial/cortesia), que é a verdade delas.

CREATE TABLE "plano_catalogo" (
    "id" TEXT NOT NULL,
    "codigo" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "precoMensal" DECIMAL(65,30) NOT NULL,
    "precoAnual" DECIMAL(65,30) NOT NULL,
    "limiteEmpresas" INTEGER,
    "temIA" BOOLEAN NOT NULL,
    "validFrom" TIMESTAMP(3) NOT NULL,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "plano_catalogo_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "chk_plano_catalogo_codigo" CHECK ("codigo" IN ('inicio','controle','inteligencia','performance')),
    -- REGRA 13: colunas NOT NULL, então a expressão nunca é NULL; ainda assim IS NOT NULL vem primeiro.
    CONSTRAINT "chk_plano_catalogo_precos" CHECK ("precoMensal" IS NOT NULL AND "precoAnual" IS NOT NULL AND "precoMensal" > 0 AND "precoAnual" > 0),
    -- NULL = ilimitado (passa de propósito); número tem que ser >= 1.
    CONSTRAINT "chk_plano_catalogo_limite" CHECK ("limiteEmpresas" IS NULL OR "limiteEmpresas" > 0)
);

CREATE UNIQUE INDEX "plano_catalogo_codigo_validFrom_key" ON "plano_catalogo"("codigo", "validFrom");

ALTER TABLE "subscriptions" ADD COLUMN "precoContratado" DECIMAL(65,30);
ALTER TABLE "subscriptions" ADD COLUMN "cicloContratado" TEXT;
ALTER TABLE "subscriptions" ADD COLUMN "planoCatalogoId" TEXT;
ALTER TABLE "subscriptions" ADD COLUMN "precoContratadoEm" TIMESTAMP(3);

ALTER TABLE "subscriptions" ADD CONSTRAINT "chk_subscriptions_ciclo_contratado" CHECK ("cicloContratado" IN ('MONTHLY','YEARLY'));
-- REGRA 13: lógica de 3 valores explícita — os dois NULL ou os dois preenchidos (e preço > 0).
ALTER TABLE "subscriptions" ADD CONSTRAINT "chk_subscriptions_contrato_coerente" CHECK (
  ("precoContratado" IS NULL AND "cicloContratado" IS NULL)
  OR ("precoContratado" IS NOT NULL AND "cicloContratado" IS NOT NULL AND "precoContratado" > 0)
);
