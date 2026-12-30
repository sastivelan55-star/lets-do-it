-- ============================================================================
-- Life OS — Normalized PostgreSQL Schema Blueprint & Performance Indexes
-- File: supabase/schema_and_indexes.sql
--
-- Idempotent blueprint documenting the complete, normalized Supabase schema
-- for Life OS, including foreign keys, CHECK constraints, UTC timestamps,
-- soft-delete flags, RLS enablement, and composite sync indexes.
--
-- Logical Domain Mapping:
--   - tasks & daily_routines -> public.tasks + public.custom_task_lists
--                               + public.daily_task_completions
--   - notes                  -> public.notes
--   - projects               -> public.projects
--   - roadmap_items          -> public.roadmap_milestones
--   - groceries              -> public.grocery_lists + public.grocery_items
--   - vault_items            -> public.vault_collections + public.vault_resources
--                               + public.user_uploads (media-vault bucket)
--   - schedules & life areas -> public.schedules, public.daily_records,
--                               public.user_settings, public.communication_sessions,
--                               public.career_items, public.internship_applications,
--                               public.content_items, public.health_entries,
--                               public.weekly_reviews
--   - push & reminders       -> public.push_subscriptions, public.reminders,
--                               public.notifications, public.notification_preferences,
--                               public.notification_action_tokens
--   - QUEST // ZERO RPG      -> public.hunter_profiles, public.xp_ledger,
--                               public.hunter_achievements
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Shared UTC updated_at trigger helper
CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = timezone('utc'::text, now());
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ============================================================================
-- 1. TASKS, DAILY ROUTINES & TASK LISTS
-- ============================================================================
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

CREATE TABLE IF NOT EXISTS public.tasks (
    id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id               UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    parent_id             UUID REFERENCES public.tasks(id) ON DELETE CASCADE,
    title                 TEXT NOT NULL CHECK (char_length(trim(title)) > 0),
    description           TEXT,
    area                  TEXT NOT NULL CHECK (char_length(trim(area)) > 0),
    project_id            TEXT,
    roadmap_month         INTEGER,
    list_id               TEXT,
    due_date              DATE,
    planned_start         TEXT,
    estimated_minutes     INTEGER CHECK (estimated_minutes IS NULL OR estimated_minutes >= 0),
    actual_minutes        INTEGER CHECK (actual_minutes IS NULL OR actual_minutes >= 0),
    priority              TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'critical')),
    status                TEXT NOT NULL DEFAULT 'not-started' CHECK (status IN ('not-started', 'in-progress', 'completed', 'rescheduled')),
    recurring_rule        TEXT,
    recurrence_start_date DATE,
    reminder_date         DATE,
    reminder_time         TEXT,
    reminder_enabled      BOOLEAN NOT NULL DEFAULT false,
    is_starred            BOOLEAN NOT NULL DEFAULT false,
    inline_subtasks       JSONB NOT NULL DEFAULT '[]'::jsonb,
    subtasks              JSONB NOT NULL DEFAULT '[]'::jsonb,
    order_index           INTEGER NOT NULL DEFAULT 0,
    notes                 TEXT,
    completed_at          TIMESTAMPTZ,
    is_deleted            BOOLEAN NOT NULL DEFAULT false,
    deleted_at            TIMESTAMPTZ,
    created_at            TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at            TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE IF NOT EXISTS public.daily_task_completions (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    task_id         UUID NOT NULL REFERENCES public.tasks(id) ON DELETE CASCADE,
    user_id         UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    occurrence_date DATE NOT NULL,
    is_completed    BOOLEAN NOT NULL DEFAULT false,
    completed_at    TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    CONSTRAINT uq_task_occurrence UNIQUE (task_id, occurrence_date)
);

-- ============================================================================
-- 2. SCHEDULES & NOTES
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.schedules (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id        UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    linked_task_id UUID REFERENCES public.tasks(id) ON DELETE SET NULL,
    title          TEXT NOT NULL CHECK (char_length(trim(title)) > 0),
    description    TEXT,
    date           DATE NOT NULL,
    start_time     TEXT NOT NULL,
    end_time       TEXT NOT NULL,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE IF NOT EXISTS public.notes (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    title       TEXT NOT NULL CHECK (char_length(trim(title)) > 0),
    content     TEXT NOT NULL DEFAULT '',
    category    TEXT,
    is_pinned   BOOLEAN NOT NULL DEFAULT false,
    is_archived BOOLEAN NOT NULL DEFAULT false,
    archived_at TIMESTAMPTZ,
    is_deleted  BOOLEAN NOT NULL DEFAULT false,
    deleted_at  TIMESTAMPTZ,
    tags        TEXT[] NOT NULL DEFAULT '{}'::text[],
    attachments JSONB NOT NULL DEFAULT '[]'::jsonb,
    is_private  BOOLEAN NOT NULL DEFAULT false,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- ============================================================================
-- 3. PROJECTS & ROADMAP MILESTONES (ROADMAP ITEMS)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.projects (
    id           TEXT PRIMARY KEY,
    user_id      UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    name         TEXT NOT NULL CHECK (char_length(trim(name)) > 0),
    description  TEXT DEFAULT '',
    status       TEXT NOT NULL DEFAULT 'planned' CHECK (status IN ('idea', 'planned', 'in-progress', 'paused', 'completed')),
    goals        JSONB NOT NULL DEFAULT '[]'::jsonb,
    tasks        JSONB NOT NULL DEFAULT '[]'::jsonb,
    milestones   JSONB NOT NULL DEFAULT '[]'::jsonb,
    technologies JSONB NOT NULL DEFAULT '[]'::jsonb,
    notes        TEXT,
    repo_url     TEXT,
    next_action  TEXT,
    start_date   DATE,
    target_date  DATE,
    priority     TEXT DEFAULT 'medium',
    created_at   TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE IF NOT EXISTS public.roadmap_milestones (
    id                TEXT PRIMARY KEY,
    user_id           UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    month             INTEGER NOT NULL,
    title             TEXT NOT NULL CHECK (char_length(trim(title)) > 0),
    description       TEXT DEFAULT '',
    status            TEXT NOT NULL DEFAULT 'not-started' CHECK (status IN ('not-started', 'in-progress', 'completed')),
    subtasks          JSONB NOT NULL DEFAULT '[]'::jsonb,
    learning_sessions JSONB NOT NULL DEFAULT '[]'::jsonb,
    notes             TEXT,
    start_date        DATE,
    target_date       DATE,
    completed_date    DATE,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- ============================================================================
-- 4. GROCERIES (NORMALIZED LISTS -> ITEMS)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.grocery_lists (
    id         TEXT PRIMARY KEY,
    user_id    UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    name       TEXT NOT NULL CHECK (char_length(trim(name)) > 0),
    color      TEXT NOT NULL DEFAULT '#10b981',
    icon       TEXT DEFAULT 'shopping-cart',
    is_default BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE IF NOT EXISTS public.grocery_items (
    id              TEXT PRIMARY KEY,
    user_id         UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    list_id         TEXT NOT NULL REFERENCES public.grocery_lists(id) ON DELETE CASCADE,
    name            TEXT NOT NULL CHECK (char_length(trim(name)) > 0),
    quantity        NUMERIC NOT NULL DEFAULT 1 CHECK (quantity > 0),
    unit            TEXT NOT NULL DEFAULT 'pcs',
    category        TEXT NOT NULL DEFAULT 'other',
    estimated_price NUMERIC,
    notes           TEXT,
    is_purchased    BOOLEAN NOT NULL DEFAULT false,
    purchased_at    TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- ============================================================================
-- 5. DIGITAL VAULT & USER UPLOADS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.vault_collections (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id      UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    name         TEXT NOT NULL CHECK (char_length(trim(name)) > 0),
    description  TEXT,
    color        TEXT NOT NULL DEFAULT '#a855f7',
    icon         TEXT,
    cover_image  TEXT,
    is_favourite BOOLEAN NOT NULL DEFAULT false,
    order_index  INTEGER NOT NULL DEFAULT 0,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE IF NOT EXISTS public.vault_resources (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id        UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    collection_id  UUID REFERENCES public.vault_collections(id) ON DELETE SET NULL,
    title          TEXT NOT NULL CHECK (char_length(trim(title)) > 0),
    description    TEXT,
    resource_type  TEXT NOT NULL DEFAULT 'link' CHECK (
        resource_type IN (
            'link', 'youtube', 'video', 'image', 'document',
            'audio', 'article', 'social', 'design', 'code', 'note', 'other'
        )
    ),
    url            TEXT,
    file_path      TEXT,
    file_size      BIGINT CHECK (file_size IS NULL OR file_size >= 0),
    mime_type      TEXT,
    thumbnail_url  TEXT,
    favicon_url    TEXT,
    domain         TEXT,
    tags           TEXT[] DEFAULT '{}'::text[],
    notes          TEXT,
    code_content   TEXT,
    code_language  TEXT,
    is_favourite   BOOLEAN NOT NULL DEFAULT false,
    is_archived    BOOLEAN NOT NULL DEFAULT false,
    view_count     INTEGER NOT NULL DEFAULT 0 CHECK (view_count >= 0),
    last_viewed_at TIMESTAMPTZ,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE IF NOT EXISTS public.user_uploads (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    file_name   TEXT NOT NULL CHECK (char_length(trim(file_name)) > 0),
    file_path   TEXT NOT NULL UNIQUE,
    file_size   BIGINT NOT NULL CHECK (file_size > 0),
    mime_type   TEXT NOT NULL,
    category    TEXT NOT NULL CHECK (category IN ('image', 'video', 'audio', 'document', 'other')),
    description TEXT,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- ============================================================================
-- 6. REFLECTIONS, SETTINGS & PERSONAL LIFE MODULES
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.daily_records (
    id              TEXT PRIMARY KEY,
    user_id         UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    date            DATE NOT NULL,
    tasks_completed INTEGER NOT NULL DEFAULT 0,
    tasks_total     INTEGER NOT NULL DEFAULT 0,
    minutes_spent   INTEGER NOT NULL DEFAULT 0,
    reflection_note TEXT,
    mood            INTEGER CHECK (mood IS NULL OR (mood >= 1 AND mood <= 5)),
    saved_at        TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    CONSTRAINT unique_user_daily_record UNIQUE (user_id, date)
);

CREATE TABLE IF NOT EXISTS public.user_settings (
    user_id    UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    settings   JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE IF NOT EXISTS public.communication_sessions (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id           UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    date              DATE NOT NULL,
    start_time        TEXT,
    end_time          TEXT,
    duration_minutes  INTEGER NOT NULL DEFAULT 30 CHECK (duration_minutes >= 0),
    activity_type     TEXT NOT NULL DEFAULT 'speaking',
    topic             TEXT NOT NULL CHECK (char_length(trim(topic)) > 0),
    description       TEXT,
    notes             TEXT,
    attendance_status TEXT NOT NULL DEFAULT 'attended' CHECK (attendance_status IN ('present', 'attended', 'missed', 'excused')),
    completion_status TEXT NOT NULL DEFAULT 'completed' CHECK (completion_status IN ('completed', 'partial', 'in-progress')),
    created_at        TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE IF NOT EXISTS public.career_items (
    id          TEXT PRIMARY KEY,
    user_id     UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    type        TEXT NOT NULL,
    title       TEXT NOT NULL CHECK (char_length(trim(title)) > 0),
    description TEXT,
    status      TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'in-progress', 'done')),
    due_date    DATE,
    link        TEXT,
    notes       TEXT,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE IF NOT EXISTS public.internship_applications (
    id             TEXT PRIMARY KEY,
    user_id        UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    company        TEXT NOT NULL CHECK (char_length(trim(company)) > 0),
    role           TEXT NOT NULL CHECK (char_length(trim(role)) > 0),
    link           TEXT,
    applied_date   DATE NOT NULL,
    status         TEXT NOT NULL DEFAULT 'applied' CHECK (status IN ('researching', 'applied', 'interviewing', 'offered', 'rejected', 'withdrawn')),
    next_follow_up DATE,
    notes          TEXT,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE IF NOT EXISTS public.content_items (
    id             TEXT PRIMARY KEY,
    user_id        UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    type           TEXT NOT NULL,
    title          TEXT NOT NULL CHECK (char_length(trim(title)) > 0),
    idea           TEXT,
    draft          TEXT,
    planned_date   DATE,
    published_date DATE,
    status         TEXT NOT NULL DEFAULT 'idea' CHECK (status IN ('idea', 'draft', 'scheduled', 'published')),
    link           TEXT,
    is_private     BOOLEAN NOT NULL DEFAULT false,
    notes          TEXT,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE IF NOT EXISTS public.health_entries (
    id            TEXT PRIMARY KEY,
    user_id       UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    date          DATE NOT NULL,
    sleep_hours   NUMERIC,
    energy_note   TEXT,
    mood_note     TEXT,
    movement      TEXT,
    relationships TEXT,
    reflection    TEXT,
    gratitude     TEXT,
    is_private    BOOLEAN NOT NULL DEFAULT false,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE IF NOT EXISTS public.weekly_reviews (
    id              TEXT PRIMARY KEY,
    user_id         UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    week_start      DATE NOT NULL,
    week_end        DATE NOT NULL,
    wins            JSONB NOT NULL DEFAULT '[]'::jsonb,
    challenges      JSONB NOT NULL DEFAULT '[]'::jsonb,
    continue_items  JSONB NOT NULL DEFAULT '[]'::jsonb,
    reduce_items    JSONB NOT NULL DEFAULT '[]'::jsonb,
    postpone_items  JSONB NOT NULL DEFAULT '[]'::jsonb,
    next_week_focus JSONB NOT NULL DEFAULT '[]'::jsonb,
    completion_rate NUMERIC NOT NULL DEFAULT 0,
    notes           TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- ============================================================================
-- 7. PUSH NOTIFICATIONS, REMINDERS & ACTION TOKENS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.push_subscriptions (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id      UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    endpoint     TEXT NOT NULL UNIQUE,
    p256dh       TEXT NOT NULL,
    auth         TEXT NOT NULL,
    device_name  TEXT,
    user_agent   TEXT,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    last_used_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE IF NOT EXISTS public.reminders (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    task_id         TEXT,
    user_id         UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    remind_at       TIMESTAMPTZ NOT NULL,
    type            TEXT NOT NULL CHECK (type IN ('due', 'custom', 'overdue', 'daily_briefing')),
    recurrence_rule TEXT NOT NULL DEFAULT 'none' CHECK (recurrence_rule IN ('none', 'daily', 'weekly', 'monthly', 'custom')),
    status          TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'snoozed', 'cancelled')),
    sent_at         TIMESTAMPTZ,
    snoozed_until   TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE IF NOT EXISTS public.notifications (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id    UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    task_id    TEXT,
    title      TEXT NOT NULL,
    body       TEXT NOT NULL DEFAULT '',
    type       TEXT NOT NULL DEFAULT 'custom',
    read_at    TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE IF NOT EXISTS public.notification_preferences (
    user_id                UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    push_enabled           BOOLEAN NOT NULL DEFAULT false,
    email_enabled          BOOLEAN NOT NULL DEFAULT false,
    due_enabled            BOOLEAN NOT NULL DEFAULT true,
    custom_enabled         BOOLEAN NOT NULL DEFAULT true,
    overdue_enabled        BOOLEAN NOT NULL DEFAULT true,
    daily_briefing_enabled BOOLEAN NOT NULL DEFAULT true,
    quiet_hours_start      TEXT DEFAULT '22:00',
    quiet_hours_end        TEXT DEFAULT '07:00',
    timezone               TEXT NOT NULL DEFAULT 'UTC',
    daily_briefing_time    TEXT NOT NULL DEFAULT '08:00',
    updated_at             TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE IF NOT EXISTS public.notification_action_tokens (
    jti        TEXT PRIMARY KEY,
    user_id    UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    task_id    TEXT NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    used_at    TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- ============================================================================
-- 8. QUEST // ZERO — PERSISTENT RPG PROGRESSION
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.hunter_profiles (
    user_id            UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    hunter_name        TEXT NOT NULL DEFAULT 'Hunter',
    total_xp           INTEGER NOT NULL DEFAULT 0 CHECK (total_xp >= 0),
    gold_balance       INTEGER NOT NULL DEFAULT 0 CHECK (gold_balance >= 0),
    best_streak        INTEGER NOT NULL DEFAULT 0 CHECK (best_streak >= 0),
    equipped_title     TEXT NOT NULL DEFAULT 'Apprentice',
    unlocked_cosmetics JSONB NOT NULL DEFAULT '[]'::jsonb,
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE IF NOT EXISTS public.xp_ledger (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    source_key  TEXT NOT NULL,
    source_type TEXT NOT NULL CHECK (source_type IN ('task', 'quest', 'bounty', 'project_raid', 'achievement', 'cosmetic_spend', 'reversal')),
    task_id     TEXT,
    xp_delta    INTEGER NOT NULL DEFAULT 0,
    gold_delta  INTEGER NOT NULL DEFAULT 0,
    reason      TEXT NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    CONSTRAINT uq_xp_ledger_user_source UNIQUE (user_id, source_key)
);

CREATE TABLE IF NOT EXISTS public.hunter_achievements (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id        UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    achievement_id TEXT NOT NULL,
    unlocked_at    TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    CONSTRAINT uq_hunter_achievement_user UNIQUE (user_id, achievement_id)
);

-- ============================================================================
-- 8B. FOCUS TIMER SESSIONS
-- ============================================================================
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

-- ============================================================================
-- 9. COMPOSITE PERFORMANCE & INCREMENTAL SYNC INDEXES
-- ============================================================================
-- Tasks: active/soft-delete filtering, due date sorting, incremental sync, hierarchy
CREATE INDEX IF NOT EXISTS idx_tasks_user_deleted_due      ON public.tasks (user_id, is_deleted, due_date);
CREATE INDEX IF NOT EXISTS idx_tasks_user_active_due       ON public.tasks (user_id, due_date) WHERE is_deleted = false;
CREATE INDEX IF NOT EXISTS idx_tasks_user_updated_at       ON public.tasks (user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_tasks_user_deleted_at       ON public.tasks (user_id, deleted_at DESC) WHERE is_deleted = true;
CREATE INDEX IF NOT EXISTS idx_tasks_user_parent           ON public.tasks (user_id, parent_id);
CREATE INDEX IF NOT EXISTS idx_tasks_user_status           ON public.tasks (user_id, status);
CREATE INDEX IF NOT EXISTS idx_tasks_user_list             ON public.tasks (user_id, list_id);

-- Custom lists & per-occurrence daily completions
CREATE INDEX IF NOT EXISTS idx_custom_task_lists_user      ON public.custom_task_lists (user_id, order_index ASC);
CREATE INDEX IF NOT EXISTS idx_dtc_user_date               ON public.daily_task_completions (user_id, occurrence_date);
CREATE INDEX IF NOT EXISTS idx_dtc_user_updated_at         ON public.daily_task_completions (user_id, updated_at DESC);

-- Schedules & Notes
CREATE INDEX IF NOT EXISTS idx_schedules_user_start        ON public.schedules (user_id, date, start_time);
CREATE INDEX IF NOT EXISTS idx_schedules_user_updated_at   ON public.schedules (user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_notes_user_pinned_updated   ON public.notes (user_id, is_pinned DESC, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_notes_user_state_pinned_updated ON public.notes (user_id, is_deleted, is_archived, is_pinned DESC, updated_at DESC);

-- Projects & Roadmap Milestones
CREATE INDEX IF NOT EXISTS idx_projects_user_status        ON public.projects (user_id, status);
CREATE INDEX IF NOT EXISTS idx_projects_user_updated_at    ON public.projects (user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_roadmap_user_month          ON public.roadmap_milestones (user_id, month);
CREATE INDEX IF NOT EXISTS idx_roadmap_user_updated_at     ON public.roadmap_milestones (user_id, updated_at DESC);

-- Groceries
CREATE INDEX IF NOT EXISTS idx_grocery_lists_user_updated  ON public.grocery_lists (user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_grocery_items_user_list     ON public.grocery_items (user_id, list_id, is_purchased);
CREATE INDEX IF NOT EXISTS idx_grocery_items_user_updated  ON public.grocery_items (user_id, updated_at DESC);

-- Digital Vault & Uploads
CREATE INDEX IF NOT EXISTS idx_vault_colls_user_updated    ON public.vault_collections (user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_vault_res_user_archived     ON public.vault_resources (user_id, is_archived, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_vault_res_user_updated      ON public.vault_resources (user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_user_uploads_user_created   ON public.user_uploads (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_user_uploads_user_updated   ON public.user_uploads (user_id, updated_at DESC);

-- Reflections & Personal Modules
CREATE INDEX IF NOT EXISTS idx_daily_records_user_date     ON public.daily_records (user_id, date DESC);
CREATE INDEX IF NOT EXISTS idx_daily_records_user_updated  ON public.daily_records (user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_comm_sessions_user_updated  ON public.communication_sessions (user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_career_items_user_updated   ON public.career_items (user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_internship_user_updated     ON public.internship_applications (user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_content_items_user_updated  ON public.content_items (user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_health_entries_user_updated ON public.health_entries (user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_weekly_reviews_user_updated ON public.weekly_reviews (user_id, updated_at DESC);

-- Notifications, Reminders & RPG Ledger
CREATE INDEX IF NOT EXISTS idx_reminders_user_updated      ON public.reminders (user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_reminders_status_remind_at  ON public.reminders (status, remind_at);
CREATE INDEX IF NOT EXISTS idx_notifications_user_created  ON public.notifications (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_xp_ledger_user_created      ON public.xp_ledger (user_id, created_at DESC);

-- Note: Execute supabase/rls_security_audit.sql after schema initialization
-- to enforce strict `auth.uid() = user_id` Row-Level Security across every table.
