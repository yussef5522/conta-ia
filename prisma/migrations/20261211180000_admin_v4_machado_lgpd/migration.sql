-- ⭐⭐ R163④ — AS 3 FKs QUE TRAVAVAM A EXCLUSÃO LGPD (Sprint Admin v4, 11/12/2026; lei docs/admin-referencia-v4.html).
-- Só ON DELETE muda: nenhuma tabela/coluna criada ou removida, nenhum dado tocado. Contagem de tabelas: 218 → 218.
-- Medido em prod (pg_constraint, leitura) antes: recurring_schedules 'r' (RESTRICT) · category_restore_log 'a'
-- (NO ACTION — divergente do schema) · pj_to_pf_bridges 'r'. Hoje 2 usuários reais travariam o delete.
-- Destino declarado no mapa (lib/admin/exclusao-lgpd/mapa.ts): as 3 morrem junto do usuário (CASCADE).

ALTER TABLE "recurring_schedules" DROP CONSTRAINT "recurring_schedules_createdById_fkey";
ALTER TABLE "recurring_schedules" ADD CONSTRAINT "recurring_schedules_createdById_fkey"
  FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "category_restore_log" DROP CONSTRAINT "category_restore_log_userId_fkey";
ALTER TABLE "category_restore_log" ADD CONSTRAINT "category_restore_log_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "pj_to_pf_bridges" DROP CONSTRAINT "pj_to_pf_bridges_createdById_fkey";
ALTER TABLE "pj_to_pf_bridges" ADD CONSTRAINT "pj_to_pf_bridges_createdById_fkey"
  FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
