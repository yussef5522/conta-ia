-- 12/12/2026 — Sprint VENDAS 2 (lei docs/vendas-referencia-v2.html · R166 ⑤ a trava · R167 ① a casa das taxas).
-- Contagem de tabelas: 218 → 219 (nasce taxas_do_contrato).
--
-- ⚠️ ALTERs em tabelas com DADOS REAIS
-- | tabela        | operação                                  | tipo       | linhas afetadas | risco | mitigação                                            |
-- | venda_diaria  | CREATE UNIQUE INDEX parcial (≠ MANUAL)    | só-trava   | 0 reescritas    | baixo | medido 11/12: 0 violações da chave COMPLETA em prod  |
--
-- ⛔ ZERO dado tocado. As 6 linhas "suspeitas" (dia Stone × bloco Sicredi) NÃO violam a chave completa:
--    o `dataCompetenciaFim` as distingue (provado no dossiê de 11/12 20:22 — 0 transação em 2 vendas).
-- ⛔ MANUAL fica FORA da trava por desenho: o dono pode lançar 2 vendas à mão no mesmo dia/meio.

-- ⭐ R166 ⑤ — a chave natural da venda diária, a mesma do agregador do recompute (inicio|fim|meio|tipo) por origem
CREATE UNIQUE INDEX "venda_diaria_chave_natural_key"
  ON "venda_diaria" ("companyId", "origem", "dataCompetencia", "dataCompetenciaFim", "meio", "tipo")
  WHERE "origem" <> 'MANUAL';

-- ⭐ R167 ① — as TAXAS DO CONTRATO (uma versão por vigência; editar = gravar a versão do dia, com rastro no audit_log)
CREATE TABLE "taxas_do_contrato" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "vigenteDe" TIMESTAMP(3) NOT NULL,
    "pixPct" DOUBLE PRECISION,
    "debitoPct" DOUBLE PRECISION,
    "creditoPct" DOUBLE PRECISION,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "taxas_do_contrato_pkey" PRIMARY KEY ("id"),
    -- REGRA 13: as 3 colunas são NULLABLE (sem taxa = "— %", nunca 0 inventado) → IS NULL explícito e PRIMEIRO
    CONSTRAINT "chk_taxas_do_contrato_faixa" CHECK (
      ("pixPct" IS NULL OR ("pixPct" >= 0 AND "pixPct" < 100))
      AND ("debitoPct" IS NULL OR ("debitoPct" >= 0 AND "debitoPct" < 100))
      AND ("creditoPct" IS NULL OR ("creditoPct" >= 0 AND "creditoPct" < 100))
    )
);
CREATE UNIQUE INDEX "taxas_do_contrato_companyId_vigenteDe_key" ON "taxas_do_contrato"("companyId", "vigenteDe");
