-- 07/12/2026 — Sprint Admin 3 · a régua da cobrança (lei docs/admin-referencia.html R106 · R109 · R110).
-- 100% ADITIVA: 3 tabelas NOVAS (vazias) + 2 colunas NULLABLE sem default e sem backfill em "subscriptions".
-- Nenhuma linha existente é reescrita. Contagem de tabelas esperada: 211 → 214.

-- Assinatura: forma de cobrar + token do cartão (o retry cobra a MESMA fatura com ele)
ALTER TABLE "subscriptions" ADD COLUMN "formaDeCobranca" TEXT;
ALTER TABLE "subscriptions" ADD COLUMN "cartaoToken" TEXT;
ALTER TABLE "subscriptions" ADD CONSTRAINT "chk_subscriptions_forma_de_cobranca"
  CHECK ("formaDeCobranca" IS NULL OR "formaDeCobranca" IN ('PIX','BOLETO','CREDIT_CARD'));

-- R106 — a fatura nasce UMA vez por empresa+ciclo
CREATE TABLE "faturas_plataforma" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "subscriptionId" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "planoCatalogoId" TEXT,
    "ciclo" TEXT NOT NULL,
    "periodoInicio" TIMESTAMP(3) NOT NULL,
    "periodoFim" TIMESTAMP(3) NOT NULL,
    "precoBase" DECIMAL(65,30) NOT NULL,
    "desconto" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "descontoDescricao" TEXT,
    "valor" DECIMAL(65,30) NOT NULL,
    "formaDeCobranca" TEXT NOT NULL,
    "vencimento" TIMESTAMP(3) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'AGENDADA',
    "gatewayPaymentId" TEXT,
    "tentativas" INTEGER NOT NULL DEFAULT 0,
    "proximaTentativaEm" TIMESTAMP(3),
    "pagaEm" TIMESTAMP(3),
    "pagaOrigem" TEXT,
    "pagaPor" TEXT,
    "suspendeuEm" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "faturas_plataforma_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "faturas_plataforma_gatewayPaymentId_key" ON "faturas_plataforma"("gatewayPaymentId");
CREATE UNIQUE INDEX "faturas_plataforma_companyId_periodoInicio_key" ON "faturas_plataforma"("companyId", "periodoInicio");
CREATE INDEX "faturas_plataforma_status_vencimento_idx" ON "faturas_plataforma"("status", "vencimento");
CREATE INDEX "faturas_plataforma_status_proximaTentativaEm_idx" ON "faturas_plataforma"("status", "proximaTentativaEm");
CREATE INDEX "faturas_plataforma_subscriptionId_periodoInicio_idx" ON "faturas_plataforma"("subscriptionId", "periodoInicio" DESC);

ALTER TABLE "faturas_plataforma" ADD CONSTRAINT "chk_faturas_plataforma_listas" CHECK (
  "ciclo" IN ('MONTHLY','YEARLY')
  AND "formaDeCobranca" IN ('PIX','BOLETO','CREDIT_CARD')
  AND "status" IN ('AGENDADA','EMITIDA','FALHOU','VENCIDA','PAGA','CORTESIA','CANCELADA')
  AND ("pagaOrigem" IS NULL OR "pagaOrigem" IN ('WEBHOOK','RETRY','COBRANCA_CARTAO','MANUAL','CORTESIA','CHECKOUT_PIX','CHECKOUT_CARTAO'))
);
-- valor = base − desconto, nada negativo, período com começo antes do fim
ALTER TABLE "faturas_plataforma" ADD CONSTRAINT "chk_faturas_plataforma_valor" CHECK (
  "precoBase" > 0 AND "desconto" >= 0 AND "valor" >= 0 AND "valor" = "precoBase" - "desconto"
  AND "periodoFim" > "periodoInicio" AND "tentativas" >= 0
);
-- ⛔⛔ REGRA 13 · NENHUM PAGO SEM CARIMBO: PAGA/CORTESIA ⇔ pagaEm + pagaOrigem + pagaPor (IS NOT NULL explícito e PRIMEIRO)
ALTER TABLE "faturas_plataforma" ADD CONSTRAINT "chk_faturas_plataforma_paga_carimbada" CHECK (
  ("status" IN ('PAGA','CORTESIA')
     AND "pagaEm" IS NOT NULL AND "pagaOrigem" IS NOT NULL AND "pagaPor" IS NOT NULL
     AND length(trim("pagaPor")) > 0)
  OR ("status" NOT IN ('PAGA','CORTESIA')
     AND "pagaEm" IS NULL AND "pagaOrigem" IS NULL AND "pagaPor" IS NULL)
);
-- cortesia é valor zero carimbado CORTESIA; PAGA tem valor de verdade
ALTER TABLE "faturas_plataforma" ADD CONSTRAINT "chk_faturas_plataforma_cortesia" CHECK (
  ("status" <> 'CORTESIA' OR ("valor" = 0 AND "pagaOrigem" IS NOT NULL AND "pagaOrigem" = 'CORTESIA'))
  AND ("status" <> 'PAGA' OR "valor" > 0)
);
-- emitida/falhou/vencida existem no gateway (o retry precisa do MESMO id)
ALTER TABLE "faturas_plataforma" ADD CONSTRAINT "chk_faturas_plataforma_no_gateway" CHECK (
  "status" NOT IN ('EMITIDA','FALHOU','VENCIDA') OR "gatewayPaymentId" IS NOT NULL
);

-- R109 — cada marco da régua é evento registrado (append-only, único por fatura+tipo+marco)
CREATE TABLE "faturas_plataforma_eventos" (
    "id" TEXT NOT NULL,
    "faturaId" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "marco" TEXT NOT NULL DEFAULT '',
    "origem" TEXT NOT NULL,
    "detalhe" TEXT,
    "em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "faturas_plataforma_eventos_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "faturas_plataforma_eventos_faturaId_tipo_marco_key" ON "faturas_plataforma_eventos"("faturaId", "tipo", "marco");
CREATE INDEX "faturas_plataforma_eventos_faturaId_em_idx" ON "faturas_plataforma_eventos"("faturaId", "em");
ALTER TABLE "faturas_plataforma_eventos" ADD CONSTRAINT "faturas_plataforma_eventos_faturaId_fkey"
  FOREIGN KEY ("faturaId") REFERENCES "faturas_plataforma"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "faturas_plataforma_eventos" ADD CONSTRAINT "chk_faturas_plataforma_eventos_listas" CHECK (
  "tipo" IN ('EMITIDA','FALHOU','RETRY_AGENDADO','RETRY_TENTADO','LEMBRETE','VENCEU','SUSPENSA','PAGA','REATIVADA','CORTESIA','PAGO_REPETIDO')
  AND "origem" IN ('CRON_EMISSOR','CRON_RETRY','CRON_LEMBRETE','CRON_VENCIMENTO','CRON_SUSPENSOR','WEBHOOK','ADMIN','CHECKOUT')
);

-- trava de concorrência dos crons
CREATE TABLE "travas_de_cron" (
    "nome" TEXT NOT NULL,
    "dono" TEXT NOT NULL,
    "ate" TIMESTAMP(3) NOT NULL,
    "criadaEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "travas_de_cron_pkey" PRIMARY KEY ("nome")
);
