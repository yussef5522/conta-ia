-- 02/12/2026 — Sprint Admin 2 · salas 1–3 (lei docs/admin-referencia.html: R107 · R108 · R110).
-- 100% ADITIVA: 1 tabela NOVA (vazia) + colunas NULLABLE sem default e sem backfill em "users",
-- "companies" e "subscriptions". Nenhuma linha existente é reescrita: NULL = "nada aconteceu"
-- (nenhuma sessão revogada, senha normal, empresa não suspensa, sem desconto, sem meses grátis).

-- R108 — encerrar sessões + senha de uso único
ALTER TABLE "users" ADD COLUMN "sessoesValidasDesde" TIMESTAMP(3);
ALTER TABLE "users" ADD COLUMN "senhaUsoUnico" TEXT;
ALTER TABLE "users" ADD CONSTRAINT "chk_users_senha_uso_unico" CHECK ("senhaUsoUnico" IN ('PENDENTE','CONSUMIDA'));

-- R110 — suspensão manual (só-leitura)
ALTER TABLE "companies" ADD COLUMN "suspensaEm" TIMESTAMP(3);
ALTER TABLE "companies" ADD COLUMN "suspensaMotivo" TEXT;
ALTER TABLE "companies" ADD COLUMN "suspensaPor" TEXT;
-- REGRA 13: os três NULL, ou os três preenchidos com motivo de verdade (IS NOT NULL explícito e PRIMEIRO).
ALTER TABLE "companies" ADD CONSTRAINT "chk_companies_suspensao_coerente" CHECK (
  ("suspensaEm" IS NULL AND "suspensaMotivo" IS NULL AND "suspensaPor" IS NULL)
  OR ("suspensaEm" IS NOT NULL AND "suspensaMotivo" IS NOT NULL AND "suspensaPor" IS NOT NULL
      AND length(trim("suspensaMotivo")) >= 5)
);

-- R107 — desconto e meses grátis moram na assinatura
ALTER TABLE "subscriptions" ADD COLUMN "descontoTipo" TEXT;
ALTER TABLE "subscriptions" ADD COLUMN "descontoValor" DECIMAL(65,30);
ALTER TABLE "subscriptions" ADD COLUMN "descontoAte" TIMESTAMP(3);
ALTER TABLE "subscriptions" ADD COLUMN "mesesGratisAte" TIMESTAMP(3);
ALTER TABLE "subscriptions" ADD CONSTRAINT "chk_subscriptions_desconto_tipo" CHECK ("descontoTipo" IN ('PERCENT','FIXO'));
-- REGRA 13: tipo e valor andam juntos; PERCENT em (0,100], FIXO > 0; prazo só existe com desconto.
ALTER TABLE "subscriptions" ADD CONSTRAINT "chk_subscriptions_desconto_coerente" CHECK (
  ("descontoTipo" IS NULL AND "descontoValor" IS NULL AND "descontoAte" IS NULL)
  OR ("descontoTipo" IS NOT NULL AND "descontoValor" IS NOT NULL AND "descontoValor" > 0
      AND ("descontoTipo" <> 'PERCENT' OR "descontoValor" <= 100))
);

-- R108 — entrar como
CREATE TABLE "sessoes_entrar_como" (
    "id" TEXT NOT NULL,
    "gerenciadorId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "criadaEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiraEm" TIMESTAMP(3) NOT NULL,
    "resgatadaEm" TIMESTAMP(3),
    "encerradaEm" TIMESTAMP(3),
    "motivoFim" TEXT,

    CONSTRAINT "sessoes_entrar_como_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "chk_sessoes_entrar_como_motivo_fim" CHECK ("motivoFim" IN ('SAIU','EXPIROU','ADMIN_ENCERROU')),
    -- teto duro de 30 min (+5s de folga de relógio entre o INSERT e o default)
    CONSTRAINT "chk_sessoes_entrar_como_teto" CHECK ("expiraEm" IS NOT NULL AND "criadaEm" IS NOT NULL
      AND "expiraEm" > "criadaEm" AND "expiraEm" <= "criadaEm" + interval '30 minutes 5 seconds')
);

CREATE UNIQUE INDEX "sessoes_entrar_como_tokenHash_key" ON "sessoes_entrar_como"("tokenHash");
CREATE INDEX "sessoes_entrar_como_userId_criadaEm_idx" ON "sessoes_entrar_como"("userId", "criadaEm" DESC);
CREATE INDEX "sessoes_entrar_como_companyId_criadaEm_idx" ON "sessoes_entrar_como"("companyId", "criadaEm" DESC);
