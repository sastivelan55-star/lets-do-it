-- Additive, zero-downtime migration: add structured `subtasks` JSONB column to public.tasks.
-- Safe to run multiple times; preserves all existing rows and legacy `inline_subtasks` data.

ALTER TABLE public.tasks
ADD COLUMN IF NOT EXISTS subtasks JSONB NOT NULL DEFAULT '[]'::jsonb;

-- One-time backfill for legacy rows that already stored items in inline_subtasks.
DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'tasks'
          AND column_name = 'inline_subtasks'
    ) THEN
        UPDATE public.tasks
        SET subtasks = inline_subtasks
        WHERE (subtasks IS NULL OR subtasks = '[]'::jsonb)
          AND inline_subtasks IS NOT NULL
          AND jsonb_typeof(inline_subtasks) = 'array'
          AND jsonb_array_length(inline_subtasks) > 0;
    END IF;
END $$;
