-- 08/12/2026 — Sprint Admin v3 (lei docs/admin-referencia.html v3: R141 — cupom é promessa cumprida).
-- ADITIVA: colunas NULLABLE ou com DEFAULT constante (Postgres 11+: sem reescrever linhas). Os 2 cupons de prod
-- herdam duracao='PRA_SEMPRE' e planoCodigo=NULL ("todos") pelo default — nenhuma linha reescrita.
-- ⚠️ UMA alteração cirúrgica NOMINALMENTE AUTORIZADA pelo dono: coupon_redemptions.userId vira NULLABLE e a FK
-- passa de ON DELETE CASCADE pra ON DELETE SET NULL (R141④: o resgate sobrevive ao usuário — o snapshot carrega
-- o resto). Linhas afetadas: 0 reescritas (só a regra da FK muda; a única linha de prod segue com userId).
-- Contagem de tabelas esperada: 215 → 215 (nenhuma tabela nova).

-- R141① — duração do desconto + plano
ALTER TABLE "coupons" ADD COLUMN "duracao" TEXT NOT NULL DEFAULT 'PRA_SEMPRE';
ALTER TABLE "coupons" ADD COLUMN "duracaoMeses" INTEGER;
ALTER TABLE "coupons" ADD COLUMN "planoCodigo" TEXT;
-- REGRA 13: "duracaoMeses" IS NOT NULL explícito e PRIMEIRO; planoCodigo NULL = todos, vazio nunca
ALTER TABLE "coupons" ADD CONSTRAINT "chk_coupons_duracao_plano" CHECK (
  "duracao" IN ('PRIMEIRO_CICLO','MESES','PRA_SEMPRE')
  AND (
    ("duracao" = 'MESES' AND "duracaoMeses" IS NOT NULL AND "duracaoMeses" >= 1 AND "duracaoMeses" <= 36)
    OR ("duracao" <> 'MESES' AND "duracaoMeses" IS NULL)
  )
  AND ("planoCodigo" IS NULL OR "planoCodigo" ~ '^[a-z0-9_]{2,40}$')
);

-- R141④ — o resgate sobrevive ao usuário
ALTER TABLE "coupon_redemptions" DROP CONSTRAINT "coupon_redemptions_userId_fkey";
ALTER TABLE "coupon_redemptions" ALTER COLUMN "userId" DROP NOT NULL;
ALTER TABLE "coupon_redemptions" ADD CONSTRAINT "coupon_redemptions_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "coupon_redemptions" ADD COLUMN "subscriptionId" TEXT;

-- R141③ — o benefício do cupom mora na assinatura (os campos que a régua JÁ lê + o carimbo e a duração pendente)
ALTER TABLE "subscriptions" ADD COLUMN "descontoOrigem" TEXT;
ALTER TABLE "subscriptions" ADD COLUMN "descontoPlano" TEXT;
ALTER TABLE "subscriptions" ADD COLUMN "descontoAncorar" TEXT;
ALTER TABLE "subscriptions" ADD CONSTRAINT "chk_subscriptions_beneficio_do_cupom" CHECK (
  ("descontoOrigem" IS NULL OR "descontoOrigem" ~ '^CUPOM:[A-Z0-9]{4,20}$')
  AND ("descontoPlano" IS NULL OR "descontoPlano" ~ '^[a-z0-9_]{2,40}$')
  AND ("descontoAncorar" IS NULL OR "descontoAncorar" ~ '^(PRIMEIRO_CICLO|MESES:([1-9]|[1-2][0-9]|3[0-6]))$')
);
