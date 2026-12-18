-- Safe, reversible composite indexes for sync, active/soft-deleted task views,
-- and multi-module incremental sorting.
-- Rollback:
--   DROP INDEX IF EXISTS public.idx_tasks_user_deleted_due;
--   DROP INDEX IF EXISTS public.idx_schedules_user_updated_at;
--   DROP INDEX IF EXISTS public.idx_roadmap_user_updated_at;
--   DROP INDEX IF EXISTS public.idx_daily_records_user_updated;
--   DROP INDEX IF EXISTS public.idx_grocery_lists_user_updated;
--   DROP INDEX IF EXISTS public.idx_grocery_items_user_updated;
--   DROP INDEX IF EXISTS public.idx_vault_colls_user_updated;
--   DROP INDEX IF EXISTS public.idx_vault_res_user_updated;
--   DROP INDEX IF EXISTS public.idx_user_uploads_user_updated;

CREATE INDEX IF NOT EXISTS idx_tasks_user_deleted_due
  ON public.tasks (user_id, is_deleted, due_date);

CREATE INDEX IF NOT EXISTS idx_schedules_user_updated_at
  ON public.schedules (user_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_roadmap_user_updated_at
  ON public.roadmap_milestones (user_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_daily_records_user_updated
  ON public.daily_records (user_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_grocery_lists_user_updated
  ON public.grocery_lists (user_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_grocery_items_user_updated
  ON public.grocery_items (user_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_vault_colls_user_updated
  ON public.vault_collections (user_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_vault_res_user_updated
  ON public.vault_resources (user_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_user_uploads_user_updated
  ON public.user_uploads (user_id, updated_at DESC);
