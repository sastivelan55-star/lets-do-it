-- Orbit Notes Phase 1: Universal Notes Dashboard Extensions
-- Safe, non-destructive additive migration preserving all existing note records.
-- Adds archive, soft-delete (recycle bin), tags, attachment metadata, and privacy flags.

ALTER TABLE public.notes
  ADD COLUMN IF NOT EXISTS is_archived BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS is_deleted BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS tags TEXT[] NOT NULL DEFAULT '{}'::text[],
  ADD COLUMN IF NOT EXISTS attachments JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS is_private BOOLEAN NOT NULL DEFAULT false;

-- Composite index for fast active/pinned/archived/deleted queries per user
CREATE INDEX IF NOT EXISTS idx_notes_user_state_pinned_updated
  ON public.notes (user_id, is_deleted, is_archived, is_pinned DESC, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_notes_user_deleted_at
  ON public.notes (user_id, deleted_at DESC)
  WHERE is_deleted = true;
