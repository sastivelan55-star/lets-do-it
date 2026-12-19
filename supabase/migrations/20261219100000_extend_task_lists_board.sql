-- Additive migration: extend public.custom_task_lists for Multi-List Board visibility & Daily Auto-Reset.
-- Safe to run multiple times without modifying or dropping existing rows.

ALTER TABLE public.custom_task_lists
ADD COLUMN IF NOT EXISTS is_routine_list BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE public.custom_task_lists
ADD COLUMN IF NOT EXISTS visible BOOLEAN NOT NULL DEFAULT true;
