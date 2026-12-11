-- ⭐ R164 (Sprint Admin v5, 11/12/2026 — lei docs/admin-referencia-v5.html): CLIENTE ≠ EQUIPE + O MACHADO RESPEITA A EMPRESA.
-- ⑤ DADO OPERACIONAL É DA EMPRESA: as 4 FKs de AUTORIA saem de CASCADE (morriam com o AUTOR) pra SET NULL — excluir um
--    MEMBRO da equipe nunca mais apaga OFX (e as imported_identities anti-duplicação que cascateiam dele), agendamento,
--    ponte PJ→PF ou registro de restauração da empresa. Quando a EMPRESA morre, a linha morre pela FK da empresa (intocada).
--    (custo_fixo_chips e saved_views são PREFERÊNCIA PESSOAL — continuam CASCADE, decisão do dono 11/12.)
-- ⑨ CONVITE GRAVA QUEM ACEITOU: coluna nova nullable + FK SET NULL.
-- Nenhuma tabela nova, nenhum DROP de tabela/coluna (218 → 218). DROP NOT NULL = relaxar constraint (REGRA 10: a fixture
-- do estado novo — autoria NULL — mora em __tests__/admin/admin-v5-cliente-equipe.integration.test.ts, mesmo commit).

-- ofx_imports.userId
ALTER TABLE "ofx_imports" ALTER COLUMN "userId" DROP NOT NULL;
ALTER TABLE "ofx_imports" DROP CONSTRAINT "ofx_imports_userId_fkey";
ALTER TABLE "ofx_imports" ADD CONSTRAINT "ofx_imports_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- recurring_schedules.createdById
ALTER TABLE "recurring_schedules" ALTER COLUMN "createdById" DROP NOT NULL;
ALTER TABLE "recurring_schedules" DROP CONSTRAINT "recurring_schedules_createdById_fkey";
ALTER TABLE "recurring_schedules" ADD CONSTRAINT "recurring_schedules_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- category_restore_log.userId
ALTER TABLE "category_restore_log" ALTER COLUMN "userId" DROP NOT NULL;
ALTER TABLE "category_restore_log" DROP CONSTRAINT "category_restore_log_userId_fkey";
ALTER TABLE "category_restore_log" ADD CONSTRAINT "category_restore_log_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- pj_to_pf_bridges.createdById
ALTER TABLE "pj_to_pf_bridges" ALTER COLUMN "createdById" DROP NOT NULL;
ALTER TABLE "pj_to_pf_bridges" DROP CONSTRAINT "pj_to_pf_bridges_createdById_fkey";
ALTER TABLE "pj_to_pf_bridges" ADD CONSTRAINT "pj_to_pf_bridges_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- company_invites.acceptedById (aditiva)
ALTER TABLE "company_invites" ADD COLUMN "acceptedById" TEXT;
ALTER TABLE "company_invites" ADD CONSTRAINT "company_invites_acceptedById_fkey" FOREIGN KEY ("acceptedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
