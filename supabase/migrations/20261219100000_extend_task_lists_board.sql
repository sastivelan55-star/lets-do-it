-- Self-contained, idempotent migration for Multi-List Board & Task Management Extensions.
-- Creates public.custom_task_lists if earlier extension migration was skipped,
-- enables strict RLS policies, and safely adds is_routine_list + visible columns.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = timezone('utc'::text, now());
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Ensure required columns exist on public.tasks even if 20261117120000 was not previously run
ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS is_starred BOOLEAN DEFAULT false;
ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS list_id TEXT;
ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS recurrence_start_date DATE;
ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS reminder_date DATE;
ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS reminder_time TEXT;
ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS reminder_enabled BOOLEAN DEFAULT false;
ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS inline_subtasks JSONB DEFAULT '[]'::jsonb;
ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS subtasks JSONB NOT NULL DEFAULT '[]'::jsonb;

CREATE INDEX IF NOT EXISTS idx_tasks_user_starred ON public.tasks (user_id, is_starred);
CREATE INDEX IF NOT EXISTS idx_tasks_user_list ON public.tasks (user_id, list_id);

-- Create custom_task_lists table if it does not yet exist
CREATE TABLE IF NOT EXISTS public.custom_task_lists (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    name            TEXT NOT NULL CHECK (char_length(trim(name)) > 0),
    color           TEXT NOT NULL DEFAULT '#8b5cf6',
    icon            TEXT NOT NULL DEFAULT 'ListTodo',
    is_routine_list BOOLEAN NOT NULL DEFAULT false,
    visible         BOOLEAN NOT NULL DEFAULT true,
    order_index     INTEGER NOT NULL DEFAULT 0,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- Add columns safely if custom_task_lists already existed from 20261117120000
ALTER TABLE public.custom_task_lists
ADD COLUMN IF NOT EXISTS is_routine_list BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE public.custom_task_lists
ADD COLUMN IF NOT EXISTS visible BOOLEAN NOT NULL DEFAULT true;

CREATE INDEX IF NOT EXISTS idx_custom_task_lists_user ON public.custom_task_lists (user_id);

DROP TRIGGER IF EXISTS set_custom_task_lists_updated_at ON public.custom_task_lists;
CREATE TRIGGER set_custom_task_lists_updated_at
    BEFORE UPDATE ON public.custom_task_lists
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_updated_at();

ALTER TABLE public.custom_task_lists ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can select own custom lists" ON public.custom_task_lists;
DROP POLICY IF EXISTS "Users can insert own custom lists" ON public.custom_task_lists;
DROP POLICY IF EXISTS "Users can update own custom lists" ON public.custom_task_lists;
DROP POLICY IF EXISTS "Users can delete own custom lists" ON public.custom_task_lists;

CREATE POLICY "Users can select own custom lists"
    ON public.custom_task_lists
    FOR SELECT
    TO authenticated
    USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own custom lists"
    ON public.custom_task_lists
    FOR INSERT
    TO authenticated
    WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own custom lists"
    ON public.custom_task_lists
    FOR UPDATE
    TO authenticated
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can delete own custom lists"
    ON public.custom_task_lists
    FOR DELETE
    TO authenticated
    USING (auth.uid() = user_id);

DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime'
    ) THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.custom_task_lists;
    END IF;
EXCEPTION WHEN OTHERS THEN
    NULL;
END $$;
