-- Production-Ready Focus Timer: Persistent completed sessions & streaks with RLS.
-- Safe, additive migration with idempotent unique session_key preventing duplicates.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS public.focus_sessions (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id          UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    session_key      TEXT NOT NULL,
    mode             TEXT NOT NULL CHECK (mode IN ('focus', 'short-break', 'long-break')),
    duration_minutes INTEGER CHECK (duration_minutes IS NULL OR duration_minutes > 0),
    planned_minutes  INTEGER NOT NULL CHECK (planned_minutes > 0),
    duration_seconds INTEGER NOT NULL CHECK (duration_seconds > 0),
    started_at       TIMESTAMPTZ NOT NULL,
    completed_at     TIMESTAMPTZ NOT NULL,
    local_date       DATE NOT NULL,
    task_id          TEXT,
    task_title       TEXT,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    CONSTRAINT uq_focus_sessions_user_key UNIQUE (user_id, session_key)
);

CREATE INDEX IF NOT EXISTS idx_focus_sessions_user_date
    ON public.focus_sessions (user_id, local_date DESC);

CREATE INDEX IF NOT EXISTS idx_focus_sessions_user_completed
    ON public.focus_sessions (user_id, completed_at DESC);

ALTER TABLE public.focus_sessions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can select own focus sessions" ON public.focus_sessions;
DROP POLICY IF EXISTS "Users can insert own focus sessions" ON public.focus_sessions;
DROP POLICY IF EXISTS "Users can update own focus sessions" ON public.focus_sessions;
DROP POLICY IF EXISTS "Users can delete own focus sessions" ON public.focus_sessions;

CREATE POLICY "Users can select own focus sessions"
    ON public.focus_sessions FOR SELECT TO authenticated
    USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own focus sessions"
    ON public.focus_sessions FOR INSERT TO authenticated
    WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own focus sessions"
    ON public.focus_sessions FOR UPDATE TO authenticated
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can delete own focus sessions"
    ON public.focus_sessions FOR DELETE TO authenticated
    USING (auth.uid() = user_id);
