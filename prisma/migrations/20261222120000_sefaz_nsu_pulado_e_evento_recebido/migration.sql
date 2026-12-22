-- 22/12/2026 — SPRINT "O ROBÔ QUE NÃO PARA CALADO" (SEFAZ · Recebimentos).
-- Contagem de tabelas: 225 → 227 (nascem stock_sefaz_nsu_pulado e stock_sefaz_evento_recebido).
-- 100% ADITIVA: só CREATE TABLE/INDEX. Nenhuma tabela com dado é alterada. Destino LGPD: DELETE pela empresa.

CREATE TABLE "stock_sefaz_nsu_pulado" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "nsu" TEXT NOT NULL,
    "estado" TEXT NOT NULL DEFAULT 'A_BUSCAR',
    "origem" TEXT NOT NULL,
    "tipoDoc" TEXT,
    "tentativas" INTEGER NOT NULL DEFAULT 0,
    "ultimoErro" TEXT,
    "resolvidoEm" TIMESTAMP(3),
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "stock_sefaz_nsu_pulado_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "chk_stock_sefaz_nsu_pulado_nsu" CHECK ("nsu" ~ '^[0-9]{15}$'),
    CONSTRAINT "chk_stock_sefaz_nsu_pulado_estado" CHECK ("estado" IN ('A_BUSCAR', 'RECUPERADO', 'NAO_EXISTE', 'FALHOU')),
    CONSTRAINT "chk_stock_sefaz_nsu_pulado_origem" CHECK ("origem" IN ('SEQUENCIA_656', 'LACUNA', 'CARGA_MANUAL'))
);
CREATE UNIQUE INDEX "stock_sefaz_nsu_pulado_companyId_nsu_key" ON "stock_sefaz_nsu_pulado"("companyId", "nsu");
CREATE INDEX "stock_sefaz_nsu_pulado_companyId_estado_idx" ON "stock_sefaz_nsu_pulado"("companyId", "estado");

CREATE TABLE "stock_sefaz_evento_recebido" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "chave" TEXT NOT NULL,
    "tpEvento" TEXT NOT NULL,
    "nSeqEvento" INTEGER NOT NULL DEFAULT 1,
    "dhEvento" TIMESTAMP(3),
    "nsu" TEXT NOT NULL,
    "schema" TEXT,
    "completo" BOOLEAN NOT NULL DEFAULT false,
    "xml" TEXT NOT NULL,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "stock_sefaz_evento_recebido_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "chk_stock_sefaz_evento_recebido_chave" CHECK ("chave" ~ '^[0-9]{44}$')
);
CREATE UNIQUE INDEX "stock_sefaz_evento_recebido_evento_key" ON "stock_sefaz_evento_recebido"("companyId", "chave", "tpEvento", "nSeqEvento");
CREATE INDEX "stock_sefaz_evento_recebido_companyId_nsu_idx" ON "stock_sefaz_evento_recebido"("companyId", "nsu");
