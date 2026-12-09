-- ⭐ R151 (09/12/2026) — A FATURA QUE ROLA. 100% ADITIVA: 3 colunas nullable + 1 CHECK novo.
-- As linhas existentes (baixas, tipo NULL) passam pelo 1º ramo. O CHECK antigo (chk_baixas_do_radar_lei) fica de pé.
ALTER TABLE "baixas_do_radar" ADD COLUMN "tipo" TEXT;
ALTER TABLE "baixas_do_radar" ADD COLUMN "destino" TEXT;
ALTER TABLE "baixas_do_radar" ADD COLUMN "valorRolado" DOUBLE PRECISION;

-- ⛔ REGRA 13: cada ramo abre com IS NOT NULL (FALSE AND NULL = FALSE); o todo em COALESCE(…, false).
ALTER TABLE "baixas_do_radar" ADD CONSTRAINT "chk_baixas_do_radar_rolagem" CHECK (COALESCE(
  ("tipo" IS NULL AND "destino" IS NULL AND "valorRolado" IS NULL)
  OR ("tipo" IS NOT NULL AND "tipo" = 'ROLOU' AND "origem" = 'DONO' AND "alvo" LIKE 'cartao:%'
      AND "destino" IS NOT NULL AND "destino" ~ '^cartao:[A-Za-z0-9_-]+:[0-9]{4}-[0-9]{2}$' AND "destino" <> "alvo"
      AND "valorRolado" IS NOT NULL AND abs("valorRolado" - "valor") < 0.005)
  OR ("tipo" IS NOT NULL AND "tipo" = 'PARCIAL' AND "origem" = 'CASADA' AND "alvo" LIKE 'cartao:%'
      AND "destino" IS NOT NULL AND "destino" ~ '^cartao:[A-Za-z0-9_-]+:[0-9]{4}-[0-9]{2}$' AND "destino" <> "alvo"
      AND "valorRolado" IS NOT NULL AND "valorRolado" > 0 AND "valorRolado" < "valor")
  OR ("tipo" IS NOT NULL AND "tipo" = 'PARCELOU' AND "origem" = 'DONO' AND "alvo" LIKE 'cartao:%'
      AND "destino" IS NULL AND "valorRolado" IS NULL)
, false));
