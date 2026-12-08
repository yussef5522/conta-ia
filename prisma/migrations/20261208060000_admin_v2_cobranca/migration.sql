-- 08/12/2026 — Sprint Admin v2 (lei docs/admin-referencia.html v2: R134 · R135 · R136 · R137 · R138 · R139 · R140).
-- ADITIVA: 1 tabela NOVA (vazia) + colunas NULLABLE ou com DEFAULT constante (Postgres 11+: sem reescrever linhas).
-- ⚠️ ALARGA 2 CHECKs de LISTA (drop + add com a lista NOVA, que contém a antiga inteira): nenhuma linha que passava
-- deixa de passar. REGRA 10 — o estado novo tem fixture no MESMO commit: scripts/prova-check-admin-v2.ts.
-- Contagem de tabelas esperada: 214 → 215.

-- R134 — o cartão guardado (só o que se mostra; o número completo nunca)
ALTER TABLE "subscriptions" ADD COLUMN "cartaoUltimos4" TEXT;
ALTER TABLE "subscriptions" ADD COLUMN "cartaoBandeira" TEXT;
ALTER TABLE "subscriptions" ADD COLUMN "cartaoValidade" TEXT;
ALTER TABLE "subscriptions" ADD COLUMN "cartaoGuardadoEm" TIMESTAMP(3);
ALTER TABLE "subscriptions" ADD COLUMN "cartaoInvalidoEm" TIMESTAMP(3);
-- REGRA 13: últimos 4 são 4 dígitos; validade MM/AAAA; NULL = não sabemos (IS NULL explícito e PRIMEIRO)
ALTER TABLE "subscriptions" ADD CONSTRAINT "chk_subscriptions_cartao_mostravel" CHECK (
  ("cartaoUltimos4" IS NULL OR "cartaoUltimos4" ~ '^[0-9]{4}$')
  AND ("cartaoValidade" IS NULL OR "cartaoValidade" ~ '^(0[1-9]|1[0-2])/20[0-9]{2}$')
);

-- R135 · R138 · R139 · R140 — o estado da régua na fatura
ALTER TABLE "faturas_plataforma" ADD COLUMN "diasRetry" TEXT;
ALTER TABLE "faturas_plataforma" ADD COLUMN "diaSuspensao" INTEGER;
ALTER TABLE "faturas_plataforma" ADD COLUMN "ultimaRecusa" TEXT;
ALTER TABLE "faturas_plataforma" ADD COLUMN "recusaDefinitiva" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "faturas_plataforma" ADD COLUMN "retryPausado" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "faturas_plataforma" ADD COLUMN "reabertaEm" TIMESTAMP(3);
ALTER TABLE "faturas_plataforma" ADD CONSTRAINT "chk_faturas_plataforma_regua" CHECK (
  ("diasRetry" IS NULL OR "diasRetry" ~ '^[0-9]{1,2}(,[0-9]{1,2}){0,4}$')
  AND ("diaSuspensao" IS NULL OR ("diaSuspensao" >= 1 AND "diaSuspensao" <= 60))
);

-- R139: ESTORNADA entra na lista de status (a lista antiga inteira continua)
ALTER TABLE "faturas_plataforma" DROP CONSTRAINT "chk_faturas_plataforma_listas";
ALTER TABLE "faturas_plataforma" ADD CONSTRAINT "chk_faturas_plataforma_listas" CHECK (
  "ciclo" IN ('MONTHLY','YEARLY')
  AND "formaDeCobranca" IN ('PIX','BOLETO','CREDIT_CARD')
  AND "status" IN ('AGENDADA','EMITIDA','FALHOU','VENCIDA','PAGA','CORTESIA','CANCELADA','ESTORNADA')
  AND ("pagaOrigem" IS NULL OR "pagaOrigem" IN ('WEBHOOK','RETRY','COBRANCA_CARTAO','MANUAL','CORTESIA','CHECKOUT_PIX','CHECKOUT_CARTAO'))
);

-- os marcos novos da fita (R135 · R136 · R138 · R139 · R140) e a origem CLIENTE (o próprio cliente agiu)
ALTER TABLE "faturas_plataforma_eventos" DROP CONSTRAINT "chk_faturas_plataforma_eventos_listas";
ALTER TABLE "faturas_plataforma_eventos" ADD CONSTRAINT "chk_faturas_plataforma_eventos_listas" CHECK (
  "tipo" IN ('EMITIDA','FALHOU','RETRY_AGENDADO','RETRY_TENTADO','LEMBRETE','VENCEU','SUSPENSA','PAGA','REATIVADA','CORTESIA','PAGO_REPETIDO',
             'ESTORNADA','RECUSA_DEFINITIVA','CARTAO_INVALIDO','AVISO','RETRY_PAUSADO','RETRY_RETOMADO','COBRAR_AGORA','PIX_GERADO','REEMITIDA')
  AND "origem" IN ('CRON_EMISSOR','CRON_RETRY','CRON_LEMBRETE','CRON_VENCIMENTO','CRON_SUSPENSOR','WEBHOOK','ADMIN','CHECKOUT','CLIENTE')
);

-- R140 — a régua do dono, com vigência
CREATE TABLE "regua_da_cobranca" (
    "id" TEXT NOT NULL,
    "diasRetry" TEXT NOT NULL,
    "diaSuspensao" INTEGER NOT NULL,
    "validFrom" TIMESTAMP(3) NOT NULL,
    "criadoPor" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "regua_da_cobranca_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "regua_da_cobranca_validFrom_key" ON "regua_da_cobranca"("validFrom");
ALTER TABLE "regua_da_cobranca" ADD CONSTRAINT "chk_regua_da_cobranca_forma" CHECK (
  "diasRetry" ~ '^[0-9]{1,2}(,[0-9]{1,2}){0,4}$'
  AND "diaSuspensao" >= 1 AND "diaSuspensao" <= 60
  AND length(trim("criadoPor")) > 0
);
