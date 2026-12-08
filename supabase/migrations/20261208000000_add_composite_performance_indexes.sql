-- Safe, reversible performance indexes for active task queries and incremental sync.
-- Rollback:
--   DROP INDEX IF EXISTS public.idx_tasks_user_active_due;
--   DROP INDEX IF EXISTS public.idx_tasks_user_updated_at;

CREATE INDEX IF NOT EXISTS idx_tasks_user_active_due
  ON public.tasks (user_id, due_date)
  WHERE is_deleted = false;

CREATE INDEX IF NOT EXISTS idx_tasks_user_updated_at
  ON public.tasks (user_id, updated_at DESC);
